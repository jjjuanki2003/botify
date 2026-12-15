export const FUNNEL_STATES = [
  'NUEVO',
  'COTIZANDO',
  'ESPERANDO_PAGO',
  'COMPRADO',
  'ENCUESTADO',
] as const;

export type FunnelState = (typeof FUNNEL_STATES)[number];

export type FunnelStep =
  | 'ABANDONED_REMINDER_1'
  | 'ABANDONED_REMINDER_FINAL'
  | 'POST_DELIVERY_CSAT';

export type TaskStatus = 'pending' | 'executed' | 'cancelled';

export interface Client {
  id: number;
  phone: string;
  name: string;
  funnel_state: FunnelState;
  interested_product: string | null;
  requires_human_support: boolean;
  opt_out: boolean;
  followup_count: number;
  last_interaction_at: string;
  created_at: string;
  latest_message?: string | null;
  latest_csat?: number | null;
  pending_tasks_count?: number;
}

export interface AIAnalysisResult {
  funnel_state: FunnelState;
  interested_product: string | null;
  csat_rating: number | null;
  sentiment_score: number;
  perceived_friction: string | null;
  summary: string;
  requires_human_support: boolean;
  opt_out: boolean;
  suggested_reply: string;
  provider: 'gemini' | 'heuristic_fallback' | 'media_heuristic' | 'interactive_button';
}

export interface MessageRecord {
  id: number;
  client_id: number;
  direction: 'inbound' | 'outbound';
  message_type: 'text' | 'image' | 'document' | 'interactive' | 'template';
  body: string;
  media_mime_type: string | null;
  media_filename: string | null;
  ai_analysis: AIAnalysisResult | null;
  meta_message_id: string | null;
  created_at: string;
}

export interface ScheduledTask {
  id: number;
  client_id: number;
  client_name?: string;
  client_phone?: string;
  client_state?: FunnelState;
  funnel_step: FunnelStep;
  scheduled_for: string;
  status: TaskStatus;
  notes: string | null;
  created_at: string;
  executed_at: string | null;
}

export interface CsatResponse {
  id: number;
  client_id: number;
  client_name?: string;
  client_phone?: string;
  rating: number;
  sentiment_score: number | null;
  perceived_friction: string | null;
  summary: string | null;
  raw_feedback: string | null;
  created_at: string;
}

export interface SandboxWhitelistEntry {
  id: number;
  phone: string;
  label: string;
  verified_otp: boolean;
  created_at: string;
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          profile?: { name?: string };
          wa_id?: string;
        }>;
        messages?: Array<{
          from: string;
          id?: string;
          timestamp?: string;
          type: 'text' | 'image' | 'document' | 'interactive' | 'button' | string;
          text?: { body: string };
          image?: { id?: string; mime_type?: string; caption?: string };
          document?: { id?: string; mime_type?: string; filename?: string; caption?: string };
          interactive?: {
            type?: string;
            button_reply?: { id: string; title: string };
            list_reply?: { id: string; title: string };
          };
          button?: { payload?: string; text?: string };
        }>;
        statuses?: Array<{
          id: string;
          status: string;
          timestamp?: string;
          recipient_id?: string;
        }>;
      };
    }>;
  }>;
}
