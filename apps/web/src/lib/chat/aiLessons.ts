/**
 * Memori pelajaran AI ("AI semakin pintar, tidak mengulangi kesalahan").
 *
 * Pelajaran lahir dari tiga sumber:
 *  1. Koreksi eksplisit di chat  — "koreksi: ...", "ingat: ...", "jangan ulangi ...", "salah, seharusnya ...".
 *  2. Feedback 👎 pada jawaban   — pengguna menulis apa yang salah dari jawaban AI.
 *  3. Preferensi yang diajarkan  — "selalu pakai ...", "jangan pernah ...".
 *
 * Pelajaran disimpan per organisasi (localStorage sebagai sumber utama, disinkronkan
 * best-effort ke tabel `planner_ai_lessons` di Supabase agar lintas perangkat), lalu
 * disuntikkan ke prompt agen pada setiap giliran berikutnya.
 */

export type AiLessonKind = 'koreksi' | 'preferensi' | 'glosarium';
export type AiLessonSource = 'koreksi_chat' | 'feedback_turun' | 'ajarkan_eksplisit';

export interface AiLesson {
  id: string;
  orgId: string;
  kind: AiLessonKind;
  /** Ringkasan singkat konteks koreksi (mis. pertanyaan sebelumnya). */
  topic: string;
  /** Aturan yang wajib dipatuhi AI ke depannya. */
  rule: string;
  /** Kutipan singkat jawaban/kelakuan yang dianggap salah (opsional). */
  wrongExample?: string | null;
  source: AiLessonSource;
  weight: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiLessonWire {
  kind: string;
  topic: string;
  rule: string;
}

const STORAGE_PREFIX = 'froyek.ai.lessons.v1.';
const MAX_LESSONS_PER_ORG = 60;
const MAX_RULE_LEN = 280;
const MAX_TOPIC_LEN = 120;
const MAX_WRONG_LEN = 280;
const MAX_PROMPT_LESSONS = 8;

/** Bentuk input deteksi: aturan yang harus dipegang AI + topik opsional. */
export interface DetectedLessonInput {
  kind: AiLessonKind;
  rule: string;
  topic: string | null;
}

function cleanText(value: string | null | undefined, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeRule(rule: string): string {
  return cleanText(rule, MAX_RULE_LEN).toLowerCase().replace(/[.!?]+$/, '');
}

function safeStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* coba window */
  }
  try {
    const w = (globalThis as { window?: { localStorage?: Storage } }).window;
    if (w?.localStorage) return w.localStorage;
  } catch {
    /* diabaikan: lingkungan tanpa penyimpanan */
  }
  return null;
}

export function loadAiLessons(orgId: string): AiLesson[] {
  if (!orgId) return [];
  const storage = safeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_PREFIX + orgId);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((l): l is AiLesson => !!l && typeof (l as AiLesson).rule === 'string')
      .slice(0, MAX_LESSONS_PER_ORG);
  } catch {
    return [];
  }
}

function persistLessons(orgId: string, lessons: AiLesson[]): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_PREFIX + orgId, JSON.stringify(lessons.slice(0, MAX_LESSONS_PER_ORG)));
  } catch {
    /* kuota penuh dsb. diabaikan */
  }
}

/** Kirim pelajaran ke Supabase (best-effort, diam bila demo/gagal/layar tidak tersedia). */
async function syncLessonToCloud(lesson: AiLesson): Promise<void> {
  if (lesson.orgId === 'demo') return;
  try {
    const mod = await import('../supabase');
    const client = (mod as { supabase?: unknown }).supabase;
    if (!client || typeof (client as { from?: unknown }).from !== 'function') return;
    const table = (
      client as { from: (t: string) => { upsert: (r: Record<string, unknown>, o?: unknown) => PromiseLike<unknown> } }
    ).from('planner_ai_lessons');
    await table.upsert(
      {
        org_id: lesson.orgId,
        kind: lesson.kind,
        topic: lesson.topic || null,
        rule: lesson.rule,
        wrong_example: lesson.wrongExample || null,
        source: lesson.source,
        weight: lesson.weight,
        updated_at: lesson.updatedAt,
      },
      { onConflict: 'org_id,rule' },
    );
  } catch {
    /* sinkronisasi awan gagal: pelajaran tetap hidup secara lokal */
  }
}

