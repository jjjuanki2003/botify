import { db, getClientById, getClientByPhone, listClients, listCsatResponses, listMessages, listScheduledTasks, } from '../db.js';
import { FUNNEL_STATES, } from '../types.js';
import { analyzeInboundMessage } from './geminiService.js';
import { sendWhatsAppMessage } from './whatsappService.js';
function nowIso() {
    return new Date().toISOString();
}
function futureIso(hours) {
    return new Date(Date.now() + hours * 3600_000).toISOString();
}
function ensureClient(phone, displayName) {
    const cleanPhone = phone.replace(/\D/g, '');
    const existing = getClientByPhone(cleanPhone);
    if (existing) {
        return existing;
    }
    const name = displayName?.trim() || `Contacto ${cleanPhone.slice(-4)}`;
    const res = db
        .prepare(`INSERT INTO clients (phone, name, funnel_state, last_interaction_at, created_at)
       VALUES (?, ?, 'NUEVO', ?, ?)`)
        .run(cleanPhone, name, nowIso(), nowIso());
    return getClientById(Number(res.lastInsertRowid));
}
function recordMessage(params) {
    db.prepare(`INSERT INTO messages (client_id, direction, message_type, body, media_mime_type, media_filename, ai_analysis, meta_message_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(params.clientId, params.direction, params.messageType, params.body, params.mediaMimeType || null, params.mediaFilename || null, params.aiAnalysis ? JSON.stringify(params.aiAnalysis) : null, params.metaMessageId || null, nowIso());
}
function cancelPendingTasksForClient(clientId, onlySteps, reason) {
    if (onlySteps && onlySteps.length > 0) {
        const placeholders = onlySteps.map(() => '?').join(', ');
        db.prepare(`UPDATE scheduled_tasks
       SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || ?
       WHERE client_id = ? AND status = 'pending' AND funnel_step IN (${placeholders})`).run(reason || 'Cancelado por avance de estado', clientId, ...onlySteps);
        return;
    }
    db.prepare(`UPDATE scheduled_tasks
     SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || ?
     WHERE client_id = ? AND status = 'pending'`).run(reason || 'Cancelado automáticamente', clientId);
}
export function ensurePendingTaskForState(clientId, state) {
    if (state === 'COTIZANDO' || state === 'ESPERANDO_PAGO') {
        const existing = db
            .prepare(`SELECT id FROM scheduled_tasks
         WHERE client_id = ? AND status = 'pending'
           AND funnel_step IN ('ABANDONED_REMINDER_1', 'ABANDONED_REMINDER_FINAL')`)
            .get(clientId);
        if (!existing) {
            const note = state === 'ESPERANDO_PAGO'
                ? 'Recordatorio contextual de pago/transferencia (+2h simulado).'
                : 'Reactivación de cotización sin selección de producto (+2h simulado).';
            db.prepare(`INSERT INTO scheduled_tasks (client_id, funnel_step, scheduled_for, status, notes, created_at)
         VALUES (?, 'ABANDONED_REMINDER_1', ?, 'pending', ?, ?)`).run(clientId, futureIso(2), note, nowIso());
        }
    }
    else if (state === 'COMPRADO') {
        cancelPendingTasksForClient(clientId, ['ABANDONED_REMINDER_1', 'ABANDONED_REMINDER_FINAL'], 'Compra completada');
        const existingCsat = db
            .prepare(`SELECT id FROM scheduled_tasks
         WHERE client_id = ? AND status = 'pending' AND funnel_step = 'POST_DELIVERY_CSAT'`)
            .get(clientId);
        if (!existingCsat) {
            db.prepare(`INSERT INTO scheduled_tasks (client_id, funnel_step, scheduled_for, status, notes, created_at)
         VALUES (?, 'POST_DELIVERY_CSAT', ?, 'pending', ?, ?)`).run(clientId, futureIso(120), 'Encuesta post-compra CSAT programada (+5 días simulado).', nowIso());
        }
    }
    else if (state === 'ENCUESTADO') {
        cancelPendingTasksForClient(clientId, undefined, 'Cliente ya encuestado');
    }
}
/**
 * Procesa el payload oficial de Meta WhatsApp Cloud API Webhook (Sección 3.1 y 3.3).
 */
export async function processMetaWebhook(payload) {
    const events = [];
    for (const entry of payload.entry || []) {
        for (const change of entry.changes || []) {
            const value = change.value;
            if (!value?.messages || value.messages.length === 0)
                continue;
            const contactsByWaId = new Map();
            for (const c of value.contacts || []) {
                if (c.wa_id && c.profile?.name) {
                    contactsByWaId.set(c.wa_id.replace(/\D/g, ''), c.profile.name);
                }
            }
            for (const msg of value.messages) {
                const cleanPhone = msg.from.replace(/\D/g, '');
                const client = ensureClient(cleanPhone, contactsByWaId.get(cleanPhone));
                const previousState = client.funnel_state;
                // 1. Comprobación heurística de archivos multimedia (Sección 3.3)
                if (msg.type === 'image' || msg.type === 'document') {
                    const filename = msg.document?.filename || (msg.type === 'image' ? 'comprobante_pago.jpg' : 'comprobante_pago.pdf');
                    const mimeType = msg.document?.mime_type || msg.image?.mime_type || (msg.type === 'image' ? 'image/jpeg' : 'application/pdf');
                    const caption = msg.document?.caption || msg.image?.caption || '';
                    const analysis = {
                        funnel_state: 'COMPRADO',
                        interested_product: client.interested_product,
                        csat_rating: null,
                        sentiment_score: 0.9,
                        perceived_friction: null,
                        summary: `Archivo adjunto (${mimeType}) catalogado heurísticamente como comprobante de pago.`,
                        requires_human_support: false,
                        opt_out: false,
                        suggested_reply: `¡Gracias ${client.name.split(' ')[0]}! Recibimos tu comprobante (${filename}) y confirmamos tu compra${client.interested_product ? ` de ${client.interested_product}` : ''}. Pronto te preguntaremos qué tal llegó tu pedido.`,
                        provider: 'media_heuristic',
                    };
                    recordMessage({
                        clientId: client.id,
                        direction: 'inbound',
                        messageType: msg.type,
                        body: `[Adjunto recibido: ${filename}]${caption ? ` ${caption}` : ''}`,
                        mediaMimeType: mimeType,
                        mediaFilename: filename,
                        aiAnalysis: analysis,
                        metaMessageId: msg.id || null,
                    });
                    db.prepare(`UPDATE clients
             SET funnel_state = 'COMPRADO', followup_count = 0, last_interaction_at = ?
             WHERE id = ?`).run(nowIso(), client.id);
                    ensurePendingTaskForState(client.id, 'COMPRADO');
                    const outbound = await sendWhatsAppMessage({
                        toPhone: client.phone,
                        body: analysis.suggested_reply,
                    });
                    recordMessage({
                        clientId: client.id,
                        direction: 'outbound',
                        messageType: 'text',
                        body: analysis.suggested_reply,
                        metaMessageId: outbound.metaMessageId,
                    });
                    events.push({
                        clientId: client.id,
                        phone: client.phone,
                        previousState,
                        newState: 'COMPRADO',
                        detectionMethod: 'media_heuristic',
                        replySent: analysis.suggested_reply,
                        outboundResult: outbound,
                    });
                    continue;
                }
                // 2. Botón interactivo (Quick Reply: Opt-Out o CSAT)
                const buttonId = msg.interactive?.button_reply?.id ||
                    msg.interactive?.list_reply?.id ||
                    msg.button?.payload ||
                    null;
                const buttonTitle = msg.interactive?.button_reply?.title ||
                    msg.interactive?.list_reply?.title ||
                    msg.button?.text ||
                    null;
                if (buttonId === 'opt_out') {
                    const analysis = {
                        funnel_state: client.funnel_state,
                        interested_product: client.interested_product,
                        csat_rating: null,
                        sentiment_score: -0.2,
                        perceived_friction: 'opt_out_boton',
                        summary: 'Usuario presionó botón de baja rápida ("No deseo recibir recordatorios").',
                        requires_human_support: false,
                        opt_out: true,
                        suggested_reply: 'Listo, hemos desactivado los recordatorios automáticos para tu número. ¡Gracias por tu tiempo!',
                        provider: 'interactive_button',
                    };
                    recordMessage({
                        clientId: client.id,
                        direction: 'inbound',
                        messageType: 'interactive',
                        body: buttonTitle || 'No deseo recibir recordatorios',
                        aiAnalysis: analysis,
                        metaMessageId: msg.id || null,
                    });
                    db.prepare('UPDATE clients SET opt_out = 1, last_interaction_at = ? WHERE id = ?').run(nowIso(), client.id);
                    cancelPendingTasksForClient(client.id, undefined, 'Contacto marcó Opt-Out');
                    const outbound = await sendWhatsAppMessage({
                        toPhone: client.phone,
                        body: analysis.suggested_reply,
                    });
                    recordMessage({
                        clientId: client.id,
                        direction: 'outbound',
                        messageType: 'text',
                        body: analysis.suggested_reply,
                        metaMessageId: outbound.metaMessageId,
                    });
                    events.push({
                        clientId: client.id,
                        phone: client.phone,
                        previousState,
                        newState: client.funnel_state,
                        detectionMethod: 'interactive_button (opt_out)',
                        replySent: analysis.suggested_reply,
                        outboundResult: outbound,
                    });
                    continue;
                }
                const inboundText = buttonTitle ||
                    msg.text?.body ||
                    '[Mensaje recibido sin texto]';
                // 3. Inferencia de estado mediante Gemini API (o respaldo heurístico)
                const history = listMessages(client.id);
                let analysis = await analyzeInboundMessage({
                    client,
                    inboundText,
                    history,
                });
                // Si vino de botón CSAT explícito (ej: csat_5, csat_2) aseguramos el rating exacto
                if (buttonId && /^csat_[1-5]$/.test(buttonId)) {
                    const btnRating = Number(buttonId.split('_')[1]);
                    analysis = {
                        ...analysis,
                        funnel_state: 'ENCUESTADO',
                        csat_rating: btnRating,
                        requires_human_support: btnRating <= 3,
                        sentiment_score: btnRating >= 4 ? 0.9 : btnRating === 3 ? -0.1 : -0.7,
                        perceived_friction: btnRating <= 3 ? analysis.perceived_friction || 'calificacion_baja_boton' : null,
                        provider: 'interactive_button',
                        suggested_reply: btnRating >= 4
                            ? `¡Gracias por calificarnos con ${btnRating}/5! Nos alegra saber que disfrutaste tu compra. ¿Nos compartirías un breve comentario sobre qué fue lo que más te gustó?`
                            : `Lamentamos tu calificación de ${btnRating}/5. Cuéntanos brevemente qué ocurrió; hemos activado soporte humano prioritario para ayudarte de inmediato.`,
                    };
                }
                recordMessage({
                    clientId: client.id,
                    direction: 'inbound',
                    messageType: buttonId ? 'interactive' : 'text',
                    body: inboundText,
                    aiAnalysis: analysis,
                    metaMessageId: msg.id || null,
                });
                const nextState = analysis.funnel_state;
                const needsHuman = analysis.requires_human_support ? 1 : client.requires_human_support ? 1 : 0;
                const isOptOut = analysis.opt_out ? 1 : client.opt_out ? 1 : 0;
                db.prepare(`UPDATE clients
           SET funnel_state = ?,
               interested_product = COALESCE(?, interested_product),
               requires_human_support = ?,
               opt_out = ?,
               last_interaction_at = ?
           WHERE id = ?`).run(nextState, analysis.interested_product, needsHuman, isOptOut, nowIso(), client.id);
                if (analysis.csat_rating !== null) {
                    db.prepare(`INSERT INTO csat_responses (client_id, rating, sentiment_score, perceived_friction, summary, raw_feedback, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`).run(client.id, analysis.csat_rating, analysis.sentiment_score, analysis.perceived_friction, analysis.summary, inboundText, nowIso());
                }
                if (isOptOut || needsHuman) {
                    cancelPendingTasksForClient(client.id, undefined, isOptOut ? 'Opt-Out del usuario' : 'Escalado a soporte humano');
                }
                else {
                    ensurePendingTaskForState(client.id, nextState);
                }
                const outbound = await sendWhatsAppMessage({
                    toPhone: client.phone,
                    body: analysis.suggested_reply,
                });
                recordMessage({
                    clientId: client.id,
                    direction: 'outbound',
                    messageType: 'text',
                    body: analysis.suggested_reply,
                    metaMessageId: outbound.metaMessageId,
                });
                events.push({
                    clientId: client.id,
                    phone: client.phone,
                    previousState,
                    newState: nextState,
                    detectionMethod: analysis.provider,
                    replySent: analysis.suggested_reply,
                    outboundResult: outbound,
                });
            }
        }
    }
    return {
        processedMessages: events.length,
        events,
    };
}
/**
 * Motor de Simulación de Tiempo (Sección 3.2):
 * Ejecuta inmediatamente todas las tareas en estado 'pending' ignorando 'scheduled_for'.
 */
export async function triggerPendingFollowups() {
    const pendingTasks = listScheduledTasks('pending');
    const details = [];
    let executedCount = 0;
    let cancelledCount = 0;
    for (const task of pendingTasks) {
        const client = getClientById(task.client_id);
        if (!client) {
            db.prepare(`UPDATE scheduled_tasks SET status = 'cancelled', executed_at = ? WHERE id = ?`).run(nowIso(), task.id);
            cancelledCount++;
            continue;
        }
        if (client.opt_out || client.requires_human_support) {
            const reason = client.opt_out
                ? 'Omitido por Opt-Out activo'
                : 'Omitido por escalamiento a soporte humano';
            db.prepare(`UPDATE scheduled_tasks SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || ?, executed_at = ? WHERE id = ?`).run(reason, nowIso(), task.id);
            cancelledCount++;
            details.push({
                taskId: task.id,
                clientId: client.id,
                clientName: client.name,
                clientPhone: client.phone,
                funnelStep: task.funnel_step,
                outcome: 'cancelled',
                reason,
            });
            continue;
        }
        if (task.funnel_step === 'ABANDONED_REMINDER_1' || task.funnel_step === 'ABANDONED_REMINDER_FINAL') {
            if (client.funnel_state === 'COMPRADO' || client.funnel_state === 'ENCUESTADO') {
                const reason = `Estado actual (${client.funnel_state}) ya completó compra`;
                db.prepare(`UPDATE scheduled_tasks SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || ?, executed_at = ? WHERE id = ?`).run(reason, nowIso(), task.id);
                cancelledCount++;
                details.push({
                    taskId: task.id,
                    clientId: client.id,
                    clientName: client.name,
                    clientPhone: client.phone,
                    funnelStep: task.funnel_step,
                    outcome: 'cancelled',
                    reason,
                });
                continue;
            }
            if (client.followup_count >= 2) {
                const reason = 'Límite anti-spam alcanzado (máx. 2 impactos por ciclo)';
                db.prepare(`UPDATE scheduled_tasks SET status = 'cancelled', notes = COALESCE(notes || ' | ', '') || ?, executed_at = ? WHERE id = ?`).run(reason, nowIso(), task.id);
                cancelledCount++;
                details.push({
                    taskId: task.id,
                    clientId: client.id,
                    clientName: client.name,
                    clientPhone: client.phone,
                    funnelStep: task.funnel_step,
                    outcome: 'cancelled',
                    reason,
                });
                continue;
            }
            const firstName = client.name.split(' ')[0];
            const productLabel = client.interested_product || 'tu pedido seleccionado';
            const isFinal = task.funnel_step === 'ABANDONED_REMINDER_FINAL';
            const body = isFinal
                ? `Hola ${firstName}, último recordatorio: aún tenemos reservado ${productLabel}. Finaliza aquí https://pagos.demo.local/checkout/${client.id} o envíanos tu comprobante si ya pagaste.`
                : `¡Hola ${firstName}! Notamos que dejaste pendiente ${productLabel}. Puedes retomar tu compra en https://pagos.demo.local/checkout/${client.id} o enviarnos tu comprobante por aquí.`;
            const outbound = await sendWhatsAppMessage({
                toPhone: client.phone,
                body,
                buttons: [{ id: 'opt_out', title: 'No deseo recibir' }],
            });
            recordMessage({
                clientId: client.id,
                direction: 'outbound',
                messageType: 'interactive',
                body,
                metaMessageId: outbound.metaMessageId,
            });
            db.prepare(`UPDATE clients SET followup_count = followup_count + 1, last_interaction_at = ? WHERE id = ?`).run(nowIso(), client.id);
            db.prepare(`UPDATE scheduled_tasks SET status = 'executed', executed_at = ? WHERE id = ?`).run(nowIso(), task.id);
            if (task.funnel_step === 'ABANDONED_REMINDER_1' && client.followup_count + 1 < 2) {
                db.prepare(`INSERT INTO scheduled_tasks (client_id, funnel_step, scheduled_for, status, notes, created_at)
           VALUES (?, 'ABANDONED_REMINDER_FINAL', ?, 'pending', ?, ?)`).run(client.id, futureIso(24), 'Recordatorio final programado (+24h simulado) con botón Opt-Out.', nowIso());
            }
            executedCount++;
            details.push({
                taskId: task.id,
                clientId: client.id,
                clientName: client.name,
                clientPhone: client.phone,
                funnelStep: task.funnel_step,
                outcome: 'executed',
                messageSent: body,
                deliveredVia: outbound.deliveredVia,
            });
        }
        else if (task.funnel_step === 'POST_DELIVERY_CSAT') {
            const firstName = client.name.split(' ')[0];
            const productLabel = client.interested_product || 'tu compra reciente';
            const body = `¡Hola ${firstName}! Confirmamos la entrega de ${productLabel}. Del 1 al 5, ¿cómo calificarías tu experiencia? Puedes responder con un número (1-5) o usar los botones rápidos.`;
            const outbound = await sendWhatsAppMessage({
                toPhone: client.phone,
                body,
                buttons: [
                    { id: 'csat_5', title: '5 ★ Excelente' },
                    { id: 'csat_4', title: '4 ★ Buena' },
                    { id: 'csat_2', title: '1-3 ★ Con problema' },
                ],
            });
            recordMessage({
                clientId: client.id,
                direction: 'outbound',
                messageType: 'interactive',
                body,
                metaMessageId: outbound.metaMessageId,
            });
            db.prepare(`UPDATE scheduled_tasks SET status = 'executed', executed_at = ? WHERE id = ?`).run(nowIso(), task.id);
            executedCount++;
            details.push({
                taskId: task.id,
                clientId: client.id,
                clientName: client.name,
                clientPhone: client.phone,
                funnelStep: task.funnel_step,
                outcome: 'executed',
                messageSent: body,
                deliveredVia: outbound.deliveredVia,
            });
        }
    }
    return {
        executedCount,
        cancelledCount,
        totalProcessed: pendingTasks.length,
        details,
    };
}
/**
 * Control Manual (Sección 3.3): permite al operador forzar el cambio de estado.
 */
