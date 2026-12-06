import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { AgentId } from '@agent-core/agentSpec';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  FileText,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  MessageSquare,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import AgentOfficeAtomCanvas from '../components/agent/AgentOfficeAtomCanvas';
import KantorAiChatPanel from '../components/agent/KantorAiChatPanel';
import OpenRouterSettingsPanel from '../components/agent/OpenRouterSettingsPanel';
import {
  buildAgentOfficeViewModel,
  decideInboxItem,
  loadAgentOfficeSnapshot,
  toggleOrgAgentKillSwitch,
  undoAgentOfficeAction,
  type AgentInboxItem,
  type AgentOfficeViewModel,
} from '../services/agentOfficeService';
import {
  DEFAULT_ORG_MODEL_CONFIG,
  deleteOpenRouterApiKey,
  getOpenRouterKeyStatus,
  loadChatHistory,
  loadOrgModelConfig,
  saveOpenRouterApiKey,
  saveOrgModelConfig,
  sendAgentChatMessage,
  type ChatAttachment,
  type ChatMessageItem,
  type OpenRouterStatus,
  type OrgModelConfig,
} from '../services/kantorAiService';
import { useAppStore } from '../store/appStore';
import { showToast } from '../store/uiStore';
import { showWorkerShell } from '../utils/platformUi';

