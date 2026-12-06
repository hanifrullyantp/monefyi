import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';

export type WhiteboardPhotoInput = {
  source: 'human_photo' | 'cctv' | 'automated_camera';
  photoPath: string;
  projectId: string;
  extractedText: string;
  ocrConfidence?: number;
  submittedBy: string;
  submittedAt: string;
};

export type WhiteboardTaskStage = 'belum' | 'mulai' | 'setengah' | 'selesai' | 'kendala';

export type WhiteboardTaskItem = {
  taskLabel: string;
  stage: WhiteboardTaskStage;
  progressPct: number | null;
  assigneeLabel: string | null;
  confidence: number;
};

export type WhiteboardParseResult =
  | {
      ok: true;
      status: 'siap_draft_progres' | 'perlu_konfirmasi_manusia';
      confidence: number;
      items: WhiteboardTaskItem[];
      question: string | null;
      evidenceRef: { table: 'planner_channel_questions'; id: string };
    }
  | {
      ok: false;
      error: StructuredError;
    };

function inferStageAndPct(segment: string): { stage: WhiteboardTaskStage; pct: number | null; matched: boolean } {
  const lower = segment.toLowerCase();
  const pctMatch = lower.match(/(\d{1,3})\s*%/);
  const pct = pctMatch ? Math.max(0, Math.min(100, Number(pctMatch[1]))) : null;

  if (/\b(kendala|hold|tertunda|terhambat|batal)\b/.test(lower)) {
    return { stage: 'kendala', pct, matched: true };
  }
  if (/\b(selesai|done|100%)\b/.test(lower) || pct === 100) {
    return { stage: 'selesai', pct: pct ?? 100, matched: true };
  }
  if (/\b(setengah|50%)\b/.test(lower) || (pct != null && pct >= 40 && pct < 100)) {
    return { stage: 'setengah', pct: pct ?? 50, matched: true };
  }
  if (/\b(mulai|progress|progres|lanjut)\b/.test(lower) || (pct != null && pct > 0 && pct < 40)) {
    return { stage: 'mulai', pct: pct ?? 25, matched: true };
  }
  if (/\b(belum|antri|pending)\b/.test(lower) || pct === 0) {
    return { stage: 'belum', pct: pct ?? 0, matched: true };
  }
  return { stage: 'belum', pct, matched: pct != null };
}

/**
 * Mengurai foto papan tulis yang dikirim manusia menjadi draf item progres.
 * Melarang keras input dari CCTV / kamera otomatis (Aturan Besi #11).
 */
export function parseWhiteboardPhoto(input: WhiteboardPhotoInput): WhiteboardParseResult {
  if (input.source !== 'human_photo') {
    return {
      ok: false,
      error: structuredError(
        'cctv_dilarang_kebijakan_privasi',
        'Pemantauan CCTV atau kamera otomatis dilarang sebelum ada kebijakan privasi & persetujuan tertulis pekerja. Kirim foto papan tulis secara manual.',
        ['human_photo'],
      ),
    };
  }
  if (!input.photoPath.trim()) {
    return {
      ok: false,
      error: structuredError('foto_kosong', 'Path foto papan tulis wajib diisi.', []),
    };
  }
  if (!input.submittedBy.trim()) {
    return {
      ok: false,
      error: structuredError('pengirim_kosong', 'Identitas pengirim foto papan tulis wajib ada.', []),
    };
  }

  const lines = input.extractedText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

  const items: WhiteboardTaskItem[] = [];
  let matchedLines = 0;

  for (const line of lines) {
    const parts = line.split(/\s*[:|]\s*/);
    const taskLabel = (parts[0] ?? '').trim();
    if (!taskLabel) continue;
    const statusText = (parts[1] ?? line).trim();
    const assigneeLabel = parts[2] ? parts[2].trim() : null;
    const inferred = inferStageAndPct(statusText);
    if (inferred.matched) matchedLines += 1;
    const baseConf = typeof input.ocrConfidence === 'number' && Number.isFinite(input.ocrConfidence)
      ? Math.max(0, Math.min(1, input.ocrConfidence))
      : 0.8;
    const lineConf = inferred.matched ? baseConf : Math.min(baseConf, 0.55);
    items.push({
      taskLabel,
      stage: inferred.stage,
      progressPct: inferred.pct,
      assigneeLabel: assigneeLabel || null,
      confidence: Number(lineConf.toFixed(2)),
    });
  }

  const baseOcr = typeof input.ocrConfidence === 'number' && Number.isFinite(input.ocrConfidence)
    ? Math.max(0, Math.min(1, input.ocrConfidence))
    : 0.8;
  const matchRatio = items.length > 0 ? matchedLines / items.length : 0;
  const confidence = Number((items.length === 0 ? Math.min(baseOcr, 0.3) : baseOcr * (0.5 + 0.5 * matchRatio)).toFixed(2));
  const evidenceRef = { table: 'planner_channel_questions' as const, id: input.photoPath };

  if (confidence < 0.6 || items.length === 0) {
    return {
      ok: true,
      status: 'perlu_konfirmasi_manusia',
      confidence,
      items,
      question: 'Tulisan papan tulis kurang jelas (kepercayaan < 60%). Mohon ketik ulang atau kirim foto lebih terang.',
      evidenceRef,
    };
  }

  return {
    ok: true,
    status: 'siap_draft_progres',
    confidence,
    items,
    question: null,
    evidenceRef,
  };
}
