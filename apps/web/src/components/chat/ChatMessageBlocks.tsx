import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type {
  ClarificationOption,
  RealizationCategory,
  RuleSuggestion,
} from '@agent-core/realization';
import type {
  ChatActionCardBlock,
  ChatChartBlock,
  ChatRichBlock,
  ChatScanDecisionBlock,
  ChatTableBlock,
} from '../../lib/chat/chatBlocks';
import { cn } from '../../lib/utils';
import { RealizationPreviewCard } from './RealizationPreviewCard';

export interface ChatMessageBlocksProps {
  messageId: string;
  blocks: readonly ChatRichBlock[];
  readOnlyMode?: boolean;
  realizationBusy?: boolean;
  onNavigate?: (route: string) => void;
  onSendPrompt?: (prompt: string) => void;
  onApproveActionCard?: (messageId: string, block: ChatActionCardBlock) => void;
  onCancelActionCard?: (messageId: string, actionId: string) => void;
  onScanDecision?: (
    messageId: string,
    block: ChatScanDecisionBlock,
    decision: 'setuju' | 'selalu_setuju' | 'tunda_besok' | 'tunda_minggu'
  ) => void;
  onUndoGroup?: (messageId: string, undoGroupId: string) => void;
  onEditRealizationRow?: (
    messageId: string,
    batchId: string,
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
    }>
  ) => void;
  onRealizationClarifyOption?: (
    messageId: string,
    batchId: string,
    questionId: string,
    option: ClarificationOption
  ) => void;
  onApproveRealizationBatch?: (messageId: string, batchId: string) => void;
  onCancelRealizationBatch?: (messageId: string, batchId: string) => void;
  onUndoRealizationBatch?: (messageId: string, batchId: string, undoGroupId: string) => void;
  onApproveRealizationRule?: (messageId: string, batchId: string, rule: RuleSuggestion) => void;
}

function renderFormattedText(raw: string): React.ReactNode {
  const lines = String(raw ?? '').split('\n');
  return lines.map((line, idx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={idx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={pIdx} className="font-semibold text-slate-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <span key={pIdx}>{part}</span>;
        })}
        {idx < lines.length - 1 && <br />}
      </span>
    );
  });
}

