import React from 'react';
import {
  AlertTriangle,
  Ban,
  Clock,
  MessageSquare,
  Package,
  Phone,
  Star,
} from 'lucide-react';
import { Client, FUNNEL_STATES, FunnelState } from '../types';

interface KanbanBoardProps {
  clients: Client[];
  onSelectClient: (client: Client) => void;
  onManualStateChange: (clientId: number, newState: FunnelState) => Promise<void>;
}

const COLUMN_META: Record<
  FunnelState,
  { title: string; subtitle: string; badgeClass: string; borderClass: string }
> = {
  NUEVO: {
    title: 'NUEVO',
    subtitle: 'Primer contacto',
    badgeClass: 'bg-slate-700 text-slate-200',
    borderClass: 'border-t-slate-400',
  },
  COTIZANDO: {
    title: 'COTIZANDO',
    subtitle: 'Consulta catálogo / precio',
    badgeClass: 'bg-sky-500/20 text-sky-300',
    borderClass: 'border-t-sky-400',
  },
  ESPERANDO_PAGO: {
    title: 'ESPERANDO PAGO',
    subtitle: 'Sin comprobante aún',
    badgeClass: 'bg-amber-500/20 text-amber-300',
    borderClass: 'border-t-amber-400',
  },
  COMPRADO: {
    title: 'COMPRADO',
    subtitle: 'Comprobante / Entrega',
    badgeClass: 'bg-emerald-500/20 text-emerald-300',
    borderClass: 'border-t-emerald-400',
  },
  ENCUESTADO: {
    title: 'ENCUESTADO',
    subtitle: 'CSAT y retención',
    badgeClass: 'bg-violet-500/20 text-violet-300',
    borderClass: 'border-t-violet-400',
  },
};

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  clients,
  onSelectClient,
  onManualStateChange,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Vista 1 · Tablero Kanban del Embudo Conversacional
          </h2>
          <p className="text-xs text-slate-400">
            Clasificación automática vía Gemini / Heurística de adjuntos, con selector manual directo en cada tarjeta (Sección 3.3).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        {FUNNEL_STATES.map((state) => {
          const meta = COLUMN_META[state];
          const colClients = clients.filter((c) => c.funnel_state === state);

          return (
            <div
              key={state}
              className={`flex flex-col rounded-xl border border-slate-800 border-t-4 ${meta.borderClass} bg-slate-900/70`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tracking-wider text-slate-100">
                      {meta.title}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      {colClients.length}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{meta.subtitle}</p>
                </div>
              </div>

              <div className="flex-1 space-y-3 p-3">
                {colClients.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
                    Sin clientes en esta fase
                  </div>
                ) : (
                  colClients.map((client) => (
                    <div
                      key={client.id}
                      onClick={() => onSelectClient(client)}
                      className="group cursor-pointer rounded-lg border border-slate-800 bg-slate-950/80 p-3 transition hover:border-emerald-500/50 hover:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-slate-100 group-hover:text-emerald-300">
                            {client.name}
                          </h3>
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                            <Phone className="h-3 w-3 shrink-0" />
                            <span className="truncate">+{client.phone}</span>
                          </div>
                        </div>
                        {client.latest_csat !== null && client.latest_csat !== undefined && (
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                              client.latest_csat >= 4
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            <Star className="h-3 w-3 fill-current" />
                            {client.latest_csat}
                          </span>
                        )}
                      </div>

                      {client.interested_product && (
                        <div className="mt-2 flex items-center gap-1.5 rounded bg-slate-900 px-2 py-1 text-[11px] text-slate-300">
                          <Package className="h-3 w-3 shrink-0 text-sky-400" />
                          <span className="truncate">{client.interested_product}</span>
                        </div>
                      )}

                      {client.latest_message && (
                        <p className="mt-2 line-clamp-2 text-xs text-slate-400">
                          <MessageSquare className="mr-1 inline h-3 w-3 text-slate-500" />
                          {client.latest_message}
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {client.requires_human_support && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                            <AlertTriangle className="h-3 w-3" />
                            Soporte humano
                          </span>
                        )}
                        {client.opt_out && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                            <Ban className="h-3 w-3" />
                            Opt-Out
                          </span>
                        )}
                        {(client.pending_tasks_count || 0) > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            <Clock className="h-3 w-3" />
                            {client.pending_tasks_count} seguimiento
                          </span>
                        )}
                      </div>

                      {/* Control Manual de Estado (Sección 3.3) */}
                      <div
                        className="mt-3 border-t border-slate-800/80 pt-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          Cambio manual
                        </label>
                        <select
                          value={client.funnel_state}
                          onChange={(e) =>
                            onManualStateChange(client.id, e.target.value as FunnelState)
                          }
                          className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                        >
                          {FUNNEL_STATES.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
