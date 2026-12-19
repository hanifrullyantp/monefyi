/**
 * Fase H — Mesin Jawab: tipe bersama (murni, tanpa dependensi runtime).
 * Bentuk blok sengaja identik secara struktural dengan `apps/web/src/lib/chat/chatBlocks.ts` (Fase G).
 */

export type AnswerRole = 'anon' | 'worker' | 'manager' | 'owner' | 'super_admin';
export type Sensitivity = 'S0' | 'S1' | 'S2' | 'S3' | 'S4' | 'S5';
export type Audience = 'umum' | 'pengguna_org' | 'owner_org' | 'admin_org' | 'super_admin' | 'internal_marketing';
export type KnowledgeModule = 'proyek' | 'keuangan' | 'sdm' | 'pembelian' | 'cs' | 'estimator' | 'umum';
export type KnowledgeKind =
  | 'cara_pakai'
  | 'panduan_fitur'
  | 'kebijakan_batas'
  | 'skema_data'
  | 'glosarium'
  | 'faq'
  | 'contoh_pertanyaan'
  | 'playbook'
  | 'katalog_alat'
  | 'peta_halaman'
  | 'kemampuan';

export type AnswerClass =
  | 'sapaan'
  | 'kemampuan'
  | 'cara_pakai'
  | 'data'
  | 'analisa'
  | 'perintah'
  | 'catat_realisasi'
  | 'sensitif'
  | 'di_luar_cakupan'
  | 'ambigu';

export type FallbackStage = 'none' | 'a_reformulasi' | 'b_klarifikasi' | 'c_parsial' | 'd_belum_bisa' | 'ditolak' | 'galat_model';

export type BlockBase = { v: 1; id?: string };
export type AnswerBlock =
  | (BlockBase & { type: 'teks'; content: string })
  | (BlockBase & {
      type: 'tabel';
      title: string;
      subtitle?: string;
      columns: Array<{ key: string; label: string; align?: 'left' | 'right'; numeric?: boolean }>;
      rows: Array<Record<string, string | number>>;
      exportFileName?: string;
    })
  | (BlockBase & {
      type: 'grafik';
      title: string;
      subtitle?: string;
      kind: 'line' | 'bar' | 'donut';
      labels: string[];
      series: Array<{ name: string; color: string; values: number[] }>;
      unit?: string;
      sourceLabel?: string;
    })
  | (BlockBase & {
      type: 'pertanyaan_dengan_tombol';
      question: string;
      helperText?: string;
      options: Array<{ id: string; label: string; prompt: string; variant?: 'primary' | 'secondary' }>;
    })
  | (BlockBase & {
      type: 'tautan_halaman';
      label: string;
      route: string;
      description?: string;
      sourceLabel?: string;
      updatedAt?: string;
      automatePrompt?: string;
    })
  | (BlockBase & {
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
      status: 'menunggu' | 'berjalan' | 'selesai' | 'ditunda' | 'dibatalkan';
    });

export type PageContext = {
  route?: string;
  domain?: KnowledgeModule | 'beranda' | null;
  entityType?: string | null;
  entityId?: string | null;
  entityLabel?: string | null;
};

export type StructuredRef = { tipe: string; id: string; nama: string };

export type AnswerRequest = {
  message: string;
  role: AnswerRole;
  orgId: string | null;
  userId: string | null;
  page?: PageContext | null;
  refs?: StructuredRef[];
  historySummary?: string | null;
  recentHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
  aiLessons?: Array<{ kind: string; rule: string }>;
  /** Jawaban tombol klarifikasi sebelumnya (maks 1 klarifikasi per giliran). */
  clarificationAnswered?: boolean;
  readOnlyAiMode?: boolean;
};

export type StatusEvent = { stage: 0 | 1 | 2 | 3 | 4 | 5 | 6; label: string; at: number };

export type SourceRef = { kind: 'panduan' | 'data' | 'katalog'; label: string; updatedAt?: string; route?: string };

export type AnswerTrace = {
  kelas: AnswerClass;
  confidence: number;
  routerTier: 'pola' | 'klasifier' | 'model_besar';
  domain: KnowledgeModule | null;
  metricIds: string[];
  knowledgeIds: string[];
  toolNames: string[];
  fallbackStage: FallbackStage;
  refused: boolean;
  dlpRedactions: number;
  verification: { ok: boolean; problems: string[] };
  modelCalls: number;
  model: string | null;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  latencyMs: number;
  cacheHit: boolean;
};

export type AnswerResult = {
  text: string;
  blocks: AnswerBlock[];
  quickReplies: string[];
  sources: SourceRef[];
  trace: AnswerTrace;
  /** Celah yang perlu dicatat ke antrean belajar (H6). */
  gap?: { reason: string; detail: string } | null;
};
