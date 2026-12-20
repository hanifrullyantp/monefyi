import type { RapRefItem, RealizationBatchPreview } from '@agent-core/realization';

export const CHAT_BLOCK_SCHEMA_VERSION = 1 as const;

export type ChatEntityRefType =
  | 'proyek'
  | 'estimasi'
  | 'barang'
  | 'transaksi'
  | 'karyawan'
  | 'pihak'
  | 'dokumen'
  | 'halaman';

export interface ChatEntityRef {
  tipe: ChatEntityRefType;
  id: string;
  nama: string;
  route?: string;
  subtitle?: string;
}

export interface ChatBlockBase {
  v: typeof CHAT_BLOCK_SCHEMA_VERSION;
  id?: string;
}

export interface ChatTextBlock extends ChatBlockBase {
  type: 'teks';
  content: string;
}

export interface ChatTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  numeric?: boolean;
}

export interface ChatTableBlock extends ChatBlockBase {
  type: 'tabel';
  title: string;
  subtitle?: string;
  columns: ChatTableColumn[];
  rows: Array<Record<string, string | number>>;
  exportFileName?: string;
}

export interface ChatChartSeries {
  name: string;
  color: string;
  values: number[];
}

export interface ChatChartBlock extends ChatBlockBase {
  type: 'grafik';
  title: string;
  subtitle?: string;
  kind: 'line' | 'bar' | 'donut';
  labels: string[];
  series: ChatChartSeries[];
  unit?: string;
  sourceLabel?: string;
}

export interface ChatEntityCardBlock extends ChatBlockBase {
  type: 'kartu_entitas';
  entityType: ChatEntityRefType;
  entityId: string;
  title: string;
  subtitle?: string;
  metrics: Array<{ label: string; value: string }>;
  route: string;
  actionLabel?: string;
}

export interface ChatFindingCardBlock extends ChatBlockBase {
  type: 'kartu_temuan';
  findingId: string;
  title: string;
  domainLabel: string;
  severityLabel: string;
  impactText?: string;
  reason: string;
  route?: string;
}

export type ChatActionCardStatus = 'menunggu' | 'berjalan' | 'selesai' | 'ditunda' | 'dibatalkan';

export interface ChatActionCardBlock extends ChatBlockBase {
  type: 'kartu_tindakan';
  actionId: string;
  title: string;
  summary: string;
  preview: string;
  agentName?: string;
  reversible: boolean;
  intentKey: string;
  isNeverAutonomous?: boolean;
  isMoneyAction?: boolean;
  allowAlwaysApprove?: boolean;
  route?: string;
  payload?: Record<string, unknown>;
  status: ChatActionCardStatus;
}

export interface ChatScanDecisionBlock extends ChatBlockBase {
  type: 'kartu_keputusan_scan';
  decisionId: string;
  clusterKey: string;
  title: string;
  explanation: string;
  itemCount: number;
  agentName?: string;
  actionType: string;
  reversible: boolean;
  isNeverAutonomous?: boolean;
  isMoneyAction?: boolean;
  allowAlwaysApprove: boolean;
  impactText?: string;
  status: 'menunggu' | 'disetujui' | 'selalu_disetujui' | 'ditunda';
  remindLabel?: string;
  route?: string;
}

export interface ChatPromptOptionsBlock extends ChatBlockBase {
  type: 'pertanyaan_dengan_tombol';
  question: string;
  helperText?: string;
  options: Array<{
    id: string;
    label: string;
    prompt: string;
    variant?: 'primary' | 'secondary';
  }>;
}

export interface ChatProgressStep {
  label: string;
  state: 'selesai' | 'berjalan' | 'menunggu';
}

export interface ChatProgressBlock extends ChatBlockBase {
  type: 'progres';
  title: string;
  steps: ChatProgressStep[];
  running: boolean;
}

export interface ChatUndoResultBlock extends ChatBlockBase {
  type: 'hasil_dengan_undo';
  title: string;
  summary: string;
  undoGroupId: string;
  undoLabel?: string;
  undone?: boolean;
  scoreBefore?: number | null;
  scoreAfter?: number | null;
  quickReplies?: string[];
}

export interface ChatPageLinkBlock extends ChatBlockBase {
  type: 'tautan_halaman';
  label: string;
  route: string;
  description?: string;
  sourceLabel?: string;
  updatedAt?: string;
  automatePrompt?: string;
}

export interface ChatRealizationPreviewBlock extends ChatBlockBase {
  type: 'pratinjau_realisasi';
  batchId: string;
  idempotencyHash: string;
  sourceText: string;
  projects: Array<{
    id: string;
    name: string;
    client_name?: string | null;
    location?: string | null;
    status?: string | null;
  }>;
  rapItems?: RapRefItem[];
  preview: RealizationBatchPreview;
  status: 'menunggu' | 'sebagian_tercatat' | 'tercatat' | 'dibatalkan' | 'diurungkan';
  undoGroupId?: string;
  recordedCount?: number;
  recordedTotal?: number;
  resultNote?: string;
}

export type ChatRichBlock =
  | ChatTextBlock
  | ChatTableBlock
  | ChatChartBlock
  | ChatEntityCardBlock
  | ChatFindingCardBlock
  | ChatActionCardBlock
  | ChatScanDecisionBlock
  | ChatPromptOptionsBlock
  | ChatProgressBlock
  | ChatUndoResultBlock
  | ChatPageLinkBlock
  | ChatRealizationPreviewBlock;

export type ChatMessageStatus = 'streaming' | 'done' | 'error';

export interface ChatAttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  dataUrl?: string;
  sizeBytes?: number;
}

export interface PersistentChatMessage {
  id: string;
  sessionId: string;
  orgId: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  agentName?: string;
  content: string;
  blocks: ChatRichBlock[];
  refs: ChatEntityRef[];
  attachments: ChatAttachmentItem[];
  toolSteps?: string[];
  modelUsed?: string | null;
  degraded?: boolean;
  localFallback?: boolean;
  status: ChatMessageStatus;
  errorMessage?: string | null;
  feedback?: 'up' | 'down' | null;
  traceId?: string | null;
  sourceCitation?: string | null;
  quickReplies?: string[];
  createdAt: string;
}

export interface ChatInitialContextMeta {
  routeKey: string;
  label: string;
  domain: string;
  entityType?: ChatEntityRefType;
  entityId?: string;
  entityName?: string;
}

export interface PersistentChatSession {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  autoTitle: boolean;
  pinned: boolean;
  archived: boolean;
  archivedAt: string | null;
  deletedAt: string | null;
  initialContext: ChatInitialContextMeta | null;
  rollingSummary: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}
