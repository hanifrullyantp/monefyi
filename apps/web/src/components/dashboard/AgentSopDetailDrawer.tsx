import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Circle,
  Clock,
  Copy,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import {
  StudioAIInsightCard,
  StudioBadge,
  StudioButton,
  StudioEyebrow,
  StudioSegmentedControl,
} from '../ui/StudioPrimitives';
import type { OrgMember } from '../../types/onboarding';
import type { ControlQueueItem, AgentActionDraftRow } from '../../lib/dashboard/agentOfficeModel';
import {
  buildDefaultSopConfig,
  type AgentSopRule,
  type CoreAgentCardModel,
  type CoreAgentId,
  type CoreAgentStatus,
  type OrgAgentSopConfig,
} from '../../lib/dashboard/coreAgentsModel';
import { buildWhatsappShareUrl } from '../../lib/dashboard/dashboardHelpers';
import { showToast } from '../../store/uiStore';
import { cn } from '../../utils/cn';

export type AgentDetailTab = 'checklist' | 'sop' | 'report';

interface AgentSopDetailDrawerProps {
  agent: CoreAgentCardModel | null;
  initialTab: AgentDetailTab;
  members: OrgMember[];
  demoActive: boolean;
  sopConfig: OrgAgentSopConfig;
  agentQueueItems: ControlQueueItem[];
  busyActionId?: string | null;
  onClose: () => void;
  onCycleChecklistStatus: (
    agentId: CoreAgentId,
    itemId: string,
    currentStatus: CoreAgentStatus,
  ) => void;
  onAddCustomTodo: (agentId: CoreAgentId, title: string, collaborationTag?: string) => void;
  onRemoveCustomTodo: (agentId: CoreAgentId, itemId: string) => void;
  onSaveSopConfig: (agentId: CoreAgentId, nextSlice: OrgAgentSopConfig[CoreAgentId]) => Promise<void>;
  onApproveAction: (action: AgentActionDraftRow) => void;
  onRejectAction: (action: AgentActionDraftRow) => void;
  onDecideBon: (bonId: string, decision: 'approved' | 'rejected') => void;
  onAcknowledgeReminder: (reminderId: string) => void;
  onRunAgentPrompt: (prompt: string) => void;
  onNavigateModule: (tab: string) => void;
}

