import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import { SandboxConfig, ScheduledTask, TriggerFollowupsResult } from '../types';

interface DispatcherSandboxProps {
  tasks: ScheduledTask[];
  sandboxConfig: SandboxConfig | null;
  lastTriggerResult: TriggerFollowupsResult | null;
  isTriggering: boolean;
  onTriggerFollowups: () => Promise<void>;
  onAddWhitelist: (phone: string, label: string) => Promise<void>;
  onRemoveWhitelist: (id: number) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export const DispatcherSandbox: React.FC<DispatcherSandboxProps> = ({
  tasks,
  sandboxConfig,
  lastTriggerResult,
  isTriggering,
  onTriggerFollowups,
  onAddWhitelist,
  onRemoveWhitelist,
  onResetDemo,
}) => {
  const [phoneInput, setPhoneInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [wlError, setWlError] = useState<string | null>(null);

  const pendingCount = tasks.filter((t) => t.status === 'pending').length;

  const handleAddPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setWlError(null);
    try {
      await onAddWhitelist(phoneInput, labelInput);
      setPhoneInput('');
      setLabelInput('');
    } catch (err) {
      setWlError(err instanceof Error ? err.message : 'Error agregando número');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Botón Force Dispatcher (Sección 3.2 y 3.4) */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/60 via-slate-900 to-slate-900 p-5 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-semibold text-white">
              Vista 3 · Simulador de Tiempo (Force Dispatcher)
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Invoca <code className="rounded bg-slate-800 px-1.5 py-0.5 text-emerald-300">POST /api/admin/trigger-followups</code>, selecciona todas las tareas en estado <code className="text-amber-300">pending</code> e ignora <code className="text-slate-400">scheduled_for</code> para demostración inmediata en vivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onResetDemo}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
          >
            <RefreshCw className="h-4 w-4" />
            Reiniciar Escenarios Demo
          </button>

          <button
            onClick={onTriggerFollowups}
            disabled={isTriggering}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" />
            {isTriggering
              ? 'Ejecutando...'
              : `Ejecutar Seguimientos Pendientes (${pendingCount})`}
          </button>
        </div>
      </div>

      {/* Resultado de última ejecución forzada */}
      {lastTriggerResult && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Resultado del Force Dispatcher: {lastTriggerResult.executedCount} ejecutadas,{' '}
              {lastTriggerResult.cancelledCount} omitidas/canceladas
            </h3>
            <span className="text-xs text-slate-400">
              Total procesadas: {lastTriggerResult.totalProcessed}
            </span>
          </div>
          {lastTriggerResult.details.length > 0 && (
            <div className="mt-3 space-y-2">
              {lastTriggerResult.details.map((d) => (
                <div
                  key={d.taskId}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">
                      {d.clientName} (+{d.clientPhone}) ·{' '}
                      <code className="text-sky-300">{d.funnelStep}</code>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        d.outcome === 'executed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {d.outcome === 'executed' ? `Enviado (${d.deliveredVia})` : 'Cancelado'}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-400">
                    {d.messageSent || d.reason}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tabla scheduled_tasks + Whitelist Meta Sandbox */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Tabla scheduled_tasks */}
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">
                Cola de Tareas Programadas (<code>scheduled_tasks</code>)
              </h3>
            </div>
            <span className="text-xs text-slate-400">{tasks.length} registros</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">funnel_step</th>
                  <th className="px-4 py-3">scheduled_for</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Notas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-200">{t.client_name}</div>
                      <div className="text-[11px] text-slate-500">
                        ID #{t.client_id} · {t.client_state}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <code className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300">
                        {t.funnel_step}
                      </code>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-400">
                      {new Date(t.scheduled_for).toLocaleString('es-CO')}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          t.status === 'pending'
                            ? 'bg-amber-500/20 text-amber-300'
                            : t.status === 'executed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-700 text-slate-400'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[11px] text-slate-400">
                      {t.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Lista Blanca Meta Sandbox (máx. 5 números - Sección 3.1) */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Whitelist Meta Sandbox</h3>
            </div>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs font-semibold text-emerald-300">
              {sandboxConfig?.whitelist.count || 0} / {sandboxConfig?.whitelist.maxAllowed || 5}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Restricción operativa del Sandbox gratuito de Meta (Sección 3.1): máximo 5 números reales verificados por código OTP.
          </p>

          <form onSubmit={handleAddPhone} className="mt-4 space-y-2">
            <input
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="Ej: 573001234567"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Etiqueta (ej. Evaluador)"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={(sandboxConfig?.whitelist.count || 0) >= 5}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </button>
            </div>
            {wlError && <p className="text-[11px] text-rose-400">{wlError}</p>}
          </form>

          <div className="mt-4 space-y-2">
            {sandboxConfig?.whitelist.entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-medium text-slate-200">+{entry.phone}</div>
                  <div className="text-[11px] text-slate-500">{entry.label} · OTP OK</div>
                </div>
                <button
                  onClick={() => onRemoveWhitelist(entry.id)}
                  title="Eliminar de whitelist"
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
            <div>
              <strong className="text-slate-300">Webhook Meta:</strong>{' '}
              <code>GET/POST /webhook</code>
            </div>
            <div className="mt-1">
              <strong className="text-slate-300">Modo Meta API:</strong>{' '}
              {sandboxConfig?.metaSandboxConfigured
                ? 'Conectado a Graph API'
                : 'Simulador Sandbox Local'}
            </div>
            <div className="mt-1">
              <strong className="text-slate-300">Motor Gemini:</strong>{' '}
              {sandboxConfig?.geminiConfigured
                ? `Activo (${sandboxConfig.geminiModel})`
                : 'Respaldo Heurístico (sin GEMINI_API_KEY)'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
