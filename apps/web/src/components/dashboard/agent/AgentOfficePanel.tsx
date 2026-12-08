import { useMemo, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  MessageSquare,
  Power,
  ShieldCheck,
} from 'lucide-react';
import {
  getOfficialAgent,
  type OfficialCoreAgentId,
} from '@agent-core/officialAgents';
import {
  humanizeAutonomyLabel,
  sanitizeOwnerText,
  UNIFIED_STATUS_META,
  type UnifiedWorkStatus,
} from '../../../lib/agent/workItemLabels';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import type { AgentActionAuditItem } from '../../../services/agentOfficeService';
import type { AgentWorkItem, AgentWorkSummary } from '../../../services/workItemsService';
import { cn } from '../../../utils/cn';

interface AgentOfficePanelProps {
  coreAgentId: OfficialCoreAgentId;
  summary: AgentWorkSummary;
  workItems: AgentWorkItem[];
  recentActions: AgentActionAuditItem[];
  paused: boolean;
  systemActive: boolean;
  autonomyLevel: string;
  canControlPause: boolean;
  demoActive: boolean;
  onTogglePause: (coreAgentId: OfficialCoreAgentId, nextPaused: boolean) => void;
  onSelectWorkItem: (item: AgentWorkItem) => void;
  onOpenDrawer: () => void;
  onDiscussInChat: () => void;
  onOpenRelatedModule: (moduleTab: string) => void;
  onOpenAuditView?: () => void;
}