export function overrideClientState(clientId, updates) {
    const client = getClientById(clientId);
    if (!client)
        return null;
    const nextState = updates.funnel_state && FUNNEL_STATES.includes(updates.funnel_state)
        ? updates.funnel_state
        : client.funnel_state;
    const nextHuman = updates.requires_human_support !== undefined
        ? updates.requires_human_support
        : client.requires_human_support;
    const nextOptOut = updates.opt_out !== undefined ? updates.opt_out : client.opt_out;
    db.prepare(`UPDATE clients
     SET funnel_state = ?, requires_human_support = ?, opt_out = ?, last_interaction_at = ?
     WHERE id = ?`).run(nextState, nextHuman ? 1 : 0, nextOptOut ? 1 : 0, nowIso(), clientId);
    if (nextOptOut || nextHuman) {
        cancelPendingTasksForClient(clientId, undefined, 'Cambio manual de operador');
    }
    else if (nextState !== client.funnel_state) {
        ensurePendingTaskForState(clientId, nextState);
    }
    return getClientById(clientId);
}
export function getDashboardAnalytics() {
    const clients = listClients();
    const csatList = listCsatResponses();
    const funnelCounts = {
        NUEVO: 0,
        COTIZANDO: 0,
        ESPERANDO_PAGO: 0,
        COMPRADO: 0,
        ENCUESTADO: 0,
    };
    let humanSupportCount = 0;
    let optOutCount = 0;
    for (const c of clients) {
        funnelCounts[c.funnel_state] = (funnelCounts[c.funnel_state] || 0) + 1;
        if (c.requires_human_support)
            humanSupportCount++;
        if (c.opt_out)
            optOutCount++;
    }
    const distribution = [1, 2, 3, 4, 5].map((rating) => ({
        rating,
        count: csatList.filter((r) => r.rating === rating).length,
    }));
    const totalCsat = csatList.length;
    const averageCsat = totalCsat > 0
        ? Number((csatList.reduce((acc, r) => acc + r.rating, 0) / totalCsat).toFixed(2))
        : 0;
    const positiveCount = csatList.filter((r) => r.rating >= 4).length;
    const positiveRate = totalCsat > 0 ? Math.round((positiveCount / totalCsat) * 100) : 0;
    const frictionMap = new Map();
    for (const r of csatList) {
        if (r.perceived_friction) {
            frictionMap.set(r.perceived_friction, (frictionMap.get(r.perceived_friction) || 0) + 1);
        }
    }
    const topFrictions = Array.from(frictionMap.entries())
        .map(([friction, count]) => ({ friction, count }))
        .sort((a, b) => b.count - a.count);
    const pendingTasksCount = listScheduledTasks('pending').length;
    return {
        totalClients: clients.length,
        funnelCounts,
        humanSupportCount,
        optOutCount,
        pendingTasksCount,
        csat: {
            totalResponses: totalCsat,
            averageRating: averageCsat,
            positiveRate,
            distribution,
            topFrictions,
            recentResponses: csatList,
        },
    };
}