function downloadTableCsv(block: ChatTableBlock): void {
  const header = block.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');
  const body = block.rows
    .map((row) =>
      block.columns
        .map((c) => {
          const val = row[c.key] ?? '';
          return `"${String(val).replace(/"/g, '""')}"`;
        })
        .join(',')
    )
    .join('\n');
  const csv = `${header}\n${body}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = block.exportFileName || 'data-froyek.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function TableBlockView({ block }: { block: ChatTableBlock }) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(false);

  const sortedRows = useMemo(() => {
    if (!sortKey) return block.rows;
    const col = block.columns.find((c) => c.key === sortKey);
    return [...block.rows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (col?.numeric) {
        return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
      }
      return sortAsc
        ? String(av ?? '').localeCompare(String(bv ?? ''), 'id')
        : String(bv ?? '').localeCompare(String(av ?? ''), 'id');
    });
  }, [block.rows, block.columns, sortKey, sortAsc]);

  return (
    <div
      data-testid="chat-block-table"
      className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 bg-slate-50">
        <div>
          <h4 className="text-xs font-bold text-slate-900">{block.title}</h4>
          {block.subtitle && <p className="text-[11px] text-slate-600">{block.subtitle}</p>}
        </div>
        <button
          type="button"
          data-testid="chat-table-export-csv"
          onClick={() => downloadTableCsv(block)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:border-emerald-500 hover:text-emerald-700 transition-colors"
        >
          <Download className="h-3 w-3" />
          <span>Unduh CSV</span>
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-600">
              {block.columns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => {
                    if (sortKey === col.key) setSortAsc(!sortAsc);
                    else {
                      setSortKey(col.key);
                      setSortAsc(false);
                    }
                  }}
                  className={cn(
                    'cursor-pointer select-none px-3.5 py-2 font-semibold hover:text-slate-900',
                    col.align === 'right' ? 'text-right' : 'text-left'
                  )}
                >
                  {col.label}
                  {sortKey === col.key ? (sortAsc ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sortedRows.map((row, idx) => (
              <tr key={idx} className="hover:bg-slate-50 transition-colors">
                {block.columns.map((col) => {
                  const val = row[col.key];
                  const formatted =
                    col.numeric && typeof val === 'number'
                      ? val.toLocaleString('id-ID')
                      : String(val ?? '-');
                  return (
                    <td
                      key={col.key}
                      className={cn(
                        'px-3.5 py-2 text-slate-900',
                        col.align === 'right' ? 'text-right font-mono tabular-nums' : 'text-left'
                      )}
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
}

function ChartBlockView({ block }: { block: ChatChartBlock }) {
  const allValues = block.series.flatMap((s) => s.values);
  const maxVal = Math.max(1, ...allValues);
  const width = 460;
  const height = 160;
  const padLeft = 36;
  const padBottom = 26;
  const padTop = 14;
  const plotW = width - padLeft - 14;
  const plotH = height - padTop - padBottom;
  const count = Math.max(1, block.labels.length);
  const groupW = plotW / count;

  return (
    <div
      data-testid="chat-block-chart"
      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900">{block.title}</h4>
          {block.subtitle && <p className="text-[11px] text-slate-600">{block.subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          {block.series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.name}</span>
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-40 overflow-visible"
        role="img"
        aria-label={block.title}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + plotH - ratio * plotH;
          const labelVal = Math.round(ratio * maxVal);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                x2={width - 10}
                y1={y}
                y2={y}
                stroke="currentColor"
                className="text-slate-200"
                strokeDasharray="3 3"
                strokeWidth="0.8"
              />
              <text
                x={padLeft - 5}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-600 text-[9px] font-mono"
              >
                {labelVal}
              </text>
            </g>
          );
        })}

        {block.labels.map((lbl, idx) => {
          const gx = padLeft + idx * groupW;
          const sCount = Math.max(1, block.series.length);
          const barW = Math.max(4, Math.min(20, (groupW - 8) / sCount));
          const showLabel = count <= 8 || idx % Math.ceil(count / 7) === 0;
          return (
            <g key={`${lbl}-${idx}`}>
              {block.series.map((s, sIdx) => {
                const v = Math.max(0, Number(s.values[idx]) || 0);
                const h = (v / maxVal) * plotH;
                const x = gx + 4 + sIdx * (barW + 2);
                const y = padTop + plotH - h;
                return (
                  <rect
                    key={s.name}
                    x={x}
                    y={y}
                    width={barW}
                    height={Math.max(1.5, h)}
                    rx={2}
                    fill={s.color}
                  >
                    <title>{`${lbl} · ${s.name}: ${v.toLocaleString('id-ID')} ${block.unit || ''}`}</title>
                  </rect>
                );
              })}
              {showLabel && (
                <text
                  x={gx + groupW / 2}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-slate-600 text-[9px]"
                >
                  {lbl}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {block.sourceLabel && (
        <div className="text-[10px] text-slate-600">Sumber: {block.sourceLabel}</div>
      )}
    </div>
  );
}

function ScanDecisionCard({
  messageId,
  block,
  readOnlyMode,
  onScanDecision,
  onSendPrompt,
  onNavigate,
}: {
  messageId: string;
  block: ChatScanDecisionBlock;
  readOnlyMode?: boolean;
  onScanDecision?: ChatMessageBlocksProps['onScanDecision'];
  onSendPrompt?: (prompt: string) => void;
  onNavigate?: (route: string) => void;
}) {
  const [addingNote, setAddingNote] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const [showSnoozeMenu, setShowSnoozeMenu] = useState(false);

  const isResolved = block.status !== 'menunggu';
  const canShowAlways =
    block.allowAlwaysApprove && !block.isMoneyAction && !block.isNeverAutonomous && block.reversible;

  return (
    <div
      data-testid={`chat-scan-decision-${block.clusterKey}`}
      className={cn(
        'rounded-xl border p-3.5 transition-colors space-y-2.5',
        isResolved ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white shadow-sm'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {block.agentName && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                {block.agentName}
              </span>
            )}
            {block.isMoneyAction && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-300">
                Wajib persetujuan Anda
              </span>
            )}
          </div>
          <h4 className="text-xs font-bold text-slate-900">{block.title}</h4>
          <p className="text-xs text-slate-600 leading-relaxed">{block.explanation}</p>
          {block.impactText && (
            <p className="text-[11px] font-semibold text-slate-900 pt-0.5">{block.impactText}</p>
          )}
        </div>
        {block.route && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate(block.route!)}
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:text-slate-900"
          >
            <span>Lihat</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
        )}
      </div>

      {isResolved ? (
        <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>
            {block.status === 'selalu_disetujui'
              ? 'Disetujui & diingat untuk pemindaian berikutnya'
              : block.status === 'ditunda'
                ? block.remindLabel || 'Ditunda sementara'
                : 'Sudah disetujui'}
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={readOnlyMode}
              data-testid={`scan-approve-${block.clusterKey}`}
              onClick={() => onScanDecision?.(messageId, block, 'setuju')}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Setuju</span>
            </button>

            {canShowAlways && (
              <button
                type="button"
                disabled={readOnlyMode}
                data-testid={`scan-always-${block.clusterKey}`}
                onClick={() => onScanDecision?.(messageId, block, 'selalu_setuju')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-45"
              >
                <Sparkles className="h-3 w-3" />
                <span>Selalu setuju</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAddingNote((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>Tambah perintah</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSnoozeMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Tunda</span>
              </button>
              {showSnoozeMenu && (
                <div className="absolute left-0 top-full z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSnoozeMenu(false);
                      onScanDecision?.(messageId, block, 'tunda_besok');
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100"
                  >
                    Ingatkan besok
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSnoozeMenu(false);
                      onScanDecision?.(messageId, block, 'tunda_minggu');
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100"
                  >
                    Ingatkan minggu depan
                  </button>
                </div>
              )}
            </div>
          </div>

          {addingNote && (
            <div className="flex items-center gap-1.5 pt-1">
              <input
                type="text"
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Tulis arahan tambahan untuk hal ini…"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-500 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = customNote.trim();
                  if (!clean) return;
                  setAddingNote(false);
                  setCustomNote('');
                  onSendPrompt?.(`Terkait "${block.title}": ${clean}`);
                }}
                className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Kirim
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ChatMessageBlocks({
  messageId,
  blocks,
  readOnlyMode,
  realizationBusy,
  onNavigate,
  onSendPrompt,
  onApproveActionCard,
  onCancelActionCard,
  onScanDecision,
  onUndoGroup,
  onEditRealizationRow,
  onRealizationClarifyOption,
  onApproveRealizationBatch,
  onCancelRealizationBatch,
  onUndoRealizationBatch,
  onApproveRealizationRule,
}: ChatMessageBlocksProps) {
  return (
    <div className="space-y-2.5">
      {blocks.map((block, index) => {
        const key = block.id || `${block.type}-${index}`;

        if (block.type === 'teks') {
          return (
            <div key={key} className="text-[13px] leading-relaxed text-slate-900">
              {renderFormattedText(block.content)}
            </div>
          );
        }

        if (block.type === 'tabel') {
          return <TableBlockView key={key} block={block} />;
        }

        if (block.type === 'grafik') {
          return <ChartBlockView key={key} block={block} />;
        }

        if (block.type === 'kartu_entitas') {
          return (
            <div
              key={key}
              data-testid="chat-block-entity-card"
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{block.title}</h4>
                  {block.subtitle && <p className="text-[11px] text-slate-600">{block.subtitle}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate?.(block.route)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <span>{block.actionLabel || 'Buka'}</span>
                  <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {block.metrics.map((m) => (
                  <div key={m.label} className="rounded-lg bg-slate-50 px-2.5 py-1.5 border border-slate-200">
                    <div className="text-[10px] text-slate-600">{m.label}</div>
                    <div className="text-xs font-bold text-slate-900 tabular-nums">{m.value}</div>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'kartu_temuan') {
          return (
            <div
              key={key}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 border border-slate-200">
                    {block.domainLabel}
                  </span>
                  <span className="text-[10px] font-medium text-emerald-700">{block.severityLabel}</span>
                </div>
                <div className="text-xs font-semibold text-slate-900">{block.title}</div>
                <div className="text-[11px] text-slate-600">{block.reason}</div>
                {block.impactText && (
                  <div className="text-[11px] font-medium text-amber-800">{block.impactText}</div>
                )}
              </div>
              {block.route && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate(block.route!)}
                  className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:text-slate-900"
                >
                  Buka
                </button>
              )}
            </div>
          );
        }

        if (block.type === 'kartu_tindakan') {
          const waiting = block.status === 'menunggu';
          return (
            <div
              key={key}
              data-testid="chat-block-action-card"
              className="rounded-xl border border-emerald-300 bg-white p-3.5 shadow-sm space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {block.agentName && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                        {block.agentName}
                      </span>
                    )}
                    {block.isMoneyAction && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        Transaksi Uang · Wajib Izin
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs font-bold text-slate-900">{block.title}</h4>
                  <p className="text-xs text-slate-600">{block.summary}</p>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-800 font-mono">
                {block.preview}
              </div>

              {waiting ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={readOnlyMode}
                    data-testid="chat-action-approve-btn"
                    onClick={() => onApproveActionCard?.(messageId, block)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-45"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Setujui & jalankan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelActionCard?.(messageId, block.actionId)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{block.status === 'dibatalkan' ? 'Dibatalkan' : 'Sudah disetujui & dijalankan'}</span>
                </div>
              )}
            </div>
          );
        }

        if (block.type === 'kartu_keputusan_scan') {
          return (
            <ScanDecisionCard
              key={key}
              messageId={messageId}
              block={block}
              readOnlyMode={readOnlyMode}
              onScanDecision={onScanDecision}
              onSendPrompt={onSendPrompt}
              onNavigate={onNavigate}
            />
          );
        }

        if (block.type === 'pertanyaan_dengan_tombol') {
          return (
            <div
              key={key}
              data-testid="chat-block-prompt-options"
              className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900">{block.question}</p>
                {block.helperText && <p className="text-[11px] text-slate-600 mt-0.5">{block.helperText}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {block.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`chat-prompt-opt-${opt.id}`}
                    onClick={() => onSendPrompt?.(opt.prompt)}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                      opt.variant === 'primary'
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-300 bg-white text-slate-800 hover:border-emerald-500'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'progres') {
          return (
            <div
              key={key}
              data-testid="chat-block-progress"
              className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                {block.running && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />}
                <span>{block.title}</span>
              </div>
              <div className="space-y-1">
                {block.steps.map((st, sIdx) => (
                  <div key={sIdx} className="flex items-center gap-2 text-[11px] text-slate-600">
                    <span
                      className={cn(
                        'inline-block h-2 w-2 rounded-full',
                        st.state === 'selesai'
                          ? 'bg-emerald-600'
                          : st.state === 'berjalan'
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-slate-300'
                      )}
                    />
                    <span className={st.state === 'selesai' ? 'text-slate-900 font-medium' : ''}>{st.label}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'hasil_dengan_undo') {
          return (
            <div
              key={key}
              data-testid="chat-block-undo-result"
              className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>{block.title}</span>
                  </div>
                  <p className="text-xs text-slate-700">{block.summary}</p>
                  {typeof block.scoreBefore === 'number' && typeof block.scoreAfter === 'number' && (
                    <p className="text-[11px] font-semibold text-emerald-800">
                      Skor kesehatan: {block.scoreBefore}/100 → {block.scoreAfter}/100
                    </p>
                  )}
                </div>

                {block.undone ? (
                  <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
                    Sudah dibatalkan
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid="chat-undo-action-btn"
                    onClick={() => onUndoGroup?.(messageId, block.undoGroupId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:border-rose-400 hover:text-rose-700 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{block.undoLabel || 'Batalkan'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        }

        if (block.type === 'tautan_halaman') {
          return (
            <div
              key={key}
              data-testid="chat-block-page-link"
              className="rounded-xl border border-slate-200 bg-white p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-semibold text-slate-900">{block.label}</div>
                {block.description && (
                  <p className="text-[11px] text-slate-600 line-clamp-2">{block.description}</p>
                )}
                {(block.sourceLabel || block.updatedAt) && (
                  <p className="text-[10px] text-slate-600">
                    {[block.sourceLabel, block.updatedAt ? `diperbarui ${block.updatedAt}` : null]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.(block.route)}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <span>Buka Halaman</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          );
        }

        if (block.type === 'pratinjau_realisasi') {
          return (
            <RealizationPreviewCard
              key={key}
              block={block}
              busy={realizationBusy}
              onEditRow={(rowId, patch) =>
                onEditRealizationRow?.(messageId, block.batchId, rowId, patch)
              }
              onSelectClarificationOption={(qId, opt) =>
                onRealizationClarifyOption?.(messageId, block.batchId, qId, opt)
              }
              onApproveReady={() => onApproveRealizationBatch?.(messageId, block.batchId)}
              onCancelPreview={() => onCancelRealizationBatch?.(messageId, block.batchId)}
              onUndoRecorded={(undoGroupId) =>
                onUndoRealizationBatch?.(messageId, block.batchId, undoGroupId)
              }
              onApproveRuleSuggestion={(rule) =>
                onApproveRealizationRule?.(messageId, block.batchId, rule)
              }
            />
          );
        }

        return null;
      })}
    </div>
  );
}
