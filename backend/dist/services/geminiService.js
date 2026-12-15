import { GoogleGenAI, Type } from '@google/genai';
import { FUNNEL_STATES } from '../types.js';
const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';
function getGeminiClient() {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey)
        return null;
    return new GoogleGenAI({ apiKey });
}
export function isGeminiConfigured() {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
}
export function getActiveGeminiModel() {
    return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}
/**
 * Analiza un mensaje entrante mediante Gemini API (JSON Schema estricto)
 * o mediante heurística local si GEMINI_API_KEY no está configurada.
 */
export async function analyzeInboundMessage(params) {
    const { client, inboundText, history } = params;
    const ai = getGeminiClient();
    if (!ai) {
        return heuristicFallbackAnalysis(client, inboundText);
    }
    const recentTranscript = history
        .slice(-6)
        .map((m) => `${m.direction === 'inbound' ? 'Cliente' : 'Asistente'}: ${m.body}`)
        .join('\n');
    const systemInstruction = `
Eres el motor de inferencia de estados y retención post-venta de un sistema SaaS de WhatsApp para comercio electrónico.
Tu tarea es clasificar la conversación actual en UNO de los 5 estados estrictos del embudo:
- NUEVO: Saludo inicial o consulta muy general sin producto ni intención de compra clara.
- COTIZANDO: Pregunta por precio, catálogo, características, disponibilidad o costo de envío de un producto.
- ESPERANDO_PAGO: Solicita datos de transferencia, cuenta bancaria, enlace de pago, o confirma que va a pagar pero aún no envía comprobante.
- COMPRADO: Confirma que ya pagó, recibió el producto o finalizó la compra (sin haber respondido aún encuesta CSAT).
- ENCUESTADO: Responde una encuesta de satisfacción CSAT (1 a 5 estrellas) o da retroalimentación post-entrega sobre su compra.

Reglas clave:
1. Si el cliente indica que ya no quiere recibir mensajes o recordatorios ("no me escriban", "baja", "stop"), marca opt_out = true.
2. Si el cliente da una calificación CSAT de 1, 2 o 3 (o expresa una queja fuerte / problema de entrega / defecto), extrae csat_rating (1..5), describe perceived_friction en snake_case, marca requires_human_support = true y redacta una respuesta empática escalando a un asesor humano.
3. Si da calificación CSAT 4 o 5, extrae csat_rating, marca requires_human_support = false y agradece invitando a compartir su reseña pública.
4. No retrocedas de COMPRADO o ENCUESTADO hacia COTIZANDO salvo que explícitamente diga que quiere iniciar otra compra nueva.
5. Mantén suggested_reply breve (máximo 2-3 líneas), natural para WhatsApp y en español.
`.trim();
    const prompt = `
Estado actual del cliente: ${client.funnel_state}
Producto de interés registrado: ${client.interested_product || 'Ninguno'}
Historial reciente:
${recentTranscript || '(Sin historial previo)'}

Nuevo mensaje del cliente:
"${inboundText}"
`.trim();
    try {
        const response = await ai.models.generateContent({
            model: getActiveGeminiModel(),
            contents: prompt,
            config: {
                systemInstruction,
                temperature: 0.2,
                responseMimeType: 'application/json',
                responseJsonSchema: {
                    type: Type.OBJECT,
                    properties: {
                        funnel_state: {
                            type: Type.STRING,
                            enum: [...FUNNEL_STATES],
                            description: 'Estado estricto del embudo.',
                        },
                        interested_product: {
                            type: Type.STRING,
                            nullable: true,
                            description: 'Producto mencionado o null si no aplica.',
                        },
                        csat_rating: {
                            type: Type.INTEGER,
                            nullable: true,
                            description: 'Calificación numérica 1 a 5 si el cliente responde encuesta o califica; si no, null.',
                        },
                        sentiment_score: {
                            type: Type.NUMBER,
                            description: 'Puntaje de sentimiento entre -1.0 (muy negativo) y 1.0 (muy positivo).',
                        },
                        perceived_friction: {
                            type: Type.STRING,
                            nullable: true,
                            description: 'Fricción detectada en snake_case (ej. costo_envio_elevado, demora_entrega) o null.',
                        },
                        summary: {
                            type: Type.STRING,
                            description: 'Resumen breve en español de la intención o problema del cliente.',
                        },
                        requires_human_support: {
                            type: Type.BOOLEAN,
                            description: 'true si requiere escalamiento a soporte humano (CSAT <= 3 o reclamo).',
                        },
                        opt_out: {
                            type: Type.BOOLEAN,
                            description: 'true si solicita dejar de recibir recordatorios.',
                        },
                        suggested_reply: {
                            type: Type.STRING,
                            description: 'Respuesta conversacional sugerida para enviar por WhatsApp.',
                        },
                    },
                    required: [
                        'funnel_state',
                        'sentiment_score',
                        'summary',
                        'requires_human_support',
                        'opt_out',
                        'suggested_reply',
                    ],
                },
            },
        });
        const parsed = JSON.parse(response.text || '{}');
        const validState = FUNNEL_STATES.includes(parsed.funnel_state)
            ? parsed.funnel_state
            : client.funnel_state;
        let csatRating = null;
        if (typeof parsed.csat_rating === 'number' && parsed.csat_rating >= 1 && parsed.csat_rating <= 5) {
            csatRating = Math.round(parsed.csat_rating);
        }
        return {
            funnel_state: validState,
            interested_product: parsed.interested_product || client.interested_product || null,
            csat_rating: csatRating,
            sentiment_score: typeof parsed.sentiment_score === 'number'
                ? Math.max(-1, Math.min(1, parsed.sentiment_score))
                : 0,
            perceived_friction: parsed.perceived_friction || null,
            summary: parsed.summary || 'Mensaje analizado por Gemini.',
            requires_human_support: Boolean(parsed.requires_human_support) || (csatRating !== null && csatRating <= 3),
            opt_out: Boolean(parsed.opt_out),
            suggested_reply: parsed.suggested_reply || '¡Gracias por tu mensaje! Un momento por favor mientras procesamos tu solicitud.',
            provider: 'gemini',
        };
    }
    catch (err) {
        console.warn('[GeminiService] Error llamando a Gemini API, usando respaldo heurístico:', err);
        return heuristicFallbackAnalysis(client, inboundText);
    }
}
/**
 * Respaldo determinista en español para demostraciones sin GEMINI_API_KEY o sin red.
 */
