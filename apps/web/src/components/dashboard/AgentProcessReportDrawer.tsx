import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Sparkles,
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
import type { DivisionId } from '../../services/managerAgentService';
import type {
  AgentActionDraftRow,
  DivisionAgentCardModel,
} from '../../lib/dashboard/agentOfficeModel';
import { cn } from '../../utils/cn';

type DrawerTab = 'process' | 'plan_vs_actual' | 'analysis';

interface AgentProcessReportDrawerProps {
  card: DivisionAgentCardModel | null;
  onClose: () => void;
  busyActionId?: string | null;
  onApproveAction: (action: AgentActionDraftRow) => void;
  onRejectAction: (action: AgentActionDraftRow) => void;
  onDecideBon: (bonId: string, decision: 'approved' | 'rejected') => void;
  onAcknowledgeReminder: (reminderId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onDelegateDivision: (division: DivisionId, prompt: string) => void;
  onNavigateModule: (tab: string) => void;
}

export default function AgentProcessReportDrawer({
  card,
  onClose,
  busyActionId,
  onApproveAction,
  onRejectAction,
  onDecideBon,
  onAcknowledgeReminder,
  onOpenProject,
  onDelegateDivision,
  onNavigateModule,
}: AgentProcessReportDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>('process');

  useEffect(() => {
    if (card) setTab('process');
  }, [card?.division]);

  useEffect(() => {
    if (!card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, onClose]);

  const kpiToneClass = (tone?: string) => {
    if (tone === 'green') return 'text-[#047857]';
    if (tone === 'amber') return 'text-[#B45309]';
    if (tone === 'red') return 'text-[#B91C1C]';
    if (tone === 'blue') return 'text-[#1D4ED8]';
    return 'text-[#162B23]';
  };

  const renderDrawerContent = (activeCard: DivisionAgentCardModel) => (
    <div className="flex flex-col h-full">
      {/* Header Identity & KPIs */}
      <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#EEF2F0] bg-[#FBFDFC] shrink-0 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-[14px] bg-[#E7ECE2] text-[#425B46] border-2 border-white ring-1 ring-[#DBE3D9] flex items-center justify-center text-[15px] font-extrabold shrink-0">
              {activeCard.monogram}
            </div>
            <div className="min-w-0">
              <StudioEyebrow tone="accent" dash>
                Level 3 · Laporan Proses Agen
              </StudioEyebrow>
              <h2 className="text-[17px] sm:text-[19px] font-extrabold tracking-[-0.025em] text-[#162B23] truncate mt-0.5">
                {activeCard.headName} — {activeCard.name}
              </h2>
              <p className="text-[11.5px] text-[#5B6B7A] truncate">{activeCard.role}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup laporan proses"
            className="hidden md:flex w-9 h-9 rounded-xl border border-[#E5EAE8] bg-white hover:bg-[#F4F7F5] text-[#5B6B7A] items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <StudioBadge tone={activeCard.statusTone} dot>
            {activeCard.statusLabel}
          </StudioBadge>
          {activeCard.behaviors.map(b => (
            <StudioBadge key={b} tone={b === 'proaktif' ? 'violet' : 'green'}>
              Mode {b.charAt(0).toUpperCase() + b.slice(1)}
            </StudioBadge>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5 tabular-nums">
          {activeCard.processReport.kpis.map(k => (
            <div
              key={k.label}
              className="rounded-[13px] border border-[#E5EAE8] bg-white px-3 py-2.5"
            >
              <div className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-[#71847A] truncate">
                {k.label}
              </div>
              <div className={cn('text-[16px] font-extrabold mt-0.5 truncate', kpiToneClass(k.tone))}>
                {k.value}
              </div>
              <div className="text-[10.5px] text-[#5B6B7A] truncate">{k.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 sm:px-6 pt-3 bg-white shrink-0">
        <StudioSegmentedControl
          ariaLabel="Tab laporan proses agen"
          value={tab}
          onChange={setTab}
          className="w-full grid grid-cols-3"
          options={[
            { id: 'process', label: '1. Proses & SOP' },
            { id: 'plan_vs_actual', label: '2. Plan vs Real' },
            { id: 'analysis', label: '3. Analisa' },
          ]}
        />
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        {tab === 'process' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <StudioEyebrow tone="muted">Jejak Proses Otomatis &amp; Keputusan SOP</StudioEyebrow>
              <span className="text-[11px] font-bold text-[#157F5F] tabular-nums">
                {activeCard.processReport.timeline.length} Langkah
              </span>
            </div>

            <div className="space-y-2.5">
              {activeCard.processReport.timeline.map(step => {
                const isWaiting = step.status === 'waiting';
                const isAlert = step.status === 'alert';
                const itemBusy =
                  Boolean(busyActionId) &&
                  (busyActionId === step.actionDraftId ||
                    busyActionId === step.bonId ||
                    busyActionId === step.reminderId);

                return (
                  <div key={step.id} className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        'mt-1 w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-[11px] font-extrabold',
                        isWaiting
                          ? 'bg-[#FFFBEB] text-[#B45309] border-[#F59E0B]'
                          : isAlert
                            ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#EF4444]'
                            : 'bg-[#ECFDF5] text-[#047857] border-[#10B981]',
                      )}
                    >
                      {isWaiting ? <Clock className="w-3 h-3" /> : isAlert ? <AlertTriangle className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                    </span>

                    <div
                      className={cn(
                        'flex-1 rounded-[14px] border p-3',
                        isWaiting
                          ? 'bg-[#FFFDF7] border-[#FDE68A]'
                          : isAlert
                            ? 'bg-[#FEF2F2]/60 border-[#FECACA]'
                            : 'bg-[#FBFDFC] border-[#E5EAE8]',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-[12.5px] font-bold text-[#162B23]">{step.title}</div>
                        <span className="text-[10.5px] font-semibold text-[#8A99A6] whitespace-nowrap shrink-0 tabular-nums">
                          {step.timestampLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] text-[#5B6B7A] leading-relaxed">
                        {step.detail}
                      </p>

                      {step.sopReason && (
                        <div className="mt-2 rounded-[10px] border border-dashed border-[#D7E1DC] bg-white px-2.5 py-2 text-[11px] text-[#405160]">
                          <strong className="text-[#162B23]">Alasan SOP Agen:</strong> {step.sopReason}
                        </div>
                      )}

                      {step.rawAction && step.rawAction.status === 'draft' && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <StudioButton
                            size="sm"
                            disabled={itemBusy}
                            onClick={() => onApproveAction(step.rawAction!)}
                          >
                            {itemBusy ? 'Memproses...' : 'Setujui & Eksekusi'}
                          </StudioButton>
                          <StudioButton
                            size="sm"
                            variant="danger"
                            disabled={itemBusy}
                            onClick={() => onRejectAction(step.rawAction!)}
                          >
                            Tolak
                          </StudioButton>
                        </div>
                      )}

                      {step.bonId && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <StudioButton
                            size="sm"
                            disabled={itemBusy}
                            onClick={() => onDecideBon(step.bonId!, 'approved')}
                          >
                            Setujui Kasbon
                          </StudioButton>
                          <StudioButton
                            size="sm"
                            variant="danger"
                            disabled={itemBusy}
                            onClick={() => onDecideBon(step.bonId!, 'rejected')}
                          >
                            Tolak
                          </StudioButton>
                        </div>
                      )}

                      {step.reminderId && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <StudioButton
                            size="sm"
                            variant="finance"
                            disabled={itemBusy}
                            onClick={() => onAcknowledgeReminder(step.reminderId!)}
                          >
                            Tandai Sudah Ditinjau
                          </StudioButton>
                        </div>
                      )}

                      {step.projectId && onOpenProject && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenProject(step.projectId!);
                            onClose();
                          }}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#157F5F] hover:underline"
                        >
                          <span>Buka Detail Proyek</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'plan_vs_actual' && (
          <div className="space-y-3">
            <StudioEyebrow tone="muted">
              Perbandingan Planning vs Realisasi Bidang {activeCard.name}
            </StudioEyebrow>

            {activeCard.processReport.planVsActual.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#D7E1DC] bg-[#FBFDFC] p-6 text-center text-[12px] text-[#5B6B7A]">
                Belum ada item rencana &amp; realisasi pada bidang ini.
              </div>
            ) : (
              <div className="rounded-[14px] border border-[#E5EAE8] overflow-hidden bg-white">
                <div className="divide-y divide-[#EEF2F0]">
                  {activeCard.processReport.planVsActual.map((row, idx) => (
                    <div
                      key={`${row.label}-${idx}`}
                      className="p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-[#FBFDFC]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-bold text-[#162B23] truncate">
                          {row.label}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#5B6B7A] tabular-nums">
                          <span>{row.planText}</span>
                          <span>·</span>
                          <span className="font-semibold text-[#0F172A]">{row.actualText}</span>
                          <span>·</span>
                          <span>{row.secondaryText}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StudioBadge tone={row.tone}>{row.statusLabel}</StudioBadge>
                        {row.projectId && onOpenProject && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenProject(row.projectId!);
                              onClose();
                            }}
                            aria-label={`Buka ${row.label}`}
                            className="p-1.5 rounded-lg border border-[#E5EAE8] text-[#157F5F] hover:bg-[#EAF7F1]"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'analysis' && (
          <div className="space-y-3">
            <StudioAIInsightCard title={`Analisa Proaktif · ${activeCard.headName}`}>
              <p className="font-bold text-[#162B23] mb-1.5">{activeCard.frontAnalysis.headline}</p>
              <ul className="list-disc pl-4 space-y-1.5 text-[12px] text-[#3E3356]">
                {activeCard.processReport.insights.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </StudioAIInsightCard>

            <div className="rounded-[14px] border border-[#E5EAE8] bg-[#FBFDFC] p-3.5 space-y-2">
              <StudioEyebrow tone="muted">Delegasi Perintah Cepat</StudioEyebrow>
              <p className="text-[11.5px] text-[#5B6B7A]">
                Pilih salah satu skenario untuk langsung diarahkan ke Kepala Divisi di Ruang GM:
              </p>
              <div className="flex flex-col gap-1.5">
                {activeCard.processReport.quickPrompts.map(prompt => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      onDelegateDivision(activeCard.division, prompt);
                      onClose();
                    }}
                    className="text-left px-3 py-2 rounded-xl border border-[#C7E8DA] bg-white hover:bg-[#EAF7F1] text-[12px] font-semibold text-[#0D6B50] transition-colors flex items-center justify-between gap-2"
                  >
                    <span>“{prompt}”</span>
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="px-4 sm:px-6 py-3 border-t border-[#EEF2F0] bg-[#FBFDFC] shrink-0 space-y-2">
        {activeCard.processReport.quickPrompts[0] && (
          <div className="hidden sm:flex flex-wrap gap-1.5">
            {activeCard.processReport.quickPrompts.slice(0, 2).map(q => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  onDelegateDivision(activeCard.division, q);
                  onClose();
                }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white border border-[#C7E8DA] text-[#0D6B50] hover:bg-[#EAF7F1] truncate max-w-[300px]"
              >
                “{q}”
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2.5">
          <StudioButton
            className="flex-1"
            onClick={() => {
              onDelegateDivision(
                activeCard.division,
                activeCard.processReport.quickPrompts[0] ||
                  `Briefing laporan proses divisi ${activeCard.name}`,
              );
              onClose();
            }}
          >
            <Sparkles className="w-4 h-4" />
            <span>Perintahkan {activeCard.headName.split('(')[0].trim()} di Ruang GM</span>
          </StudioButton>
          {activeCard.processReport.moduleTab !== 'home' && (
            <StudioButton
              variant="secondary"
              onClick={() => {
                onNavigateModule(activeCard.processReport.moduleTab);
                onClose();
              }}
            >
              {activeCard.processReport.moduleLabel}
            </StudioButton>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Slide-over Drawer (md+) */}
      <div className="hidden md:block">
        <AnimatePresence>
          {card && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[70] flex justify-end"
            >
              <button
                type="button"
                aria-label="Tutup panel laporan proses"
                onClick={onClose}
                className="absolute inset-0 bg-[#0F172A]/40 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
                className="relative z-10 w-full max-w-[680px] h-full bg-white border-l border-[#E5EAE8] shadow-2xl flex flex-col"
              >
                {renderDrawerContent(card)}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile BottomSheet (< md) */}
      <div className="md:hidden">
        <BottomSheet
          open={Boolean(card)}
          onClose={onClose}
          title={card ? `Laporan Proses · ${card.headName.split('(')[0].trim()}` : ''}
          height="92vh"
        >
          {card && <div className="-mx-4 -my-4 h-[calc(92vh-90px)]">{renderDrawerContent(card)}</div>}
        </BottomSheet>
      </div>
    </>
  );
}

