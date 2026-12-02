import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  HelpCircle,
  Power,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  StudioBadge,
  StudioButton,
  StudioCard,
  StudioEyebrow,
} from '../ui/StudioPrimitives';
import {
  AUTONOMY_LEVEL_META,
  type AgentActionDraftRow,
  type AgentGovernanceState,
  type AutonomyLevel,
  type ControlQueueItem,
} from '../../lib/dashboard/agentOfficeModel';
import { cn } from '../../utils/cn';

interface ActiveControlCenterProps {
  governance: AgentGovernanceState;
  canEditGovernance: boolean;
  governanceBusy?: boolean;
  controlQueue: ControlQueueItem[];
  busyItemId?: string | null;
  onToggleKillSwitch: (nextKillSwitch: boolean) => void;
  onChangeAutonomy: (level: AutonomyLevel) => void;
  onApproveAction: (action: AgentActionDraftRow) => void;
  onRejectAction: (action: AgentActionDraftRow) => void;
  onDecideBon: (bonId: string, decision: 'approved' | 'rejected') => void;
  onAcknowledgeReminder: (reminderId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onNavigateModule: (tab: string) => void;
  onOpenGmCommand: () => void;
}

const LEVELS: AutonomyLevel[] = ['L0', 'L1', 'L2', 'L3'];

export default function ActiveControlCenter({
  governance,
  canEditGovernance,
  governanceBusy,
  controlQueue,
  busyItemId,
  onToggleKillSwitch,
  onChangeAutonomy,
  onApproveAction,
  onRejectAction,
  onDecideBon,
  onAcknowledgeReminder,
  onOpenProject,
  onNavigateModule,
  onOpenGmCommand,
}: ActiveControlCenterProps) {
  const [openSopId, setOpenSopId] = useState<string | null>(null);
  const currentMeta = AUTONOMY_LEVEL_META[governance.autonomy];

  const queueBorder = (item: ControlQueueItem) => {
    if (item.severity === 'critical') return 'border-l-[#EF4444]';
    if (item.kind === 'agent_action') return 'border-l-[#7C3AED]';
    if (item.kind === 'finance_reminder') return 'border-l-[#1D4ED8]';
    return 'border-l-[#F59E0B]';
  };

  const queueBadgeTone = (item: ControlQueueItem) => {
    if (item.severity === 'critical') return 'red' as const;
    if (item.kind === 'agent_action') return 'violet' as const;
    if (item.kind === 'finance_reminder') return 'blue' as const;
    return 'amber' as const;
  };

  return (
    <StudioCard className="p-4 sm:p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <StudioEyebrow tone="muted" dash>
            Level 2 · Kendali Aktif User
          </StudioEyebrow>
          <h2 className="text-[16px] sm:text-[17px] font-extrabold tracking-[-0.025em] text-[#162B23] mt-0.5">
            Pusat Kendali &amp; Persetujuan
          </h2>
          <p className="text-[11.5px] text-[#5B6B7A]">
            Atur tingkat otonomi agen &amp; putuskan antrean lintas divisi
          </p>
        </div>
        <StudioBadge tone={controlQueue.length > 0 ? 'amber' : 'green'} className="tabular-nums">
          {controlQueue.length > 0 ? `${controlQueue.length} Perlu Keputusan` : 'Semua Bersih'}
        </StudioBadge>
      </div>

      {/* Autonomy & Kill Switch Governance */}
      <div className="rounded-[14px] border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#162B23]">
              <ShieldCheck className="w-4 h-4 text-[#157F5F] shrink-0" />
              <span>Saklar Mesin Agen Otonom</span>
            </div>
            <p className="text-[10.5px] text-[#5B6B7A] mt-0.5">
              {canEditGovernance
                ? 'Izinkan agen memantau & menyiapkan draf proaktif secara otomatis'
                : 'Dikelola oleh Owner organisasi · Anda tetap dapat menyetujui antrean kerja'}
            </p>
          </div>

          <button
            type="button"
            disabled={!canEditGovernance || governanceBusy}
            onClick={() => onToggleKillSwitch(!governance.killSwitch)}
            aria-pressed={!governance.killSwitch}
            className={cn(
              'inline-flex items-center gap-2 px-3 min-h-[34px] rounded-full border text-[11px] font-extrabold transition-colors shrink-0 disabled:opacity-60',
              governance.killSwitch
                ? 'bg-white border-[#E5EAE8] text-[#5B6B7A] hover:border-[#CBD7D2]'
                : 'bg-[#ECFDF5] border-[#A7D7C6] text-[#047857]',
            )}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{governance.killSwitch ? 'DIJEDA' : 'AKTIF'}</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
            <span className="font-semibold text-[#5B6B7A]">Tingkat Otonomi Agen</span>
            <span className="font-bold text-[#0D6B50]">{currentMeta.label}</span>
          </div>

          <div
            role="radiogroup"
            aria-label="Tingkat otonomi agen"
            className="grid grid-cols-4 gap-1 rounded-[10px] bg-[#E9EEEA] p-[3px]"
          >
            {LEVELS.map(lvl => {
              const active = governance.autonomy === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={!canEditGovernance || governanceBusy}
                  onClick={() => onChangeAutonomy(lvl)}
                  className={cn(
                    'min-h-[34px] rounded-[7px] px-1.5 text-[11px] font-bold transition-all border disabled:cursor-not-allowed',
                    active
                      ? 'bg-white text-[#155F43] border-[#DBE4DC] shadow-[0_1px_4px_rgba(29,64,52,0.07)]'
                      : 'border-transparent text-[#64756B] hover:text-[#162B23]',
                  )}
                >
                  {AUTONOMY_LEVEL_META[lvl].short}
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] text-[#5B6B7A] leading-snug">{currentMeta.description}</p>
        </div>
      </div>

      {/* Unified Decision Queue */}
      <div className="space-y-2.5">
        {controlQueue.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[#D7E1DC] bg-[#FBFDFC] p-5 text-center space-y-2">
            <CheckCircle2 className="w-7 h-7 text-[#10B981] mx-auto" />
            <div className="text-[13px] font-bold text-[#162B23]">Antrean Keputusan Kosong</div>
            <p className="text-[11.5px] text-[#5B6B7A]">
              Semua draf aksi agen, kasbon, dan pengingat sudah tertangani. Anda bisa langsung memberi perintah baru ke GM AI.
            </p>
            <div className="pt-1">
              <StudioButton size="sm" onClick={onOpenGmCommand}>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Beri Perintah GM</span>
              </StudioButton>
            </div>
          </div>
        ) : (
          controlQueue.map(item => {
            const isItemBusy =
              Boolean(busyItemId) &&
              (busyItemId === item.rawAction?.id ||
                busyItemId === item.bonId ||
                busyItemId === item.reminderId);

            return (
              <div
                key={item.id}
                className={cn(
                  'rounded-[14px] border border-[#E5EAE8] border-l-4 bg-white p-3 space-y-2',
                  queueBorder(item),
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-[12.5px] font-bold text-[#162B23] leading-snug">
                    {item.title}
                  </div>
                  <StudioBadge tone={queueBadgeTone(item)} className="shrink-0">
                    {item.divisionBadge}
                  </StudioBadge>
                </div>

                <p className="text-[11px] text-[#5B6B7A] leading-relaxed">{item.description}</p>

                {openSopId === item.id && item.sopReason && (
                  <div className="rounded-[10px] border border-dashed border-[#D7E1DC] bg-[#F8FAF9] px-2.5 py-2 text-[11px] text-[#405160]">
                    <strong className="text-[#162B23]">Dasar SOP Agen:</strong> {item.sopReason}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {item.kind === 'agent_action' && item.rawAction && (
                    <>
                      <StudioButton
                        size="sm"
                        disabled={isItemBusy}
                        onClick={() => onApproveAction(item.rawAction!)}
                        className="min-h-[32px] px-3 text-[11px]"
                      >
                        {isItemBusy ? 'Menjalankan...' : 'Setujui & Eksekusi'}
                      </StudioButton>
                      <StudioButton
                        size="sm"
                        variant="danger"
                        disabled={isItemBusy}
                        onClick={() => onRejectAction(item.rawAction!)}
                        className="min-h-[32px] px-2.5 text-[11px]"
                      >
                        Tolak
                      </StudioButton>
                      {item.sopReason && (
                        <button
                          type="button"
                          onClick={() => setOpenSopId(prev => (prev === item.id ? null : item.id))}
                          className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] text-[11px] font-semibold text-[#5B6B7A] hover:text-[#0F172A]"
                        >
                          <HelpCircle className="w-3 h-3" />
                          <span>{openSopId === item.id ? 'Tutup SOP' : 'Alasan SOP'}</span>
                        </button>
                      )}
                    </>
                  )}

                  {item.kind === 'bon_request' && item.bonId && (
                    <>
                      <StudioButton
                        size="sm"
                        disabled={isItemBusy}
                        onClick={() => onDecideBon(item.bonId!, 'approved')}
                        className="min-h-[32px] px-3 text-[11px]"
                      >
                        {isItemBusy ? 'Memproses...' : 'Setujui Kasbon'}
                      </StudioButton>
                      <StudioButton
                        size="sm"
                        variant="danger"
                        disabled={isItemBusy}
                        onClick={() => onDecideBon(item.bonId!, 'rejected')}
                        className="min-h-[32px] px-2.5 text-[11px]"
                      >
                        Tolak
                      </StudioButton>
                      <button
                        type="button"
                        onClick={() => onNavigateModule('hr')}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] text-[11px] font-semibold text-[#5B6B7A]"
                      >
                        Detail HR
                      </button>
                    </>
                  )}

                  {item.kind === 'finance_reminder' && item.reminderId && (
                    <>
                      <StudioButton
                        size="sm"
                        variant="finance"
                        disabled={isItemBusy}
                        onClick={() => onAcknowledgeReminder(item.reminderId!)}
                        className="min-h-[32px] px-3 text-[11px]"
                      >
                        Tandai Ditinjau
                      </StudioButton>
                      <button
                        type="button"
                        onClick={() => onNavigateModule('finance')}
                        className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] text-[11px] font-semibold text-[#1D4ED8]"
                      >
                        <span>Buka Keuangan</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </>
                  )}

                  {item.kind === 'project_risk' && item.projectId && (
                    <button
                      type="button"
                      onClick={() => onOpenProject?.(item.projectId!)}
                      className="inline-flex items-center gap-1 min-h-[32px] px-3 rounded-xl bg-[#EAF7F1] border border-[#A7D7C6] text-[11px] font-bold text-[#0D6B50] hover:bg-[#DCF3E9]"
                    >
                      <span>Tinjau Proyek</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </StudioCard>
  );
}

