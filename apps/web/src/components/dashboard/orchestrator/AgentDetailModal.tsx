import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Kanban,
  Layers,
  Lock,
  MessageSquare,
  Power,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { KanbanColumn } from '@agent-core/planOrchestrator';
import {
  hqAgentToCoreAgent,
  type Agent,
  type AgentRuntimeMap,
  type Autonomy as UiAutonomy,
} from '../../../lib/dashboard/futuristicAdapter';
import type { AgentOfficeViewModel } from '../../../services/agentOfficeService';
import {
  coreIdToOwnerAgent,
  type AgentPlanRecord,
  type AgentPlanStepRecord,
  type SystemLimitationRecord,
} from '../../../services/agentPlanService';
import type { OrgModelConfig } from '../../../services/kantorAiService';

export type AgentPopupTab =
  | 'ringkasan'
  | 'proses'
  | 'kanban'
  | 'rencana'
  | 'aktivitas'
  | 'keluhan'
  | 'model';

interface AgentDetailModalProps {
  agent: Agent;
  runtime: AgentRuntimeMap[keyof AgentRuntimeMap];
  systemActive: boolean;
  officeVm: AgentOfficeViewModel;
  activePlan: AgentPlanRecord | null;
  steps: readonly AgentPlanStepRecord[];
  limitations: readonly SystemLimitationRecord[];
  modelConfig: OrgModelConfig;
  userRole: string;
  demoActive: boolean;
  onClose: () => void;
  onTogglePause: (nextPaused: boolean) => void;
  onChangeAutonomy: (next: UiAutonomy) => void;
  onOpenChat: (prefill: string) => void;
  onOpenPlanPage: (planId: string) => void;
  onMoveKanban: (step: AgentPlanStepRecord, target: KanbanColumn) => void;
  onReviewLimitation: (
    lim: SystemLimitationRecord,
    status: 'ditinjau' | 'diterima' | 'ditolak' | 'selesai',
    note?: string,
  ) => void;
  onOpenModule: (tab: string) => void;
}

const KANBAN_COLUMNS: ReadonlyArray<{ id: KanbanColumn; label: string; badge: string }> = [
  { id: 'temuan', label: 'Temuan / Kelas D', badge: 'bg-slate-100 text-slate-800' },
  { id: 'direncanakan', label: 'Direncanakan', badge: 'bg-sky-100 text-sky-900' },
  { id: 'menunggu_persetujuan', label: 'Menunggu Persetujuan', badge: 'bg-amber-100 text-amber-900' },
  { id: 'dikerjakan', label: 'Dikerjakan', badge: 'bg-indigo-100 text-indigo-900' },
  { id: 'selesai', label: 'Selesai', badge: 'bg-emerald-100 text-emerald-900' },
  { id: 'gagal_dibatalkan', label: 'Gagal / Dibatalkan', badge: 'bg-rose-100 text-rose-900' },
];

