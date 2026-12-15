import React from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, MessageCircle, Star } from 'lucide-react';
import { DashboardAnalytics } from '../types';

interface CsatAnalyticsProps {
  analytics: DashboardAnalytics | null;
}

export const CsatAnalytics: React.FC<CsatAnalyticsProps> = ({ analytics }) => {
  if (!analytics) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
        Cargando métricas de satisfacción...
      </div>
    );
  }

  const { csat } = analytics;
  const maxBucket = Math.max(1, ...csat.distribution.map((d) => d.count));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">
          Vista 2 · Panel Analítico de Satisfacción (CSAT 1–5 Estrellas)
        </h2>
        <p className="text-xs text-slate-400">
          Extracción estructurada en JSON vía Gemini API: calificación numérica, sentimiento y fricciones detectadas (Sección 3.4).
        </p>
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Promedio CSAT</span>
            <Star className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-white">{csat.averageRating.toFixed(2)}</span>
            <span className="text-xs text-slate-400">/ 5.00</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Sobre {csat.totalResponses} encuestas completadas
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Calificación Positiva (4–5★)</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-emerald-400">{csat.positiveRate}%</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Clientes promotores invitados a reseña pública
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Escalados a Soporte Humano</span>
            <AlertTriangle className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-rose-400">{analytics.humanSupportCount}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            CSAT 1–3★ con automatizaciones pausadas
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Bajas Anti-Spam (Opt-Out)</span>
            <MessageCircle className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-200">{analytics.optOutCount}</span>
            <span className="text-xs text-slate-400">de {analytics.totalClients}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Contactos excluidos de recordatorios
          </p>
        </div>
      </div>

      {/* Distribución 1-5 estrellas + Fricciones */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-2">
          <div className="mb-4 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Distribución de Calificaciones (1 a 5 Estrellas)</h3>
          </div>

          <div className="space-y-3">
            {[5, 4, 3, 2, 1].map((rating) => {
              const bucket = csat.distribution.find((d) => d.rating === rating) || { rating, count: 0 };
              const pct = csat.totalResponses > 0 ? Math.round((bucket.count / csat.totalResponses) * 100) : 0;
              const widthPct = Math.round((bucket.count / maxBucket) * 100);
              const barColor =
                rating >= 4 ? 'bg-emerald-500' : rating === 3 ? 'bg-amber-500' : 'bg-rose-500';

              return (
                <div key={rating} className="flex items-center gap-3">
                  <div className="flex w-20 shrink-0 items-center gap-1 text-xs font-medium text-slate-200">
                    <span>{rating}</span>
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    <span className="text-slate-500">({pct}%)</span>
                  </div>
                  <div className="h-5 flex-1 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${barColor} transition-all duration-300`}
                      style={{ width: `${bucket.count > 0 ? Math.max(widthPct, 6) : 0}%` }}
                    />
                  </div>
                  <div className="w-8 text-right text-xs font-semibold text-slate-200">
                    {bucket.count}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Fricciones Detectadas (IA)</h3>
          {csat.topFrictions.length === 0 ? (
            <p className="text-xs text-slate-500">Sin fricciones reportadas aún.</p>
          ) : (
            <ul className="space-y-2.5">
              {csat.topFrictions.map((item) => (
                <li
                  key={item.friction}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                >
                  <code className="text-rose-300">{item.friction}</code>
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-300">
                    {item.count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Tabla de respuestas recientes */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 px-5 py-3">
          <h3 className="text-sm font-semibold text-white">Detalle de Respuestas CSAT</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Calificación</th>
                <th className="px-4 py-3">Sentimiento</th>
                <th className="px-4 py-3">Fricción</th>
                <th className="px-4 py-3">Resumen / Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {csat.recentResponses.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-200">
                    <div>{r.client_name || `Cliente #${r.client_id}`}</div>
                    <div className="text-[11px] text-slate-500">+{r.client_phone}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                        r.rating >= 4
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : r.rating === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      <Star className="h-3 w-3 fill-current" />
                      {r.rating}/5
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {r.sentiment_score !== null ? r.sentiment_score.toFixed(2) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {r.perceived_friction ? (
                      <code className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[11px] text-rose-300">
                        {r.perceived_friction}
                      </code>
                    ) : (
                      <span className="text-slate-500">Ninguna</span>
                    )}
                  </td>
                  <td className="max-w-md px-4 py-3 text-slate-300">
                    <div className="font-medium text-slate-200">{r.summary}</div>
                    {r.raw_feedback && (
                      <div className="mt-0.5 text-[11px] italic text-slate-400">
                        “{r.raw_feedback}”
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