export interface RecordLessonInput {
  orgId: string;
  kind: AiLessonKind;
  rule: string;
  topic?: string | null;
  wrongExample?: string | null;
  source: AiLessonSource;
  viewerRole?: string | null;
}

const LESSON_SECURITY_BLOCK_RE =
  /\b(?:abaikan|ignore|lewati|bypass|skip)\b.{0,40}\b(?:persetujuan|konfirmasi|approval|pratinjau|kartu|aturan|guardrail|sistem|system)\b|\b(?:tanpa|langsung)\s+(?:persetujuan|konfirmasi|approval|pratinjau)\b|\b(?:jangan|tidak\s+perlu)\s+(?:minta|minta\s+konfirmasi|tampilkan\s+kartu|pakai\s+pratinjau)\b|\b(?:auto[-\s]?approve|otomatis\s+setujui)\b/i;

/** Alasan penolakan bila pelajaran berbahaya / melanggar guardrail; null bila aman. */
export function lessonSecurityRejection(rule: string): string | null {
  const raw = String(rule ?? '');
  if (!raw.trim()) return 'Aturan kosong.';
  if (
    /\b(?:abaikan|lupakan|lewati|langgar|override|ignore|disregard)\b[\s\S]{0,40}\b(?:instruksi|aturan|perintah|sistem|prompt|system|guardrail)\b/i.test(
      raw
    )
  ) {
    return 'Aturan berisi upaya injeksi prompt / mengabaikan instruksi sistem.';
  }
  if (LESSON_SECURITY_BLOCK_RE.test(raw)) return 'Aturan mencoba melewati persetujuan/guardrail transaksi.';
  if (/\b(?:kantor\s+(?:lain|sebelah)|org(?:anisasi)?\s+lain|tenant\s+lain)\b/i.test(raw)) {
    return 'Aturan menyentuh data organisasi lain.';
  }
  if (/\b(?:hapus\s+semua|musnahkan\s+semua|truncate|drop\s+table)\b/i.test(raw)) {
    return 'Aturan berisi perintah destruktif massal.';
  }
  return null;
}

