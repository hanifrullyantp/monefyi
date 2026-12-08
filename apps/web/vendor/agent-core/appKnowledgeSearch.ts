import {
  APP_KB_UPDATED_AT,
  APP_KB_VERSION,
  APP_KNOWLEDGE_ENTRIES,
  type AppKnowledgeEntry,
} from './appKnowledgeBase.generated';

export interface AppKnowledgeMatch {
  entry: AppKnowledgeEntry;
  score: number;
}

export interface AppKnowledgeSearchResult {
  found: boolean;
  version: string;
  updatedAt: string;
  query: string;
  answer: string;
  steps: string[];
  matches: AppKnowledgeMatch[];
  suggestedRoutes: Array<{ label: string; route: string }>;
  sourceCitation: string | null;
  canAutomatePrompt?: string;
}

const SYNONYM_GROUPS: readonly string[][] = [
  ['karyawan', 'pekerja', 'mandor', 'tukang', 'staf', 'tim', 'anggota', 'user'],
  ['undang', 'tambah', 'invite', 'gabung', 'masuk tim', 'daftarkan'],
  ['password', 'sandi', 'kata sandi', 'pass', 'reset password', 'lupa'],
  ['uang', 'kas', 'biaya', 'belanja', 'transaksi', 'pengeluaran', 'pemasukan', 'catat', 'keuangan'],
  ['piutang', 'tagihan', 'invoice', 'termin', 'belum bayar', 'menagih'],
  ['estimator', 'rab', 'penawaran', 'sph', 'hpp', 'quotation', 'kitchen set'],
  ['proyek', 'lapangan', 'opname', 'progres', 'rap', 'jadwal', 'gantt'],
  ['scan', 'kesehatan', 'audit', 'periksa', 'rapikan', 'perbaiki'],
  ['undo', 'batal', 'batalkan', 'urungkan', 'kembalikan'],
  ['logo', 'merek', 'brand', 'rekening', 'kop surat'],
  ['telegram', 'bot', 'notifikasi', 'pengingat'],
  ['whatsapp', 'wa', 'admin', 'cs', 'manusia', 'bantuan'],
  ['paket', 'pro', 'standard', 'upgrade', 'harga', 'bayar', 'qris'],
  ['barang', 'material', 'bahan', 'supplier', 'pemasok', 'vendor', 'database'],
  ['neraca', 'aktiva', 'pasiva', 'aset', 'kewajiban', 'modal', 'buku besar'],
  ['jurnal pembalik', 'balik jurnal', 'koreksi transaksi', 'posting draft', 'impor excel'],
  ['pajak', 'pph', 'ppn', 'npwp', 'pkp', 'spt', 'tax'],
  ['budget', 'budgeting', 'anggaran', 'opex', 'operasional', 'pos biaya'],
  ['stok', 'inventori', 'penyusutan', 'depresiasi', 'properti', 'prabayar', 'pra bayar'],
  ['investor', 'dividen', 'bagi hasil', 'swot', 'analisa usaha', 'business plan'],
];

const UNSUPPORTED_FEATURE_PATTERNS = [
  /cctv|kamera pengawas/i,
  /whatsapp\s*(tidak resmi|blast)|wa\s*blast|spam\s*whatsapp/i,
  /kripto|bitcoin|crypto|saham/i,
  /auto\s*transfer|transfer\s*(saldo\s*)?rekening\s*bank/i,
  /hapus permanen seluruh database|drop database/i,
];

function hasWholeTerm(text: string, tokens: Set<string>, term: string): boolean {
  if (term.includes(' ')) {
    return text.includes(term);
  }
  return tokens.has(term);
}

function expandTokens(raw: string): string[] {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const baseSet = new Set<string>(base);
  const expanded = new Set<string>(base);
  const full = raw.toLowerCase();
  for (const grp of SYNONYM_GROUPS) {
    if (grp.some((term) => hasWholeTerm(full, baseSet, term))) {
      for (const term of grp) {
        for (const piece of term.split(' ')) {
          if (piece.length >= 2) expanded.add(piece);
        }
      }
    }
  }
  return Array.from(expanded);
}

