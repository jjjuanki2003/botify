export const FUNNEL_STATES = [
  'NUEVO',
  'COTIZANDO',
  'ESPERANDO_PAGO',
  'COMPRADO',
  'ENCUESTADO',
] as const;

export type FunnelState = (typeof FUNNEL_STATES)[number];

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
  funnel_step: 'ABANDONED_REMINDER_1' | 'ABANDONED_REMINDER_FINAL' | 'POST_DELIVERY_CSAT';
  scheduled_for: string;
  status: 'pending' | 'executed' | 'cancelled';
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

export interface DashboardAnalytics {
  totalClients: number;
  funnelCounts: Record<FunnelState, number>;
  humanSupportCount: number;
  optOutCount: number;
  pendingTasksCount: number;
  csat: {
    totalResponses: number;
    averageRating: number;
    positiveRate: number;
    distribution: Array<{ rating: number; count: number }>;
    topFrictions: Array<{ friction: string; count: number }>;
    recentResponses: CsatResponse[];
  };
}

export interface SandboxConfig {
  metaSandboxConfigured: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  verifyTokenConfigured: boolean;
  whitelist: {
    maxAllowed: number;
    count: number;
    entries: Array<{
      id: number;
      phone: string;
      label: string;
      verified_otp: boolean;
      created_at: string;
    }>;
  };
}

export interface TriggerFollowupsResult {
  executedCount: number;
  cancelledCount: number;
  totalProcessed: number;
  details: Array<{
    taskId: number;
    clientId: number;
    clientName: string;
    clientPhone: string;
    funnelStep: string;
    outcome: 'executed' | 'cancelled';
    messageSent?: string;
    reason?: string;
    deliveredVia?: string;
  }>;
}
