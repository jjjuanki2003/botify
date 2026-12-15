import { db, listWhitelist } from '../db.js';

export interface OutboundSendResult {
  deliveredVia: 'meta_cloud_api' | 'sandbox_local_simulator';
  whitelisted: boolean;
  metaMessageId: string;
  payload: Record<string, unknown>;
  warning?: string;
}

export interface QuickReplyButton {
  id: string;
  title: string;
}

export function isMetaConfigured(): boolean {
  return Boolean(process.env.META_ACCESS_TOKEN?.trim() && process.env.META_PHONE_NUMBER_ID?.trim());
}

export function isPhoneWhitelisted(phone: string): boolean {
  const clean = phone.replace(/\D/g, '');
  const row = db.prepare('SELECT id FROM sandbox_whitelist WHERE phone = ?').get(clean);
  return Boolean(row);
}

/**
 * Envía un mensaje saliente usando Meta WhatsApp Cloud API (Sandbox) cuando
 * existen credenciales y el destinatario está en la lista blanca (máx 5 números),
 * o registra la salida en el simulador Sandbox local manteniendo el payload exacto de Meta.
 */
export async function sendWhatsAppMessage(params: {
  toPhone: string;
  body: string;
  buttons?: QuickReplyButton[];
}): Promise<OutboundSendResult> {
  const cleanPhone = params.toPhone.replace(/\D/g, '');
  const whitelisted = isPhoneWhitelisted(cleanPhone);

  const payload: Record<string, unknown> =
    params.buttons && params.buttons.length > 0
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: params.body },
            action: {
              buttons: params.buttons.slice(0, 3).map((b) => ({
                type: 'reply',
                reply: {
                  id: b.id,
                  title: b.title.slice(0, 20),
                },
              })),
            },
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: cleanPhone,
          type: 'text',
          text: {
            preview_url: true,
            body: params.body,
          },
        };

  const accessToken = process.env.META_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.META_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.META_API_VERSION?.trim() || 'v22.0';

  if (accessToken && phoneNumberId) {
    if (!whitelisted) {
      return {
        deliveredVia: 'sandbox_local_simulator',
        whitelisted: false,
        metaMessageId: `sim_blocked_${Date.now()}`,
        payload,
        warning: `Número ${cleanPhone} no está en la lista blanca del Sandbox (máx. 5 números verificados por OTP). Se registró localmente sin invocar Meta Graph API.`,
      };
    }

    try {
      const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        messages?: Array<{ id: string }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        return {
          deliveredVia: 'sandbox_local_simulator',
          whitelisted,
          metaMessageId: `meta_err_${Date.now()}`,
          payload,
          warning: data.error?.message || `Meta API HTTP ${res.status}`,
        };
      }

      return {
        deliveredVia: 'meta_cloud_api',
        whitelisted,
        metaMessageId: data.messages?.[0]?.id || `wamid.live_${Date.now()}`,
        payload,
      };
    } catch (error) {
      return {
        deliveredVia: 'sandbox_local_simulator',
        whitelisted,
        metaMessageId: `meta_net_err_${Date.now()}`,
        payload,
        warning: error instanceof Error ? error.message : 'Error de red enviando a Meta Cloud API',
      };
    }
  }

  return {
    deliveredVia: 'sandbox_local_simulator',
    whitelisted,
    metaMessageId: `wamid.sandbox_${Date.now()}`,
    payload,
  };
}

export function getWhitelistSummary() {
  const entries = listWhitelist();
  return {
    maxAllowed: 5,
    count: entries.length,
    entries,
  };
}
