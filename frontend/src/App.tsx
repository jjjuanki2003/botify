import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Kanban,
  MessageSquarePlus,
  Play,
  Sparkles,
  Zap,
} from 'lucide-react';
import { api } from './api';
import {
  Client,
  DashboardAnalytics,
  FunnelState,
  SandboxConfig,
  ScheduledTask,
  TriggerFollowupsResult,
} from './types';
import { KanbanBoard } from './components/KanbanBoard';
import { CsatAnalytics } from './components/CsatAnalytics';
import { DispatcherSandbox } from './components/DispatcherSandbox';
import { ClientDrawer } from './components/ClientDrawer';
import { SimulatorModal } from './components/SimulatorModal';

type ActiveView = 'kanban' | 'analytics' | 'dispatcher';

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('kanban');
  const [clients, setClients] = useState<Client[]>([]);
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [sandboxConfig, setSandboxConfig] = useState<SandboxConfig | null>(null);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);
  const [lastTriggerResult, setLastTriggerResult] = useState<TriggerFollowupsResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const refreshAll = useCallback(async () => {
    const [cRes, tRes, aRes, sRes] = await Promise.all([
      api.getClients(),
      api.getTasks(),
      api.getAnalytics(),
      api.getSandboxConfig(),
    ]);
    setClients(cRes.clients);
    setTasks(tRes.tasks);
    setAnalytics(aRes);
    setSandboxConfig(sRes);
  }, []);

  useEffect(() => {
    refreshAll().catch(console.error);
  }, [refreshAll]);

  const handleManualStateChange = async (clientId: number, newState: FunnelState) => {
    await api.updateClientState(clientId, { funnel_state: newState });
    await refreshAll();
    showToast(`Estado actualizado manualmente a ${newState}`);
  };

  const handleTriggerFollowups = async () => {
    setIsTriggering(true);
    try {
      const result = await api.triggerFollowups();
      setLastTriggerResult(result);
      await refreshAll();
      showToast(
        `Force Dispatcher: ${result.executedCount} seguimientos enviados (${result.cancelledCount} omitidos).`
      );
    } finally {
      setIsTriggering(false);
    }
  };

  const handleAddWhitelist = async (phone: string, label: string) => {
    await api.addWhitelistPhone(phone, label);
    await refreshAll();
    showToast('Número agregado a la lista blanca del Sandbox.');
  };

  const handleRemoveWhitelist = async (id: number) => {
    await api.removeWhitelistPhone(id);
    await refreshAll();
  };

  const handleResetDemo = async () => {
    await api.resetDemo();
    setLastTriggerResult(null);
    setSelectedClient(null);
    await refreshAll();
    showToast('Escenarios iniciales restaurados.');
  };

  const pendingCount = tasks.filter((t) => t.status === 'pending').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Barra superior */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  RetainWA · MVP Académico
                </h1>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                  Meta Sandbox
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Seguimiento Automatizado & Retención Post-Venta en WhatsApp
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Indicador Gemini */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                sandboxConfig?.geminiConfigured
                  ? 'border-violet-500/30 bg-violet-500/10 text-violet-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {sandboxConfig?.geminiConfigured
                ? `Gemini (${sandboxConfig.geminiModel})`
                : 'IA: Modo Demo Local'}
            </span>

            {/* Botón rápido Force Dispatcher siempre accesible */}
            <button
              onClick={handleTriggerFollowups}
              disabled={isTriggering}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Force Dispatcher ({pendingCount})
            </button>

            <button
              onClick={() => setSimulatorOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/25"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Simular WhatsApp
            </button>
          </div>
        </div>

        {/* Pestañas de las 3 Vistas */}
        <div className="mx-auto flex max-w-7xl gap-1 px-4 sm:px-6">
          <button
            onClick={() => setActiveView('kanban')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeView === 'kanban'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Kanban className="h-4 w-4" />
            1. Tablero Kanban ({clients.length})
          </button>

          <button
            onClick={() => setActiveView('analytics')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeView === 'analytics'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            2. Analítica CSAT ({analytics?.csat.averageRating.toFixed(1) || '0.0'}★)
          </button>

          <button
            onClick={() => setActiveView('dispatcher')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeView === 'dispatcher'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="h-4 w-4" />
            3. Force Dispatcher & Sandbox
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                {pendingCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-500/40 bg-slate-900 px-4 py-3 text-xs font-medium text-emerald-300 shadow-xl">
          {toast}
        </div>
      )}

      {/* Contenido principal */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeView === 'kanban' && (
          <KanbanBoard
            clients={clients}
            onSelectClient={(c) => setSelectedClient(c)}
            onManualStateChange={handleManualStateChange}
          />
        )}

        {activeView === 'analytics' && <CsatAnalytics analytics={analytics} />}

        {activeView === 'dispatcher' && (
          <DispatcherSandbox
            tasks={tasks}
            sandboxConfig={sandboxConfig}
            lastTriggerResult={lastTriggerResult}
            isTriggering={isTriggering}
            onTriggerFollowups={handleTriggerFollowups}
            onAddWhitelist={handleAddWhitelist}
            onRemoveWhitelist={handleRemoveWhitelist}
            onResetDemo={handleResetDemo}
          />
        )}
      </main>

      <ClientDrawer
        client={selectedClient}
        onClose={() => setSelectedClient(null)}
        onRefreshAll={refreshAll}
      />

      <SimulatorModal
        open={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        onCompleted={refreshAll}
      />
    </div>
  );
}

export default App;
