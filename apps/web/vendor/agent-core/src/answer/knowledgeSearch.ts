/**
 * Fase H1/H3 tahap 3 — Pencarian panduan leksikal (BM25 sederhana) dengan SARING IZIN DULU.
 * Indeks diberikan oleh pemanggil (server memakai `knowledgeIndex.generated.ts`; klien tidak pernah memuat S2+).
 */
import { canAccess } from './permissions.ts';
import type { AnswerRole, Audience, KnowledgeKind, KnowledgeModule, Sensitivity } from './types.ts';

export type KnowledgeChunk = {
  id: string; // docId#slug
  docId: string;
  judul: string;
  bagian: string;
  modul: KnowledgeModule;
  jenis: KnowledgeKind;
  audiens: Audience;
  sensitivitas: Sensitivity;
  diperbarui: string;
  versi: number;
  rute: string[];
  kataKunci: string[];
  teks: string;
};

export type KnowledgeHit = { chunk: KnowledgeChunk; score: number };

const STOP = new Set(
  'yang dan di ke dari untuk dengan ini itu atau apa bagaimana gimana cara saya aku kamu anda bisa mau ingin tolong ya kah dong sih nya pada dalam juga akan sudah belum ada adalah agar supaya bila jika kalau saat'.split(' '),
);

export function tokenize(s: string): string[] {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => w.replace(/(nya|lah|kah)$/, ''))
    .filter((w) => w.length > 1);
}

export type KnowledgeFilter = {
  role: AnswerRole;
  modul?: KnowledgeModule | null;
  /** Jenis yang tidak boleh ikut (mis. contoh_pertanyaan hanya untuk router). */
  excludeKinds?: KnowledgeKind[];
  allowEstimator?: boolean;
};

/** Saring izin SEBELUM penilaian: potongan yang tidak boleh dilihat tidak pernah dinilai/dikirim. */
export function allowedChunks(index: KnowledgeChunk[], filter: KnowledgeFilter): KnowledgeChunk[] {
  return index.filter(
    (c) =>
      canAccess(filter.role, c.audiens, c.sensitivitas) &&
      !(filter.excludeKinds ?? []).includes(c.jenis) &&
      (filter.allowEstimator !== false || c.modul !== 'estimator'),
  );
}

export function searchKnowledge(index: KnowledgeChunk[], query: string, filter: KnowledgeFilter, topK = 4): KnowledgeHit[] {
  const pool = allowedChunks(index, filter);
  const q = tokenize(query);
  if (!q.length || !pool.length) return [];
  const docs = pool.map((c) => ({ c, toks: tokenize(`${c.judul} ${c.bagian} ${c.kataKunci.join(' ')} ${c.teks}`), kw: new Set(tokenize(c.kataKunci.join(' ') + ' ' + c.judul + ' ' + c.bagian)) }));
  const N = docs.length;
  const avgLen = docs.reduce((s, d) => s + d.toks.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d.toks)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.2;
  const b = 0.75;
  const hits: KnowledgeHit[] = [];
  for (const d of docs) {
    const tf = new Map<string, number>();
    for (const t of d.toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const t of q) {
      const f = tf.get(t) ?? 0;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.toks.length) / avgLen)));
      if (d.kw.has(t)) score += 0.6; // judul/kata kunci lebih bermakna
    }
    if (filter.modul && d.c.modul === filter.modul) score *= 1.25;
    if (score > 0) hits.push({ chunk: d.c, score });
  }
  hits.sort((a, b2) => b2.score - a.score);
  return hits.slice(0, topK);
}

/** Ambang minimal agar potongan dianggap relevan (dikalibrasi pada uji asap H7). */
export const KNOWLEDGE_MIN_SCORE = 2.2;

/** Ringkas potongan untuk konteks model (hemat token). */
export function chunkForPrompt(c: KnowledgeChunk, maxChars = 900): string {
  return `[${c.judul} — ${c.bagian}; diperbarui ${c.diperbarui}]\n${c.teks.slice(0, maxChars)}`;
}
