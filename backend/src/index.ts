import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import {
  db,
  getClientById,
  listClients,
  listMessages,
  listScheduledTasks,
  seedInitialData,
  initSchema,
} from './db.js';
import { FUNNEL_STATES, FunnelState, FunnelStep, MetaWebhookPayload } from './types.js';
import {
  getDashboardAnalytics,
  overrideClientState,
  processMetaWebhook,
  triggerPendingFollowups,
} from './services/funnelService.js';
import { getActiveGeminiModel, isGeminiConfigured } from './services/geminiService.js';
import { getWhitelistSummary, isMetaConfigured, sendWhatsAppMessage } from './services/whatsappService.js';

initSchema();
seedInitialData(false);

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: isGeminiConfigured(),
    geminiModel: getActiveGeminiModel(),
    metaSandboxConfigured: isMetaConfigured(),
    whitelist: getWhitelistSummary(),
  });
});

// ============================================================================
// 1. Endpoints estándar de Meta WhatsApp Cloud API (Sección 3.1 y 3.4)
// ============================================================================

/**
 * GET /webhook: Validación del token contra Meta (hub.challenge)
 */
app.get('/webhook', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const expectedToken = process.env.META_VERIFY_TOKEN || 'mvp_whatsapp_verify_token_2026';

  if (mode === 'subscribe' && token === expectedToken) {
    console.log('[Webhook] Verificación de Meta Cloud API exitosa.');
    res.status(200).send(String(challenge || ''));
    return;
  }

  res.status(403).json({ error: 'Verify token inválido para Meta Webhook.' });
});

/**
 * POST /webhook: Procesamiento de eventos entrantes (mensajes, adjuntos, estados)
 */
app.post('/webhook', async (req: Request, res: Response) => {
  try {
    const payload = req.body as MetaWebhookPayload;
    const summary = await processMetaWebhook(payload);
    res.status(200).json({ status: 'EVENT_RECEIVED', ...summary });
  } catch (error) {
    console.error('[Webhook] Error procesando evento:', error);
    res.status(500).json({ error: 'Error procesando webhook de WhatsApp.' });
  }
});

// ============================================================================
// 2. Simulador de Tiempo y Force Dispatcher (Sección 3.2)
// ============================================================================

/**
 * POST /api/admin/trigger-followups:
 * Selecciona todas las tareas con status = 'pending', ignora scheduled_for y ejecuta de inmediato.
 */
app.post('/api/admin/trigger-followups', async (_req: Request, res: Response) => {
  try {
    const result = await triggerPendingFollowups();
    res.json(result);
  } catch (error) {
    console.error('[ForceDispatcher] Error ejecutando seguimientos:', error);
    res.status(500).json({ error: 'Error al ejecutar seguimientos pendientes.' });
  }
});

app.get('/api/tasks', (req: Request, res: Response) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  res.json({ tasks: listScheduledTasks(status) });
});

app.post('/api/tasks', (req: Request, res: Response) => {
  const { client_id, funnel_step, notes } = req.body as {
    client_id: number;
    funnel_step: FunnelStep;
    notes?: string;
  };
  const client = getClientById(Number(client_id));
  if (!client) {
    res.status(404).json({ error: 'Cliente no encontrado.' });
    return;
  }
  const scheduledFor = new Date(Date.now() + 2 * 3600_000).toISOString();
  const insert = db
    .prepare(
      `INSERT INTO scheduled_tasks (client_id, funnel_step, scheduled_for, status, notes, created_at)
       VALUES (?, ?, ?, 'pending', ?, ?)`
    )
    .run(client.id, funnel_step, scheduledFor, notes || 'Tarea agregada manualmente para demo', new Date().toISOString());

  res.status(201).json({ id: Number(insert.lastInsertRowid) });
});

// ============================================================================
// 3. Clientes, Mensajes y Control Manual de Estados (Sección 3.3 y 3.4)
// ============================================================================

app.get('/api/clients', (_req: Request, res: Response) => {
  res.json({ clients: listClients() });
});