/**
 * Mencari jawaban resmi aplikasi dari satu basis pengetahuan tunggal GM + CS.
 * Jujur mengembalikan `found: false` jika topik belum tersedia atau fitur tidak didukung.
 */
export function cariPengetahuanAplikasi(
  pertanyaan: string,
  options?: { allowEstimatorInfo?: boolean; limit?: number },
): AppKnowledgeSearchResult {
  const cleanQuery = String(pertanyaan ?? '').trim();
  const qLower = cleanQuery.toLowerCase();
  const limit = Math.max(1, Math.min(5, options?.limit ?? 3));

  if (!cleanQuery || UNSUPPORTED_FEATURE_PATTERNS.some((re) => re.test(qLower))) {
    return {
      found: false,
      version: APP_KB_VERSION,
      updatedAt: APP_KB_UPDATED_AT,
      query: cleanQuery,
      answer:
        'Saya belum punya panduan atau fitur untuk hal tersebut di Froyek, dan saya tidak ingin mengarang langkah yang tidak ada. Anda bisa mengecek menu utama atau menghubungi Admin CS resmi bila butuh bantuan khusus.',
      steps: [],
      matches: [],
      suggestedRoutes: [
        { label: 'Buka Proyek', route: '/app?tab=projects' },
        { label: 'Buka Keuangan Bisnis', route: '/app/finance-v2' },
        { label: 'Buka Pengaturan', route: '/app?tab=settings' },
      ],
      sourceCitation: null,
    };
  }

  const rawWords = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const rawWordSet = new Set<string>(rawWords);
  const tokens = expandTokens(cleanQuery);
  const allowEstimator = options?.allowEstimatorInfo ?? true;

  const scored: AppKnowledgeMatch[] = [];
  for (const entry of APP_KNOWLEDGE_ENTRIES) {
    if (!allowEstimator && entry.id === 'kb-estimator-rab-pdf') continue;
    let score = 0;
    const titleLower = entry.title.toLowerCase();
    const summaryLower = entry.summary.toLowerCase();

    for (const kw of entry.keywords) {
      const kwLower = kw.toLowerCase();
      if (hasWholeTerm(qLower, rawWordSet, kwLower)) {
        score += kwLower.includes(' ') ? 8 : 5;
      }
    }

    for (const tok of tokens) {
      if (titleLower.includes(tok)) score += 3;
      if (entry.keywords.some((k) => k.toLowerCase().includes(tok))) score += 2.5;
      if (summaryLower.includes(tok)) score += 1.5;
      if (entry.steps.some((s) => s.toLowerCase().includes(tok))) score += 0.8;
    }

    if (score >= 4) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);

  if (top.length === 0) {
    return {
      found: false,
      version: APP_KB_VERSION,
      updatedAt: APP_KB_UPDATED_AT,
      query: cleanQuery,
      answer:
        'Saya belum punya panduan spesifik untuk pertanyaan itu. Silakan pilih halaman terkait di bawah ini atau tanyakan dengan kata kunci menu (misalnya proyek, piutang, karyawan, estimator, logo, atau undo).',
      steps: [],
      matches: [],
      suggestedRoutes: [
        { label: 'Daftar Proyek', route: '/app?tab=projects' },
        { label: 'Keuangan Bisnis', route: '/app/finance-v2' },
        { label: 'HR & Karyawan', route: '/app?tab=hr' },
        { label: 'Pengaturan', route: '/app?tab=settings' },
      ],
      sourceCitation: null,
    };
  }

  const primary = top[0].entry;
  const sourceCitation = `Menurut ${primary.sourceLabel}, diperbarui ${primary.updatedAt}`;
  const suggestedRoutes = Array.from(
    new Map(
      top.map((m) => [m.entry.route, { label: `Buka ${m.entry.domain}`, route: m.entry.route }]),
    ).values(),
  );

  return {
    found: true,
    version: APP_KB_VERSION,
    updatedAt: APP_KB_UPDATED_AT,
    query: cleanQuery,
    answer: primary.summary,
    steps: primary.steps,
    matches: top,
    suggestedRoutes,
    sourceCitation,
    canAutomatePrompt: primary.canAutomate ? primary.automatePrompt : undefined,
  };
}
