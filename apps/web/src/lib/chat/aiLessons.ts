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
}

/** Simpan (atau perkuat bila sudah ada) satu pelajaran untuk satu organisasi. */
export function recordAiLesson(input: RecordLessonInput): { lesson: AiLesson; lessons: AiLesson[] } {
  const orgId = input.orgId || 'demo';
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
