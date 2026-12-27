export const READINESS_LAYER_NAMES = {
  L0: 'Domain',
  L1: 'Capability',
  L2: 'Workflow',
  L3: 'Surface',
  L4: 'Verifiable atom',
} as const;

export type ReadinessLayer = keyof typeof READINESS_LAYER_NAMES;

export const READINESS_SCORE_TONES = [
  { minimum: 90, label: 'Kuat', className: 'bg-emerald-100 text-emerald-800 ring-emerald-300' },
  { minimum: 75, label: 'Baik', className: 'bg-sky-100 text-sky-800 ring-sky-300' },
  { minimum: 60, label: 'Perlu perhatian', className: 'bg-amber-100 text-amber-800 ring-amber-300' },
  { minimum: 0, label: 'Kritis', className: 'bg-rose-100 text-rose-800 ring-rose-300' },
] as const;

export function readinessScoreTone(score: number) {
  return READINESS_SCORE_TONES.find((tone) => score >= tone.minimum) ?? READINESS_SCORE_TONES[3];
}

export function createReadinessMasterPrompt(context: {
  summary: string;
  allowedAreas: string[];
  verificationCommands: string[];
}) {
  return [
    'Anda bekerja pada Froyek Developer Command Center.',
    'Baca AGENTS.md dan sumber readiness kanonik sebelum mengubah kode.',
    'Jaga skor, blocker, status produksi, dan data Kanban tetap sesuai bukti yang tersedia.',
    `Ringkasan readiness: ${context.summary}`,
    `Area kerja yang diizinkan: ${context.allowedAreas.join(', ')}`,
    `Perintah verifikasi: ${context.verificationCommands.join(' ; ')}`,
    'Laporkan file yang berubah, hasil verifikasi aktual, serta keterbatasan yang belum selesai.',
  ].join('\n');
}