export function AgentOfficePanel({
  coreAgentId,
  summary,
  workItems,
  recentActions,
  paused,
  systemActive,
  autonomyLevel,
  canControlPause,
  demoActive,
  onTogglePause,
  onSelectWorkItem,
  onOpenDrawer,
  onDiscussInChat,
  onOpenRelatedModule,
  onOpenAuditView,
}: AgentOfficePanelProps) {
  const spec = getOfficialAgent(coreAgentId);
  const [statusFilter, setStatusFilter] = useState<'active' | UnifiedWorkStatus>('active');
  const [expandedGroupIds, setExpandedGroupIds] = useState<Record<string, boolean>>({});

  const statusBadge = useMemo(() => {
    if (!spec.engineActive) {
      return { text: 'Belum aktif', cls: 'bg-slate-100 text-slate-700 border-slate-300' };
    }
    if (!systemActive || paused) {
      return { text: 'Dijeda', cls: 'bg-slate-200 text-slate-800 border-slate-300' };
    }
    if (summary.perluAndaCount > 0) {
      return { text: 'Perlu Anda', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    }
    if (summary.sedangDikerjakanCount > 0) {
      return { text: 'Sedang bekerja', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    }
    return { text: 'Aktif · Siaga', cls: 'bg-sky-100 text-sky-800 border-sky-200' };
  }, [spec.engineActive, systemActive, paused, summary]);

  const filteredItems = useMemo(() => {
    const mine = workItems.filter((i) => i.agentId === coreAgentId);
    if (statusFilter === 'active') {
      return mine.filter((i) => i.status !== 'selesai' && i.status !== 'ditunda_diabaikan');
    }
    return mine.filter((i) => i.status === statusFilter);
  }, [workItems, coreAgentId, statusFilter]);

  const visibleItems = filteredItems.slice(0, 6);

  return (
    <div
      data-testid="agent-office-panel"
      className="panel p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
    >
      {/* 1. Identitas & status + 1 tombol kontrol */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Bot className="w-5 h-5 text-emerald shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-bone truncate">
                {spec.name}
              </h2>
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${statusBadge.cls}`}>
                {statusBadge.text}
              </span>
            </div>
            <p className="text-xs text-mist mt-0.5">{spec.roleTitle}</p>
          </div>

          {spec.engineActive && (
            <button
              type="button"
              disabled={demoActive || !canControlPause}
              title={demoActive ? 'Simulasi demo: jeda/aktifkan aktif di akun perusahaan live' : undefined}
              onClick={() => onTogglePause(coreAgentId, !paused)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-45',
                paused
                  ? 'border-emerald/40 bg-emerald text-on-accent hover:bg-emerald-deep'
                  : 'border-rose/35 bg-rose/10 text-rose hover:bg-rose/20',
              )}
            >
              <Power size={12} />
              {paused ? 'Aktifkan agen' : 'Jeda agen'}
            </button>
          )}
        </div>

        {/* Penjelasan jujur jika belum aktif */}
        {!spec.engineActive && (
          <div className="rounded-xl border border-dashed border-line bg-[var(--wash)] p-3 text-xs text-mist">
            {spec.description}
          </div>
        )}

        {/* 2. 3 metrik klik dengan label bahasa polos */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <button
            type="button"
            onClick={() => setStatusFilter('perlu_anda')}
            className={cn(
              'panel-flat p-2.5 text-center transition-colors hover:border-amber/50',
              statusFilter === 'perlu_anda' && 'border-amber/60 bg-amber/10',
            )}
          >
            <div className="text-lg font-black text-amber num">{summary.perluAndaCount}</div>
            <div className="text-[11px] text-mist font-medium">Perlu Anda</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('menunggu_giliran')}
            className={cn(
              'panel-flat p-2.5 text-center transition-colors hover:border-sky/50',
              statusFilter === 'menunggu_giliran' && 'border-sky/60 bg-sky/10',
            )}
          >
            <div className="text-lg font-black text-sky num">
              {summary.menungguGiliranCount + summary.sedangDikerjakanCount}
            </div>
            <div className="text-[11px] text-mist font-medium">Sedang berjalan</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('selesai')}
            className={cn(
              'panel-flat p-2.5 text-center transition-colors hover:border-emerald/50',
              statusFilter === 'selesai' && 'border-emerald/60 bg-emerald/10',
            )}
          >
            <div className="text-lg font-black text-emerald num">{summary.selesaiCount}</div>
            <div className="text-[11px] text-mist font-medium">Selesai</div>
          </button>
        </div>

        {/* 3. Daftar pekerjaan utama */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-mist">
              {statusFilter === 'active'
                ? 'Pekerjaan utama'
                : `Daftar · ${UNIFIED_STATUS_META[statusFilter].label}`}
            </h3>
            {statusFilter !== 'active' && (
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className="text-[11px] font-semibold text-emerald hover:underline"
              >
                Tampilkan semua aktif
              </button>
            )}
          </div>

          {visibleItems.length === 0 ? (
            <p className="text-xs text-mist rounded-xl border border-dashed border-line p-3">
              {spec.engineActive
                ? 'Tidak ada pekerjaan pada kelompok ini. Agen tetap memantau secara rutin.'
                : 'Belum ada pekerjaan karena agen ini belum diaktifkan penuh.'}
            </p>
          ) : (
            <ul className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
              {visibleItems.map((item) => {
                const isGroup = item.groupCount > 1 && Boolean(item.childItems?.length);
                const isExpanded = Boolean(expandedGroupIds[item.id]);
                const toneCls =
                  item.status === 'perlu_anda'
                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                    : item.status === 'selesai'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-sky-100 text-sky-800 border-sky-200';

                return (
                  <li key={item.id} className="panel-flat p-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        data-testid="panel-work-item-btn"
                        onClick={() => onSelectWorkItem(item)}
                        className="min-w-0 flex-1 text-left group"
                      >
                        <div className="text-xs font-semibold text-bone group-hover:text-emerald transition-colors line-clamp-2">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-mist mt-0.5 line-clamp-1">
                          {item.originLabel} ·{' '}
                          {item.rupiahImpact > 0
                            ? formatHonestIdr(item.rupiahImpact, { exact: true })
                            : item.subtitle}
                        </div>
                      </button>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${toneCls}`}>
                          {item.statusLabel}
                        </span>
                        {isGroup && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedGroupIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                            }
                            className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald hover:underline"
                          >
                            {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                            {isExpanded ? 'Tutup daftar' : `Lihat ${item.groupCount} item`}
                          </button>
                        )}
                      </div>
                    </div>

                    {isGroup && isExpanded && item.childItems && (
                      <ul className="mt-1.5 space-y-1 border-t border-line/60 pt-1.5 pl-2">
                        {item.childItems.slice(0, 10).map((child) => (
                          <li key={child.id}>
                            <button
                              type="button"
                              onClick={() => onSelectWorkItem(child)}
                              className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] text-mist hover:bg-[var(--lift)] hover:text-bone"
                            >
                              <span className="truncate">{child.title}</span>
                              <ChevronRight size={11} className="shrink-0" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 4. Tombol cepat */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenDrawer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-bone hover:border-emerald/40"
          >
            Buka laci Rencana &amp; Proses
          </button>
          <button
            type="button"
            onClick={onDiscussInChat}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald px-3 py-2 text-xs font-semibold text-on-accent hover:bg-emerald-deep"
          >
            <MessageSquare size={12} /> Beri perintah via Chat
          </button>
          <button
            type="button"
            onClick={() => onOpenRelatedModule(spec.moduleTab)}
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-[var(--panel)] px-2.5 py-2 text-xs font-medium text-mist hover:text-bone"
          >
            <ExternalLink size={12} /> {spec.domainLabel}
          </button>
        </div>

        {/* 5. Aktivitas terbaru (bahasa polos) */}
        <div className="space-y-1.5 pt-1 border-t border-line/60">
          <h3 className="text-xs font-bold uppercase tracking-wider text-mist flex items-center gap-1.5">
            <Clock size={12} /> Aktivitas terbaru
          </h3>
          {recentActions.length === 0 ? (
            <p className="text-xs text-mist">
              Belum ada aktivitas terbaru — {spec.shortName} siap menerima arahan Anda.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
              {recentActions.slice(0, 4).map((act) => (
                <li key={act.id} className="panel-flat px-2.5 py-2 text-xs">
                  <div className="font-semibold text-bone truncate">
                    {sanitizeOwnerText(act.summary, 'Aktivitas tercatat')}
                  </div>
                  <p className="text-[11px] text-mist mt-0.5 line-clamp-2">
                    {sanitizeOwnerText(act.explanation)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 6. Detail teknis terlipat secara default */}
      <details className="rounded-xl border border-line/70 bg-[var(--wash)] px-3 py-2 text-xs text-mist">
        <summary className="cursor-pointer select-none font-semibold text-bone flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-emerald" /> Detail teknis
          </span>
          <span className="text-[11px] font-normal text-muted">Klik untuk membuka</span>
        </summary>
        <div className="mt-2 space-y-1.5 border-t border-line/50 pt-2 text-[11px]">
          <div>
            Aturan otonomi saat ini: <strong className="text-bone">{humanizeAutonomyLabel(autonomyLevel)}</strong>{' '}
            (<code className="font-mono">{autonomyLevel || 'L1'}</code>)
          </div>
          <div>
            Pengenal modul: <code className="font-mono">{spec.coreId}</code> · status mesin:{' '}
            <code className="font-mono">{spec.engineActive ? (paused ? 'paused' : 'active') : 'not_enabled'}</code>
          </div>
          {onOpenAuditView && (
            <button
              type="button"
              onClick={onOpenAuditView}
              className="text-emerald font-semibold hover:underline"
            >
              Buka Jejak Audit &amp; Pengaturan Lanjutan →
            </button>
          )}
        </div>
      </details>
    </div>
  );
}
