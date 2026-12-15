import {
  Client,
  DashboardAnalytics,
  FunnelState,
  MessageRecord,
  SandboxConfig,
  ScheduledTask,
  TriggerFollowupsResult,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  getClients: () => request<{ clients: Client[] }>('/api/clients'),

  createClient: (payload: {
    phone: string;
    name: string;
    funnel_state?: FunnelState;
    interested_product?: string;
  }) => request<{ client: Client }>('/api/clients', { method: 'POST', body: JSON.stringify(payload) }),

  getClientMessages: (id: number) =>
    request<{ client: Client; messages: MessageRecord[] }>(`/api/clients/${id}/messages`),

  updateClientState: (
    id: number,
    payload: {
      funnel_state?: FunnelState;
      requires_human_support?: boolean;
      opt_out?: boolean;
    }
  ) =>
    request<{ client: Client }>(`/api/clients/${id}/state`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  sendOperatorMessage: (id: number, body: string) =>
    request<{ ok: boolean }>(`/api/clients/${id}/operator-message`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  getTasks: (status?: string) =>
    request<{ tasks: ScheduledTask[] }>(status ? `/api/tasks?status=${status}` : '/api/tasks'),

  triggerFollowups: () =>
    request<TriggerFollowupsResult>('/api/admin/trigger-followups', { method: 'POST' }),

  getAnalytics: () => request<DashboardAnalytics>('/api/analytics/csat'),

  getSandboxConfig: () => request<SandboxConfig>('/api/sandbox/config'),

  addWhitelistPhone: (phone: string, label: string) =>
    request<SandboxConfig['whitelist']>('/api/sandbox/whitelist', {
      method: 'POST',
      body: JSON.stringify({ phone, label }),
    }),

  removeWhitelistPhone: (id: number) =>
    request<SandboxConfig['whitelist']>(`/api/sandbox/whitelist/${id}`, {
      method: 'DELETE',
    }),

  simulateInbound: (payload: {
    phone: string;
    name?: string;
    type?: 'text' | 'image' | 'document' | 'interactive';
    text?: string;
    buttonId?: string;
    buttonTitle?: string;
    filename?: string;
  }) =>
    request<{ ok: boolean; metaPayload: unknown; summary: unknown }>('/api/simulator/inbound', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetDemo: () => request<{ ok: boolean; message: string }>('/api/demo/reset', { method: 'POST' }),
};
