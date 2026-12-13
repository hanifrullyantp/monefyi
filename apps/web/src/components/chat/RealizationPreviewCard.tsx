import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  formatProjectOptionLabel,
  type ClarificationOption,
  type MatchedRealizationPreviewRow,
  type RealizationCategory,
  type RuleSuggestion,
} from '@agent-core/realization';
import type { ChatRealizationPreviewBlock } from '../../lib/chat/chatBlocks';
import { cn } from '../../lib/utils';

const ALL_CATEGORIES: RealizationCategory[] = [
  'bahan',
  'upah',
  'bbm',
  'konsumsi',
  'alat',
  'operasional',
  'gaji_sdm',
];

function formatRp(n: number): string {
  return `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
}

function formatShortDate(iso: string): string {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function matchStatusBadge(row: MatchedRealizationPreviewRow): { label: string; tone: string } {
  if (row.salaryRestricted) {
    return { label: 'Terbatas SDM', tone: 'border-amber/35 bg-amber/10 text-amber' };
  }
  switch (row.matchStatus) {
    case 'cocok_pas':
      return { label: '☑ Centang RAP (Pas)', tone: 'border-emerald/35 bg-emerald/10 text-emerald' };
    case 'cocok_selisih':
      return { label: '☑ Centang RAP (Selisih)', tone: 'border-amber/35 bg-amber/10 text-amber' };
    case 'non_proyek_sdm':
      return { label: 'Gaji SDM', tone: 'border-sky/35 bg-sky/10 text-sky' };
    case 'non_proyek_bisnis':
      return { label: 'Biaya Bisnis', tone: 'border-sky/35 bg-sky/10 text-sky' };
    case 'tanpa_rap':
    default:
      return { label: '☐ Di luar RAP', tone: 'border-line bg-surface text-mist' };
  }
}

export interface RealizationPreviewCardProps {
  block: ChatRealizationPreviewBlock;
  busy?: boolean;
  onEditRow?: (
    rowId: string,
    patch: Partial<{
      date: string;
      item: string;
      nominal: number;
      projectId: string | null;
      projectName: string | null;
      rapItemId: string | null;
      rapItemName: string | null;
      category: RealizationCategory;
      fundingType: 'kas' | 'hutang_pihak';
      fundingPartyName: string | null;
      quantity: number | null;
      unit: string | null;
    }>,
  ) => void;
  onSelectClarificationOption?: (questionId: string, option: ClarificationOption) => void;
  onApproveReady?: () => void;
  onCancelPreview?: () => void;
  onUndoRecorded?: (undoGroupId: string) => void;
  onApproveRuleSuggestion?: (rule: RuleSuggestion) => void;
}

export function RealizationPreviewCard({
  block,
  busy = false,
  onEditRow,
  onSelectClarificationOption,
  onApproveReady,
  onCancelPreview,
  onUndoRecorded,
  onApproveRuleSuggestion,
}: RealizationPreviewCardProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'needs_check'>('all');
  const [expanded, setExpanded] = useState(true);
  const [openProjectPickerForQ, setOpenProjectPickerForQ] = useState<string | null>(null);
  const [projectSearchQuery, setProjectSearchQuery] = useState('');

  const { preview, status } = block;
  const isEditable = (status === 'menunggu' || status === 'sebagian_tercatat') && !busy;
  const remainingUnapprovedCount = preview.rows.filter((r) => !r.approved).length;
  const approvedDoneCount = preview.rows.filter((r) => r.approved).length;

  const visibleRows = useMemo(() => {
    if (filterMode === 'needs_check') {
      return preview.rows.filter((r) => (r.needsCheck || !r.readyToApprove) && !r.approved);
    }
    return preview.rows;
  }, [preview.rows, filterMode]);

  const filteredProjectsForPicker = useMemo(() => {
    const q = projectSearchQuery.trim().toLowerCase();
    if (!q) return block.projects;
    return block.projects.filter((p) => {
      const hay = `${p.name} ${p.client_name ?? ''} ${p.location ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [block.projects, projectSearchQuery]);

  if (preview.blockedReasons.length > 0) {
    return (
      <div
        data-testid="chat-realization-blocked"
        className="rounded-xl border border-rose/35 bg-rose/5 p-3.5 text-xs text-bone space-y-1.5"
      >
        <div className="flex items-center gap-1.5 font-semibold text-rose">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Catatan Ditolak Pengaman Data</span>
        </div>
        {preview.blockedReasons.map((reason, idx) => (
          <p key={idx} className="text-mist leading-relaxed">
            {reason}
          </p>
        ))}
      </div>
    );
  }

  return (
    <div
      data-testid="chat-realization-preview-card"
      className="rounded-xl border border-line bg-panel p-3.5 shadow-sm space-y-3"
    >
      {/* Header ringkas */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald/10 px-2 py-0.5 text-[10px] font-semibold text-emerald">
              <Sparkles className="h-3 w-3" />
              Pratinjau Catat Realisasi
            </span>
            {status === 'tercatat' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-emerald">
                <CheckCircle2 className="h-3 w-3" />
                Tercatat ({block.recordedCount ?? preview.readyCount} baris)
              </span>
            )}
            {status === 'sebagian_tercatat' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber/15 px-2 py-0.5 text-[10px] font-semibold text-amber">
                <CheckCircle2 className="h-3 w-3" />
                {approvedDoneCount} tercatat · {remainingUnapprovedCount} menunggu dicek
              </span>
            )}
            {status === 'diurungkan' && (
              <span className="rounded-md bg-surface px-2 py-0.5 text-[10px] font-semibold text-mist">
                Sudah dibatalkan (Undo)
              </span>
            )}
            {status === 'dibatalkan' && (
              <span className="rounded-md bg-surface px-2 py-0.5 text-[10px] font-semibold text-mist">
                Pratinjau ditutup
              </span>
            )}
          </div>
          <h4 className="mt-1 text-xs font-bold text-bone">
            {preview.rows.length} baris pratinjau · Total {formatRp(preview.totalNominal)}
          </h4>
          <p className="text-[11px] text-mist">
            Siap dicatat: <strong className="text-emerald">{preview.readyCount}</strong> ({formatRp(preview.readyTotalNominal)})
            {' · '}Perlu dicek: <strong className="text-amber">{preview.needsCheckCount}</strong>
            {' · '}Centang RAP: <strong className="text-bone">{preview.rapMatchedCount}/{preview.rows.length}</strong> ({preview.rapMatchRatePct}%)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-mist hover:text-bone"
        >
          {expanded ? (
            <>
              <span>Ringkas</span>
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              <span>Buka tabel ({preview.rows.length})</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Konteks header & pengenalan owner/lokasi otomatis */}
      {preview.inheritedContextSummary.length > 0 && (
        <div className="rounded-lg border border-line/70 bg-surface/60 px-2.5 py-1.5 text-[11px] text-mist">
          <span className="font-semibold text-bone">Konteks terbaca: </span>
          {preview.inheritedContextSummary.slice(0, 4).join(' · ')}
          {preview.inheritedContextSummary.length > 4 && ` (+${preview.inheritedContextSummary.length - 4} lainnya)`}
        </div>
      )}

      {/* Pertanyaan klarifikasi ber-tombol + pencarian proyek fleksibel (nama proyek / owner / lokasi) */}
      {isEditable && preview.questions.length > 0 && (
        <div data-testid="chat-realization-questions" className="space-y-2">
          {preview.questions.map((q) => {
            const isMissingProj = q.kind === 'missing_project';
            const pickerOpen = isMissingProj && openProjectPickerForQ === q.id;
            return (
              <div key={q.id} className="rounded-lg border border-amber/35 bg-amber/5 p-2.5 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-bone">{q.question}</p>
                  {q.helperText && <p className="mt-0.5 text-[11px] text-mist">{q.helperText}</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {q.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`realization-q-opt-${q.id}-${opt.id}`}
                      onClick={() => {
                        setOpenProjectPickerForQ(null);
                        onSelectClarificationOption?.(q.id, opt);
                      }}
                      className="rounded-lg border border-emerald/40 bg-panel px-2.5 py-1 text-[11px] font-semibold text-emerald hover:bg-emerald hover:text-on-accent transition-colors"
                    >
                      {opt.label}
                    </button>
                  ))}
                  {isMissingProj && block.projects.length > 0 && (
                    <button
                      type="button"
                      data-testid={`realization-q-more-proj-${q.id}`}
                      onClick={() => {
                        if (pickerOpen) {
                          setOpenProjectPickerForQ(null);
                        } else {
                          setOpenProjectPickerForQ(q.id);
                          setProjectSearchQuery(q.projectHint ?? '');
                        }
                      }}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors',
                        pickerOpen
                          ? 'border-bone bg-bone text-canvas'
                          : 'border-line bg-surface text-bone hover:border-emerald/40',
                      )}
                    >
                      <Search className="h-3 w-3" />
                      <span>Lainnya / Cari proyek ({block.projects.length})</span>
                    </button>
                  )}
                </div>

                {pickerOpen && (
                  <div className="rounded-lg border border-line bg-panel p-2 space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-mist" />
                      <input
                        type="text"
                        value={projectSearchQuery}
                        onChange={(e) => setProjectSearchQuery(e.target.value)}
                        placeholder="Ketik nama proyek, nama owner/klien, atau lokasi…"
                        aria-label="Cari proyek berdasarkan nama, owner, atau lokasi"
                        className="w-full rounded-md border border-line bg-surface py-1.5 pl-8 pr-7 text-[11px] text-bone placeholder:text-mist/70 focus:border-emerald focus:outline-none"
                      />
                      {projectSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setProjectSearchQuery('')}
                          aria-label="Bersihkan pencarian proyek"
                          className="absolute right-2 top-1.5 text-mist hover:text-bone"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="max-h-40 overflow-y-auto divide-y divide-line/50 rounded border border-line/60">
                      {filteredProjectsForPicker.length === 0 ? (
                        <p className="p-2 text-[11px] text-mist">
                          Tidak ada proyek dengan nama/owner/lokasi &ldquo;{projectSearchQuery}&rdquo;.
                        </p>
                      ) : (
                        filteredProjectsForPicker.map((proj) => (
                          <button
                            key={proj.id}
                            type="button"
                            onClick={() => {
                              setOpenProjectPickerForQ(null);
                              setProjectSearchQuery('');
                              onSelectClarificationOption?.(q.id, {
                                id: `picker-proj-${proj.id}`,
                                label: formatProjectOptionLabel(proj),
                                targetRowIds: q.targetRowIds,
                                patch: { projectId: proj.id, projectName: proj.name },
                              });
                            }}
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-emerald/10 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-bone truncate">{proj.name}</div>
                              {(proj.client_name || proj.location) && (
                                <div className="text-[10px] text-mist truncate">
                                  {proj.client_name ? `Owner: ${proj.client_name}` : ''}
                                  {proj.client_name && proj.location ? ' · ' : ''}
                                  {proj.location ? `Lokasi: ${proj.location}` : ''}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 rounded bg-emerald/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald">
                              Pilih
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {preview.summaryQuestionNote && (
            <p className="text-[11px] text-mist italic">{preview.summaryQuestionNote}</p>
          )}
        </div>
      )}

      {/* Filter tab */}
      {expanded && preview.rows.length > 3 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                filterMode === 'all' ? 'bg-panel text-bone shadow-sm' : 'text-mist hover:text-bone',
              )}
            >
              Semua ({preview.rows.length})
            </button>
            <button
              type="button"
              data-testid="realization-filter-needs-check"
              onClick={() => setFilterMode('needs_check')}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                filterMode === 'needs_check' ? 'bg-panel text-amber shadow-sm' : 'text-mist hover:text-bone',
              )}
            >
              Perlu dicek ({preview.needsCheckCount})
            </button>
          </div>
          <span className="text-[10px] text-mist">
            {isEditable ? 'Proyek, item RAP yang dicentang, tanggal & nominal dapat diedit' : 'Mode pratinjau terkunci'}
          </span>
        </div>
      )}

      {/* Daftar pratinjau responsif */}
      {expanded && (
        <>
          {/* Tampilan Kartu Mobile (< 640px) */}
          <div className="space-y-2 sm:hidden">
            {visibleRows.map((row) => {
              const badge = matchStatusBadge(row);
              const rowLocked = !isEditable || Boolean(row.approved) || row.salaryRestricted;
              const projectRapOptions = row.projectId
                ? (block.rapItems ?? []).filter((ri) => ri.project_id === row.projectId)
                : [];
              return (
                <div
                  key={row.rowId}
                  data-testid={`realization-card-row-${row.rowId}`}
                  className={cn(
                    'rounded-lg border p-2.5 space-y-2 text-xs',
                    row.approved
                      ? 'border-emerald/30 bg-emerald/5 opacity-80'
                      : !row.readyToApprove
                        ? 'border-amber/40 bg-amber/5'
                        : 'border-line bg-surface/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {!rowLocked ? (
                        <input
                          type="text"
                          value={row.item}
                          aria-label={`Barang baris ${row.lineNumber}`}
                          onChange={(e) => onEditRow?.(row.rowId, { item: e.target.value })}
                          className="w-full rounded border border-line bg-panel px-2 py-1 text-xs font-semibold text-bone"
                        />
                      ) : (
                        <div className="font-semibold text-bone">{row.item}</div>
                      )}
                      {row.projectSplitRatioLabel && (
                        <span className="mt-0.5 inline-block text-[10px] font-medium text-emerald">
                          Proporsi: {row.projectSplitRatioLabel}
                        </span>
                      )}
                    </div>
                    <span className={cn('shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold', badge.tone)}>
                      {row.approved ? 'Tercatat' : badge.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[10px] text-mist">Tanggal</span>
                      {!rowLocked ? (
                        <input
                          type="date"
                          value={row.date}
                          aria-label={`Tanggal baris ${row.lineNumber}`}
                          onChange={(e) => onEditRow?.(row.rowId, { date: e.target.value })}
                          className="w-full rounded border border-line bg-panel px-1.5 py-1 text-[11px] text-bone"
                        />
                      ) : (
                        <span className="font-mono text-[11px] text-bone">{formatShortDate(row.date)}</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-mist">Nominal</span>
                      {!rowLocked ? (
                        <div className="flex items-center rounded border border-line bg-panel px-1.5 py-1">
                          <span className="mr-1 text-[10px] font-semibold text-mist">Rp</span>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={row.nominal}
                            aria-label={`Nominal baris ${row.lineNumber}`}
                            onChange={(e) => onEditRow?.(row.rowId, { nominal: Number(e.target.value) || 0 })}
                            className="w-full bg-transparent text-right font-mono text-[11px] font-semibold text-bone focus:outline-none"
                          />
                        </div>
                      ) : (
                        <span className="block text-right font-mono text-[11px] font-semibold text-bone">
                          {row.salaryRestricted ? 'Terlindungi' : formatRp(row.nominal)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[10px] text-mist">Proyek / Owner</span>
                      {!rowLocked ? (
                        <select
                          aria-label={`Proyek baris ${row.lineNumber}`}
                          value={row.projectId ?? ''}
                          onChange={(e) => {
                            const pid = e.target.value || null;
                            const pName = block.projects.find((p) => p.id === pid)?.name ?? null;
                            onEditRow?.(row.rowId, { projectId: pid, projectName: pName });
                          }}
                          className={cn(
                            'w-full rounded border px-1.5 py-1 text-[11px]',
                            row.projectId
                              ? 'border-line bg-panel text-bone'
                              : 'border-amber/60 bg-amber/10 font-semibold text-amber',
                          )}
                        >
                          <option value="">-- Pilih Proyek --</option>
                          {block.projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {formatProjectOptionLabel(p)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-bone">{row.projectName ?? 'Tanpa proyek'}</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-mist">Kategori</span>
                      {!rowLocked ? (
                        <select
                          aria-label={`Kategori baris ${row.lineNumber}`}
                          value={row.category}
                          onChange={(e) =>
                            onEditRow?.(row.rowId, { category: e.target.value as RealizationCategory })
                          }
                          className="w-full rounded border border-line bg-panel px-1.5 py-1 text-[11px] text-bone"
                        >
                          {ALL_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-bone">{CATEGORY_LABELS[row.category]}</span>
                      )}
                    </div>
                  </div>

                  {!rowLocked && projectRapOptions.length > 0 && (
                    <div>
                      <span className="block text-[10px] text-mist">Tautan & Centang Item RAP</span>
                      <select
                        aria-label={`Item RAP baris ${row.lineNumber}`}
                        value={row.rapItemId ?? ''}
                        onChange={(e) =>
                          onEditRow?.(row.rowId, { rapItemId: e.target.value ? e.target.value : null })
                        }
                        className="w-full rounded border border-line bg-panel px-1.5 py-1 text-[11px] text-bone"
                      >
                        <option value="">-- Di luar RAP (Tanpa centang) --</option>
                        {projectRapOptions.map((ri) => {
                          const pagu = Math.round((Number(ri.quantity) || 0) * (Number(ri.unit_price) || 0));
                          return (
                            <option key={ri.id} value={ri.id}>
                              ☑ {ri.name} (RAP {formatRp(pagu)})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-[10px]">
                    <span className="text-mist">
                      Dana:{' '}
                      <strong className="text-bone">
                        {row.fundingType === 'hutang_pihak'
                          ? `Hutang: ${row.fundingPartyName ?? 'Pihak'}`
                          : 'Kas'}
                      </strong>
                    </span>
                    {row.needsCheckReasons.length > 0 && !row.approved && (
                      <span className="text-amber font-medium">{row.needsCheckReasons.join(' · ')}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel Desktop (>= 640px) */}
          <div className="hidden sm:block max-h-[380px] overflow-auto rounded-lg border border-line">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-surface text-[10px] uppercase tracking-wider text-mist">
                <tr>
                  <th className="px-2.5 py-2">Tanggal & Proyek</th>
                  <th className="px-2.5 py-2">Rincian Barang / Pekerjaan</th>
                  <th className="px-2.5 py-2 text-right">Nominal (Rp)</th>
                  <th className="px-2.5 py-2">Centang RAP & Dana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {visibleRows.map((row) => {
                  const badge = matchStatusBadge(row);
                  const rowLocked = !isEditable || Boolean(row.approved) || row.salaryRestricted;
                  const projectRapOptions = row.projectId
                    ? (block.rapItems ?? []).filter((ri) => ri.project_id === row.projectId)
                    : [];
                  return (
                    <tr
                      key={row.rowId}
                      data-testid={`realization-row-${row.rowId}`}
                      className={cn(
                        'align-top transition-colors',
                        row.approved
                          ? 'bg-emerald/5 opacity-80'
                          : !row.readyToApprove
                            ? 'bg-amber/5'
                            : 'hover:bg-surface/50',
                      )}
                    >
                      {/* Tanggal & Proyek */}
                      <td className="px-2.5 py-2 space-y-1 min-w-[155px]">
                        {!rowLocked ? (
                          <input
                            type="date"
                            value={row.date}
                            aria-label={`Tanggal baris ${row.lineNumber}`}
                            onChange={(e) => onEditRow?.(row.rowId, { date: e.target.value })}
                            className="w-full rounded border border-line bg-panel px-1.5 py-0.5 text-[11px] text-bone"
                          />
                        ) : (
                          <div className="font-mono text-bone">{formatShortDate(row.date)}</div>
                        )}
                        {!rowLocked ? (
                          <select
                            aria-label={`Proyek baris ${row.lineNumber}`}
                            value={row.projectId ?? ''}
                            onChange={(e) => {
                              const pid = e.target.value || null;
                              const pName = block.projects.find((p) => p.id === pid)?.name ?? null;
                              onEditRow?.(row.rowId, { projectId: pid, projectName: pName });
                            }}
                            className={cn(
                              'w-full rounded border px-1.5 py-0.5 text-[11px]',
                              row.projectId
                                ? 'border-line bg-panel text-bone'
                                : 'border-amber/60 bg-amber/10 font-semibold text-amber',
                            )}
                          >
                            <option value="">-- Pilih Proyek --</option>
                            {block.projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {formatProjectOptionLabel(p)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="font-medium text-bone">
                            {row.projectName ?? <span className="text-amber">Tanpa proyek</span>}
                          </div>
                        )}
                        {row.projectOwnerName &&
                          row.projectName &&
                          !row.projectName.toLowerCase().includes(row.projectOwnerName.toLowerCase()) && (
                            <div className="text-[10px] text-mist">Owner: {row.projectOwnerName}</div>
                          )}
                      </td>

                      {/* Barang + Kategori */}
                      <td className="px-2.5 py-2 space-y-1 min-w-[190px]">
                        {!rowLocked ? (
                          <input
                            type="text"
                            value={row.item}
                            aria-label={`Barang baris ${row.lineNumber}`}
                            onChange={(e) => onEditRow?.(row.rowId, { item: e.target.value })}
                            className="w-full rounded border border-line bg-panel px-1.5 py-0.5 text-[11px] font-medium text-bone"
                          />
                        ) : (
                          <div className="font-medium text-bone">{row.item}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!rowLocked ? (
                            <select
                              aria-label={`Kategori baris ${row.lineNumber}`}
                              value={row.category}
                              onChange={(e) =>
                                onEditRow?.(row.rowId, { category: e.target.value as RealizationCategory })
                              }
                              className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] text-mist"
                            >
                              {ALL_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[10px] text-mist">{CATEGORY_LABELS[row.category]}</span>
                          )}
                          {row.quantity !== null && (
                            <span className="text-[10px] text-mist">
                              · {row.quantity} {row.unit ?? ''}
                            </span>
                          )}
                          {row.projectSplitRatioLabel && (
                            <span className="rounded bg-emerald/10 px-1.5 py-0.2 text-[10px] font-medium text-emerald">
                              Proporsi {row.projectSplitRatioLabel}
                            </span>
                          )}
                        </div>
                        {row.subItems.length > 1 && (
                          <div className="text-[10px] text-mist">
                            {row.subItems.length} item: {row.subItems.map((s) => s.name).join(', ')}
                          </div>
                        )}
                      </td>

                      {/* Nominal */}
                      <td className="px-2.5 py-2 text-right whitespace-nowrap min-w-[125px]">
                        {!rowLocked ? (
                          <div className="inline-flex items-center rounded border border-line bg-panel px-1.5 py-0.5">
                            <span className="mr-1 text-[10px] text-mist">Rp</span>
                            <input
                              type="number"
                              min={0}
                              step={500}
                              value={row.nominal}
                              aria-label={`Nominal baris ${row.lineNumber}`}
                              onChange={(e) =>
                                onEditRow?.(row.rowId, { nominal: Number(e.target.value) || 0 })
                              }
                              className="w-24 bg-transparent text-right font-mono text-[11px] font-semibold text-bone focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="font-mono font-semibold text-bone">
                            {row.salaryRestricted ? 'Terlindungi' : formatRp(row.nominal)}
                          </span>
                        )}
                        {!row.salaryRestricted && (
                          <div className="mt-0.5 font-mono text-[10px] text-mist">{formatRp(row.nominal)}</div>
                        )}
                      </td>

                      {/* Status RAP, Dropdown Centang RAP & Sumber Dana */}
                      <td className="px-2.5 py-2 space-y-1 min-w-[180px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={cn(
                              'inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                              row.approved
                                ? 'border-emerald/40 bg-emerald/15 text-emerald'
                                : badge.tone,
                            )}
                          >
                            {row.approved ? 'Sudah Tercatat' : badge.label}
                          </span>
                          {!rowLocked ? (
                            <button
                              type="button"
                              onClick={() =>
                                onEditRow?.(row.rowId, {
                                  fundingType: row.fundingType === 'hutang_pihak' ? 'kas' : 'hutang_pihak',
                                  fundingPartyName:
                                    row.fundingType === 'hutang_pihak'
                                      ? null
                                      : row.fundingPartyName || 'Indra',
                                })
                              }
                              className={cn(
                                'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                                row.fundingType === 'hutang_pihak'
                                  ? 'border-sky/35 bg-sky/10 text-sky'
                                  : 'border-line bg-surface text-mist',
                              )}
                            >
                              {row.fundingType === 'hutang_pihak'
                                ? `Hutang: ${row.fundingPartyName ?? 'Pihak'}`
                                : 'Kas'}
                            </button>
                          ) : (
                            <span className="text-[10px] text-mist">
                              ·{' '}
                              {row.fundingType === 'hutang_pihak'
                                ? `Hutang: ${row.fundingPartyName ?? 'Pihak'}`
                                : 'Kas'}
                            </span>
                          )}
                        </div>

                        {!rowLocked && projectRapOptions.length > 0 && (
                          <select
                            aria-label={`Pilih item RAP baris ${row.lineNumber}`}
                            value={row.rapItemId ?? ''}
                            onChange={(e) =>
                              onEditRow?.(row.rowId, { rapItemId: e.target.value ? e.target.value : null })
                            }
                            className="w-full rounded border border-line bg-panel px-1.5 py-0.5 text-[10px] text-bone"
                          >
                            <option value="">-- Di luar RAP (Tanpa centang) --</option>
                            {projectRapOptions.map((ri) => {
                              const pagu = Math.round((Number(ri.quantity) || 0) * (Number(ri.unit_price) || 0));
                              return (
                                <option key={ri.id} value={ri.id}>
                                  ☑ {ri.name} (RAP {formatRp(pagu)})
                                </option>
                              );
                            })}
                          </select>
                        )}

                        {row.rapItemName && (rowLocked || projectRapOptions.length === 0) && (
                          <div className="text-[10px] text-mist">
                            RAP: {row.rapItemName}
                            {row.rapPlannedTotal !== null ? ` (${formatRp(row.rapPlannedTotal)})` : ''}
                          </div>
                        )}
                        {row.rapItemName && !rowLocked && row.rapDiff !== null && row.rapDiff !== 0 && (
                          <div className="text-[10px] text-amber">
                            RAP {formatRp(row.rapPlannedTotal ?? 0)} ({row.rapDiff > 0 ? '+' : ''}
                            {formatRp(row.rapDiff)}, pagu RAP tetap utuh)
                          </div>
                        )}
                        {row.needsCheckReasons.length > 0 && !row.approved && (
                          <div className="text-[10px] text-amber leading-snug">
                            {row.needsCheckReasons.join(' · ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Usulan aturan kamus baru (J6) */}
      {isEditable && preview.suggestedRules.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface/60 px-2.5 py-2 text-[11px]">
          <span className="text-mist">Ingat kebiasaan ini?</span>
          {preview.suggestedRules.map((rule) => (
            <button
              key={rule.id}
              type="button"
              data-testid={`approve-rule-${rule.id}`}
              onClick={() => onApproveRuleSuggestion?.(rule)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald/40 bg-emerald/10 px-2 py-0.5 text-[10px] font-semibold text-emerald hover:bg-emerald hover:text-on-accent"
            >
              <Check className="h-3 w-3" />
              <span>{rule.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Tombol Aksi Utama & Undo */}
      {(status === 'menunggu' || status === 'sebagian_tercatat') && (
        <div className="space-y-2 pt-1">
          {status === 'sebagian_tercatat' && block.resultNote && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald/30 bg-emerald/5 px-3 py-2 text-xs">
              <span className="text-bone">{block.resultNote}</span>
              {block.undoGroupId && (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="realization-undo-btn"
                  onClick={() => onUndoRecorded?.(block.undoGroupId!)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-[11px] font-semibold text-bone hover:border-rose/40 hover:text-rose"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Batalkan yang sudah tercatat</span>
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || preview.readyCount === 0}
              data-testid="realization-approve-ready-btn"
              onClick={() => onApproveReady?.()}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors',
                preview.readyCount > 0 && !busy
                  ? 'bg-emerald text-on-accent hover:opacity-95'
                  : 'cursor-not-allowed bg-surface text-mist border border-line',
              )}
            >
              <Check className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? 'Mencatat realisasi…'
                  : status === 'sebagian_tercatat'
                    ? `Setujui sisa yang siap (${preview.readyCount} baris · ${formatRp(preview.readyTotalNominal)})`
                    : `Setujui semua yang siap (${preview.readyCount} baris · ${formatRp(preview.readyTotalNominal)})`}
              </span>
            </button>

            {preview.needsCheckCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setExpanded(true);
                  setFilterMode((m) => (m === 'needs_check' ? 'all' : 'needs_check'));
                }}
                className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-1.5 text-xs font-semibold text-amber hover:bg-amber/15"
              >
                {filterMode === 'needs_check'
                  ? 'Tampilkan semua baris'
                  : `Tinjau yang perlu dicek (${preview.needsCheckCount})`}
              </button>
            )}

            {status === 'menunggu' && (
              <button
                type="button"
                disabled={busy}
                data-testid="realization-cancel-preview-btn"
                onClick={() => onCancelPreview?.()}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-mist hover:text-bone"
              >
                <X className="h-3.5 w-3.5" />
                <span>Batalkan</span>
              </button>
            )}
          </div>
        </div>
      )}

      {status === 'tercatat' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald/30 bg-emerald/5 px-3 py-2 text-xs">
          <span className="text-bone">
            {block.resultNote ||
              `Tercatat ${block.recordedCount ?? preview.readyCount} realisasi (${formatRp(
                block.recordedTotal ?? preview.readyTotalNominal,
              )}).`}
          </span>
          {block.undoGroupId && (
            <button
              type="button"
              disabled={busy}
              data-testid="realization-undo-btn"
              onClick={() => onUndoRecorded?.(block.undoGroupId!)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1 text-xs font-semibold text-bone hover:border-rose/40 hover:text-rose"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Batalkan semua (Undo)</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