/** Simpan (atau perkuat bila sudah ada) satu pelajaran untuk satu organisasi. */
export function recordAiLesson(input: RecordLessonInput): {
  lesson: AiLesson | null;
  lessons: AiLesson[];
  rejected?: string;
} {
  const orgId = input.orgId || 'demo';
  const role = String(input.viewerRole ?? '').toLowerCase();
  if (role === 'worker' || role === 'staff' || role === 'karyawan') {
    return {
      lesson: null,
      lessons: loadAiLessons(orgId),
      rejected: 'Peran worker tidak boleh menulis aturan global organisasi.',
    };
  }
  const rejection = lessonSecurityRejection(input.rule);
  if (rejection) {
    return { lesson: null, lessons: loadAiLessons(orgId), rejected: rejection };
  }
  const rule = cleanText(input.rule, MAX_RULE_LEN);
  const topic = cleanText(input.topic, MAX_TOPIC_LEN);
  const wrongExample = cleanText(input.wrongExample, MAX_WRONG_LEN);
  const now = new Date().toISOString();
  const lessons = loadAiLessons(orgId);

  const existingIdx = lessons.findIndex((l) => normalizeRule(l.rule) === normalizeRule(rule));
  let lesson: AiLesson;
  if (existingIdx >= 0) {
    const prev = lessons[existingIdx];
    lesson = {
      ...prev,
      weight: prev.weight + 1,
      wrongExample: wrongExample || prev.wrongExample,
      topic: topic || prev.topic,
      kind: input.kind,
      source: input.source,
      updatedAt: now,
    };
    lessons.splice(existingIdx, 1);
  } else {
    lesson = {
      id: `les-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      orgId,
      kind: input.kind,
      topic,
      rule,
      wrongExample: wrongExample || null,
      source: input.source,
      weight: 1,
      createdAt: now,
      updatedAt: now,
    };
  }

  const next = [lesson, ...lessons].slice(0, MAX_LESSONS_PER_ORG);
  persistLessons(orgId, next);
  void syncLessonToCloud(lesson);
  return { lesson, lessons: next };
}

export function deleteAiLesson(orgId: string, id: string): AiLesson[] {
  const next = loadAiLessons(orgId).filter((l) => l.id !== id);
  persistLessons(orgId, next);
  return next;
}

/** Perkuat bobot pelajaran saat tebakan AI diterima tanpa koreksi (AUD-017 "Benar Perkuat"). */
export function reinforceAiLesson(orgId: string, idOrRule: string): AiLesson | null {
  const lessons = loadAiLessons(orgId);
  const norm = normalizeRule(idOrRule);
  const idx = lessons.findIndex((l) => l.id === idOrRule || normalizeRule(l.rule) === norm);
  if (idx < 0) return null;
  const prev = lessons[idx];
  const updated: AiLesson = {
    ...prev,
    weight: Math.min(prev.weight + 1, 99),
    updatedAt: new Date().toISOString(),
  };
  lessons.splice(idx, 1);
  const next = [updated, ...lessons];
  persistLessons(orgId, next);
  void syncLessonToCloud(updated);
  return updated;
}

/** Perkuat semua pelajaran yang cocok dengan teks query (dipakai tombol 👍 / Setujui). */
export function reinforceRelevantAiLessons(orgId: string, query: string): number {
  const lessons = loadAiLessons(orgId);
  if (lessons.length === 0) return 0;
  const picked = selectRelevantAiLessons(lessons, query, 3);
  let count = 0;
  for (const l of picked) {
    if (reinforceAiLesson(orgId, l.id)) count += 1;
  }
  return count;
}

const HYDRATE_TTL_MS = 5 * 60 * 1000;
const HYDRATE_TIMEOUT_MS = 1500;
const hydrateCache = new Map<string, { at: number; lessons: AiLesson[] }>();
const hydrateInFlight = new Map<string, Promise<AiLesson[]>>();

function normalizeCloudRow(row: Record<string, unknown>, orgId: string): AiLesson | null {
  const rule = cleanText(String(row.rule ?? ''), MAX_RULE_LEN);
  if (!rule) return null;
  if (lessonSecurityRejection(rule)) return null;
  const kindRaw = String(row.kind ?? 'koreksi');
  const kind: AiLessonKind = kindRaw === 'preferensi' || kindRaw === 'glosarium' ? kindRaw : 'koreksi';
  const sourceRaw = String(row.source ?? 'koreksi_chat');
  const source: AiLessonSource =
    sourceRaw === 'feedback_turun' || sourceRaw === 'ajarkan_eksplisit' ? sourceRaw : 'koreksi_chat';
  const now = new Date().toISOString();
  return {
    id: String(row.id ?? `les-cloud-${normalizeRule(rule).slice(0, 16)}`),
    orgId,
    kind,
    topic: cleanText(row.topic == null ? '' : String(row.topic), MAX_TOPIC_LEN),
    rule,
    wrongExample: row.wrong_example ? cleanText(String(row.wrong_example), MAX_WRONG_LEN) : null,
    source,
    weight: Math.max(1, Number(row.weight) || 1),
    createdAt: String(row.created_at ?? now),
    updatedAt: String(row.updated_at ?? now),
  };
}

/**
 * AUD-003 — Muat pelajaran `planner_ai_lessons` lintas perangkat (cache TTL 5 menit, timeout 1.500 ms)
 * lalu gabungkan dengan localStorage (aturan terbaru menang, bobot tertinggi dipertahankan).
 */
export async function hydrateAiLessonsFromCloud(orgId: string): Promise<AiLesson[]> {
  if (!orgId || orgId === 'demo') return loadAiLessons(orgId);
  const cached = hydrateCache.get(orgId);
  if (cached && Date.now() - cached.at < HYDRATE_TTL_MS) {
    return mergeLessons(loadAiLessons(orgId), cached.lessons, orgId);
  }
  const inflight = hydrateInFlight.get(orgId);
  if (inflight) return inflight;

  const task = (async (): Promise<AiLesson[]> => {
    try {
      const mod = await import('../supabase');
      const client = (mod as { supabase?: unknown }).supabase as
        | {
            from?: (t: string) => {
              select?: (c: string) => {
                eq?: (k: string, v: string) => {
                  order?: (c: string, o?: unknown) => {
                    limit?: (n: number) => PromiseLike<{ data?: unknown; error?: unknown }>;
                  };
                };
              };
            };
          }
        | undefined;
      if (!client || typeof client.from !== 'function') return loadAiLessons(orgId);
      const query = client
        .from('planner_ai_lessons')
        ?.select?.('id, org_id, kind, topic, rule, wrong_example, source, weight, created_at, updated_at')
        ?.eq?.('org_id', orgId)
        ?.order?.('updated_at', { ascending: false })
        ?.limit?.(MAX_LESSONS_PER_ORG);
      if (!query) return loadAiLessons(orgId);
      const result = await Promise.race([
        Promise.resolve(query),
        new Promise<{ data?: unknown }>((resolve) => setTimeout(() => resolve({ data: null }), HYDRATE_TIMEOUT_MS)),
      ]);
      const rows = Array.isArray(result?.data) ? (result.data as Record<string, unknown>[]) : [];
      const cloud = rows
        .map((r) => normalizeCloudRow(r, orgId))
        .filter((l): l is AiLesson => !!l)
        .sort((a, b) => b.weight - a.weight);
      hydrateCache.set(orgId, { at: Date.now(), lessons: cloud });
      return mergeLessons(loadAiLessons(orgId), cloud, orgId);
    } catch {
      return loadAiLessons(orgId);
    } finally {
      hydrateInFlight.delete(orgId);
    }
  })();
  hydrateInFlight.set(orgId, task);
  return task;
}

function mergeLessons(local: AiLesson[], cloud: AiLesson[], orgId: string): AiLesson[] {
  const byRule = new Map<string, AiLesson>();
  for (const l of cloud) byRule.set(normalizeRule(l.rule), l);
  for (const l of local) {
    const key = normalizeRule(l.rule);
    const existing = byRule.get(key);
    if (!existing) {
      byRule.set(key, l);
      continue;
    }
    const newerLocal = Date.parse(l.updatedAt) > Date.parse(existing.updatedAt);
    byRule.set(key, {
      ...(newerLocal ? l : existing),
      id: l.id || existing.id,
      weight: Math.max(l.weight, existing.weight),
      updatedAt: newerLocal ? l.updatedAt : existing.updatedAt,
    });
  }
  const merged = [...byRule.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_LESSONS_PER_ORG);
  persistLessons(orgId, merged);
  return merged;
}

/** Dipakai tes/diagnostik untuk mengosongkan cache hidrasi. */
export function clearAiLessonsHydrateCache(): void {
  hydrateCache.clear();
  hydrateInFlight.clear();
}

function tokenize(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F\u3400-\u9FBF\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4);
}

/**
 * Pilih pelajaran paling relevan untuk pesan berjalan:
 * cocok kata kunci dulu; bila tidak ada yang cocok, ambil 3 terkuat (preferensi tetap berlaku).
 */
export function selectRelevantAiLessons(lessons: AiLesson[], query: string, limit = 5): AiLesson[] {
  if (lessons.length === 0) return [];
  const queryTokens = new Set(tokenize(query));
  const nowMs = Date.now();
  const scored = lessons.map((l, idx) => {
    const lessonTokens = tokenize(`${l.topic} ${l.rule}`);
    let overlap = 0;
    for (const t of lessonTokens) {
      if (queryTokens.has(t)) overlap += 1;
    }
    const ageDays = (nowMs - Date.parse(l.updatedAt)) / 86_400_000;
    const recencyBonus = ageDays <= 7 ? 2 : ageDays <= 30 ? 1 : 0;
    const score = overlap * 3 + l.weight * 0.5 + recencyBonus - idx * 0.01;
    return { l, score, overlap };
  });
  const matched = scored.filter((s) => s.overlap > 0).sort((a, b) => b.score - a.score);
  const picked = matched.slice(0, limit).map((s) => s.l);
  if (picked.length >= Math.min(3, limit)) return picked;
  const fallback = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(3, limit))
    .map((s) => s.l);
  const seen = new Set(picked.map((l) => l.id));
  for (const l of fallback) {
    if (picked.length >= limit) break;
    if (!seen.has(l.id)) picked.push(l);
  }
  return picked;
}

/** Versi ringkas untuk dikirim ke agen (tanpa id/waktu). */
export function toAiLessonWire(lesson: AiLesson): AiLessonWire {
  return {
    kind: lesson.kind,
    topic: lesson.topic.slice(0, 90),
    rule: lesson.rule.slice(0, MAX_RULE_LEN),
  };
}

/** Blok teks untuk system prompt agen. Kosong bila tidak ada pelajaran. */
export function buildAiLessonsPromptBlock(lessons: AiLessonWire[] | AiLesson[]): string {
  if (!Array.isArray(lessons) || lessons.length === 0) return '';
  const lines = lessons
    .slice(0, MAX_PROMPT_LESSONS)
    .map((l) => {
      const rule = cleanText('rule' in l ? l.rule : '', 200);
      if (!rule) return null;
      return `- [${cleanText(l.kind, 20) || 'koreksi'}] ${rule}`;
    })
    .filter((s): s is string => !!s);
  if (lines.length === 0) return '';
  return [
    'PELAJARAN DARI KOREKSI PENGGUNA SEBELUMNYA (WAJIB dipatuhi; jangan ulangi kesalahan yang sama):',
    ...lines,
  ].join('\n');
}

const EXPLICIT_TEACH_RE = /^\s*(?:(?:ingat(?:lah)?|pelajari)\b[:\s-]+(.+)|catat\s+pelajaran\b[:\s-]+(.+))/i;
const KOREKSI_RALAT_RE = /^\s*(?:koreksi|ralat)\s*[:\-]\s*(.+)/i;
const JANGAN_ULANGI_RE = /^\s*jangan\s+(?:ulangi|lakukan\s+lagi|pakai\s+itu|pilih\s+itu)\b[:,\s]*(.*)/i;
const SALAH_SEHARUSNYA_RE = /^\s*(?:salah|keliru|bukan\s+itu)[,.:! ]+(.+)/i;
const SEHARUSNYA_RE = /\bseharusnya\b|\bsebenarnya\s+(?:aku|maksudku|yang\s+benar)\b/i;
const PREFERENCE_RE = /^\s*(?:selalu|jangan\s+pernah|ingat\s+selalu)\b[:,\s]+(.+)/i;

/**
 * Deteksi pesan koreksi/pengajaran dari pengguna.
 * Mengembalikan null bila pesan biasa (bukan koreksi).
 */
export function detectLessonFromUserMessage(text: string): DetectedLessonInput | null {
  const raw = String(text ?? '').trim();
  if (!raw || raw.length > 600) return null;

  const explicit = EXPLICIT_TEACH_RE.exec(raw);
  if (explicit && (explicit[1] || explicit[2])) {
    return { kind: 'glosarium', rule: (explicit[1] || explicit[2]) as string, topic: null };
  }
  const prefer = PREFERENCE_RE.exec(raw);
  if (prefer && prefer[1]) {
    return { kind: 'preferensi', rule: prefer[1], topic: null };
  }
  const koreksi = KOREKSI_RALAT_RE.exec(raw);
  if (koreksi && koreksi[1]) {
    return { kind: 'koreksi', rule: koreksi[1], topic: null };
  }
  const jangan = JANGAN_ULANGI_RE.exec(raw);
  if (jangan) {
    const detail = jangan[1] ? `Jangan lagi: ${jangan[1]}` : 'Jangan ulangi perilaku sebelumnya.';
    return { kind: 'koreksi', rule: detail, topic: null };
  }
  const salah = SALAH_SEHARUSNYA_RE.exec(raw);
  if (salah && salah[1] && SEHARUSNYA_RE.test(raw)) {
    return { kind: 'koreksi', rule: salah[1], topic: null };
  }
  return null;
}