export function heuristicFallbackAnalysis(client, text) {
    const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const optOut = lower.includes('no deseo recibir') ||
        lower.includes('no me escriban') ||
        lower.includes('darme de baja') ||
        lower === 'stop' ||
        lower.includes('cancelar recordatorios');
    if (optOut) {
        return {
            funnel_state: client.funnel_state,
            interested_product: client.interested_product,
            csat_rating: null,
            sentiment_score: -0.2,
            perceived_friction: 'solicita_baja_mensajes',
            summary: 'El contacto solicitó no recibir más recordatorios automáticos (Opt-Out).',
            requires_human_support: false,
            opt_out: true,
            suggested_reply: 'Entendido. Hemos desactivado los recordatorios automáticos para tu número. ¡Estamos aquí si nos necesitas más adelante!',
            provider: 'heuristic_fallback',
        };
    }
    // Detectar calificación CSAT (1 a 5) cuando está en COMPRADO / ENCUESTADO o menciona estrellas/nota
    const ratingMatch = lower.match(/\b([1-5])\s*(?:estrellas?|\/\s*5|puntos?)?\b/);
    const isCsatContext = client.funnel_state === 'COMPRADO' ||
        client.funnel_state === 'ENCUESTADO' ||
        lower.includes('estrella') ||
        lower.includes('calific') ||
        lower.includes('llegó') ||
        lower.includes('llego') ||
        lower.includes('servicio') ||
        lower.includes('entrega');
    if (ratingMatch && isCsatContext) {
        const rating = Number(ratingMatch[1]);
        const isNegative = rating <= 3;
        const friction = detectFriction(lower);
        return {
            funnel_state: 'ENCUESTADO',
            interested_product: client.interested_product,
            csat_rating: rating,
            sentiment_score: rating >= 4 ? 0.85 : rating === 3 ? -0.1 : -0.7,
            perceived_friction: isNegative ? friction || 'insatisfaccion_postventa' : null,
            summary: isNegative
                ? `Calificación CSAT baja (${rating}/5). Se detecta fricción y se escala a soporte humano.`
                : `Calificación CSAT positiva (${rating}/5). Cliente satisfecho.`,
            requires_human_support: isNegative,
            opt_out: false,
            suggested_reply: isNegative
                ? `Lamentamos mucho los inconvenientes (${rating}/5). Hemos escalado tu caso a soporte humano para contactarte de inmediato y resolverlo.`
                : `¡Muchas gracias por tu calificación de ${rating}/5! Nos alegra que hayas tenido una excelente experiencia. ¿Te gustaría dejarnos una breve reseña?`,
            provider: 'heuristic_fallback',
        };
    }
    // Queja sin número explícito en etapa post-compra
    if ((client.funnel_state === 'COMPRADO' || client.funnel_state === 'ENCUESTADO') &&
        (lower.includes('malo') ||
            lower.includes('dañado') ||
            lower.includes('danado') ||
            lower.includes('demora') ||
            lower.includes('tarde') ||
            lower.includes('queja') ||
            lower.includes('problema'))) {
        return {
            funnel_state: 'ENCUESTADO',
            interested_product: client.interested_product,
            csat_rating: 2,
            sentiment_score: -0.75,
            perceived_friction: detectFriction(lower) || 'problema_postventa',
            summary: 'Queja post-venta detectada en lenguaje natural; escalado a soporte humano.',
            requires_human_support: true,
            opt_out: false,
            suggested_reply: 'Sentimos mucho este inconveniente. Desactivamos los mensajes automáticos y un asesor humano revisará tu caso ahora mismo.',
            provider: 'heuristic_fallback',
        };
    }
    // Detección de producto simple
    const product = extractProductMention(text) || client.interested_product;
    // ESPERANDO_PAGO
    if (lower.includes('transferencia') ||
        lower.includes('bancolombia') ||
        lower.includes('nequi') ||
        lower.includes('cuenta') ||
        lower.includes('link de pago') ||
        lower.includes('enlace de pago') ||
        lower.includes('pasarela') ||
        lower.includes('pagar') ||
        lower.includes('datos bancarios') ||
        lower.includes('lo llevo') ||
        lower.includes('quiero comprar')) {
        return {
            funnel_state: 'ESPERANDO_PAGO',
            interested_product: product,
            csat_rating: null,
            sentiment_score: 0.6,
            perceived_friction: null,
            summary: `Cliente solicita datos o enlace de pago${product ? ` para ${product}` : ''}.`,
            requires_human_support: false,
            opt_out: false,
            suggested_reply: `¡Excelente elección${product ? ` (${product})` : ''}! Puedes pagar por transferencia a Bancolombia Ahorros 001-445566-99 o mediante https://pagos.demo.local/checkout/${client.id}. Cuando realices el pago, envíanos la foto o PDF del comprobante por aquí.`,
            provider: 'heuristic_fallback',
        };
    }
    // Ya pagó por texto
    if (lower.includes('ya pague') ||
        lower.includes('ya transferi') ||
        lower.includes('hice el pago') ||
        lower.includes('pago realizado')) {
        return {
            funnel_state: 'COMPRADO',
            interested_product: product,
            csat_rating: null,
            sentiment_score: 0.85,
            perceived_friction: null,
            summary: 'El cliente reporta haber realizado el pago.',
            requires_human_support: false,
            opt_out: false,
            suggested_reply: '¡Genial! Hemos registrado tu confirmación de pago. En cuanto validemos la entrega te enviaremos una breve encuesta de satisfacción.',
            provider: 'heuristic_fallback',
        };
    }
    // COTIZANDO
    if (lower.includes('precio') ||
        lower.includes('cuanto cuesta') ||
        lower.includes('cuesta') ||
        lower.includes('valor') ||
        lower.includes('cotiz') ||
        lower.includes('catalogo') ||
        lower.includes('envio') ||
        lower.includes('silla') ||
        lower.includes('escritorio') ||
        lower.includes('monitor') ||
        lower.includes('teclado') ||
        lower.includes('kit')) {
        const friction = lower.includes('caro') || lower.includes('envio') ? detectFriction(lower) : null;
        return {
            funnel_state: client.funnel_state === 'COMPRADO' || client.funnel_state === 'ENCUESTADO' ? client.funnel_state : 'COTIZANDO',
            interested_product: product,
            csat_rating: null,
            sentiment_score: friction ? -0.15 : 0.35,
            perceived_friction: friction,
            summary: `Consulta comercial/precio${product ? ` sobre ${product}` : ''}.`,
            requires_human_support: false,
            opt_out: false,
            suggested_reply: `Con gusto te cotizo${product ? ` ${product}` : ' nuestros productos'}. Contamos con despacho en 24-48h y pago por transferencia o pasarela. ¿Deseas que te enviemos los datos de pago para separarlo?`,
            provider: 'heuristic_fallback',
        };
    }
    // Por defecto mantiene NUEVO o estado actual
    return {
        funnel_state: client.funnel_state === 'NUEVO' ? 'NUEVO' : client.funnel_state,
        interested_product: product,
        csat_rating: null,
        sentiment_score: 0.15,
        perceived_friction: null,
        summary: 'Interacción conversacional general registrada.',
        requires_human_support: false,
        opt_out: false,
        suggested_reply: '¡Hola! Gracias por escribirnos. Cuéntanos qué producto de nuestro catálogo te interesa (Silla Ergonómica, Escritorio Elevable, Monitor QHD o Teclado Mecánico) para enviarte precio y disponibilidad.',
        provider: 'heuristic_fallback',
    };
}
function detectFriction(lower) {
    if (lower.includes('envio') && (lower.includes('caro') || lower.includes('alto') || lower.includes('elevado'))) {
        return 'costo_envio_elevado';
    }
    if (lower.includes('demor') || lower.includes('tard') || lower.includes('retras')) {
        return 'retraso_entrega';
    }
    if (lower.includes('golpe') || lower.includes('roto') || lower.includes('danad') || lower.includes('mal estado')) {
        return 'empaque_o_producto_danado';
    }
    if (lower.includes('caro') || lower.includes('costoso') || lower.includes('precio')) {
        return 'precio_percibido_alto';
    }
    return null;
}
function extractProductMention(text) {
    const catalog = [
        { key: 'silla', name: 'Silla Ergonómica Mesh Pro' },
        { key: 'escritorio', name: 'Escritorio Elevable Dual Motor' },
        { key: 'monitor', name: 'Monitor Curvo 27" QHD' },
        { key: 'teclado', name: 'Teclado Mecánico Low-Profile' },
        { key: 'lampara', name: 'Lámpara LED Escritorio' },
        { key: 'kit', name: 'Kit Ergo Pro' },
        { key: 'soporte', name: 'Soporte Lumbar Plus' },
    ];
    const lower = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const found = catalog.find((item) => lower.includes(item.key));
    return found ? found.name : null;
}
