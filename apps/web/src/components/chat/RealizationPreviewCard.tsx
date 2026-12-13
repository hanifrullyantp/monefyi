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
    return { label: 'Terbatas SDM', tone: 'border-amber-300 bg-amber-50 text-amber-800' };
  }
  switch (row.matchStatus) {
    case 'cocok_pas':
      return { label: '☑ Centang RAP (Pas)', tone: 'border-emerald-300 bg-emerald-50 text-emerald-800' };
    case 'cocok_selisih':
      return { label: '☑ Centang RAP (Selisih)', tone: 'border-amber-300 bg-amber-50 text-amber-800' };
    case 'non_proyek_sdm':
      return { label: 'Gaji SDM', tone: 'border-sky-300 bg-sky-50 text-sky-800' };
    case 'non_proyek_bisnis':
      return { label: 'Biaya Bisnis', tone: 'border-sky-300 bg-sky-50 text-sky-800' };
    case 'tanpa_rap':
    default:
      return { label: '☐ Di luar RAP', tone: 'border-slate-200 bg-slate-100 text-slate-700' };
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
        className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-slate-900 space-y-1.5"
      >
        <div className="flex items-center gap-1.5 font-semibold text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Catatan Ditolak Pengaman Data</span>
        </div>
        {preview.blockedReasons.map((reason, idx) => (
          <p key={idx} className="text-slate-700 leading-relaxed">
            {reason}
          </p>
        ))}
      </div>
    );
  }

  return (
    <div
      data-testid="chat-realization-preview-card"
      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-3"
    >
      {/* Header ringkas */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
              <Sparkles className="h-3 w-3" />
              Pratinjau Catat Realisasi
            </span>
            {status === 'tercatat' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Tercatat ({block.recordedCount ?? preview.readyCount} baris)
              </span>
            )}
            {status === 'sebagian_tercatat' && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                <CheckCircle2 className="h-3 w-3" />
                {approvedDoneCount} tercatat · {remainingUnapprovedCount} menunggu dicek
              </span>
            )}
            {status === 'diurungkan' && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                Sudah dibatalkan (Undo)
              </span>
            )}
            {status === 'dibatalkan' && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                Pratinjau ditutup
              </span>
            )}
          </div>
          <h4 className="mt-1 text-xs font-bold text-slate-900">
            {preview.rows.length} baris pratinjau · Total {formatRp(preview.totalNominal)}
          </h4>
          <p className="text-[11px] text-slate-600">
            Siap dicatat: <strong className="text-emerald-700">{preview.readyCount}</strong> ({formatRp(preview.readyTotalNominal)})
            {' · '}Perlu dicek: <strong className="text-amber-800">{preview.needsCheckCount}</strong>
            {' · '}Centang RAP: <strong className="text-slate-900">{preview.rapMatchedCount}/{preview.rows.length}</strong> ({preview.rapMatchRatePct}%)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-900"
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
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
          <span className="font-semibold text-slate-900">Konteks terbaca: </span>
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
              <div key={q.id} className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">{q.question}</p>
                  {q.helperText && <p className="mt-0.5 text-[11px] text-slate-700">{q.helperText}</p>}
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
                      className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white transition-colors"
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
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-800 hover:border-emerald-500',
                      )}
                    >
                      <Search className="h-3 w-3" />
                      <span>Lainnya / Cari proyek ({block.projects.length})</span>
                    </button>
                  )}
                </div>

                {pickerOpen && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                      <input
                        type="text"
                        value={projectSearchQuery}
                        onChange={(e) => setProjectSearchQuery(e.target.value)}
                        placeholder="Ketik nama proyek, nama owner/klien, atau lokasi…"
                        aria-label="Cari proyek berdasarkan nama, owner, atau lokasi"
                        className="w-full rounded-md border border-slate-300 bg-slate-50 py-1.5 pl-8 pr-7 text-[11px] text-slate-900 placeholder:text-slate-500 focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                      {projectSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setProjectSearchQuery('')}
                          aria-label="Bersihkan pencarian proyek"
                          className="absolute right-2 top-1.5 text-slate-500 hover:text-slate-900"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 rounded border border-slate-200">
                      {filteredProjectsForPicker.length === 0 ? (
                        <p className="p-2 text-[11px] text-slate-600">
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
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-emerald-50 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 truncate">{proj.name}</div>
                              {(proj.client_name || proj.location) && (
                                <div className="text-[10px] text-slate-600 truncate">
                                  {proj.client_name ? `Owner: ${proj.client_name}` : ''}
                                  {proj.client_name && proj.location ? ' · ' : ''}
                                  {proj.location ? `Lokasi: ${proj.location}` : ''}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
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
            <p className="text-[11px] text-slate-600 italic">{preview.summaryQuestionNote}</p>
          )}
        </div>
      )}

      {/* Filter tab */}
      {expanded && preview.rows.length > 3 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                filterMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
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
                filterMode === 'needs_check' ? 'bg-white text-amber-800 shadow-sm' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              Perlu dicek ({preview.needsCheckCount})
            </button>
          </div>
          <span className="text-[10px] text-slate-600">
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
                      ? 'border-emerald-300 bg-emerald-50'
                      : !row.readyToApprove
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-slate-200 bg-slate-50',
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
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
                        />
                      ) : (
                        <div className="font-semibold text-slate-900">{row.item}</div>
                      )}
                      {row.projectSplitRatioLabel && (
                        <span className="mt-0.5 inline-block text-[10px] font-medium text-emerald-700">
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
                      <span className="block text-[10px] text-slate-600">Tanggal</span>
                      {!rowLocked ? (
                        <input
                          type="date"
                          value={row.date}
                          aria-label={`Tanggal baris ${row.lineNumber}`}
                          onChange={(e) => onEditRow?.(row.rowId, { date: e.target.value })}
                          className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900"
                        />
                      ) : (
                        <span className="font-mono text-[11px] text-slate-900">{formatShortDate(row.date)}</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-600">Nominal</span>
                      {!rowLocked ? (
                        <div className="flex items-center rounded border border-slate-300 bg-white px-1.5 py-1">
                          <span className="mr-1 text-[10px] font-semibold text-slate-600">Rp</span>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={row.nominal}
                            aria-label={`Nominal baris ${row.lineNumber}`}
                            onChange={(e) => onEditRow?.(row.rowId, { nominal: Number(e.target.value) || 0 })}
                            className="w-full bg-transparent text-right font-mono text-[11px] font-semibold text-slate-900 focus:outline-none"
                          />
                        </div>
                      ) : (
                        <span className="block text-right font-mono text-[11px] font-semibold text-slate-900">
                          {row.salaryRestricted ? 'Terlindungi' : formatRp(row.nominal)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="block text-[10px] text-slate-600">Proyek / Owner</span>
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
                              ? 'border-slate-300 bg-white text-slate-900'
                              : 'border-amber-400 bg-amber-50 font-semibold text-amber-900',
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
                        <span className="text-[11px] text-slate-900">{row.projectName ?? 'Tanpa proyek'}</span>
                      )}
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-600">Kategori</span>
                      {!rowLocked ? (
                        <select
                          aria-label={`Kategori baris ${row.lineNumber}`}
                          value={row.category}
                          onChange={(e) =>
                            onEditRow?.(row.rowId, { category: e.target.value as RealizationCategory })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900"
                        >
                          {ALL_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-slate-900">{CATEGORY_LABELS[row.category]}</span>
                      )}
                    </div>
                  </div>

                  {!rowLocked && projectRapOptions.length > 0 && (
                    <div>
                      <span className="block text-[10px] text-slate-600">Tautan & Centang Item RAP</span>
                      <select
                        aria-label={`Item RAP baris ${row.lineNumber}`}
                        value={row.rapItemId ?? ''}
                        onChange={(e) =>
                          onEditRow?.(row.rowId, { rapItemId: e.target.value ? e.target.value : null })
                        }
                        className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900"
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
                    <span className="text-slate-600">
                      Dana:{' '}
                      <strong className="text-slate-900">
                        {row.fundingType === 'hutang_pihak'
                          ? `Hutang: ${row.fundingPartyName ?? 'Pihak'}`
                          : 'Kas'}
                      </strong>
                    </span>
                    {row.needsCheckReasons.length > 0 && !row.approved && (
                      <span className="text-amber-800 font-medium">{row.needsCheckReasons.join(' · ')}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tabel Desktop (>= 640px) */}
          <div className="hidden sm:block max-h-[380px] overflow-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-600">
                <tr>
                  <th className="px-2.5 py-2">Tanggal & Proyek</th>
                  <th className="px-2.5 py-2">Rincian Barang / Pekerjaan</th>
                  <th className="px-2.5 py-2 text-right">Nominal (Rp)</th>
                  <th className="px-2.5 py-2">Centang RAP & Dana</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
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
                          ? 'bg-emerald-50'
                          : !row.readyToApprove
                            ? 'bg-amber-50/70'
                            : 'hover:bg-slate-50',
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
                            className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900"
                          />
                        ) : (
                          <div className="font-mono text-slate-900">{formatShortDate(row.date)}</div>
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
                                ? 'border-slate-300 bg-white text-slate-900'
                                : 'border-amber-400 bg-amber-50 font-semibold text-amber-900',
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
                          <div className="font-medium text-slate-900">
                            {row.projectName ?? <span className="text-amber-800">Tanpa proyek</span>}
                          </div>
                        )}
                        {row.projectOwnerName &&
                          row.projectName &&
                          !row.projectName.toLowerCase().includes(row.projectOwnerName.toLowerCase()) && (
                            <div className="text-[10px] text-slate-600">Owner: {row.projectOwnerName}</div>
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
                            className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-900"
                          />
                        ) : (
                          <div className="font-medium text-slate-900">{row.item}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!rowLocked ? (
                            <select
                              aria-label={`Kategori baris ${row.lineNumber}`}
                              value={row.category}
                              onChange={(e) =>
                                onEditRow?.(row.rowId, { category: e.target.value as RealizationCategory })
                              }
                              className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-800"
                            >
                              {ALL_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[10px] text-slate-600">{CATEGORY_LABELS[row.category]}</span>
                          )}
                          {row.quantity !== null && (
                            <span className="text-[10px] text-slate-600">
                              · {row.quantity} {row.unit ?? ''}
                            </span>
                          )}
                          {row.projectSplitRatioLabel && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-medium text-emerald-800">
                              Proporsi {row.projectSplitRatioLabel}
                            </span>
                          )}
                        </div>
                        {row.subItems.length > 1 && (
                          <div className="text-[10px] text-slate-600">
                            {row.subItems.length} item: {row.subItems.map((s) => s.name).join(', ')}
                          </div>
                        )}
                      </td>

                      {/* Nominal */}
                      <td className="px-2.5 py-2 text-right whitespace-nowrap min-w-[125px]">
                        {!rowLocked ? (
                          <div className="inline-flex items-center rounded border border-slate-300 bg-white px-1.5 py-0.5">
                            <span className="mr-1 text-[10px] text-slate-600">Rp</span>
                            <input
                              type="number"
                              min={0}
                              step={500}
                              value={row.nominal}
                              aria-label={`Nominal baris ${row.lineNumber}`}
                              onChange={(e) =>
                                onEditRow?.(row.rowId, { nominal: Number(e.target.value) || 0 })
                              }
                              className="w-24 bg-transparent text-right font-mono text-[11px] font-semibold text-slate-900 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {row.salaryRestricted ? 'Terlindungi' : formatRp(row.nominal)}
                          </span>
                        )}
                        {!row.salaryRestricted && (
                          <div className="mt-0.5 font-mono text-[10px] text-slate-600">{formatRp(row.nominal)}</div>
                        )}
                      </td>

                      {/* Status RAP, Dropdown Centang RAP & Sumber Dana */}
                      <td className="px-2.5 py-2 space-y-1 min-w-[180px]">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={cn(
                              'inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                              row.approved
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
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
                                  ? 'border-sky-300 bg-sky-50 text-sky-900'
                                  : 'border-slate-300 bg-slate-50 text-slate-700',
                              )}
                            >
                              {row.fundingType === 'hutang_pihak'
                                ? `Hutang: ${row.fundingPartyName ?? 'Pihak'}`
                                : 'Kas'}
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-600">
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
                            className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] text-slate-900"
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
                          <div className="text-[10px] text-slate-600">
                            RAP: {row.rapItemName}
                            {row.rapPlannedTotal !== null ? ` (${formatRp(row.rapPlannedTotal)})` : ''}
                          </div>
                        )}
                        {row.rapItemName && !rowLocked && row.rapDiff !== null && row.rapDiff !== 0 && (
                          <div className="text-[10px] text-amber-800">
                            RAP {formatRp(row.rapPlannedTotal ?? 0)} ({row.rapDiff > 0 ? '+' : ''}
                            {formatRp(row.rapDiff)}, pagu RAP tetap utuh)
                          </div>
                        )}
                        {row.needsCheckReasons.length > 0 && !row.approved && (
                          <div className="text-[10px] text-amber-800 leading-snug">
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
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px]">
          <span className="text-slate-600">Ingat kebiasaan ini?</span>
          {preview.suggestedRules.map((rule) => (
            <button
              key={rule.id}
              type="button"
              data-testid={`approve-rule-${rule.id}`}
              onClick={() => onApproveRuleSuggestion?.(rule)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white"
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs">
              <span className="text-slate-900">{block.resultNote}</span>
              {block.undoGroupId && (
                <button
                  type="button"
                  disabled={busy}
                  data-testid="realization-undo-btn"
                  onClick={() => onUndoRecorded?.(block.undoGroupId!)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-rose-400 hover:text-rose-700"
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
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'cursor-not-allowed bg-slate-100 text-slate-500 border border-slate-200',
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
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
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
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" />
                <span>Batalkan</span>
              </button>
            )}
          </div>
        </div>
      )}

      {status === 'tercatat' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs">
          <span className="text-slate-900">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:border-rose-400 hover:text-rose-700"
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
