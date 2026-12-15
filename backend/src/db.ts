import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import {
  Client,
  CsatResponse,
  FunnelState,
  FunnelStep,
  MessageRecord,
  SandboxWhitelistEntry,
  ScheduledTask,
} from './types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'mvp.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      funnel_state TEXT NOT NULL DEFAULT 'NUEVO'
        CHECK (funnel_state IN ('NUEVO', 'COTIZANDO', 'ESPERANDO_PAGO', 'COMPRADO', 'ENCUESTADO')),
      interested_product TEXT,
      requires_human_support INTEGER NOT NULL DEFAULT 0,
      opt_out INTEGER NOT NULL DEFAULT 0,
      followup_count INTEGER NOT NULL DEFAULT 0,
      last_interaction_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
      message_type TEXT NOT NULL DEFAULT 'text',
      body TEXT NOT NULL,
      media_mime_type TEXT,
      media_filename TEXT,
      ai_analysis TEXT,
      meta_message_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS scheduled_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      funnel_step TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'executed', 'cancelled')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      executed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS csat_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      sentiment_score REAL,
      perceived_friction TEXT,
      summary TEXT,
      raw_feedback TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sandbox_whitelist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      verified_otp INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function seedInitialData(force = false): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM clients').get() as { cnt: number };
  if (!force && countRow.cnt > 0) {
    return;
  }

  if (force) {
    db.exec(`
      DELETE FROM csat_responses;
      DELETE FROM scheduled_tasks;
      DELETE FROM messages;
      DELETE FROM clients;
      DELETE FROM sandbox_whitelist;
    `);
  }

  const whitelistEnv = (process.env.SANDBOX_WHITELIST || '573001112233,573004445566,573007778899')
    .split(',')
    .map((p) => p.trim().replace(/\D/g, ''))
    .filter(Boolean)
    .slice(0, 5);

  const labels = ['Evaluador Docente 1', 'Equipo Dev - Carlos', 'Equipo Dev - Laura', 'Tester QA', 'Invitado'];
  const insertWhitelist = db.prepare(
    'INSERT OR IGNORE INTO sandbox_whitelist (phone, label, verified_otp) VALUES (?, ?, 1)'
  );
  whitelistEnv.forEach((phone, idx) => {
    insertWhitelist.run(phone, labels[idx] || `Número Sandbox ${idx + 1}`);
  });

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
  const hoursAhead = (h: number) => new Date(now + h * 3600_000).toISOString();

  const insertClient = db.prepare(`
    INSERT INTO clients (phone, name, funnel_state, interested_product, requires_human_support, opt_out, followup_count, last_interaction_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMessage = db.prepare(`
    INSERT INTO messages (client_id, direction, message_type, body, media_mime_type, media_filename, ai_analysis, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTask = db.prepare(`
    INSERT INTO scheduled_tasks (client_id, funnel_step, scheduled_for, status, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertCsat = db.prepare(`
    INSERT INTO csat_responses (client_id, rating, sentiment_score, perceived_friction, summary, raw_feedback, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // 1. NUEVO
  const c1 = Number(
    insertClient.run('573001112233', 'María Fernanda López', 'NUEVO', null, 0, 0, 0, hoursAgo(0.5), hoursAgo(1)).lastInsertRowid
  );
  insertMessage.run(
    c1,
    'inbound',
    'text',
    'Hola buenas tardes, vi su anuncio en Instagram y quiero información sobre sus kits de oficina ergonómica.',
    null,
    null,
    JSON.stringify({
      funnel_state: 'NUEVO',
      interested_product: 'Kits de oficina ergonómica',
      sentiment_score: 0.45,
      summary: 'Primer contacto solicitando información general.',
      requires_human_support: false,
      opt_out: false,
      provider: 'gemini',
    }),
    hoursAgo(0.5)
  );
  insertMessage.run(
    c1,
    'outbound',
    'text',
    '¡Hola María Fernanda! Con gusto te ayudo. Tenemos el Kit Ergo Pro (\$280.000 COP) y el Soporte Lumbar Plus (\$95.000 COP). ¿Cuál te gustaría cotizar?',
    null,
    null,
    null,
    hoursAgo(0.45)
  );

  // 2. COTIZANDO (con tarea pendiente de reactivación)
  const c2 = Number(
    insertClient.run('573004445566', 'Carlos Andrés Mejía', 'COTIZANDO', 'Silla Ergonómica Mesh Pro', 0, 0, 0, hoursAgo(3), hoursAgo(5)).lastInsertRowid
  );
  insertMessage.run(
    c2,
    'inbound',
    'text',
    '¿Cuánto cuesta la Silla Ergonómica Mesh Pro con envío a Bogotá? Estoy comparando opciones.',
    null,
    null,
    JSON.stringify({
      funnel_state: 'COTIZANDO',
      interested_product: 'Silla Ergonómica Mesh Pro',
      sentiment_score: 0.2,
      summary: 'Prospecto evaluando precio y costo de envío.',
      requires_human_support: false,
      opt_out: false,
      provider: 'gemini',
    }),
    hoursAgo(3)
  );
  insertMessage.run(
    c2,
    'outbound',
    'text',
    'La Silla Ergonómica Mesh Pro está en \$640.000 COP y el envío a Bogotá tarda 24-48h (\$18.000 COP). ¿Deseas que te genere el enlace de pago o datos bancarios?',
    null,
    null,
    null,
    hoursAgo(2.9)
  );
  insertTask.run(
    c2,
    'ABANDONED_REMINDER_1',
    hoursAhead(2),
    'pending',
    'Prospecto consultó precio de Silla Ergonómica Mesh Pro sin confirmar selección (+2h simulado).',
    hoursAgo(2.9)
  );

  // 3. ESPERANDO_PAGO (con tarea pendiente de recordatorio)
  const c3 = Number(
    insertClient.run('573007778899', 'Laura Valentina Gómez', 'ESPERANDO_PAGO', 'Escritorio Elevable Dual Motor', 0, 0, 0, hoursAgo(4), hoursAgo(6)).lastInsertRowid
  );
  insertMessage.run(
    c3,
    'inbound',
    'text',
    'Sí me interesa el Escritorio Elevable Dual Motor, pásame la cuenta de Bancolombia o el link de pago porfa.',
    null,
    null,
    JSON.stringify({
      funnel_state: 'ESPERANDO_PAGO',
      interested_product: 'Escritorio Elevable Dual Motor',
      sentiment_score: 0.65,
      summary: 'Solicitó datos de transferencia / enlace de pago; pendiente comprobante.',
      requires_human_support: false,
      opt_out: false,
      provider: 'gemini',
    }),
    hoursAgo(4)
  );
  insertMessage.run(
    c3,
    'outbound',
    'text',
    '¡Perfecto Laura! Puedes transferir \$1.250.000 COP a Bancolombia Ahorros 001-445566-99 o pagar aquí: https://pagos.demo.local/checkout/laura. Envíanos tu comprobante por este medio.',
    null,
    null,
    null,
    hoursAgo(3.9)
  );
  insertTask.run(
    c3,
    'ABANDONED_REMINDER_1',
    hoursAhead(2),
    'pending',
    'Solicitó datos de pago sin enviar comprobante ni completar pasarela.',
    hoursAgo(3.9)
  );

  // 4. COMPRADO (con tarea pendiente de encuesta CSAT post-entrega +5 días)
  const c4 = Number(
    insertClient.run('573109998877', 'Julián David Torres', 'COMPRADO', 'Teclado Mecánico Low-Profile', 0, 0, 0, hoursAgo(12), hoursAgo(48)).lastInsertRowid
  );
  insertMessage.run(
    c4,
    'inbound',
    'image',
    '[Comprobante adjunto: transferencia_bancolombia_julian.jpg]',
    'image/jpeg',
    'transferencia_bancolombia_julian.jpg',
    JSON.stringify({
      funnel_state: 'COMPRADO',
      interested_product: 'Teclado Mecánico Low-Profile',
      sentiment_score: 0.85,
      summary: 'Comprobante de pago detectado heurísticamente por archivo adjunto.',
      requires_human_support: false,
      opt_out: false,
      provider: 'media_heuristic',
    }),
    hoursAgo(12)
  );
  insertMessage.run(
    c4,
    'outbound',
    'text',
    '¡Recibimos tu comprobante, Julián! Tu pedido del Teclado Mecánico Low-Profile fue confirmado y despachado.',
    null,
    null,
    null,
    hoursAgo(11.9)
  );
  insertTask.run(
    c4,
    'POST_DELIVERY_CSAT',
    hoursAhead(120),
    'pending',
    'Encuesta CSAT programada +5 días post-entrega para validar satisfacción.',
    hoursAgo(11.9)
  );

  // 5. ENCUESTADO (Positivo 5 estrellas)
  const c5 = Number(
    insertClient.run('573152223344', 'Sofía Restrepo', 'ENCUESTADO', 'Monitor Curvo 27" QHD', 0, 0, 1, hoursAgo(24), hoursAgo(160)).lastInsertRowid
  );
  insertMessage.run(
    c5,
    'outbound',
    'interactive',
    '¡Hola Sofía! Tu Monitor Curvo 27" QHD fue entregado. Del 1 al 5, ¿cómo calificarías tu experiencia?',
    null,
    null,
    null,
    hoursAgo(26)
  );
  insertMessage.run(
    c5,
    'inbound',
    'text',
    '5 estrellas! Llegó súper rápido y bien empacado, la calidad de imagen es excelente.',
    null,
    null,
    JSON.stringify({
      funnel_state: 'ENCUESTADO',
      interested_product: 'Monitor Curvo 27" QHD',
      csat_rating: 5,
      sentiment_score: 0.95,
      perceived_friction: null,
      summary: 'Cliente altamente satisfecha; destaca rapidez y empaque.',
      requires_human_support: false,
      opt_out: false,
      provider: 'gemini',
    }),
    hoursAgo(24)
  );
  insertCsat.run(
    c5,
    5,
    0.95,
    null,
    'Experiencia excelente con entrega rápida y empaque seguro.',
    '5 estrellas! Llegó súper rápido y bien empacado, la calidad de imagen es excelente.',
    hoursAgo(24)
  );

  // 6. ENCUESTADO (Negativo 2 estrellas - Escalado a soporte humano)
  const c6 = Number(
    insertClient.run('573186667788', 'Andrés Felipe Castro', 'ENCUESTADO', 'Base Refrigerante Laptop', 1, 0, 1, hoursAgo(18), hoursAgo(140)).lastInsertRowid
  );
  insertMessage.run(
    c6,
    'inbound',
    'text',
    'Le doy un 2. El producto funciona pero el envío se demoró 4 días más de lo prometido y la caja venía golpeada.',
    null,
    null,
    JSON.stringify({
      funnel_state: 'ENCUESTADO',
      interested_product: 'Base Refrigerante Laptop',
      csat_rating: 2,
      sentiment_score: -0.72,
      perceived_friction: 'retraso_entrega_y_empaque_danado',
      summary: 'Queja por demora logística y caja golpeada; requiere atención humana.',
      requires_human_support: true,
      opt_out: false,
      provider: 'gemini',
    }),
    hoursAgo(18)
  );
  insertMessage.run(
    c6,
    'outbound',
    'text',
    'Lamentamos mucho el inconveniente con el envío y el empaque, Andrés. Hemos escalado tu caso a un asesor humano para solucionarlo de inmediato.',
    null,
    null,
    null,
    hoursAgo(17.9)
  );
  insertCsat.run(
    c6,
    2,
    -0.72,
    'retraso_entrega_y_empaque_danado',
    'Demora de 4 días en entrega y caja golpeada.',
    'Le doy un 2. El producto funciona pero el envío se demoró 4 días más de lo prometido y la caja venía golpeada.',
    hoursAgo(18)
  );

  // Algunos registros históricos adicionales de CSAT para enriquecer el gráfico 1-5 estrellas
  const c7 = Number(
    insertClient.run('573125550011', 'Camila Andrea Ruiz', 'ENCUESTADO', 'Lámpara LED Escritorio', 0, 0, 1, hoursAgo(36), hoursAgo(180)).lastInsertRowid
  );
  insertMessage.run(c7, 'inbound', 'text', 'Muy buena lámpara, le pongo un 4 porque el cable podría ser un poco más largo.', null, null, null, hoursAgo(36));
  insertCsat.run(c7, 4, 0.55, 'longitud_cable_corta', 'Buena valoración (4/5), sugiere cable más largo.', 'Muy buena lámpara, le pongo un 4 porque el cable podría ser un poco más largo.', hoursAgo(36));

  const c8 = Number(
    insertClient.run('573148889900', 'Mateo Vargas', 'ENCUESTADO', 'Brazo Articulado Monitor', 1, 0, 1, hoursAgo(40), hoursAgo(190)).lastInsertRowid
  );
  insertMessage.run(c8, 'inbound', 'text', 'Calificación 3. El costo de envío me pareció elevado frente al valor del producto.', null, null, null, hoursAgo(40));
  insertCsat.run(c8, 3, -0.25, 'costo_envio_elevado', 'Calificación neutra (3/5) por costo de envío elevado.', 'Calificación 3. El costo de envío me pareció elevado frente al valor del producto.', hoursAgo(40));
}

export function mapClientRow(row: Record<string, unknown>): Client {
  return {
    id: Number(row.id),
    phone: String(row.phone),
    name: String(row.name),
    funnel_state: row.funnel_state as FunnelState,
    interested_product: row.interested_product ? String(row.interested_product) : null,
    requires_human_support: Boolean(row.requires_human_support),
    opt_out: Boolean(row.opt_out),
    followup_count: Number(row.followup_count),
    last_interaction_at: String(row.last_interaction_at),
    created_at: String(row.created_at),
    latest_message: row.latest_message ? String(row.latest_message) : null,
    latest_csat: row.latest_csat !== null && row.latest_csat !== undefined ? Number(row.latest_csat) : null,
    pending_tasks_count: row.pending_tasks_count !== undefined ? Number(row.pending_tasks_count) : 0,
  };
}

export function listClients(): Client[] {
  const rows = db
    .prepare(
      `
      SELECT c.*,
        (SELECT m.body FROM messages m WHERE m.client_id = c.id ORDER BY m.id DESC LIMIT 1) AS latest_message,
        (SELECT r.rating FROM csat_responses r WHERE r.client_id = c.id ORDER BY r.id DESC LIMIT 1) AS latest_csat,
        (SELECT COUNT(*) FROM scheduled_tasks t WHERE t.client_id = c.id AND t.status = 'pending') AS pending_tasks_count
      FROM clients c
      ORDER BY c.last_interaction_at DESC, c.id DESC
    `
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map(mapClientRow);
}

export function getClientById(id: number): Client | null {
  const row = db
    .prepare(
      `
      SELECT c.*,
        (SELECT m.body FROM messages m WHERE m.client_id = c.id ORDER BY m.id DESC LIMIT 1) AS latest_message,
        (SELECT r.rating FROM csat_responses r WHERE r.client_id = c.id ORDER BY r.id DESC LIMIT 1) AS latest_csat,
        (SELECT COUNT(*) FROM scheduled_tasks t WHERE t.client_id = c.id AND t.status = 'pending') AS pending_tasks_count
      FROM clients c
      WHERE c.id = ?
    `
    )
    .get(id) as Record<string, unknown> | undefined;

  return row ? mapClientRow(row) : null;
}

export function getClientByPhone(phone: string): Client | null {
  const cleanPhone = phone.replace(/\D/g, '');
  const row = db
    .prepare('SELECT * FROM clients WHERE phone = ?')
    .get(cleanPhone) as Record<string, unknown> | undefined;
  return row ? mapClientRow(row) : null;
}

export function listMessages(clientId: number): MessageRecord[] {
  const rows = db
    .prepare('SELECT * FROM messages WHERE client_id = ? ORDER BY id ASC')
    .all(clientId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    client_id: Number(r.client_id),
    direction: r.direction as 'inbound' | 'outbound',
    message_type: r.message_type as MessageRecord['message_type'],
    body: String(r.body),
    media_mime_type: r.media_mime_type ? String(r.media_mime_type) : null,
    media_filename: r.media_filename ? String(r.media_filename) : null,
    ai_analysis: r.ai_analysis ? JSON.parse(String(r.ai_analysis)) : null,
    meta_message_id: r.meta_message_id ? String(r.meta_message_id) : null,
    created_at: String(r.created_at),
  }));
}

export function listScheduledTasks(status?: string): ScheduledTask[] {
  const sql = status
    ? `SELECT t.*, c.name AS client_name, c.phone AS client_phone, c.funnel_state AS client_state
       FROM scheduled_tasks t
       JOIN clients c ON c.id = t.client_id
       WHERE t.status = ?
       ORDER BY t.id DESC`
    : `SELECT t.*, c.name AS client_name, c.phone AS client_phone, c.funnel_state AS client_state
       FROM scheduled_tasks t
       JOIN clients c ON c.id = t.client_id
       ORDER BY CASE t.status WHEN 'pending' THEN 0 WHEN 'executed' THEN 1 ELSE 2 END, t.id DESC`;

  const rows = (status ? db.prepare(sql).all(status) : db.prepare(sql).all()) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    client_id: Number(r.client_id),
    client_name: r.client_name ? String(r.client_name) : undefined,
    client_phone: r.client_phone ? String(r.client_phone) : undefined,
    client_state: r.client_state as FunnelState | undefined,
    funnel_step: r.funnel_step as FunnelStep,
    scheduled_for: String(r.scheduled_for),
    status: r.status as ScheduledTask['status'],
    notes: r.notes ? String(r.notes) : null,
    created_at: String(r.created_at),
    executed_at: r.executed_at ? String(r.executed_at) : null,
  }));
}

export function listCsatResponses(): CsatResponse[] {
  const rows = db
    .prepare(
      `SELECT r.*, c.name AS client_name, c.phone AS client_phone
       FROM csat_responses r
       JOIN clients c ON c.id = r.client_id
       ORDER BY r.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    client_id: Number(r.client_id),
    client_name: r.client_name ? String(r.client_name) : undefined,
    client_phone: r.client_phone ? String(r.client_phone) : undefined,
    rating: Number(r.rating),
    sentiment_score: r.sentiment_score !== null ? Number(r.sentiment_score) : null,
    perceived_friction: r.perceived_friction ? String(r.perceived_friction) : null,
    summary: r.summary ? String(r.summary) : null,
    raw_feedback: r.raw_feedback ? String(r.raw_feedback) : null,
    created_at: String(r.created_at),
  }));
}

export function listWhitelist(): SandboxWhitelistEntry[] {
  const rows = db
    .prepare('SELECT * FROM sandbox_whitelist ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    phone: String(r.phone),
    label: String(r.label),
    verified_otp: Boolean(r.verified_otp),
    created_at: String(r.created_at),
  }));
}