function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function formatDateTime(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function stateBadge(state: 'idle' | 'working' | 'alert' | 'killed') {
  switch (state) {
    case 'working':
      return { text: 'Bekerja', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    case 'alert':
      return { text: 'Butuh Pemilik', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    case 'killed':
      return { text: 'Dimatikan', cls: 'bg-rose-100 text-rose-800 border-rose-200' };
    default:
      return { text: 'Siaga', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
  }
}

export type OfficeTab = 'chat' | 'monitor' | 'settings';

export function resolveOfficeTab(rawTab: string | null): OfficeTab {
  if (rawTab === 'monitor' || rawTab === 'office') return 'monitor';
  if (rawTab === 'settings' || rawTab === 'models') return 'settings';
  return 'chat';
}

export default function AgentOfficePage() {
  const { user, tenant, isDemoMode, platformRole, uiViewMode, setCommandModalOpen } = useAppStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeOfficeTab: OfficeTab = resolveOfficeTab(rawTab);

  const setOfficeTab = (next: OfficeTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const orgId = isDemoMode ? 'demo' : (tenant?.id || user?.tenant_id || '');
  const demoActive = isDemoMode || orgId === 'demo';
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const canControlKillSwitch = !demoActive && (user?.role === 'owner' || user?.role === 'admin');
  const canEditModelConfig = !demoActive && user?.role === 'owner';
  const canUndo = !demoActive && (user?.role === 'owner' || user?.role === 'admin' || user?.role === 'manager');

  const [vm, setVm] = useState<AgentOfficeViewModel>(() =>
    buildAgentOfficeViewModel({
      orgId,
      killSwitch: false,
      defaultAutonomy: 'L1',
      policies: [],
      tasks: [],
      inbox: [],
      actions: [],
      reports: [],
      weeklyBriefs: [],
      reversibleActions: [],
      usageLogs: [],
    }),
  );
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>('manager');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [killBusy, setKillBusy] = useState(false);
  const [killLatencyMs, setKillLatencyMs] = useState<number | null>(null);
  const [busyInboxId, setBusyInboxId] = useState<string | null>(null);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [busyUndoId, setBusyUndoId] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [sendingChat, setSendingChat] = useState(false);
  const [openRouterStatus, setOpenRouterStatus] = useState<OpenRouterStatus>({
    configured: false,
    hint: null,
  });
  const [modelConfig, setModelConfig] = useState<OrgModelConfig>({ ...DEFAULT_ORG_MODEL_CONFIG });
  const [savingKey, setSavingKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const refreshSnapshot = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [next, history, orStatus, cfg] = await Promise.all([
        loadAgentOfficeSnapshot(orgId),
        loadChatHistory(orgId, 50),
        demoActive ? Promise.resolve({ configured: false, hint: null } as OpenRouterStatus) : getOpenRouterKeyStatus(),
        loadOrgModelConfig(orgId),
      ]);
      setVm(next);
      setChatMessages(history);
      setOpenRouterStatus(orStatus);
      setModelConfig(cfg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat status Kantor AI.');
    } finally {
      setLoading(false);
    }
  }, [demoActive, orgId]);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  const selectedAgent = useMemo(
    () => vm.agents.find((a) => a.id === selectedAgentId) ?? vm.agents[0],
    [selectedAgentId, vm.agents],
  );

  async function handleKillSwitchToggle() {
    if (!canControlKillSwitch || !orgId) {
      showToast('Hanya owner/admin organisasi nyata yang bisa mengubah kill switch.', 'info');
      return;
    }
    setKillBusy(true);
    try {
      const nextValue = !vm.killSwitch;
      const res = await toggleOrgAgentKillSwitch(orgId, nextValue);
      setKillLatencyMs(res.latencyMs);
      if (!res.ok) {
        showToast(res.error || 'Gagal mengubah saklar darurat.', 'error');
        return;
      }
      showToast(
        nextValue
          ? `Semua agen dihentikan (${res.latencyMs} ms).`
          : `Semua agen diaktifkan kembali (${res.latencyMs} ms).`,
        nextValue ? 'info' : 'success',
      );
      await refreshSnapshot();
    } finally {
      setKillBusy(false);
    }
  }

  async function handleInboxDecision(item: AgentInboxItem, decision: 'approved' | 'rejected') {
    if (demoActive || !user?.id || !orgId) {
      showToast('Persetujuan antrean agen hanya aktif pada organisasi produksi.', 'info');
      return;
    }
    setBusyInboxId(item.id);
    try {
      const res = await decideInboxItem({
        orgId,
        userId: user.id,
        item,
        decision,
        correctionNote: decision === 'rejected' ? correctionText : undefined,
      });
      if (!res.ok) {
        showToast(res.error || 'Gagal memproses keputusan.', 'error');
        return;
      }
      setRejectDraftId(null);
      setCorrectionText('');
      showToast(
        decision === 'approved' ? 'Keputusan disetujui.' : 'Keputusan ditolak & aturan dicatat.',
        'success',
      );
      await refreshSnapshot();
    } finally {
      setBusyInboxId(null);
    }
  }

  async function handleUndo(actionId: string) {
    if (!canUndo || !user?.id || !user?.role) {
      showToast('Hanya owner/manager yang dapat membatalkan mutasi.', 'info');
      return;
    }
    setBusyUndoId(actionId);
    try {
      await undoAgentOfficeAction(actionId, user.id, user.role);
      showToast('Mutasi berhasil dibatalkan (undo).', 'success');
      await refreshSnapshot();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan undo.', 'error');
    } finally {
      setBusyUndoId(null);
    }
  }

  function openManagerChat() {
    setOfficeTab('chat');
  }

  async function handleSendChat(payload: {
    text: string;
    mode: 'dry_run' | 'execute';
    attachments: ChatAttachment[];
  }) {
    if (demoActive) {
      showToast('Chat agen aktif pada organisasi produksi.', 'info');
      return;
    }
    const optimisticId = `local-user-${Date.now()}`;
    setChatMessages((prev) => [
      ...prev,
      {
        id: optimisticId,
        runId: null,
        role: 'user',
        agentId: 'manager',
        content: payload.text,
        attachments: payload.attachments,
        toolTrace: [],
        evidenceRefs: [],
        modelUsed: null,
        degraded: false,
        promptTokens: 0,
        completionTokens: 0,
        costUsd: 0,
        latencyMs: null,
        createdAt: new Date().toISOString(),
      },
    ]);
    setSendingChat(true);
    try {
      const res = await sendAgentChatMessage({
        text: payload.text,
        mode: payload.mode,
        attachments: payload.attachments,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: `local-assistant-${Date.now()}`,
          runId: res.runId,
          role: 'assistant',
          agentId: res.agentId,
          content: res.explanation,
          attachments: [],
          toolTrace: res.toolTrace,
          evidenceRefs: res.evidenceRefs,
          modelUsed: res.modelUsed,
          degraded: res.degraded,
          promptTokens: res.telemetry.promptTokens,
          completionTokens: res.telemetry.completionTokens,
          costUsd: res.telemetry.costUsd,
          latencyMs: res.telemetry.latencyMs,
          llmStatus: res.llmStatus,
          status: res.status,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (!res.ok && res.errorCode && res.errorCode !== 'kunci_openrouter_belum_diatur') {
        showToast(res.explanation, 'error');
      } else if (payload.mode === 'execute') {
        void loadAgentOfficeSnapshot(orgId).then(setVm).catch(() => undefined);
      }
    } finally {
      setSendingChat(false);
    }
  }

  async function handleSaveOpenRouterKey(apiKey: string): Promise<boolean> {
    setSavingKey(true);
    try {
      const res = await saveOpenRouterApiKey(apiKey);
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan kunci OpenRouter.', 'error');
        return false;
      }
      setOpenRouterStatus({ configured: true, hint: res.hint });
      showToast('Kunci OpenRouter berhasil dienkripsi & disimpan di server.', 'success');
      return true;
    } finally {
      setSavingKey(false);
    }
  }

  async function handleDeleteOpenRouterKey() {
    setSavingKey(true);
    try {
      const res = await deleteOpenRouterApiKey();
      if (!res.ok) {
        showToast(res.error || 'Gagal menghapus kunci OpenRouter.', 'error');
        return;
      }
      setOpenRouterStatus({ configured: false, hint: null });
      showToast('Kunci OpenRouter dihapus dari server.', 'info');
    } finally {
      setSavingKey(false);
    }
  }

  async function handleSaveModelConfig(next: OrgModelConfig) {
    if (!user?.id || !orgId) return;
    setSavingConfig(true);
    try {
      const res = await saveOrgModelConfig(orgId, user.id, next);
      if (!res.ok) {
        showToast(res.error || 'Gagal menyimpan konfigurasi model.', 'error');
        return;
      }
      setModelConfig(res.config);
      showToast('Prioritas & fallback model OpenRouter diperbarui.', 'success');
    } finally {
      setSavingConfig(false);
    }
  }

  const selectedBadge = selectedAgent ? stateBadge(selectedAgent.state) : stateBadge('idle');

  return (
    <div className="min-h-screen bg-[#F4F7F5] text-[#0F172A] pb-24 md:pb-12 overflow-x-hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Header & 1-Tap Kill Switch */}
        <header className="rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                Kantor AI
              </h1>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  vm.killSwitch
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                {vm.killSwitch ? 'DINONAKTIFKAN' : `AKTIF · Otonomi ${vm.defaultAutonomy}`}
              </span>
              {killLatencyMs !== null && (
                <span className="text-[11px] font-mono text-[#5B6B7A]">
                  Respon saklar: {killLatencyMs} ms
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#5B6B7A]">
              Pemantauan real-time General Manager &amp; 5 agen spesialis, antrean keputusan pemilik, brief bukti-terikat, serta undo 1-ketuk.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/app?tab=home"
              className="min-h-[38px] px-3 py-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] hover:bg-slate-100 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-emerald-700" />
              Dashboard HQ
            </Link>
            <button
              type="button"
              onClick={() => void refreshSnapshot()}
              disabled={loading}
              className="min-h-[38px] px-3 py-2 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
            <button
              type="button"
              onClick={openManagerChat}
              className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ngobrol GM
            </button>
            <Link
              to="/app/uji-agen"
              className="min-h-[38px] px-3 py-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] hover:bg-slate-100 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5"
            >
              <FlaskConical className="w-3.5 h-3.5 text-emerald-700" />
              Uji Agen
            </Link>
            <button
              type="button"
              disabled={!canControlKillSwitch || killBusy}
              onClick={() => void handleKillSwitchToggle()}
              title={canControlKillSwitch ? 'Matikan atau nyalakan seluruh eksekusi agen' : 'Khusus owner/admin'}
              className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 border transition-colors disabled:opacity-45 ${
                vm.killSwitch
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-800'
                  : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {vm.killSwitch ? 'Nyalakan Semua Agen' : 'Matikan Semua Agen (Kill Switch)'}
            </button>
          </div>
        </header>

        {demoActive && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs sm:text-sm text-sky-900">
            Mode pratinjau / demo aktif: data SQL nyata belum dimuat. Nilai laporan &amp; penggunaan AI tampil sebagai <code className="font-mono font-bold">perlu_data</code> tanpa angka rekayasa.
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Navigasi Tab Terpadu Kantor AI */}
        <div className="flex flex-wrap items-center gap-2 bg-white border border-[#E5EAE8] rounded-2xl p-1.5 shadow-2xs">
          <button
            type="button"
            onClick={() => setOfficeTab('chat')}
            className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeOfficeTab === 'chat'
                ? 'bg-emerald-700 text-white'
                : 'text-[#5B6B7A] hover:bg-[#F4F7F5] hover:text-[#0F172A]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Command Center Chat
          </button>
          <button
            type="button"
            onClick={() => setOfficeTab('monitor')}
            className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeOfficeTab === 'monitor'
                ? 'bg-emerald-700 text-white'
                : 'text-[#5B6B7A] hover:bg-[#F4F7F5] hover:text-[#0F172A]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Monitor 6 Agen
            {vm.ownerQueue.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                {vm.ownerQueue.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setOfficeTab('settings')}
            className={`min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              activeOfficeTab === 'settings'
                ? 'bg-emerald-700 text-white'
                : 'text-[#5B6B7A] hover:bg-[#F4F7F5] hover:text-[#0F172A]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Model &amp; Kunci AI
            {!openRouterStatus.configured && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                Belum Diatur
              </span>
            )}
          </button>
        </div>

        {activeOfficeTab === 'chat' && (
          <KantorAiChatPanel
            messages={chatMessages}
            agentTasks={vm.tasks}
            agentMessages={vm.messages}
            ownerQueue={vm.ownerQueue}
            reversibleUndoList={vm.reversibleUndoList}
            isWorker={isWorker}
            demoActive={demoActive}
            openRouterConfigured={openRouterStatus.configured}
            sending={sendingChat}
            busyInboxId={busyInboxId}
            busyUndoId={busyUndoId}
            canUndo={canUndo}
            onSendMessage={handleSendChat}
            onDecideInbox={handleInboxDecision}
            onUndoAction={handleUndo}
            onOpenSettingsTab={() => setOfficeTab('settings')}
            onOpenLegacyModal={() => setCommandModalOpen(true)}
          />
        )}

        {activeOfficeTab === 'settings' && (
          <OpenRouterSettingsPanel
            openRouterStatus={openRouterStatus}
            modelConfig={modelConfig}
            canEdit={canEditModelConfig}
            demoActive={demoActive}
            savingKey={savingKey}
            savingConfig={savingConfig}
            onSaveKey={handleSaveOpenRouterKey}
            onDeleteKey={handleDeleteOpenRouterKey}
            onSaveConfig={handleSaveModelConfig}
          />
        )}

        {activeOfficeTab === 'monitor' && (
          <>
        {/* Baris 1: Atom 3D/2D + Inspector Agen Terpilih */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7">
            <AgentOfficeAtomCanvas
              agents={vm.agents}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              killSwitch={vm.killSwitch}
            />
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4">
            {selectedAgent ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Bot className="w-5 h-5 text-emerald-700 shrink-0" />
                      <h2 className="text-lg font-black text-[#0F172A]">{selectedAgent.name}</h2>
                    </div>
                    <p className="text-xs text-[#5B6B7A] mt-0.5">{selectedAgent.roleLabel}</p>
                  </div>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${selectedBadge.cls}`}>
                    {selectedBadge.text}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-lg font-black text-[#0F172A]">{selectedAgent.activeTasks}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Tugas Aktif</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-lg font-black text-amber-700">{selectedAgent.pendingInboxCount}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Antrean Draft</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-lg font-black text-rose-700">{selectedAgent.failedTasks}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Kendala/Gagal</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6B7A]">
                    Aktivitas Terbaru ({selectedAgent.recentActionsCount})
                  </h3>
                  {selectedAgent.recentActions.length === 0 ? (
                    <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                      Status: <span className="font-mono font-semibold">perlu_data</span> — belum ada tindakan tercatat untuk agen ini.
                    </p>
                  ) : (
                    <ul className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                      {selectedAgent.recentActions.map((act) => (
                        <li
                          key={act.id}
                          className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#0F172A] truncate">{act.summary}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E5EAE8] shrink-0">
                              {act.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5B6B7A]">{act.explanation}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Baris 2: Antrean Keputusan Pemilik (Maks 5) + Brief Bukti-Terikat */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-[#0F172A]">
                  Antrean Keputusan Pemilik (Maks. 5)
                </h2>
                <p className="text-xs text-[#5B6B7A]">
                  Urut prioritas &amp; dampak rupiah. Setiap item wajib punya <code className="font-mono">evidence_refs</code>.
                </p>
              </div>
              {vm.overflowInboxCount > 0 && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  +{vm.overflowInboxCount} antrean lain di server
                </span>
              )}
            </div>

            {vm.ownerQueue.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5EAE8] p-4 text-xs text-[#5B6B7A]">
                Antrean keputusan pemilik kosong. Tidak ada draft yang tertunda hari ini.
              </div>
            ) : (
              <div className="space-y-3">
                {vm.ownerQueue.map((item) => {
                  const isRejectOpen = rejectDraftId === item.id;
                  const busy = busyInboxId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-900 text-white">
                              {item.agentId}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                              Prioritas {item.priorityScore}
                            </span>
                            {item.impactRupiah > 0 && (
                              <span className="text-[11px] font-bold text-[#0F172A]">
                                {formatRupiah(item.impactRupiah)}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-[#0F172A]">{item.title}</h3>
                        </div>
                        <span className="text-[10px] text-[#5B6B7A] shrink-0">
                          {formatDateTime(item.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700">{item.reason}</p>

                      <div className="flex flex-wrap gap-1">
                        {item.evidenceRefs.length > 0 ? (
                          item.evidenceRefs.map((ref) => (
                            <span
                              key={ref}
                              className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600"
                            >
                              {ref}
                            </span>
                          ))
                        ) : (
                          <span className="text-[10px] font-mono text-rose-700">
                            evidence_refs: perlu_data
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy || demoActive}
                          onClick={() => void handleInboxDecision(item, 'approved')}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Setujui 1-Ketuk
                        </button>
                        <button
                          type="button"
                          disabled={busy || demoActive}
                          onClick={() => {
                            setRejectDraftId(isRejectOpen ? null : item.id);
                            setCorrectionText('');
                          }}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45"
                        >
                          <X className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>

                      {isRejectOpen && (
                        <div className="pt-2 border-t border-amber-200/80 space-y-2">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Aturan koreksi opsional (disimpan ke memori agen agar kesalahan tidak terulang):
                            <input
                              type="text"
                              value={correctionText}
                              onChange={(e) => setCorrectionText(e.target.value)}
                              placeholder="Contoh: Biaya lembur wajib dilampiri bukti foto mandor"
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleInboxDecision(item, 'rejected')}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-45"
                          >
                            Konfirmasi Tolak &amp; Simpan Aturan
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel Brief Harian & Mingguan Bukti-Terikat */}
          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-black text-[#0F172A]">Brief Harian &amp; Mingguan</h2>
              </div>
              {vm.dailyReport.filteredLegacyCount > 0 && (
                <span className="text-[10px] font-mono text-[#5B6B7A]">
                  {vm.dailyReport.filteredLegacyCount} placeholder lama disaring
                </span>
              )}
            </div>

            {/* Brief Harian */}
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6B7A]">
                  Brief Harian Pemilik
                </h3>
                <span className="text-[11px] font-mono text-[#5B6B7A]">
                  {vm.dailyReport.status === 'ready' && vm.dailyReport.report
                    ? vm.dailyReport.report.reportDate
                    : 'perlu_data'}
                </span>
              </div>
              {vm.dailyReport.status === 'ready' && vm.dailyReport.report ? (
                <>
                  <p className="text-xs sm:text-sm text-[#0F172A] whitespace-pre-line">
                    {vm.dailyReport.report.body}
                  </p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {vm.dailyReport.report.evidenceRefs.map((ref) => (
                      <span
                        key={ref}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#5B6B7A]">
                  Status: <span className="font-mono font-bold">perlu_data</span> — belum ada laporan harian bukti-terikat yang sah (laporan placeholder lama disaring otomatis).
                </p>
              )}
            </div>

            {/* Brief Mingguan */}
            <div className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6B7A]">
                  Brief Eksekutif Mingguan
                </h3>
                <span className="text-[11px] font-mono text-[#5B6B7A]">
                  {vm.weeklyBrief.status === 'ready' && vm.weeklyBrief.brief
                    ? `s.d. ${vm.weeklyBrief.brief.weekEndDate}`
                    : 'perlu_data'}
                </span>
              </div>
              {vm.weeklyBrief.status === 'ready' && vm.weeklyBrief.brief ? (
                <>
                  <p className="text-xs sm:text-sm text-[#0F172A] whitespace-pre-line">
                    {vm.weeklyBrief.brief.body}
                  </p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {vm.weeklyBrief.brief.evidenceRefs.map((ref) => (
                      <span
                        key={ref}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-[#5B6B7A]">
                  Status: <span className="font-mono font-bold">perlu_data</span> — belum ada ringkasan mingguan bukti-terikat di <code className="font-mono">planner_manager_weekly_briefs</code>.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Baris 3: Audit Aksi (explainAction) + Panel Undo Mutasi 1-Ketuk */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <h2 className="text-base font-black text-[#0F172A]">Log Audit Tindakan Agen</h2>
            </div>
            {vm.auditLog.length === 0 ? (
              <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                Belum ada catatan tindakan di <code className="font-mono">planner_agent_actions</code>.
              </p>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {vm.auditLog.slice(0, 12).map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px]">
                          {item.agentId}
                        </span>
                        <span className="font-bold text-[#0F172A] truncate">{item.summary}</span>
                      </div>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5B6B7A]">{item.explanation}</p>
                    <div className="flex items-center justify-between text-[10px] text-[#5B6B7A]">
                      <span>Tool: <code className="font-mono">{item.toolName}</code></span>
                      <span>{item.amountRupiah != null && item.amountRupiah > 0 ? formatRupiah(item.amountRupiah) : formatDateTime(item.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Panel Undo Mutasi Terpisah */}
          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-sky-700" />
                <h2 className="text-base font-black text-[#0F172A]">Mutasi Dapat Dibatalkan (Undo)</h2>
              </div>
              <span className="text-[10px] font-mono text-[#5B6B7A]">planner_reversible_actions</span>
            </div>
            {vm.reversibleUndoList.length === 0 ? (
              <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                Tidak ada riwayat mutasi aktif yang masih dalam jendela pembatalan 7 hari.
              </p>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {vm.reversibleUndoList.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-xl border border-sky-200 bg-sky-50/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-[#0F172A]">{u.label}</div>
                      <div className="text-[11px] text-[#5B6B7A] font-mono truncate">
                        {u.entityType}:{u.entityId} · Berlaku s.d. {formatDateTime(u.expiresAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canUndo || busyUndoId === u.id}
                      onClick={() => void handleUndo(u.id)}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45 shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {busyUndoId === u.id ? 'Membatalkan...' : 'Batalkan (Undo)'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Baris 4: Biaya & Token AI Nyata + Kebijakan Otonomi per Intent */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-700" />
                <h2 className="text-base font-black text-[#0F172A]">Pemakaian &amp; Biaya AI Nyata</h2>
              </div>
              <span className="text-[10px] font-mono text-[#5B6B7A]">ai_usage_logs</span>
            </div>

            {vm.aiUsage.status === 'perlu_data' ? (
              <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                Status: <span className="font-mono font-bold">perlu_data</span> — belum ada log pemakaian LLM pada <code className="font-mono">ai_usage_logs</code> untuk organisasi ini.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-base font-black">{vm.aiUsage.logCount}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Total Run</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-base font-black">{vm.aiUsage.totalTokens.toLocaleString('id-ID')}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Total Token</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-base font-black">${vm.aiUsage.totalCostUsd.toFixed(4)}</div>
                    <div className="text-[11px] text-[#5B6B7A]">Biaya USD</div>
                  </div>
                  <div className="rounded-xl bg-[#F4F7F5] p-2.5 border border-[#E5EAE8]">
                    <div className="text-base font-black">
                      {vm.aiUsage.avgLatencyMs !== null ? `${vm.aiUsage.avgLatencyMs} ms` : '-'}
                    </div>
                    <div className="text-[11px] text-[#5B6B7A]">Rata-rata Latensi</div>
                  </div>
                </div>

                {vm.aiUsage.byModel.length > 0 && (
                  <div className="space-y-1">
                    {vm.aiUsage.byModel.map((m) => (
                      <div key={m.model} className="flex items-center justify-between text-xs px-3 py-1.5 rounded-lg bg-[#F8FAF9] border border-[#E5EAE8]">
                        <span className="font-mono font-semibold text-[#0F172A] truncate">{m.model}</span>
                        <span className="text-[#5B6B7A] shrink-0">
                          {m.calls}x · {m.tokens.toLocaleString('id-ID')} tok · ${m.costUsd.toFixed(4)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-black text-[#0F172A]">Kebijakan Otonomi per Intent</h2>
              <span className="text-[10px] font-mono text-[#5B6B7A]">planner_autonomy_policies</span>
            </div>
            {vm.autonomySummary.length === 0 ? (
              <p className="text-xs text-[#5B6B7A] rounded-xl border border-dashed border-[#E5EAE8] p-3">
                Semua intent memakai standar bawaan aman: <strong className="text-[#0F172A]">{vm.defaultAutonomy}</strong> (semua mutasi berupa draft sampai disetujui pemilik).
              </p>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {vm.autonomySummary.map((pol) => (
                  <div
                    key={pol.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">{pol.intent}</div>
                      <div className="text-[11px] text-[#5B6B7A]">
                        Cap harian: {pol.daily_cap_rupiah != null ? formatRupiah(pol.daily_cap_rupiah) : 'Tidak diset'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                        {pol.current_level}
                      </span>
                      {pol.kill_switch_enabled && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">
                          Dimatikan
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
          </>
        )}
      </div>
    </div>
  );
}