export default function AgentSopDetailDrawer({
  agent,
  initialTab,
  members,
  demoActive,
  sopConfig,
  agentQueueItems,
  busyActionId,
  onClose,
  onCycleChecklistStatus,
  onAddCustomTodo,
  onRemoveCustomTodo,
  onSaveSopConfig,
  onApproveAction,
  onRejectAction,
  onDecideBon,
  onAcknowledgeReminder,
  onRunAgentPrompt,
  onNavigateModule,
}: AgentSopDetailDrawerProps) {
  const [tab, setTab] = useState<AgentDetailTab>(initialTab);
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [newTodoCollab, setNewTodoCollab] = useState('');

  // Editable SOP draft state when tab === 'sop'
  const [coordName, setCoordName] = useState('');
  const [coordMemberId, setCoordMemberId] = useState<string | undefined>(undefined);
  const [draftRules, setDraftRules] = useState<AgentSopRule[]>([]);
  const [newSopTitle, setNewSopTitle] = useState('');
  const [newSopDetail, setNewSopDetail] = useState('');
  const [newSopSchedule, setNewSopSchedule] = useState('Harian');
  const [newSopCollab, setNewSopCollab] = useState('');
  const [savingSop, setSavingSop] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, agent?.id]);

  useEffect(() => {
    if (!agent) return;
    const slice = sopConfig[agent.id];
    setCoordName(slice.coordinatorName);
    setCoordMemberId(slice.coordinatorMemberId);
    setDraftRules(slice.rules.map(r => ({ ...r })));
  }, [agent?.id, sopConfig]);

  useEffect(() => {
    if (!agent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent, onClose]);

  const activeMembers = members.filter(m => m.status !== 'removed');

  const handleSelectMemberCoord = (userId: string) => {
    if (userId === '__custom__') {
      setCoordMemberId(undefined);
      return;
    }
    const found = activeMembers.find(m => m.user_id === userId);
    if (found) {
      setCoordMemberId(found.user_id);
      setCoordName(found.profile?.name || found.position || coordName);
    }
  };

  const handleAddSopRule = () => {
    if (!newSopTitle.trim()) return;
    const nextRule: AgentSopRule = {
      id: `custom-sop-${Date.now()}`,
      title: newSopTitle.trim(),
      detail: newSopDetail.trim() || 'Dijalankan sesuai jadwal oleh agen & dikonfirmasi ke PIC.',
      schedule: newSopSchedule.trim() || 'Harian',
      enabled: true,
      collaborationTag: newSopCollab.trim() || undefined,
      isDefault: false,
    };
    setDraftRules(prev => [...prev, nextRule]);
    setNewSopTitle('');
    setNewSopDetail('');
    setNewSopCollab('');
  };

  const handleResetDefaultSop = () => {
    if (!agent) return;
    const defaults = buildDefaultSopConfig(members, demoActive)[agent.id];
    setCoordName(defaults.coordinatorName);
    setCoordMemberId(defaults.coordinatorMemberId);
    setDraftRules(defaults.rules);
    showToast('Draf SOP dikembalikan ke standar default (klik Simpan SOP)', 'info');
  };

  const handleSaveSop = async () => {
    if (!agent) return;
    setSavingSop(true);
    try {
      await onSaveSopConfig(agent.id, {
        coordinatorName: coordName.trim() || agent.coordinatorName,
        coordinatorMemberId: coordMemberId,
        rules: draftRules,
      });
    } finally {
      setSavingSop(false);
    }
  };

  const copySummary = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Ringkasan disalin ke clipboard', 'success');
    } catch {
      showToast('Gagal menyalin ringkasan', 'error');
    }
  };

  const renderContent = (a: CoreAgentCardModel) => (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#EEF2F0] bg-[#FBFDFC] shrink-0 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-[14px] bg-[#E7ECE2] text-[#425B46] border-2 border-white ring-1 ring-[#DBE3D9] flex items-center justify-center text-[15px] font-extrabold shrink-0">
              {a.monogram}
            </div>
            <div className="min-w-0">
              <StudioEyebrow tone="accent" dash>
                Detail &amp; Setting Tugas Agent
              </StudioEyebrow>
              <h2 className="text-[17px] sm:text-[19px] font-extrabold tracking-[-0.025em] text-[#162B23] truncate mt-0.5">
                {a.title}
              </h2>
              <p className="text-[11.5px] text-[#5B6B7A] truncate">{a.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail agent"
            className="hidden md:flex w-9 h-9 rounded-xl border border-[#E5EAE8] bg-white hover:bg-[#F4F7F5] text-[#5B6B7A] items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <StudioBadge tone={a.statusTone} dot>
              Status: {a.statusLabel}
            </StudioBadge>
            <StudioBadge tone="neutral">PIC: {a.coordinatorName}</StudioBadge>
            <StudioBadge tone="violet">
              {a.doneCount}/{a.totalCount} Checklist
            </StudioBadge>
          </div>
          <div className="text-[16px] font-extrabold text-[#162B23] tabular-nums">
            {a.bigNumber}{' '}
            <span className="text-[11.5px] font-semibold text-[#5B6B7A]">{a.bigNumberUnit}</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 sm:px-6 pt-3 bg-white shrink-0">
        <StudioSegmentedControl
          ariaLabel="Tab detail agent"
          value={tab}
          onChange={setTab}
          className="w-full grid grid-cols-3"
          options={[
            { id: 'checklist', label: '1. Checklist & Proses' },
            { id: 'sop', label: '2. Setting SOP' },
            { id: 'report', label: '3. Laporan Bidang' },
          ]}
        />
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        {tab === 'checklist' && (
          <div className="space-y-4">
            <StudioAIInsightCard title={`Kolaborasi & Fokus ${a.title}`}>
              <p>{a.collaborationNote}</p>
            </StudioAIInsightCard>

            {/* Quick Add Todo */}
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!newTodoTitle.trim()) return;
                onAddCustomTodo(a.id, newTodoTitle.trim(), newTodoCollab.trim() || undefined);
                setNewTodoTitle('');
                setNewTodoCollab('');
              }}
              className="rounded-[14px] border border-[#E5EAE8] bg-[#F8FAF9] p-3 space-y-2"
            >
              <div className="text-[10.5px] font-extrabold uppercase tracking-[0.11em] text-[#71847A]">
                Tambah Tugas / Rencana Baru untuk {a.title}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newTodoTitle}
                  onChange={e => setNewTodoTitle(e.target.value)}
                  placeholder={`Mis: Koordinasi dengan ${a.coordinatorName} atau cek data terbaru...`}
                  className="flex-1 h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[12px] outline-none focus:border-[#157F5F]"
                />
                <input
                  value={newTodoCollab}
                  onChange={e => setNewTodoCollab(e.target.value)}
                  placeholder="Tag kolaborasi (opsional)"
                  className="sm:w-44 h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[12px] outline-none focus:border-[#157F5F]"
                />
                <StudioButton type="submit" size="sm" disabled={!newTodoTitle.trim()}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah</span>
                </StudioButton>
              </div>
            </form>

            {/* Full Checklist */}
            <div className="space-y-2">
              {a.checklist.map(item => (
                <div
                  key={item.id}
                  className="rounded-[14px] border border-[#E5EAE8] bg-white p-3 flex items-start gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onCycleChecklistStatus(a.id, item.id, item.status)}
                    title="Klik untuk ganti status (Waiting → Proses → Done)"
                    className={cn(
                      'mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0',
                      item.status === 'done'
                        ? 'bg-[#ECFDF5] border-[#BBF7D0] text-[#047857]'
                        : item.status === 'proses'
                          ? 'bg-[#EFF6FF] border-[#DBEAFE] text-[#1D4ED8]'
                          : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
                    )}
                  >
                    {item.status === 'done' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : item.status === 'proses' ? (
                      <Clock className="w-3.5 h-3.5" />
                    ) : (
                      <Circle className="w-3 h-3" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12.5px] font-bold text-[#162B23]">{item.title}</span>
                      <div className="flex items-center gap-1.5">
                        <StudioBadge
                          tone={
                            item.status === 'done'
                              ? 'green'
                              : item.status === 'proses'
                                ? 'blue'
                                : 'amber'
                          }
                        >
                          {item.status.toUpperCase()}
                        </StudioBadge>
                        {!item.autoDerived && (
                          <button
                            type="button"
                            onClick={() => onRemoveCustomTodo(a.id, item.id)}
                            aria-label="Hapus todo"
                            className="p-1 text-[#8A99A6] hover:text-[#B91C1C]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11.5px] text-[#5B6B7A] mt-0.5 leading-relaxed">
                      {item.detail}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {item.collaborationTag && (
                        <StudioBadge tone="violet">{item.collaborationTag}</StudioBadge>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onRunAgentPrompt(item.promptHint);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#157F5F] hover:underline"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Perintahkan AI jalankan ini</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Agent-specific pending approvals */}
            {agentQueueItems.length > 0 && (
              <div className="space-y-2 pt-1">
                <StudioEyebrow tone="muted">
                  Antrean Keputusan Terkait {a.title} ({agentQueueItems.length})
                </StudioEyebrow>
                {agentQueueItems.map(q => {
                  const itemBusy =
                    Boolean(busyActionId) &&
                    (busyActionId === q.rawAction?.id ||
                      busyActionId === q.bonId ||
                      busyActionId === q.reminderId);
                  return (
                    <div
                      key={q.id}
                      className="rounded-[14px] border border-[#FDE68A] bg-[#FFFDF7] p-3 space-y-2"
                    >
                      <div className="text-[12.5px] font-bold text-[#162B23]">{q.title}</div>
                      <p className="text-[11px] text-[#5B6B7A]">{q.description}</p>
                      <div className="flex flex-wrap gap-2">
                        {q.kind === 'agent_action' && q.rawAction && (
                          <>
                            <StudioButton
                              size="sm"
                              disabled={itemBusy}
                              onClick={() => onApproveAction(q.rawAction!)}
                            >
                              Setujui &amp; Eksekusi
                            </StudioButton>
                            <StudioButton
                              size="sm"
                              variant="danger"
                              disabled={itemBusy}
                              onClick={() => onRejectAction(q.rawAction!)}
                            >
                              Tolak
                            </StudioButton>
                          </>
                        )}
                        {q.kind === 'bon_request' && q.bonId && (
                          <>
                            <StudioButton
                              size="sm"
                              disabled={itemBusy}
                              onClick={() => onDecideBon(q.bonId!, 'approved')}
                            >
                              Setujui Kasbon
                            </StudioButton>
                            <StudioButton
                              size="sm"
                              variant="danger"
                              disabled={itemBusy}
                              onClick={() => onDecideBon(q.bonId!, 'rejected')}
                            >
                              Tolak
                            </StudioButton>
                          </>
                        )}
                        {q.kind === 'finance_reminder' && q.reminderId && (
                          <StudioButton
                            size="sm"
                            variant="finance"
                            disabled={itemBusy}
                            onClick={() => onAcknowledgeReminder(q.reminderId!)}
                          >
                            Tandai Ditinjau
                          </StudioButton>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'sop' && (
          <div className="space-y-4">
            {/* Coordinator / Real Production Employee Picker */}
            <div className="rounded-[14px] border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-[12px] font-extrabold text-[#162B23]">
                <UserCheck className="w-4 h-4 text-[#157F5F]" />
                <span>PIC / Karyawan Koordinasi Nyata</span>
              </div>
              <p className="text-[11px] text-[#5B6B7A]">
                Pilih karyawan produksi nyata untuk dikoordinasikan oleh {a.title} (misalnya nama Project Manager di lapangan seperti <strong>Indra</strong>):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeMembers.length > 0 && (
                  <select
                    value={
                      coordMemberId && activeMembers.some(m => m.user_id === coordMemberId)
                        ? coordMemberId
                        : '__custom__'
                    }
                    onChange={e => handleSelectMemberCoord(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[12px] font-semibold text-[#162B23]"
                  >
                    <option value="__custom__">Input Nama Manual</option>
                    {activeMembers.map(m => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.profile?.name || 'Anggota'} ({m.position || m.role})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  value={coordName}
                  onChange={e => {
                    setCoordMemberId(undefined);
                    setCoordName(e.target.value);
                  }}
                  placeholder="Nama PIC koordinasi..."
                  className="h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[12px] font-semibold text-[#162B23] outline-none focus:border-[#157F5F]"
                />
              </div>
            </div>

            {/* Editable SOP Rules List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <StudioEyebrow tone="muted">Daftar SOP Tugas Agent ({draftRules.length})</StudioEyebrow>
                <button
                  type="button"
                  onClick={handleResetDefaultSop}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5B6B7A] hover:text-[#162B23]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Default</span>
                </button>
              </div>

              {draftRules.map(rule => (
                <div
                  key={rule.id}
                  className={cn(
                    'rounded-[14px] border p-3 space-y-2',
                    rule.enabled ? 'bg-white border-[#E5EAE8]' : 'bg-[#F8FAF9] border-[#E5EAE8] opacity-65',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={e =>
                          setDraftRules(prev =>
                            prev.map(r =>
                              r.id === rule.id ? { ...r, enabled: e.target.checked } : r,
                            ),
                          )
                        }
                        className="mt-1 w-4 h-4 accent-[#157F5F]"
                      />
                      <div className="flex-1 space-y-1">
                        <input
                          value={rule.title}
                          onChange={e =>
                            setDraftRules(prev =>
                              prev.map(r =>
                                r.id === rule.id ? { ...r, title: e.target.value } : r,
                              ),
                            )
                          }
                          className="w-full text-[12.5px] font-bold text-[#162B23] bg-transparent border-b border-transparent focus:border-[#A7D7C6] outline-none"
                        />
                        <textarea
                          rows={2}
                          value={rule.detail}
                          onChange={e =>
                            setDraftRules(prev =>
                              prev.map(r =>
                                r.id === rule.id ? { ...r, detail: e.target.value } : r,
                              ),
                            )
                          }
                          className="w-full text-[11px] text-[#5B6B7A] bg-transparent border border-transparent focus:border-[#E5EAE8] rounded-lg p-1 outline-none resize-none"
                        />
                        <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                          <span className="px-2 py-0.5 rounded bg-[#F4F7F5] text-[#405160] font-semibold">
                            Jadwal: {rule.schedule}
                          </span>
                          {rule.collaborationTag && (
                            <span className="px-2 py-0.5 rounded bg-[#F5F3FF] text-[#6D28D9] font-bold">
                              {rule.collaborationTag}
                            </span>
                          )}
                        </div>
                      </div>
                    </label>
                    {!rule.isDefault && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftRules(prev => prev.filter(r => r.id !== rule.id))
                        }
                        aria-label="Hapus aturan SOP"
                        className="p-1.5 text-[#8A99A6] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add new custom SOP */}
            <div className="rounded-[14px] border border-dashed border-[#A7D7C6] bg-[#FBFDFC] p-3.5 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-[0.11em] text-[#0D6B50]">
                + Tambah Aturan SOP Baru
              </div>
              <input
                value={newSopTitle}
                onChange={e => setNewSopTitle(e.target.value)}
                placeholder="Judul SOP tugas agent (misal: Kirim rekap absen ke grup setiap jam 09:00)"
                className="w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[12px] outline-none focus:border-[#157F5F]"
              />
              <textarea
                rows={2}
                value={newSopDetail}
                onChange={e => setNewSopDetail(e.target.value)}
                placeholder="Deskripsi langkah kerja yang diharapkan dari agent..."
                className="w-full p-2.5 rounded-xl border border-[#E5EAE8] bg-white text-[11.5px] outline-none focus:border-[#157F5F]"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  value={newSopSchedule}
                  onChange={e => setNewSopSchedule(e.target.value)}
                  placeholder="Jadwal (misal: Harian · 09:00)"
                  className="h-9 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[11.5px] outline-none"
                />
                <input
                  value={newSopCollab}
                  onChange={e => setNewSopCollab(e.target.value)}
                  placeholder="Kolaborasi (misal: ⇄ Finance)"
                  className="h-9 px-3 rounded-xl border border-[#E5EAE8] bg-white text-[11.5px] outline-none"
                />
              </div>
              <StudioButton
                size="sm"
                variant="secondary"
                disabled={!newSopTitle.trim()}
                onClick={handleAddSopRule}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Masukkan ke Daftar SOP</span>
              </StudioButton>
            </div>
          </div>
        )}

        {tab === 'report' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5 tabular-nums">
              {a.secondaryMetrics.map(m => (
                <div
                  key={m.label}
                  className="rounded-[13px] border border-[#E5EAE8] bg-[#FBFDFC] p-3"
                >
                  <div className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-[#71847A]">
                    {m.label}
                  </div>
                  <div className="text-[15px] font-extrabold text-[#162B23] mt-0.5">{m.value}</div>
                </div>
              ))}
            </div>

            <div className="rounded-[14px] border border-[#E5EAE8] overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse text-[11.5px] tabular-nums">
                <thead>
                  <tr className="bg-[#F4F7F5] border-b border-[#E5EAE8]">
                    {a.tableHeaders.map(h => (
                      <th
                        key={h}
                        className="px-3 py-2 text-[9.5px] font-extrabold uppercase tracking-[0.09em] text-[#71847A]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F0]">
                  {a.tableRows.map((r, i) => (
                    <tr key={i} className="hover:bg-[#FBFDFC]">
                      {r.map((cell, ci) => (
                        <td
                          key={ci}
                          className={cn(
                            'px-3 py-2.5',
                            ci === 0 ? 'font-bold text-[#162B23]' : 'text-[#0F172A]',
                          )}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <StudioButton
                size="sm"
                variant="secondary"
                onClick={() => void copySummary(a.shareText)}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Ringkasan</span>
              </StudioButton>
              <a
                href={buildWhatsappShareUrl(a.shareText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#A7D7C6] bg-[#EAF7F1] text-[#0D6B50] hover:bg-[#DCF3E9] text-[12px] font-bold"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Bagikan WhatsApp</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 sm:px-6 py-3 border-t border-[#EEF2F0] bg-[#FBFDFC] shrink-0 flex flex-wrap items-center gap-2.5">
        {tab === 'sop' ? (
          <StudioButton className="flex-1" disabled={savingSop} onClick={() => void handleSaveSop()}>
            {savingSop ? 'Menyimpan SOP...' : 'Simpan Setting SOP Agent'}
          </StudioButton>
        ) : (
          <StudioButton
            className="flex-1"
            onClick={() => {
              onRunAgentPrompt(
                a.checklist[0]?.promptHint || `Briefing kondisi ${a.title} hari ini`,
              );
              onClose();
            }}
          >
            <Sparkles className="w-4 h-4" />
            <span>Perintahkan {a.title} di Ruang GM</span>
          </StudioButton>
        )}
        <StudioButton
          variant="secondary"
          onClick={() => {
            onNavigateModule(a.moduleTab);
            onClose();
          }}
        >
          <span>{a.moduleLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </StudioButton>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden md:block">
        <AnimatePresence>
          {agent && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[70] flex justify-end"
            >
              <button
                type="button"
                aria-label="Tutup detail agent"
                onClick={onClose}
                className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="relative z-10 w-full max-w-[700px] h-full bg-white border-l border-[#E5EAE8] shadow-2xl flex flex-col"
              >
                {renderContent(agent)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="md:hidden">
        <BottomSheet
          open={Boolean(agent)}
          onClose={onClose}
          title={agent ? agent.title : ''}
          height="92vh"
        >
          {agent && (
            <div className="-mx-4 -my-4 h-[calc(92vh-90px)]">{renderContent(agent)}</div>
          )}
        </BottomSheet>
      </div>
    </>
  );
}

