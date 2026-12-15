import React, { useState } from 'react';
import { MessageSquarePlus, Send, X } from 'lucide-react';
import { api } from '../api';

interface SimulatorModalProps {
  open: boolean;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

const PRESETS = [
  {
    label: '1. Nuevo prospecto cotizando',
    phone: '573205551122',
    name: 'Sebastián Mora',
    type: 'text' as const,
    text: 'Hola, ¿cuánto cuesta la Silla Ergonómica Mesh Pro con envío a Medellín?',
  },
  {
    label: '2. Solicita datos de pago',
    phone: '573205551122',
    name: 'Sebastián Mora',
    type: 'text' as const,
    text: 'Me interesa, pásame la cuenta de Bancolombia o el enlace de pago porfa.',
  },
  {
    label: '3. Envía comprobante (Imagen)',
    phone: '573205551122',
    name: 'Sebastián Mora',
    type: 'image' as const,
    text: 'Aquí está la transferencia hecha.',
    filename: 'comprobante_bancolombia.jpg',
  },
  {
    label: '4. Queja CSAT Baja (2★)',
    phone: '573109998877',
    name: 'Julián David Torres',
    type: 'text' as const,
    text: 'Le doy un 2 porque el teclado llegó con retraso y la caja venía abierta.',
  },
];

export const SimulatorModal: React.FC<SimulatorModalProps> = ({
  open,
  onClose,
  onCompleted,
}) => {
  const [phone, setPhone] = useState('573205551122');
  const [name, setName] = useState('Sebastián Mora');
  const [type, setType] = useState<'text' | 'image' | 'document'>('text');
  const [text, setText] = useState('Hola, ¿cuánto cuesta la Silla Ergonómica Mesh Pro?');
  const [sending, setSending] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setResultMsg(null);
    try {
      await api.simulateInbound({
        phone,
        name,
        type,
        text,
        filename: type === 'document' ? 'comprobante_pago.pdf' : 'comprobante_pago.jpg',
      });
      await onCompleted();
      setResultMsg('Evento enviado a POST /webhook y procesado correctamente.');
    } catch (err) {
      setResultMsg(err instanceof Error ? err.message : 'Error enviando simulación');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-950 p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-5 w-5 text-emerald-400" />
            <h3 className="text-base font-bold text-white">
              Simulador de Webhook WhatsApp (Meta Sandbox)
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Escenarios rápidos de prueba
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setPhone(p.phone);
                  setName(p.name);
                  setType(p.type);
                  setText(p.text);
                  setResultMsg(null);
                }}
                className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-2 text-left text-xs text-slate-200 hover:border-emerald-500/50 hover:bg-slate-800"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Teléfono WhatsApp</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Nombre contacto</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Tipo de mensaje entrante</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'text' | 'image' | 'document')}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            >
              <option value="text">Texto (Clasificación LLM Gemini)</option>
              <option value="image">Imagen adjunta (Heurística comprobante pago)</option>
              <option value="document">Documento PDF (Heurística comprobante pago)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">Contenido / Caption</label>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {resultMsg && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
              {resultMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cerrar
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Procesando...' : 'Disparar Webhook'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
