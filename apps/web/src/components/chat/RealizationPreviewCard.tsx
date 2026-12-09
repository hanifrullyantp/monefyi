import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Filter,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  type ClarificationOption,
  type RealizationCategory,
} from '@agent-core/realization/index';
import type { ChatRealizationPreviewBlock } from '../../lib/chat/chatBlocks';

interface RealizationPreviewCardProps {
  messageId: string;
  block: ChatRealizationPreviewBlock;
  onEditRow: (
    messageId: string,
    blockId: string,
    rowId: string,
    patch: Partial<{
      date: string;
      item: string;
      projectId: string | null;
      projectName: string | null;
      nominal: number;
      category: RealizationCategory;
      fundingType: 'kas' | 'hutang_pihak';
      fundingPartyName: string | null;
    }>
  ) => void;
  onChooseClarification: (
    messageId: string,
    blockId: string,
    questionId: string,
    option: ClarificationOption
  ) => void;
  onApproveBatch: (messageId: string, block: ChatRealizationPreviewBlock) => void;
  onCancelBatch: (messageId: string, blockId: string) => void;
  onUndoBatch: (messageId: string, blockId: string, undoGroupId: string) => void;
  onApproveRule: (
    messageId: string,
    blockId: string,
    ruleId: string,
    rule: { ruleType: 'category' | 'unit' | 'project_alias' | 'party_alias'; pattern: string; targetValue: string }
  ) => void;
  isBusy?: boolean;
}

const MATCH_LABEL: Record<string, { text: string; tone: string }> = {
  cocok_pas: { text: 'Cocok RAP', tone: 'bg-emerald-100 text-emerald-800' },
  cocok_selisih: { text: 'Cocok (selisih)', tone: 'bg-amber-100 text-amber-900' },
  tanpa_rap: { text: 'Tanpa RAP', tone: 'bg-slate-100 text-slate-700' },
  non_proyek_sdm: { text: 'SDM', tone: 'bg-indigo-100 text-indigo-800' },
  non_proyek_bisnis: { text: 'Bisnis', tone: 'bg-cyan-100 text-cyan-800' },
};

function fmtRp(n: number | null | undefined): string {
  return `Rp ${Math.round(Number(n) || 0).toLocaleString('id-ID')}`;
}