export default function AgentDetailModal({
  agent,
  runtime,
  systemActive,
  officeVm,
  activePlan,
  steps,
  limitations,
  modelConfig,
  userRole,
  demoActive,
  onClose,
  onTogglePause,
  onChangeAutonomy,
  onOpenChat,
  onOpenPlanPage,
  onMoveKanban,
  onReviewLimitation,
  onOpenModule,
}: AgentDetailModalProps) {
  const [tab, setTab] = useState<AgentPopupTab>('ringkasan');

  const coreId = hqAgentToCoreAgent(agent.id);
  const ownerAgentKey = coreIdToOwnerAgent(coreId);
  const coreNode = officeVm.agents.find((a) => a.id === coreId);
  const isPaused = coreNode?.paused ?? !runtime.online;

  const agentPlanSteps = steps.filter((s) => s.ownerAgent === ownerAgentKey);
  const agentLimitations = limitations.filter((l) => l.ownerAgent === ownerAgentKey);
  const canPause = demoActive || userRole === 'owner' || userRole === 'admin';

  const tabs: ReadonlyArray<{ id: AgentPopupTab; label: string; count?: number }> = [
    { id: 'ringkasan', label: 'Ringkasan' },
    { id: 'proses', label: 'Proses & SOP' },
    { id: 'kanban', label: 'Kanban', count: agentPlanSteps.length },
    { id: 'rencana', label: 'Rencana' },
    { id: 'aktivitas', label: 'Aktivitas & Bukti', count: coreNode?.recentActions.length ?? 0 },
    { id: 'keluhan', label: 'Keluhan Sistem', count: agentLimitations.length },
    { id: 'model', label: 'Model & Biaya' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Dashboard Agen ${agent.name}`}
      data-testid="agent-detail-modal"
    >
      <div className="w-full sm:max-w-4xl h-[92vh] sm:h-auto sm:max-h-[88vh] rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white text-[#0F172A] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <header className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-[#F8FAF9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black text-[#0F172A] truncate">{agent.name}</h2>
                <span
                  className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                    !systemActive || isPaused
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {!systemActive ? 'Kill Switch Aktif' : isPaused ? 'Dijeda Server' : 'Aktif'}
                </span>
              </div>
              <p className="text-xs text-[#475569] truncate">
                {agent.role} · Kode: <code className="font-mono">{coreId}</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canPause}
              onClick={() => onTogglePause(!isPaused)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold disabled:opacity-45 ${
                isPaused
                  ? 'bg-emerald-700 text-white border-emerald-800'
                  : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {isPaused ? 'Aktifkan Agen' : 'Jeda Agen'}
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenChat(`Evaluasi prioritas dan tugas ${agent.name} (${agent.call}): `)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Bahas di Chat
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup popup agen"
              className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 7 Tabs */}
        <nav
          aria-label="Tab Popup Agen"
          className="px-4 sm:px-5 py-2 border-b border-slate-200 bg-white flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                tab === t.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-[#334155] hover:bg-slate-200'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.count === 'number' && t.count > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    tab === t.id ? 'bg-white/25 text-white' : 'bg-white text-[#0F172A]'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'ringkasan' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3">
                  <div className="text-[11px] text-[#475569]">Tugas Papan Server</div>
                  <div className="text-xl font-black text-[#0F172A]">{coreNode?.activeTasks ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3">
                  <div className="text-[11px] text-[#475569]">Langkah Rencana</div>
                  <div className="text-xl font-black text-emerald-800">{agentPlanSteps.length}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3">
                  <div className="text-[11px] text-[#475569]">Menunggu Persetujuan</div>
                  <div className="text-xl font-black text-amber-800">
                    {agentPlanSteps.filter((s) => s.status === 'diusulkan').length +
                      (coreNode?.pendingInboxCount ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3">
                  <div className="text-[11px] text-[#475569]">Keluhan Sistem</div>
                  <div className="text-xl font-black text-rose-800">{agentLimitations.length}</div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[#0F172A]">Mode Otonomi Organisasi</div>
                    <p className="text-[11px] text-[#475569]">
                      Otonomi Penuh (L3) dikunci platform; maksimal L2 untuk 4 intent non-finansial terverifikasi.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['manual', 'terbimbing', 'semi'] as UiAutonomy[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onChangeAutonomy(lvl)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold capitalize ${
                          runtime.autonomy === lvl
                            ? 'bg-emerald-700 text-white border-emerald-800'
                            : 'bg-white text-[#334155] border-slate-300'
                        }`}
                      >
                        {lvl === 'semi' ? 'Semi L2' : lvl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenModule(agent.moduleTab)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0F172A]"
                  >
                    Buka Modul {agent.moduleTab} <ArrowRight className="w-3 h-3" />
                  </button>
                  {activePlan && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPlanPage(activePlan.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-900"
                    >
                      Lihat Rencana Aktif <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'proses' && (
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                Langkah Operasional Agen ({agent.timeline.length})
              </h3>
              <div className="space-y-2">
                {agent.timeline.map((s, idx) => (
                  <div
                    key={`${s.title}-${idx}`}
                    className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">{s.title}</span>
                      <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-slate-200">
                        {s.status} · {s.time}
                      </span>
                    </div>
                    <p className="text-[#475569]">{s.detail}</p>
                    {s.sop && (
                      <div className="text-[11px] font-mono text-emerald-800 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> {s.sop}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'kanban' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Kanban className="w-4 h-4 text-emerald-700" /> Papan Kanban Langkah Aman ({agentPlanSteps.length})
                </div>
                <span className="text-[11px] text-[#475569] inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Kelas B/kritis wajib disetujui pemilik; selesai hanya lewat eksekutor server.
                </span>
              </div>

              {agentPlanSteps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-[#475569]">
                  Belum ada langkah pada Rencana Orkestrator untuk agen ini.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {KANBAN_COLUMNS.map((col) => {
                    const colSteps = agentPlanSteps.filter((s) => s.kanbanColumn === col.id);
                    return (
                      <div key={col.id} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold ${col.badge}`}>
                            {col.label}
                          </span>
                          <span className="font-mono text-[11px] text-[#475569]">{colSteps.length}</span>
                        </div>
                        <div className="space-y-2">
                          {colSteps.map((s) => (
                            <div
                              key={s.id}
                              className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-[10px] text-[#475569]">#{s.seq}</span>
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100">
                                  {s.fixClass.split('_')[0]}
                                </span>
                              </div>
                              <div className="font-bold text-[#0F172A] leading-snug">{s.title}</div>
                              {s.rupiahImpact > 0 && (
                                <div className="font-mono text-[10.5px] text-rose-800">
                                  Rp {s.rupiahImpact.toLocaleString('id-ID')}
                                </div>
                              )}
                              {col.id === 'menunggu_persetujuan' && (
                                <div className="flex flex-wrap gap-1 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => onMoveKanban(s, 'direncanakan')}
                                    className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10.5px] font-bold"
                                  >
                                    Setujui → Antre
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onMoveKanban(s, 'gagal_dibatalkan')}
                                    className="px-2 py-0.5 rounded border border-rose-300 text-rose-700 text-[10.5px] font-bold"
                                  >
                                    Tolak
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'rencana' && (
            <div className="space-y-3">
              {activePlan ? (
                <>
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-emerald-700" />
                        {activePlan.title} (v{activePlan.version})
                      </div>
                      <p className="text-[11px] text-[#475569] mt-0.5">{activePlan.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPlanPage(activePlan.id);
                      }}
                      className="rounded-xl bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold"
                    >
                      Buka Halaman Rencana
                    </button>
                  </div>

                  <div className="space-y-2">
                    {agentPlanSteps.map((s) => (
                      <div key={s.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0F172A]">
                            #{s.seq}. {s.title}
                          </span>
                          <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-slate-100">
                            {s.status}
                          </span>
                        </div>
                        <p className="text-[#475569]">{s.description}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-[#475569]">
                  Belum ada rencana aktif saat ini.
                </div>
              )}
            </div>
          )}

          {tab === 'aktivitas' && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#475569] inline-flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" /> Aktivitas &amp; Bukti Terukur
              </h3>
              {(coreNode?.recentActions.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-5 text-xs text-[#475569]">
                  Belum ada log aksi terbaru pada <code className="font-mono">planner_agent_actions</code> untuk agen ini.
                </div>
              ) : (
                coreNode?.recentActions.map((act) => (
                  <div key={act.id} className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">{act.summary}</span>
                      <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-slate-200">
                        {act.status}
                      </span>
                    </div>
                    <p className="text-[#475569]">{act.explanation}</p>
                    <div className="flex flex-wrap gap-1 font-mono text-[10px] text-[#475569]">
                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                        {act.sopId}:{act.sopStep}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200">
                        tool:{act.toolName}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'keluhan' && (
            <div className="space-y-3">
              <div className="text-xs text-[#475569]">
                Hambatan skema/tool yang dilaporkan agen agar ditinjau manusia/developer tanpa memaksakan perubahan berbahaya.
              </div>
              {agentLimitations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-[#475569]">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 mx-auto mb-1" />
                  Tidak ada Keluhan Sistem terbuka untuk agen ini.
                </div>
              ) : (
                agentLimitations.map((lim) => (
                  <div key={lim.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A] inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                        {lim.feature}
                      </span>
                      <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white border border-amber-300">
                        {lim.status} · {lim.jumlahTerdampak} terdampak
                      </span>
                    </div>
                    <p className="text-[#334155]">{lim.hambatan}</p>
                    <p className="text-[#475569]">
                      <strong>Usulan:</strong> {lim.usulan}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(['ditinjau', 'diterima', 'ditolak', 'selesai'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onReviewLimitation(lim, st)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                            lim.status === st
                              ? 'bg-emerald-700 text-white border-emerald-800'
                              : 'bg-white text-[#1E293B] border-slate-300'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'model' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-4 space-y-2 text-xs">
                <div className="font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-emerald-700" /> Model AI &amp; Fallback Organisasi
                </div>
                <div>
                  <strong>Model Utama:</strong>{' '}
                  <code className="font-mono">{modelConfig.primaryModel}</code>
                </div>
                <div>
                  <strong>Rantai Fallback:</strong>{' '}
                  <code className="font-mono">{modelConfig.fallbackModels.join(' → ')}</code>
                </div>
                <div>
                  <strong>Pemakaian Organisasi:</strong>{' '}
                  {officeVm.aiUsage.logCount} panggilan ·{' '}
                  {officeVm.aiUsage.totalTokens.toLocaleString('id-ID')} token · $
                  {officeVm.aiUsage.totalCostUsd.toFixed(4)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
