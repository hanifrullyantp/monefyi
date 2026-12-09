import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { ClarificationOption, RealizationCategory } from '@agent-core/realization/index';
import type {
  ChatActionCardBlock,
  ChatChartBlock,
  ChatRealizationPreviewBlock,
  ChatRichBlock,
  ChatScanDecisionBlock,
  ChatTableBlock,
} from '../../lib/chat/chatBlocks';
import { RealizationPreviewCard } from './RealizationPreviewCard';

interface ChatMessageBlocksProps {
  messageId: string;
  blocks: ChatRichBlock[];
  toolSteps?: Array<{ tool: string; summary: string; source?: string }>;
  sourceCitation?: string | null;
  onNavigateRoute: (route: string) => void;
  onSendPrompt: (prompt: string) => void;
  onApproveAction: (messageId: string, block: ChatActionCardBlock) => void;
  onCancelAction: (messageId: string, block: ChatActionCardBlock) => void;
  onDecideScan: (
    messageId: string,
    block: ChatScanDecisionBlock,
    decision: 'setuju' | 'selalu_setuju' | 'tunda_besok' | 'tunda_minggu'
  ) => void;
  onPrefillCommand: (text: string) => void;
  onUndoGroup: (messageId: string, undoGroupId: string) => void;
  onEditRealizationRow?: (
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
  onChooseRealizationClarification?: (
    messageId: string,
    blockId: string,
    questionId: string,
    option: ClarificationOption
  ) => void;
  onApproveRealizationBatch?: (messageId: string, block: ChatRealizationPreviewBlock) => void;
  onCancelRealizationBatch?: (messageId: string, blockId: string) => void;
  onUndoRealizationBatch?: (messageId: string, blockId: string, undoGroupId: string) => void;
  onApproveRealizationRule?: (
    messageId: string,
    blockId: string,
    ruleId: string,
    rule: { ruleType: 'category' | 'unit' | 'project_alias' | 'party_alias'; pattern: string; targetValue: string }
  ) => void;
  busyRealizationBlockIds?: Record<string, boolean>;
}

function renderFormattedInline(text: string): React.ReactNode {
  const parts = String(text ?? '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function downloadCsv(table: ChatTableBlock): void {
  const headers = table.columns.map((c) => `"${String(c.label).replace(/"/g, '""')}"`).join(',');
  const lines = table.rows.map((row) =>
    table.columns
      .map((c) => {
        const val = row[c.key] ?? '';
        return `"${String(val).replace(/"/g, '""')}"`;
      })
      .join(',')
  );
  const csv = [headers, ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = table.exportFileName || 'data-froyek.csv';
  link.click();
  URL.revokeObjectURL(url);
}

const TableBlockView: React.FC<{ block: ChatTableBlock }> = ({ block }) => {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const sortedRows = useMemo(() => {
    if (!sortKey) return block.rows;
    const copy = [...block.rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc
        ? String(av ?? '').localeCompare(String(bv ?? ''), 'id')
        : String(bv ?? '').localeCompare(String(av ?? ''), 'id');
    });
    return copy;
  }, [block.rows, sortKey, sortAsc]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{block.title}</div>
          {block.subtitle && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{block.subtitle}</div>
          )}
        </div>
        <button
          type="button"
          onClick={() => downloadCsv(block)}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-slate-50/90 text-[11px] text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
            <tr>
              {block.columns.map((col) => (
                <th key={col.key} className={`px-3 py-2 font-medium ${col.align === 'right' ? 'text-right' : ''}`}>
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    <span>{col.label}</span>
                    <ArrowDownUp className="h-3 w-3 opacity-50" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedRows.map((row, idx) => (
              <tr key={idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                {block.columns.map((col) => {
                  const val = row[col.key];
                  const formatted =
                    col.numeric && typeof val === 'number' ? val.toLocaleString('id-ID') : String(val ?? '-');
                  return (
                    <td
                      key={col.key}
                      className={`px-3 py-2 text-slate-700 dark:text-slate-200 ${
                        col.align === 'right' ? 'text-right tabular-nums' : ''
                      }`}
                    >
                      {formatted}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const ChartBlockView: React.FC<{ block: ChatChartBlock }> = ({ block }) => {
  const maxVal = Math.max(
    1,
    ...block.series.flatMap((s) => s.values.map((v) => Math.max(0, Number(v) || 0)))
  );
  const count = Math.max(1, block.labels.length);
  const chartW = Math.max(320, count * 38);
  const chartH = 148;
  const padX = 24;
  const padY = 18;
  const plotW = chartW - padX * 2;
  const plotH = chartH - padY * 2;

  return (
    <div className="my-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{block.title}</div>
          {block.subtitle && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{block.subtitle}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {block.series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      {block.kind === 'donut' ? (
        <div className="flex flex-wrap items-center gap-4 py-2">
          <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" role="img" aria-label={block.title}>
            <circle cx="60" cy="60" r="44" fill="none" stroke="#e2e8f0" strokeWidth="16" />
            {(() => {
              const vals = block.series[0]?.values ?? [];
              const sum = Math.max(1, vals.reduce((a, b) => a + Math.max(0, b), 0));
              const circ = 2 * Math.PI * 44;
              const colors = ['#2563eb', '#059669', '#d97706', '#e11d48', '#7c3aed'];
              let offset = 0;
              return vals.map((v, idx) => {
                const len = (Math.max(0, v) / sum) * circ;
                const el = (
                  <circle
                    key={idx}
                    cx="60"
                    cy="60"
                    r="44"
                    fill="none"
                    stroke={colors[idx % colors.length]}
                    strokeWidth="16"
                    strokeDasharray={`${len} ${circ - len}`}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 60 60)"
                  />
                );
                offset += len;
                return el;
              });
            })()}
          </svg>
          <div className="grid gap-1 text-xs">
            {block.labels.map((lbl, idx) => (
              <div key={lbl} className="flex items-center justify-between gap-4">
                <span className="text-slate-600 dark:text-slate-300">{lbl}</span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {block.series[0]?.values[idx] ?? 0} {block.unit || ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="h-40 w-full min-w-[300px]"
            role="img"
            aria-label={block.title}
          >
            <line
              x1={padX}
              y1={chartH - padY}
              x2={chartW - padX}
              y2={chartH - padY}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-700"
            />
            {block.kind === 'line'
              ? block.series.map((s) => {
                  const pts = block.labels
                    .map((_, i) => {
                      const x = padX + (count === 1 ? plotW / 2 : (i / (count - 1)) * plotW);
                      const y = chartH - padY - ((Math.max(0, s.values[i] ?? 0) / maxVal) * plotH);
                      return `${x},${y}`;
                    })
                    .join(' ');
                  return (
                    <polyline
                      key={s.name}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={pts}
                    />
                  );
                })
              : block.labels.map((lbl, i) => {
                  const groupW = plotW / count;
                  const barW = Math.max(6, Math.min(18, (groupW - 8) / Math.max(1, block.series.length)));
                  const baseX = padX + i * groupW + (groupW - barW * block.series.length) / 2;
                  return (
                    <g key={`${lbl}-${i}`}>
                      {block.series.map((s, si) => {
                        const v = Math.max(0, s.values[i] ?? 0);
                        const h = (v / maxVal) * plotH;
                        const x = baseX + si * barW;
                        const y = chartH - padY - h;
                        return (
                          <rect
                            key={s.name}
                            x={x}
                            y={y}
                            width={Math.max(4, barW - 2)}
                            height={Math.max(2, h)}
                            rx={3}
                            fill={s.color}
                          >
                            <title>{`${lbl} — ${s.name}: ${v} ${block.unit || ''}`}</title>
                          </rect>
                        );
                      })}
                      <text
                        x={padX + i * groupW + groupW / 2}
                        y={chartH - 4}
                        textAnchor="middle"
                        className="fill-slate-500 text-[9px]"
                      >
                        {lbl.slice(0, 8)}
                      </text>
                    </g>
                  );
                })}
          </svg>
        </div>
      )}
      {block.sourceLabel && (
        <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          Sumber: {block.sourceLabel}
        </div>
      )}
    </div>
  );
};

export const ChatMessageBlocks: React.FC<ChatMessageBlocksProps> = ({
  messageId,
  blocks,
  toolSteps = [],
  sourceCitation,
  onNavigateRoute,
  onSendPrompt,
  onApproveAction,
  onCancelAction,
  onDecideScan,
  onPrefillCommand,
  onUndoGroup,
  onEditRealizationRow,
  onChooseRealizationClarification,
  onApproveRealizationBatch,
  onCancelRealizationBatch,
  onUndoRealizationBatch,
  onApproveRealizationRule,
  busyRealizationBlockIds,
}) => {
  const [openDelayMenuFor, setOpenDelayMenuFor] = useState<string | null>(null);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
      {blocks.map((block, index) => {
        const key = block.id || `${block.type}-${index}`;
        switch (block.type) {
          case 'teks':
            return (
              <div key={key} className="whitespace-pre-line">
                {renderFormattedInline(block.content)}
              </div>
            );

          case 'tabel':
            return <TableBlockView key={key} block={block} />;

          case 'grafik':
            return <ChartBlockView key={key} block={block} />;

          case 'kartu_entitas':
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{block.title}</div>
                    {block.subtitle && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{block.subtitle}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateRoute(block.route)}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                  >
                    <span>{block.actionLabel || 'Buka'}</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
                {block.metrics && block.metrics.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {block.metrics.map((m) => (
                      <div
                        key={m.label}
                        className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/70"
                      >
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.label}</div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );

          case 'kartu_temuan':
            return (
              <div
                key={key}
                className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">{block.title}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-800">
                    {block.domainLabel} · {block.severityLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{block.reason}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {block.impactText && <span className="text-slate-500 dark:text-slate-400">{block.impactText}</span>}
                  {block.route && (
                    <button
                      type="button"
                      onClick={() => onNavigateRoute(block.route!)}
                      className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Lihat halaman terkait <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );

          case 'kartu_tindakan': {
            const done = block.status === 'selesai';
            const cancelled = block.status === 'dibatalkan';
            return (
              <div
                key={key}
                data-testid="chat-action-card"
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{block.title}</div>
                    <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{block.summary}</div>
                  </div>
                  {(block.isMoneyAction || block.isNeverAutonomous) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                      <ShieldAlert className="h-3 w-3" />
                      Perlu persetujuan manual
                    </span>
                  )}
                </div>
                <div className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                  {block.preview}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {done ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> Disetujui & dijalankan
                    </span>
                  ) : cancelled ? (
                    <span className="text-xs text-slate-500">Dibatalkan</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onApproveAction(messageId, block)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Setujui &amp; jalankan
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelAction(messageId, block)}
                        className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        Batal
                      </button>
                    </>
                  )}
                  {block.route && (
                    <button
                      type="button"
                      onClick={() => onNavigateRoute(block.route!)}
                      className="ml-auto inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      Buka menu <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          }

          case 'kartu_keputusan_scan': {
            const canAlways =
              block.allowAlwaysApprove &&
              !block.isMoneyAction &&
              !block.isNeverAutonomous &&
              block.reversible;
            const decided =
              block.status === 'disetujui' ||
              block.status === 'selalu_disetujui' ||
              block.status === 'ditunda' ||
              block.status === 'diabaikan';

            return (
              <div
                key={key}
                data-testid="chat-scan-decision-card"
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">{block.title}</div>
                    <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{block.explanation}</div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {block.agentName} · {block.itemCount} item
                  </span>
                </div>
                {block.impactText && (
                  <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{block.impactText}</div>
                )}

                {decided ? (
                  <div className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {block.status === 'selalu_disetujui'
                        ? 'Disetujui & aturan "Selalu setuju" aktif'
                        : block.status === 'ditunda'
                        ? block.remindLabel || 'Ditunda'
                        : 'Sudah disetujui'}
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDecideScan(messageId, block, 'setuju')}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Setuju
                    </button>
                    {canAlways && (
                      <button
                        type="button"
                        onClick={() => onDecideScan(messageId, block, 'selalu_setuju')}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Selalu setuju
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onPrefillCommand(`Terkait "${block.title}", tolong: `)}
                      className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Tambah perintah
                    </button>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenDelayMenuFor(openDelayMenuFor === block.decisionId ? null : block.decisionId)
                        }
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Tunda
                      </button>
                      {openDelayMenuFor === block.decisionId && (
                        <div className="absolute right-0 z-20 mt-1 w-36 rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenDelayMenuFor(null);
                              onDecideScan(messageId, block, 'tunda_besok');
                            }}
                            className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Besok
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenDelayMenuFor(null);
                              onDecideScan(messageId, block, 'tunda_minggu');
                            }}
                            className="block w-full rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Minggu depan
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          case 'progres':
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  {block.running ? <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                  <span>{block.title}</span>
                </div>
                <ul className="space-y-1 text-xs">
                  {block.steps.map((s) => (
                    <li key={s.label} className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          s.state === 'selesai'
                            ? 'bg-emerald-500'
                            : s.state === 'berjalan'
                            ? 'animate-pulse bg-blue-500'
                            : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                      <span>{s.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );

          case 'hasil_dengan_undo':
            return (
              <div
                key={key}
                data-testid="chat-undo-result-card"
                className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{block.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">{block.summary}</p>
                  </div>
                  {block.scoreBefore !== undefined &&
                    block.scoreAfter !== undefined &&
                    block.scoreBefore !== null &&
                    block.scoreAfter !== null && (
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-emerald-800 ring-1 ring-emerald-200 dark:bg-slate-900 dark:text-emerald-300 dark:ring-emerald-800">
                        Skor {block.scoreBefore} → {block.scoreAfter}
                      </span>
                    )}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {block.undone ? (
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Sudah dibatalkan (Undo)
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUndoGroup(messageId, block.undoGroupId)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {block.undoLabel || 'Batalkan'}
                    </button>
                  )}
                </div>
              </div>
            );

          case 'pertanyaan_dengan_tombol':
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{block.question}</div>
                {block.helperText && (
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{block.helperText}</p>
                )}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {block.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSendPrompt(opt.prompt)}
                      className={`inline-flex min-h-[38px] items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                        opt.variant === 'primary'
                          ? 'bg-blue-600 text-white hover:bg-blue-700'
                          : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            );

          case 'tautan_halaman':
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">{block.label}</div>
                  {block.description && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{block.description}</div>
                  )}
                  {(block.sourceLabel || block.updatedAt) && (
                    <div className="mt-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                      {block.sourceLabel ? `Sumber: ${block.sourceLabel}` : ''}
                      {block.updatedAt ? ` · Diperbarui ${block.updatedAt}` : ''}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateRoute(block.route)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Buka halaman <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            );

          case 'pratinjau_realisasi':
            return (
              <RealizationPreviewCard
                key={key}
                messageId={messageId}
                block={block}
                onEditRow={onEditRealizationRow ?? (() => undefined)}
                onChooseClarification={onChooseRealizationClarification ?? (() => undefined)}
                onApproveBatch={onApproveRealizationBatch ?? (() => undefined)}
                onCancelBatch={onCancelRealizationBatch ?? (() => undefined)}
                onUndoBatch={onUndoRealizationBatch ?? (() => undefined)}
                onApproveRule={onApproveRealizationRule ?? (() => undefined)}
                isBusy={Boolean(busyRealizationBlockIds?.[block.id ?? block.batchId])}
              />
            );

          default:
            return null;
        }
      })}

      {(toolSteps.length > 0 || sourceCitation) && (
        <details className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          <summary className="cursor-pointer select-none font-medium hover:text-slate-800 dark:hover:text-slate-200">
            Lihat langkah AI
          </summary>
          <div className="mt-1.5 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-900">
            {sourceCitation && <div>Rujukan: {sourceCitation}</div>}
            {toolSteps.map((step, i) => (
              <div key={i} className="font-mono text-[11px]">
                {i + 1}. {step.tool}: {step.summary}{step.source ? ` (${step.source})` : ''}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
};