export const RealizationPreviewCard: React.FC<RealizationPreviewCardProps> = ({
  messageId,
  block,
  onEditRow,
  onChooseClarification,
  onApproveBatch,
  onCancelBatch,
  onUndoBatch,
  onApproveRule,
  isBusy = false,
}) => {
  const [onlyNeedsCheck, setOnlyNeedsCheck] = useState(false);
  const { preview } = block;
  const blockKey = block.id ?? block.batchId;
  const isFullyDone =
    block.status === 'tercatat' ||
    block.status === 'dibatalkan' ||
    block.status === 'diurungkan';
  const hasPartialDone = block.status === 'sebagian_tercatat';

  const fallbackPartyLabel = useMemo(
    () => preview.rows.find((r) => Boolean(r.fundingPartyName))?.fundingPartyName ?? 'Pihak Terkait',
    [preview.rows]
  );

  const attentionCount = useMemo(
    () => preview.rows.filter((r) => !r.approved && (!r.readyToApprove || r.needsCheck)).length,
    [preview.rows]
  );

  const visibleRows = useMemo(
    () =>
      onlyNeedsCheck
        ? preview.rows.filter((r) => !r.approved && (!r.readyToApprove || r.needsCheck))
        : preview.rows,
    [onlyNeedsCheck, preview.rows]
  );

  return (
    <div
      data-testid="realization-preview-card"
      className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      {/* Header Ringkasan */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            Pratinjau Catat Realisasi ({preview.rows.length} baris)
          </div>
          <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Total pratinjau: <span className="font-semibold text-slate-900 dark:text-white">{fmtRp(preview.totalNominal)}</span>
            {' · '}Siap dicatat: <span className="font-semibold text-emerald-700 dark:text-emerald-400">{preview.readyCount} baris ({fmtRp(preview.readyTotalNominal)})</span>
            {' · '}Perlu dicek: <span className="font-semibold text-amber-700 dark:text-amber-400">{preview.needsCheckCount}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOnlyNeedsCheck((v) => !v)}
          className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            onlyNeedsCheck
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          Tinjau yang perlu dicek ({attentionCount})
        </button>
      </div>

      {/* Info otomatis */}
      {preview.inheritedContextSummary.length > 0 && (
        <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          Info otomatis: {preview.inheritedContextSummary.slice(0, 3).join(' · ')}
        </div>
      )}

      {/* Status persetujuan sebagian + tombol Undo cepat sambil menyelesaikan sisa baris */}
      {hasPartialDone && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {block.resultSummary ||
                `Tercatat ${block.approvedCount ?? 0} baris, ${fmtRp(block.approvedTotalNominal)}. Lengkapi sisa di bawah ini lalu setujui.`}
            </span>
          </div>
          {block.undoGroupId && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onUndoBatch(messageId, blockKey, block.undoGroupId!)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Batalkan semua (Undo)
            </button>
          )}
        </div>
      )}

      {/* Pertanyaan Klarifikasi Maks 3 dengan Tombol */}
      {!isFullyDone && preview.questions.length > 0 && (
        <div className="space-y-2">
          {preview.questions.map((q) => (
            <div
              key={q.id}
              data-testid={`clarification-${q.id}`}
              className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 dark:border-amber-900/70 dark:bg-amber-950/30"
            >
              <div className="text-xs font-semibold text-amber-950 dark:text-amber-100">{q.question}</div>
              {q.helperText && <div className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">{q.helperText}</div>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {q.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChooseClarification(messageId, blockKey, q.id, opt)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-800 dark:text-white"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {preview.summaryQuestionNote && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{preview.summaryQuestionNote}</div>
          )}
        </div>
      )}

      {/* Daftar Kartu Mobile (< sm) agar semua kolom terbaca & bisa diedit tanpa geser samping */}
      <div className="max-h-[420px] space-y-2 overflow-y-auto sm:hidden">
        {visibleRows.map((row) => {
          const badge = row.approved
            ? { text: 'Sudah dicatat', tone: 'bg-emerald-100 text-emerald-800' }
            : MATCH_LABEL[row.matchStatus] ?? MATCH_LABEL.tanpa_rap;
          const rowLocked = isFullyDone || Boolean(row.approved);
          return (
            <div
              key={`mob-${row.rowId}`}
              className={`space-y-2 rounded-xl border p-2.5 text-xs ${
                row.approved
                  ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20'
                  : row.needsCheck && !row.readyToApprove
                  ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/20'
                  : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
                  {badge.text}
                </span>
                <button
                  type="button"
                  disabled={rowLocked || row.salaryRestricted}
                  title="Klik untuk beralih antara Kas dan Hutang Pihak"
                  onClick={() =>
                    onEditRow(messageId, blockKey, row.rowId, {
                      fundingType: row.fundingType === 'hutang_pihak' ? 'kas' : 'hutang_pihak',
                      fundingPartyName:
                        row.fundingType === 'hutang_pihak' ? null : (row.fundingPartyName ?? fallbackPartyLabel),
                    })
                  }
                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    row.fundingType === 'hutang_pihak'
                      ? 'bg-purple-100 text-purple-900'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {row.fundingType === 'hutang_pihak' ? `Hutang: ${row.fundingPartyName}` : 'Kas'}
                </button>
              </div>

              <input
                type="text"
                disabled={rowLocked || row.salaryRestricted}
                aria-label={`Barang mobile ${row.lineNumber}`}
                value={row.item}
                onChange={(e) => onEditRow(messageId, blockKey, row.rowId, { item: e.target.value })}
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              />

              <div className="grid grid-cols-2 gap-1.5">
                <div>
                  <div className="flex items-center rounded-lg border border-slate-200 bg-white px-2 dark:border-slate-700 dark:bg-slate-900">
                    <span className="text-[11px] font-medium text-slate-500">Rp</span>
                    <input
                      type="number"
                      disabled={rowLocked || row.salaryRestricted}
                      aria-label={`Nominal mobile ${row.item}`}
                      value={row.salaryRestricted ? 0 : row.nominal}
                      onChange={(e) =>
                        onEditRow(messageId, blockKey, row.rowId, {
                          nominal: Number(e.target.value) || 0,
                        })
                      }
                      className="min-h-[36px] w-full bg-transparent px-1 py-1 text-right font-mono text-xs font-semibold tabular-nums focus:outline-none"
                    />
                  </div>
                  <div className="mt-0.5 text-right text-[10px] text-slate-500">
                    {row.salaryRestricted ? 'Terlindungi SDM' : fmtRp(row.nominal)}
                  </div>
                </div>
                <input
                  type="date"
                  disabled={rowLocked}
                  aria-label={`Tanggal mobile ${row.item}`}
                  value={row.date}
                  onChange={(e) => onEditRow(messageId, blockKey, row.rowId, { date: e.target.value })}
                  className="min-h-[38px] w-full self-start rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                />
                <select
                  disabled={rowLocked}
                  aria-label={`Proyek mobile ${row.item}`}
                  value={row.projectId ?? ''}
                  onChange={(e) => {
                    const pid = e.target.value || null;
                    const proj = block.projects.find((p) => p.id === pid);
                    onEditRow(messageId, blockKey, row.rowId, {
                      projectId: pid,
                      projectName: proj?.name ?? null,
                    });
                  }}
                  className={`min-h-[38px] w-full rounded-lg border px-2 py-1 text-[11px] font-medium dark:bg-slate-900 ${
                    !row.projectId ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white dark:border-slate-700'
                  }`}
                >
                  <option value="">Pilih proyek…</option>
                  {block.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  disabled={rowLocked || row.salaryRestricted}
                  aria-label={`Kategori mobile ${row.item}`}
                  value={row.category}
                  onChange={(e) =>
                    onEditRow(messageId, blockKey, row.rowId, {
                      category: e.target.value as RealizationCategory,
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                >
                  {(Object.keys(CATEGORY_LABELS) as RealizationCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              {row.needsCheck && !row.approved && row.needsCheckReasons.length > 0 && (
                <div className="space-y-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  {row.needsCheckReasons.slice(0, 3).map((reason, idx) => (
                    <div key={idx} className="flex items-start gap-1">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tabel Pratinjau Desktop (>= sm): seluruh kolom utama terlihat tanpa terpotong */}
      <div className="hidden max-h-[420px] overflow-auto rounded-xl border border-slate-200 sm:block dark:border-slate-700">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <tr>
              <th className="px-2.5 py-2">Tanggal &amp; Proyek</th>
              <th className="px-2.5 py-2">Barang &amp; Kategori</th>
              <th className="px-2.5 py-2 text-right">Nominal (Rp)</th>
              <th className="px-2.5 py-2">Status Anggaran (RAP)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleRows.map((row) => {
              const badge = row.approved
                ? { text: 'Sudah dicatat', tone: 'bg-emerald-100 text-emerald-800' }
                : MATCH_LABEL[row.matchStatus] ?? MATCH_LABEL.tanpa_rap;
              const rowLocked = isFullyDone || Boolean(row.approved);
              return (
                <tr
                  key={row.rowId}
                  className={
                    row.approved
                      ? 'bg-emerald-50/30 dark:bg-emerald-950/15'
                      : row.needsCheck && !row.readyToApprove
                      ? 'bg-amber-50/40 dark:bg-amber-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="px-2 py-2 align-top">
                    <div className="flex flex-col gap-1">
                      <input
                        type="date"
                        disabled={rowLocked}
                        aria-label={`Tanggal ${row.item}`}
                        value={row.date}
                        onChange={(e) => onEditRow(messageId, blockKey, row.rowId, { date: e.target.value })}
                        className="w-[116px] rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                      />
                      <select
                        disabled={rowLocked}
                        aria-label={`Proyek ${row.item}`}
                        value={row.projectId ?? ''}
                        onChange={(e) => {
                          const pid = e.target.value || null;
                          const proj = block.projects.find((p) => p.id === pid);
                          onEditRow(messageId, blockKey, row.rowId, {
                            projectId: pid,
                            projectName: proj?.name ?? null,
                          });
                        }}
                        className={`w-[116px] rounded-lg border px-1.5 py-1 text-[11px] font-medium dark:bg-slate-900 ${
                          !row.projectId ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white dark:border-slate-700'
                        }`}
                      >
                        <option value="">Pilih proyek…</option>
                        {block.projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="px-2 py-2 align-top">
                    <div className="space-y-1">
                      <input
                        type="text"
                        disabled={rowLocked || row.salaryRestricted}
                        aria-label={`Barang ${row.lineNumber}`}
                        value={row.item}
                        onChange={(e) => onEditRow(messageId, blockKey, row.rowId, { item: e.target.value })}
                        className="w-full min-w-[140px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          disabled={rowLocked || row.salaryRestricted}
                          aria-label={`Kategori ${row.item}`}
                          value={row.category}
                          onChange={(e) =>
                            onEditRow(messageId, blockKey, row.rowId, {
                              category: e.target.value as RealizationCategory,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                        >
                          {(Object.keys(CATEGORY_LABELS) as RealizationCategory[]).map((cat) => (
                            <option key={cat} value={cat}>
                              {CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                        {row.quantity != null && (
                          <span className="text-[11px] text-slate-600 dark:text-slate-300">
                            {`${row.quantity} ${row.unit ?? ''}`.trim()}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={rowLocked || row.salaryRestricted}
                          title="Dibayar sebagai hutang pihak (bukan pengeluaran kas ganda). Klik untuk beralih."
                          onClick={() =>
                            onEditRow(messageId, blockKey, row.rowId, {
                              fundingType: row.fundingType === 'hutang_pihak' ? 'kas' : 'hutang_pihak',
                              fundingPartyName:
                                row.fundingType === 'hutang_pihak' ? null : (row.fundingPartyName ?? fallbackPartyLabel),
                            })
                          }
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                            row.fundingType === 'hutang_pihak'
                              ? 'bg-purple-100 text-purple-900 hover:bg-purple-200'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {row.fundingType === 'hutang_pihak' ? `Hutang: ${row.fundingPartyName}` : 'Kas'}
                        </button>
                      </div>
                      {row.projectSplitRatioLabel && (
                        <div className="text-[10px] text-blue-700 dark:text-blue-300">
                          Porsi proporsi: {row.projectSplitRatioLabel}
                        </div>
                      )}
                      {row.subItems.length > 1 && (
                        <div className="text-[10px] text-slate-500">
                          Rincian: {row.subItems.map((s) => s.raw).join(' · ')}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2 align-top text-right">
                    <div className="ml-auto flex w-[112px] items-center rounded-lg border border-slate-200 bg-white px-1.5 dark:border-slate-700 dark:bg-slate-900">
                      <span className="text-[10px] font-medium text-slate-400">Rp</span>
                      <input
                        type="number"
                        disabled={rowLocked || row.salaryRestricted}
                        aria-label={`Nominal ${row.item}`}
                        value={row.salaryRestricted ? 0 : row.nominal}
                        onChange={(e) =>
                          onEditRow(messageId, blockKey, row.rowId, {
                            nominal: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full bg-transparent px-1 py-1 text-right font-mono text-xs font-semibold tabular-nums focus:outline-none"
                      />
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {row.salaryRestricted ? 'Terlindungi' : fmtRp(row.nominal)}
                    </div>
                  </td>
                  <td className="px-2 py-2 align-top">
                    <div className="flex max-w-[165px] flex-col gap-1">
                      <span className={`inline-block w-fit rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
                        {badge.text}
                      </span>
                      {row.rapPlannedTotal !== null && (
                        <span className="text-[10px] text-slate-500">
                          RAP {fmtRp(row.rapPlannedTotal)} · selisih {fmtRp(row.rapDiff)}
                        </span>
                      )}
                      {row.needsCheck && !row.approved && row.needsCheckReasons.slice(0, 3).map((reason, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-start gap-1 text-[10px] font-medium text-amber-800 dark:text-amber-300"
                        >
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>{reason}</span>
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Usulan Aturan Baru J6 (hanya aktif jika pemilik setujui) */}
      {preview.suggestedRules.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50">
          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
          <span className="font-medium text-slate-700 dark:text-slate-200">Usulan aturan:</span>
          {preview.suggestedRules.map((rule) => {
            const approved = (block.approvedRuleIds ?? []).includes(rule.id);
            return (
              <button
                key={rule.id}
                type="button"
                disabled={approved || isBusy}
                onClick={() =>
                  onApproveRule(messageId, blockKey, rule.id, {
                    ruleType: rule.ruleType,
                    pattern: rule.pattern,
                    targetValue: rule.targetValue,
                  })
                }
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                  approved
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'border border-blue-200 bg-white text-blue-800 hover:bg-blue-50'
                }`}
              >
                {approved ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                {approved ? `Aturan aktif: ${rule.pattern}` : rule.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Footer Persetujuan & Undo */}
      {isFullyDone ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {block.status === 'dibatalkan'
                ? 'Pencatatan dibatalkan; tidak ada data yang ditulis.'
                : block.status === 'diurungkan'
                ? 'Pencatatan kelompok sudah dibatalkan (Undo).'
                : block.resultSummary || `Tercatat ${block.approvedCount ?? 0} baris, ${fmtRp(block.approvedTotalNominal)}.`}
            </span>
          </div>
          {block.status === 'tercatat' && block.undoGroupId && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onUndoBatch(messageId, blockKey, block.undoGroupId!)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Batalkan semua (Undo)
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={preview.readyCount === 0 || isBusy}
            onClick={() => onApproveBatch(messageId, block)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Check className="h-4 w-4" />
            {isBusy
              ? 'Sedang mencatat…'
              : hasPartialDone
              ? `Setujui sisa yang siap (${preview.readyCount} · ${fmtRp(preview.readyTotalNominal)})`
              : `Setujui semua yang siap (${preview.readyCount} · ${fmtRp(preview.readyTotalNominal)})`}
          </button>
          {!hasPartialDone && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onCancelBatch(messageId, blockKey)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <XCircle className="h-4 w-4 text-slate-400" />
              Batalkan
            </button>
          )}
        </div>
      )}
    </div>
  );
};
