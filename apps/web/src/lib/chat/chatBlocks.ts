export type ChatEntityRefType =
  | 'proyek'
  | 'estimasi'
  | 'barang'
  | 'transaksi'
  | 'karyawan'
  | 'pihak'
  | 'dokumen'
  | 'halaman';

export type ChatEntityRef = {
  tipe: ChatEntityRefType;
  id: string;
  nama: string;
  route?: string;
  subtitle?: string;
};

import type { RealizationBatchPreview, RealizationCategory } from '@agent-core/realization/types';

export type ChatBlockBase = {
  v: 1;
  id?: string;
};

export type ChatTextBlock = ChatBlockBase & {
  type: 'teks';
  content: string;
};

export type ChatTableColumn = {
  key: string;
  label: string;
  align?: 'left' | 'right';
  numeric?: boolean;
};

export type ChatTableBlock = ChatBlockBase & {
  type: 'tabel';
  title: string;
  subtitle?: string;
  columns: ChatTableColumn[];
  rows: Array<Record<string, string | number>>;
  exportFileName?: string;
};

export type ChatChartSeries = {
  name: string;
  color: string;
  values: number[];
};

export type ChatChartBlock = ChatBlockBase & {
  type: 'grafik';
  title: string;
  subtitle?: string;
  kind: 'line' | 'bar' | 'donut';
  labels: string[];
  series: ChatChartSeries[];
  unit?: string;
  sourceLabel?: string;
};

export type ChatEntityCardBlock = ChatBlockBase & {
  type: 'kartu_entitas';
  entityType: ChatEntityRefType;
  entityId: string;
  title: string;
  subtitle?: string;
  metrics?: Array<{ label: string; value: string }>;
  route: string;
  actionLabel?: string;
};

export type ChatFindingCardBlock = ChatBlockBase & {
  type: 'kartu_temuan';
  findingId: string;
  title: string;
  domainLabel: string;
  severityLabel: string;
  impactText?: string;
  reason: string;
  route?: string;
};

export type ChatActionCardBlock = ChatBlockBase & {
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
  alwaysApproveLabel?: string;
  route?: string;
  payload?: Record<string, unknown>;
  status: 'menunggu' | 'berjalan' | 'selesai' | 'ditunda' | 'dibatalkan';
  remindAtLabel?: string;
};

export type ChatScanDecisionBlock = ChatBlockBase & {
  type: 'kartu_keputusan_scan';
  decisionId: string;
  clusterKey: string;
  title: string;
  explanation: string;
  itemCount: number;
  agentName: string;
  actionType: string;
  reversible: boolean;
  isNeverAutonomous: boolean;
  isMoneyAction: boolean;
  allowAlwaysApprove: boolean;
  impactText?: string;
  status: 'menunggu' | 'disetujui' | 'selalu_disetujui' | 'ditunda' | 'diabaikan';
  remindLabel?: string;
  route?: string;
};

export type ChatProgressBlock = ChatBlockBase & {
  type: 'progres';
  title: string;
  steps: Array<{
    label: string;
    state: 'menunggu' | 'berjalan' | 'selesai';
  }>;
  running: boolean;
};

export type ChatUndoResultBlock = ChatBlockBase & {
  type: 'hasil_dengan_undo';
  title: string;
  summary: string;
  undoGroupId: string;
  undoLabel: string;
  undone: boolean;
  scoreBefore?: number | null;
  scoreAfter?: number | null;
  quickReplies?: string[];
};

export type ChatButtonQuestionOption = {
  id: string;
  label: string;
  prompt: string;
  variant?: 'primary' | 'secondary';
};

export type ChatButtonQuestionBlock = ChatBlockBase & {
  type: 'pertanyaan_dengan_tombol';
  question: string;
  helperText?: string;
  options: ChatButtonQuestionOption[];
  answeredOptionId?: string;
};

export type ChatPageLinkBlock = ChatBlockBase & {
  type: 'tautan_halaman';
  label: string;
  route: string;
  description?: string;
  sourceLabel?: string;
  updatedAt?: string;
  automatePrompt?: string;
};

export type ChatRealizationPreviewBlock = ChatBlockBase & {
  type: 'pratinjau_realisasi';
  batchId: string;
  idempotencyHash: string;
  sourceText: string;
  projects: Array<{ id: string; name: string }>;
  preview: RealizationBatchPreview;
  status: 'menunggu' | 'sebagian_tercatat' | 'tercatat' | 'dibatalkan' | 'diurungkan';
  undoGroupId?: string | null;
  approvedCount?: number;
  approvedTotalNominal?: number;
  pendingCount?: number;
  resultSummary?: string | null;
  approvedRuleIds?: string[];
  lastCategoryCorrection?: { pattern: string; targetValue: RealizationCategory } | null;
};

export type ChatRichBlock =
  | ChatTextBlock
  | ChatTableBlock
  | ChatChartBlock
  | ChatEntityCardBlock
  | ChatFindingCardBlock
  | ChatActionCardBlock
  | ChatScanDecisionBlock
  | ChatProgressBlock
  | ChatUndoResultBlock
  | ChatButtonQuestionBlock
  | ChatPageLinkBlock
  | ChatRealizationPreviewBlock;

export type ChatMessageStatus = 'pending' | 'streaming' | 'done' | 'error' | 'cancelled';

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
  initialContext: {
    routeKey: string;
    label: string;
    domain: string;
    entityType?: ChatEntityRefType;
    entityId?: string;
    entityName?: string;
  } | null;
  rollingSummary: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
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
  attachments: Array<{ name: string; url: string; mimeType?: string }>;
  toolSteps?: Array<{ tool: string; summary: string; source?: string }>;
  modelUsed?: string | null;
  degraded?: boolean;
  status: ChatMessageStatus;
  errorMessage?: string | null;
  feedback?: 'up' | 'down' | null;
  traceId?: string | null;
  sourceCitation?: string | null;
  quickReplies?: string[];
  createdAt: string;
}
