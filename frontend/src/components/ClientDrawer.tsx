import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bot,
  FileText,
  Image as ImageIcon,
  Send,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import { Client, FUNNEL_STATES, FunnelState, MessageRecord } from '../types';

interface ClientDrawerProps {
  client: Client | null;
  onClose: () => void;
  onRefreshAll: () => Promise<void>;
}

export const ClientDrawer: React.FC<ClientDrawerProps> = ({
  client,
  onClose,
  onRefreshAll,
}) => {
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [liveClient, setLiveClient] = useState<Client | null>(client);
  const [inboundText, setInboundText] = useState('');
  const [operatorText, setOperatorText] = useState('');
  const [loading, setLoading] = useState(false);

  const loadThread = async (clientId: number) => {
    const data = await api.getClientMessages(clientId);
    setLiveClient(data.client);
    setMessages(data.messages);
  };

  useEffect(() => {
    if (client) {
      setLiveClient(client);
      loadThread(client.id).catch(console.error);
    }
  }, [client]);

  if (!client || !liveClient) return null;

  const handleSimulateText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inboundText.trim() || loading) return;
    setLoading(true);
    try {
      await api.simulateInbound({
        phone: liveClient.phone,
        name: liveClient.name,
        type: 'text',
        text: inboundText.trim(),
      });
      setInboundText('');
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  const handleSimulateAttachment = async (kind: 'image' | 'document') => {
    if (loading) return;
    setLoading(true);
    try {
      await api.simulateInbound({
        phone: liveClient.phone,
        name: liveClient.name,
        type: kind,
        filename: kind === 'document' ? 'comprobante_pago_nequi.pdf' : 'captura_transferencia.jpg',
        text: 'Adjunto comprobante de transferencia.',
      });
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  const handleSimulateButton = async (buttonId: string, buttonTitle: string) => {
    if (loading) return;
    setLoading(true);
    try {
      await api.simulateInbound({
        phone: liveClient.phone,
        name: liveClient.name,
        type: 'interactive',
        buttonId,
        buttonTitle,
      });
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  const handleOperatorSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!operatorText.trim() || loading) return;
    setLoading(true);
    try {
      await api.sendOperatorMessage(liveClient.id, operatorText.trim());
      setOperatorText('');
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  const handleToggleFlag = async (field: 'requires_human_support' | 'opt_out') => {
    setLoading(true);
    try {
      await api.updateClientState(liveClient.id, {
        [field]: !liveClient[field],
      });
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  const handleStateChange = async (newState: FunnelState) => {
    setLoading(true);
    try {
      await api.updateClientState(liveClient.id, { funnel_state: newState });
      await loadThread(liveClient.id);
      await onRefreshAll();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-950 shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between border-b border-slate-800 bg-slate-900/90 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">{liveClient.name}</h3>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                +{liveClient.phone}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Producto: {liveClient.interested_product || 'Sin especificar'} · Impactos automáticos:{' '}
              {liveClient.followup_count}/2
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controles manuales de operador (Sección 3.3) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/40 px-5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Estado:</span>
            <select
              value={liveClient.funnel_state}
              disabled={loading}
              onChange={(e) => handleStateChange(e.target.value as FunnelState)}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-emerald-300 focus:outline-none"
            >
              {FUNNEL_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => handleToggleFlag('requires_human_support')}
            disabled={loading}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium transition ${
              liveClient.requires_human_support
                ? 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {liveClient.requires_human_support ? 'Soporte Humano ACTIVO' : 'Escalar a Humano'}
          </button>

          <button
            onClick={() => handleToggleFlag('opt_out')}
            disabled={loading}
            className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-medium transition ${
              liveClient.opt_out
                ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            {liveClient.opt_out ? 'Opt-Out ACTIVO' : 'Marcar Opt-Out'}
          </button>
        </div>

        {/* Hilo conversacional + análisis JSON */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-slate-950 p-5">
          {messages.map((m) => {
            const isInbound = m.direction === 'inbound';
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isInbound ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    isInbound
                      ? 'rounded-tl-sm border border-slate-800 bg-slate-900 text-slate-100'
                      : 'rounded-tr-sm bg-emerald-600/25 border border-emerald-500/30 text-emerald-50'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-70">
                    {isInbound ? (
                      <>
                        <span>Cliente ({m.message_type})</span>
                      </>
                    ) : (
                      <>
                        <Bot className="h-3 w-3" />
                        <span>Bot / Operador</span>
                      </>
                    )}
                    <span>·</span>
                    <span>{new Date(m.created_at).toLocaleTimeString('es-CO')}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </div>

                {m.ai_analysis && (
                  <div className="mt-1.5 max-w-[85%] rounded-lg border border-violet-500/30 bg-violet-950/20 px-3 py-2 text-[11px] text-slate-300">
                    <div className="flex items-center gap-1.5 font-semibold text-violet-300">
                      <Sparkles className="h-3 w-3" />
                      <span>
                        Clasificación ({m.ai_analysis.provider}) →{' '}
                        <code>{m.ai_analysis.funnel_state}</code>
                      </span>
                      {m.ai_analysis.csat_rating && (
                        <span className="ml-1 rounded bg-amber-500/20 px-1.5 text-amber-300">
                          CSAT: {m.ai_analysis.csat_rating}/5
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-slate-400">{m.ai_analysis.summary}</p>
                    <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-400">
                      <span>Sentimiento: {m.ai_analysis.sentiment_score.toFixed(2)}</span>
                      {m.ai_analysis.perceived_friction && (
                        <span className="text-rose-300">
                          Fricción: <code>{m.ai_analysis.perceived_friction}</code>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Simulador rápido de eventos del cliente + respuesta de operador */}
        <div className="space-y-3 border-t border-slate-800 bg-slate-900/90 p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-400">
              Simular evento cliente:
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSimulateAttachment('image')}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-sky-300 hover:bg-slate-700"
            >
              <ImageIcon className="h-3 w-3" />
              Enviar Foto Comprobante
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSimulateAttachment('document')}
              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-sky-300 hover:bg-slate-700"
            >
              <FileText className="h-3 w-3" />
              Enviar PDF Pago
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSimulateButton('csat_5', '5 ★ Excelente servicio')}
              className="rounded bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/30"
            >
              Botón CSAT 5★
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSimulateButton('csat_2', '2 ★ Demoró mucho el envío')}
              className="rounded bg-rose-500/20 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/30"
            >
              Botón CSAT 2★
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleSimulateButton('opt_out', 'No deseo recibir recordatorios')}
              className="rounded bg-slate-800 px-2 py-1 text-[11px] text-amber-300 hover:bg-slate-700"
            >
              Botón Opt-Out
            </button>
          </div>

          <form onSubmit={handleSimulateText} className="flex gap-2">
            <input
              type="text"
              value={inboundText}
              onChange={(e) => setInboundText(e.target.value)}
              placeholder="Simular mensaje entrante del cliente por WhatsApp..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !inboundText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Webhook Cliente
            </button>
          </form>

          <form onSubmit={handleOperatorSend} className="flex gap-2">
            <input
              type="text"
              value={operatorText}
              onChange={(e) => setOperatorText(e.target.value)}
              placeholder="Responder manualmente como operador humano..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !operatorText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Enviar Asesor
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