app.post('/api/clients', (req: Request, res: Response) => {
  const { phone, name, funnel_state, interested_product } = req.body as {
    phone: string;
    name: string;
    funnel_state?: FunnelState;
    interested_product?: string;
  };
  const cleanPhone = (phone || '').replace(/\D/g, '');
  if (!cleanPhone || !name?.trim()) {
    res.status(400).json({ error: 'Teléfono y nombre son obligatorios.' });
    return;
  }

  const state: FunnelState =
    funnel_state && FUNNEL_STATES.includes(funnel_state) ? funnel_state : 'NUEVO';

  try {
    const now = new Date().toISOString();
    const insert = db
      .prepare(
        `INSERT INTO clients (phone, name, funnel_state, interested_product, last_interaction_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(cleanPhone, name.trim(), state, interested_product?.trim() || null, now, now);
    res.status(201).json({ client: getClientById(Number(insert.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'Ya existe un contacto con ese número telefónico.' });
  }
});

app.get('/api/clients/:id/messages', (req: Request, res: Response) => {
  const clientId = Number(req.params.id);
  const client = getClientById(clientId);
  if (!client) {
    res.status(404).json({ error: 'Cliente no encontrado.' });
    return;
  }
  res.json({ client, messages: listMessages(clientId) });
});

app.patch('/api/clients/:id/state', (req: Request, res: Response) => {
  const clientId = Number(req.params.id);
  const { funnel_state, requires_human_support, opt_out } = req.body as {
    funnel_state?: FunnelState;
    requires_human_support?: boolean;
    opt_out?: boolean;
  };

  if (funnel_state && !FUNNEL_STATES.includes(funnel_state)) {
    res.status(400).json({ error: 'Estado de embudo inválido.' });
    return;
  }

  const updated = overrideClientState(clientId, {
    funnel_state,
    requires_human_support,
    opt_out,
  });

  if (!updated) {
    res.status(404).json({ error: 'Cliente no encontrado.' });
    return;
  }

  res.json({ client: updated });
});

app.post('/api/clients/:id/operator-message', async (req: Request, res: Response) => {
  const clientId = Number(req.params.id);
  const { body } = req.body as { body: string };
  const client = getClientById(clientId);
  if (!client) {
    res.status(404).json({ error: 'Cliente no encontrado.' });
    return;
  }
  if (!body?.trim()) {
    res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
    return;
  }

  const outbound = await sendWhatsAppMessage({
    toPhone: client.phone,
    body: body.trim(),
  });

  db.prepare(
    `INSERT INTO messages (client_id, direction, message_type, body, meta_message_id, created_at)
     VALUES (?, 'outbound', 'text', ?, ?, ?)`
  ).run(client.id, body.trim(), outbound.metaMessageId, new Date().toISOString());

  db.prepare('UPDATE clients SET last_interaction_at = ? WHERE id = ?').run(
    new Date().toISOString(),
    client.id
  );

  res.json({ ok: true, outbound });
});

// ============================================================================
// 4. Analítica CSAT, Sandbox Whitelist y Simulador de Webhook para Demo
// ============================================================================

app.get('/api/analytics/csat', (_req: Request, res: Response) => {
  res.json(getDashboardAnalytics());
});

app.get('/api/sandbox/config', (_req: Request, res: Response) => {
  res.json({
    metaSandboxConfigured: isMetaConfigured(),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: getActiveGeminiModel(),
    verifyTokenConfigured: Boolean(process.env.META_VERIFY_TOKEN),
    whitelist: getWhitelistSummary(),
  });
});

app.post('/api/sandbox/whitelist', (req: Request, res: Response) => {
  const { phone, label } = req.body as { phone: string; label?: string };
  const cleanPhone = (phone || '').replace(/\D/g, '');
  if (!cleanPhone || cleanPhone.length < 8) {
    res.status(400).json({ error: 'Ingresa un número válido en formato E.164 (ej. 573001234567).' });
    return;
  }

  const current = getWhitelistSummary();
  if (current.count >= current.maxAllowed) {
    res.status(400).json({
      error: `Límite del Sandbox de Meta alcanzado: máximo ${current.maxAllowed} números reales autorizados.`,
    });
    return;
  }

  try {
    db.prepare('INSERT INTO sandbox_whitelist (phone, label, verified_otp) VALUES (?, ?, 1)').run(
      cleanPhone,
      label?.trim() || 'Número Sandbox Verificado'
    );
    res.status(201).json(getWhitelistSummary());
  } catch {
    res.status(409).json({ error: 'Ese número ya está en la lista blanca.' });
  }
});

app.delete('/api/sandbox/whitelist/:id', (req: Request, res: Response) => {
  db.prepare('DELETE FROM sandbox_whitelist WHERE id = ?').run(Number(req.params.id));
  res.json(getWhitelistSummary());
});

/**
 * Simulador conveniencia: construye un payload real de Meta Cloud API y lo pasa por processMetaWebhook.
 */
app.post('/api/simulator/inbound', async (req: Request, res: Response) => {
  try {
    const {
      phone,
      name,
      type = 'text',
      text,
      buttonId,
      buttonTitle,
      filename,
      mimeType,
    } = req.body as {
      phone: string;
      name?: string;
      type?: 'text' | 'image' | 'document' | 'interactive';
      text?: string;
      buttonId?: string;
      buttonTitle?: string;
      filename?: string;
      mimeType?: string;
    };

    const cleanPhone = (phone || '').replace(/\D/g, '');
    if (!cleanPhone) {
      res.status(400).json({ error: 'Número de teléfono requerido.' });
      return;
    }

    const messageObj: NonNullable<
      NonNullable<NonNullable<MetaWebhookPayload['entry']>[0]['changes']>[0]['value']
    >['messages'] = [];

    if (type === 'image') {
      messageObj.push({
        from: cleanPhone,
        id: `wamid.sim.${Date.now()}`,
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: 'image',
        image: {
          id: `media_${Date.now()}`,
          mime_type: mimeType || 'image/jpeg',
          caption: text || 'Adjunto comprobante de transferencia',
        },
      });
    } else if (type === 'document') {
      messageObj.push({
        from: cleanPhone,
        id: `wamid.sim.${Date.now()}`,
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: 'document',
        document: {
          id: `doc_${Date.now()}`,
          mime_type: mimeType || 'application/pdf',
          filename: filename || 'comprobante_transferencia.pdf',
          caption: text || '',
        },
      });
    } else if (type === 'interactive' && buttonId) {
      messageObj.push({
        from: cleanPhone,
        id: `wamid.sim.${Date.now()}`,
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: 'interactive',
        interactive: {
          type: 'button_reply',
          button_reply: {
            id: buttonId,
            title: buttonTitle || buttonId,
          },
        },
      });
    } else {
      messageObj.push({
        from: cleanPhone,
        id: `wamid.sim.${Date.now()}`,
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: 'text',
        text: { body: text || 'Hola' },
      });
    }

    const metaPayload: MetaWebhookPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'SANDBOX_WABA_ID',
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: '15550001234',
                  phone_number_id: process.env.META_PHONE_NUMBER_ID || 'SANDBOX_PHONE_ID',
                },
                contacts: [
                  {
                    profile: { name: name || `Cliente ${cleanPhone.slice(-4)}` },
                    wa_id: cleanPhone,
                  },
                ],
                messages: messageObj,
              },
            },
          ],
        },
      ],
    };

    const summary = await processMetaWebhook(metaPayload);
    res.json({ ok: true, metaPayload, summary });
  } catch (error) {
    console.error('[Simulator] Error:', error);
    res.status(500).json({ error: 'Error simulando evento entrante de WhatsApp.' });
  }
});

app.post('/api/demo/reset', (_req: Request, res: Response) => {
  seedInitialData(true);
  res.json({ ok: true, message: 'Base de datos reiniciada con los escenarios de demostración.' });
});

app.listen(PORT, () => {
  console.log(`\n🚀 Backend MVP WhatsApp Retention ejecutándose en http://localhost:${PORT}`);
  console.log(`   - Meta Webhook:     GET/POST http://localhost:${PORT}/webhook`);
  console.log(`   - Force Dispatcher: POST     http://localhost:${PORT}/api/admin/trigger-followups`);
  console.log(
    `   - Gemini API:       ${isGeminiConfigured() ? `ACTIVO (${getActiveGeminiModel()})` : 'MODO DEMO (sin GEMINI_API_KEY, usando respaldo heurístico)'}`
  );
  console.log(
    `   - Meta Cloud API:   ${isMetaConfigured() ? 'ACTIVO (Sandbox Live)' : 'MODO SANDBOX LOCAL (simulación de envío)'}\n`
  );
});
