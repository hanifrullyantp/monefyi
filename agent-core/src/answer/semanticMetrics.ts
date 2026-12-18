/**
 * Fase H4 — Lapisan semantik tervalidasi.
 * LLM hanya memilih metrik + filter + periode; angka dihitung oleh RPC SQL read-only
 * `planner_ai_metric` (SECURITY INVOKER, org-scoped, batas baris & waktu) memakai JWT pengguna.
 */
import type { AnswerBlock, KnowledgeModule } from './types.ts';

export type MetricRole = 'worker' | 'manager' | 'owner';

export type MetricColumn = { key: string; label: string; kind: 'text' | 'rupiah' | 'angka' | 'persen' | 'tanggal' };

export type MetricDef = {
  id: string;
  label: string;
  module: KnowledgeModule;
  minRole: MetricRole;
  definisi: string;
  rumus: string;
  sumber: string;
  usesPeriod: boolean;
  defaultPeriod: PeriodKey | null;
  keywords: RegExp;
  columns: MetricColumn[];
  totalLabel?: string;
  route: string;
};

export const METRICS: MetricDef[] = [
  {
    id: 'ringkasan_proyek',
    label: 'Ringkasan proyek',
    module: 'proyek',
    minRole: 'worker',
    definisi: 'Jumlah proyek per status dan rata-rata progres fisik.',
    rumus: 'COUNT(proyek) dan AVG(progress_pct) per status; proyek terhapus tidak dihitung.',
    sumber: 'Data proyek',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(ringkas(an)? proyek|status proyek|berapa proyek|jumlah proyek|proyek (aktif|berjalan)|semua proyek|daftar proyek|progres proyek|progress proyek)\b/,
    columns: [
      { key: 'status', label: 'Status', kind: 'text' },
      { key: 'jumlah', label: 'Jumlah', kind: 'angka' },
      { key: 'rata_progres', label: 'Rata-rata progres', kind: 'persen' },
    ],
    totalLabel: 'Total proyek',
    route: '/app?tab=projects',
  },
  {
    id: 'proyek_terlambat',
    label: 'Proyek melewati tenggat',
    module: 'proyek',
    minRole: 'worker',
    definisi: 'Proyek aktif yang tanggal selesai rencananya sudah lewat tetapi progres belum 100%.',
    rumus: 'planned_end < hari ini (Asia/Pontianak) dan progress_pct < 100 dan status bukan selesai/batal.',
    sumber: 'Data proyek',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(proyek (mana |apa )?(yang )?(telat|terlambat|molor|lewat tenggat|lewat deadline)|tenggat (proyek )?lewat|deadline (proyek )?lewat|lewat tenggat)\b/,
    columns: [
      { key: 'nama', label: 'Proyek', kind: 'text' },
      { key: 'tenggat', label: 'Tenggat', kind: 'tanggal' },
      { key: 'progres', label: 'Progres', kind: 'persen' },
      { key: 'hari_telat', label: 'Hari lewat', kind: 'angka' },
    ],
    totalLabel: 'Proyek lewat tenggat',
    route: '/app?tab=projects',
  },
  {
    id: 'pekerjaan_telat',
    label: 'Item pekerjaan telat',
    module: 'proyek',
    minRole: 'worker',
    definisi: 'Item pekerjaan yang tanggal selesai rencananya sudah lewat dengan progres di bawah 100%.',
    rumus: 'work_items.planned_end < hari ini dan progress_pct < 100.',
    sumber: 'Data item pekerjaan',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(pekerjaan (yang )?(telat|terlambat)|item (yang )?(telat|terlambat)|tugas (yang )?(telat|terlambat))\b/,
    columns: [
      { key: 'proyek', label: 'Proyek', kind: 'text' },
      { key: 'pekerjaan', label: 'Pekerjaan', kind: 'text' },
      { key: 'tenggat', label: 'Tenggat', kind: 'tanggal' },
      { key: 'progres', label: 'Progres', kind: 'persen' },
    ],
    totalLabel: 'Item telat',
    route: '/app?tab=projects',
  },
  {
    id: 'progres_tanpa_bukti',
    label: 'Progres tanpa foto/lampiran',
    module: 'proyek',
    minRole: 'worker',
    definisi: 'Item pekerjaan yang progresnya di atas 0% tetapi belum punya foto atau lampiran.',
    rumus: 'work_items.progress_pct > 0 dan attachments kosong.',
    sumber: 'Data item pekerjaan',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(tanpa (foto|lampiran|bukti)|belum (ada )?(foto|lampiran|bukti)|progres tanpa)\b/,
    columns: [
      { key: 'proyek', label: 'Proyek', kind: 'text' },
      { key: 'pekerjaan', label: 'Pekerjaan', kind: 'text' },
      { key: 'progres', label: 'Progres', kind: 'persen' },
    ],
    totalLabel: 'Item tanpa bukti',
    route: '/app?tab=projects',
  },
  {
    id: 'sisa_anggaran_proyek',
    label: 'Sisa anggaran proyek',
    module: 'keuangan',
    minRole: 'manager',
    definisi: 'Anggaran proyek dikurangi biaya yang sudah terpakai, per proyek aktif.',
    rumus: 'total_budget − total_spent; persen terpakai = total_spent ÷ total_budget.',
    sumber: 'Data proyek (anggaran & biaya tercatat)',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(sisa (anggaran|budget|rap)|anggaran (proyek|tersisa)|budget (proyek|tersisa)|over ?budget|melebihi (anggaran|rap|budget)|serapan (anggaran|rap))\b/,
    columns: [
      { key: 'nama', label: 'Proyek', kind: 'text' },
      { key: 'anggaran', label: 'Anggaran', kind: 'rupiah' },
      { key: 'terpakai', label: 'Terpakai', kind: 'rupiah' },
      { key: 'sisa', label: 'Sisa', kind: 'rupiah' },
      { key: 'persen_terpakai', label: 'Terpakai', kind: 'persen' },
    ],
    totalLabel: 'Total sisa anggaran',
    route: '/app?tab=projects',
  },
  {
    id: 'margin_proyek',
    label: 'Margin kas proyek',
    module: 'keuangan',
    minRole: 'owner',
    definisi: 'Uang diterima dari klien dikurangi biaya terpakai per proyek (margin kas, bukan laba akuntansi).',
    rumus: 'total_received − total_spent.',
    sumber: 'Data proyek (penerimaan & biaya tercatat)',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(margin|untung|keuntungan|laba) (proyek|per proyek)\b|\bproyek (paling )?(untung|rugi)\b/,
    columns: [
      { key: 'nama', label: 'Proyek', kind: 'text' },
      { key: 'diterima', label: 'Diterima', kind: 'rupiah' },
      { key: 'terpakai', label: 'Terpakai', kind: 'rupiah' },
      { key: 'margin', label: 'Margin kas', kind: 'rupiah' },
    ],
    totalLabel: 'Total margin kas',
    route: '/app?tab=projects',
  },
  {
    id: 'piutang_jatuh_tempo',
    label: 'Piutang jatuh tempo',
    module: 'keuangan',
    minRole: 'manager',
    definisi: 'Tagihan ke pihak lain yang belum lunas dan tanggal jatuh temponya sudah lewat.',
    rumus: 'SUM(amount − paid_amount) untuk piutang belum lunas dengan due_date < hari ini.',
    sumber: 'Data piutang',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(piutang|tagihan (yang )?belum (dibayar|lunas)|belum bayar|nunggak|jatuh tempo)\b/,
    columns: [
      { key: 'pihak', label: 'Pihak', kind: 'text' },
      { key: 'sisa', label: 'Sisa tagihan', kind: 'rupiah' },
      { key: 'jatuh_tempo', label: 'Jatuh tempo', kind: 'tanggal' },
      { key: 'hari_lewat', label: 'Hari lewat', kind: 'angka' },
    ],
    totalLabel: 'Total piutang jatuh tempo',
    route: '/app?tab=finance',
  },
  {
    id: 'hutang_jatuh_tempo',
    label: 'Hutang jatuh tempo',
    module: 'keuangan',
    minRole: 'manager',
    definisi: 'Kewajiban ke supplier/pihak lain yang belum lunas dan sudah lewat jatuh tempo.',
    rumus: 'SUM(amount − paid_amount) untuk hutang belum lunas dengan due_date < hari ini.',
    sumber: 'Data hutang',
    usesPeriod: false,
    defaultPeriod: null,
    keywords: /\b(hutang|utang|kewajiban (bayar|ke supplier))\b/,
    columns: [
      { key: 'pihak', label: 'Pihak', kind: 'text' },
      { key: 'sisa', label: 'Sisa hutang', kind: 'rupiah' },
      { key: 'jatuh_tempo', label: 'Jatuh tempo', kind: 'tanggal' },
      { key: 'hari_lewat', label: 'Hari lewat', kind: 'angka' },
    ],
    totalLabel: 'Total hutang jatuh tempo',
    route: '/app?tab=finance',
  },
  {
    id: 'arus_kas_periode',
    label: 'Arus kas',
    module: 'keuangan',
    minRole: 'manager',
    definisi: 'Uang masuk dan keluar dari akun kas pada periode yang diminta, dari buku besar.',
    rumus: 'Masuk = SUM(debit) dan keluar = SUM(credit) baris jurnal pada akun bertipe kas; bersih = masuk − keluar.',
    sumber: 'Buku besar (jurnal akun kas)',
    usesPeriod: true,
    defaultPeriod: 'bulan_ini',
    keywords: /\b(arus kas|cash ?flow|uang masuk|uang keluar|pemasukan|pengeluaran|kas (bulan|minggu|hari)|kas minus|saldo kas)\b/,
    columns: [
      { key: 'tanggal', label: 'Tanggal', kind: 'tanggal' },
      { key: 'masuk', label: 'Masuk', kind: 'rupiah' },
      { key: 'keluar', label: 'Keluar', kind: 'rupiah' },
      { key: 'bersih', label: 'Bersih', kind: 'rupiah' },
    ],
    totalLabel: 'Arus kas bersih',
    route: '/app?tab=finance',
  },
  {
    id: 'kehadiran_periode',
    label: 'Kehadiran tim',
    module: 'sdm',
    minRole: 'manager',
    definisi: 'Jumlah hari hadir (absen masuk) per anggota pada periode yang diminta.',
    rumus: 'COUNT(DISTINCT tanggal absen masuk) per anggota pada periode, zona waktu Asia/Pontianak.',
    sumber: 'Data absensi',
    usesPeriod: true,
    defaultPeriod: 'minggu_ini',
    keywords: /\b(absen|absensi|kehadiran|hadir|tidak hadir|bolos|masuk kerja)\b/,
    columns: [
      { key: 'anggota', label: 'Anggota', kind: 'text' },
      { key: 'hari_hadir', label: 'Hari hadir', kind: 'angka' },
      { key: 'terakhir', label: 'Absen terakhir', kind: 'tanggal' },
    ],
    totalLabel: 'Total hari hadir',
    route: '/app?tab=hr',
  },
];

export const METRIC_BY_ID = new Map(METRICS.map((m) => [m.id, m]));

export function matchMetricsForText(normalizedText: string): string[] {
  const out: string[] = [];
  for (const m of METRICS) if (m.keywords.test(normalizedText)) out.push(m.id);
  // "hutang" juga cocok "piutang"? regex hutang memakai \b sehingga "piutang" tidak cocok. Batasi 2 metrik/giliran.
  return out.slice(0, 2);
}

// ------------------------------------------------------------ Periode (H4)

export type PeriodKey = 'hari_ini' | 'kemarin' | 'minggu_ini' | 'minggu_lalu' | 'bulan_ini' | 'bulan_lalu' | 'tahun_ini' | '30_hari' | '7_hari';
export type Period = { key: PeriodKey; from: string; to: string; label: string };

/** Zona waktu baku aplikasi: Asia/Pontianak (UTC+7, tanpa DST). */
export const APP_TZ_OFFSET_HOURS = 7;

function localDate(now: Date): Date {
  return new Date(now.getTime() + APP_TZ_OFFSET_HOURS * 3600_000);
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400_000);
}
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function resolvePeriod(key: PeriodKey, now: Date): Period {
  const l = localDate(now);
  const today = new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()));
  const dow = (today.getUTCDay() + 6) % 7; // Senin = 0
  switch (key) {
    case 'hari_ini':
      return { key, from: iso(today), to: iso(today), label: `hari ini (${iso(today)})` };
    case 'kemarin': {
      const y = addDays(today, -1);
      return { key, from: iso(y), to: iso(y), label: `kemarin (${iso(y)})` };
    }
    case 'minggu_ini': {
      const s = addDays(today, -dow);
      return { key, from: iso(s), to: iso(today), label: `minggu ini (${iso(s)} s.d. ${iso(today)})` };
    }
    case 'minggu_lalu': {
      const s = addDays(today, -dow - 7);
      return { key, from: iso(s), to: iso(addDays(s, 6)), label: `minggu lalu (${iso(s)} s.d. ${iso(addDays(s, 6))})` };
    }
    case 'bulan_lalu': {
      const s = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      const e = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
      return { key, from: iso(s), to: iso(e), label: `bulan lalu (${BULAN[s.getUTCMonth()]} ${s.getUTCFullYear()})` };
    }
    case 'tahun_ini': {
      const s = new Date(Date.UTC(today.getUTCFullYear(), 0, 1));
      return { key, from: iso(s), to: iso(today), label: `tahun ini (${today.getUTCFullYear()})` };
    }
    case '30_hari':
      return { key, from: iso(addDays(today, -29)), to: iso(today), label: '30 hari terakhir' };
    case '7_hari':
      return { key, from: iso(addDays(today, -6)), to: iso(today), label: '7 hari terakhir' };
    case 'bulan_ini':
    default: {
      const s = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      return { key: 'bulan_ini', from: iso(s), to: iso(today), label: `bulan ini (${BULAN[s.getUTCMonth()]} ${s.getUTCFullYear()}, s.d. ${iso(today)})` };
    }
  }
}

export function detectPeriodKey(normalizedText: string): PeriodKey | null {
  const t = normalizedText;
  if (/\bhari ini\b/.test(t)) return 'hari_ini';
  if (/\bkemarin\b/.test(t)) return 'kemarin';
  if (/\bminggu (ini|sekarang)\b|\bpekan ini\b/.test(t)) return 'minggu_ini';
  if (/\bminggu (lalu|kemarin)\b|\bpekan lalu\b/.test(t)) return 'minggu_lalu';
  if (/\bbulan (lalu|kemarin)\b/.test(t)) return 'bulan_lalu';
  if (/\bbulan (ini|sekarang)\b/.test(t)) return 'bulan_ini';
  if (/\btahun (ini|sekarang)\b/.test(t)) return 'tahun_ini';
  if (/\b30 hari\b|\bsebulan terakhir\b/.test(t)) return '30_hari';
  if (/\b7 hari\b|\bseminggu terakhir\b/.test(t)) return '7_hari';
  return null;
}

/** Perbandingan periode: "dibanding bulan lalu" → periode pembanding. */
export function comparisonPeriodKey(primary: PeriodKey, normalizedText: string): PeriodKey | null {
  if (!/\b(banding|dibanding|bandingkan|vs|versus|dari)\b/.test(normalizedText)) return null;
  if (primary === 'bulan_ini') return 'bulan_lalu';
  if (primary === 'minggu_ini') return 'minggu_lalu';
  if (primary === 'hari_ini') return 'kemarin';
  return null;
}

// ------------------------------------------------------------ Hasil & format

export type MetricRequest = {
  metricId: string;
  period: Period | null;
  projectId: string | null;
  limit: number;
};

export type MetricResult = {
  metricId: string;
  ok: boolean;
  rows: Array<Record<string, string | number | null>>;
  total: number | null;
  rowCount: number;
  truncated: boolean;
  period: Period | null;
  projectId: string | null;
  error?: 'izin_ditolak' | 'galat' | 'timeout' | 'tidak_ada_data';
};

export function formatRupiah(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  const sign = v < 0 ? '-' : '';
  return `${sign}Rp ${Math.round(Math.abs(v)).toLocaleString('id-ID')}`;
}

export function formatCell(kind: MetricColumn['kind'], value: unknown): string | number {
  if (value === null || value === undefined || value === '') return '—';
  if (kind === 'rupiah') return formatRupiah(Number(value));
  if (kind === 'persen') return `${Math.round(Number(value) * 10) / 10}%`;
  if (kind === 'angka') return Number(value);
  return String(value);
}

export function metricResultToBlocks(def: MetricDef, res: MetricResult): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  if (!res.rows.length) return blocks;
  const subtitleParts = [res.period?.label, res.truncated ? `menampilkan ${res.rows.length} teratas` : null].filter(Boolean);
  if (def.id === 'arus_kas_periode' && res.rows.length >= 2) {
    blocks.push({
      v: 1,
      type: 'grafik',
      title: `${def.label} ${res.period?.label ?? ''}`.trim(),
      kind: 'bar',
      labels: res.rows.map((r) => String(r.tanggal ?? '')),
      series: [
        { name: 'Masuk', color: '#16a34a', values: res.rows.map((r) => Number(r.masuk ?? 0)) },
        { name: 'Keluar', color: '#dc2626', values: res.rows.map((r) => Number(r.keluar ?? 0)) },
      ],
      unit: 'Rp',
      sourceLabel: def.sumber,
    });
  }
  blocks.push({
    v: 1,
    type: 'tabel',
    title: def.label,
    subtitle: subtitleParts.join(' · ') || undefined,
    columns: def.columns.map((c) => ({ key: c.key, label: c.label, numeric: c.kind === 'rupiah' || c.kind === 'angka' || c.kind === 'persen', align: c.kind === 'text' || c.kind === 'tanggal' ? 'left' : 'right' })),
    rows: res.rows.map((r) => Object.fromEntries(def.columns.map((c) => [c.key, formatCell(c.kind, r[c.key])]))),
    exportFileName: `${def.id}.csv`,
  });
  return blocks;
}

/** Kalimat deterministik (dipakai bila model tidak tersedia atau verifikasi angka gagal). */
export function metricDeterministicSummary(def: MetricDef, res: MetricResult): string {
  const scope = [res.period?.label, res.projectId ? 'untuk proyek yang sedang dibuka' : null].filter(Boolean).join(', ');
  if (!res.ok) {
    if (res.error === 'izin_ditolak') return `Data "${def.label}" hanya bisa dibuka oleh pengelola organisasi.`;
    return `Saya belum berhasil mengambil data "${def.label}" sekarang. Coba lagi sebentar lagi.`;
  }
  if (!res.rows.length) return `Tidak ada data "${def.label}"${scope ? ` (${scope})` : ''}. ${emptyHint(def.id)}`.trim();
  const totalKind = def.columns.find((c) => c.kind === 'rupiah') ? 'rupiah' : 'angka';
  const totalText = res.total !== null ? `${def.totalLabel ?? 'Total'}: ${totalKind === 'rupiah' ? formatRupiah(res.total) : res.total}` : '';
  return [`${def.label}${scope ? ` (${scope})` : ''}: ${res.rowCount} baris ditemukan.`, totalText, `Sumber: ${def.sumber}.`].filter(Boolean).join(' ');
}

function emptyHint(metricId: string): string {
  if (metricId === 'piutang_jatuh_tempo') return 'Artinya tidak ada tagihan yang lewat jatuh tempo, atau piutang belum dicatat di Froyek.';
  if (metricId === 'arus_kas_periode') return 'Belum ada transaksi kas yang tercatat pada periode ini.';
  if (metricId === 'kehadiran_periode') return 'Belum ada absen masuk yang tercatat pada periode ini.';
  return '';
}

/** Kumpulan angka bukti untuk verifikasi (tahap 6). */
export function evidenceNumbers(results: MetricResult[]): number[] {
  const nums: number[] = [];
  for (const r of results) {
    if (r.total !== null) nums.push(Number(r.total));
    nums.push(r.rowCount);
    for (const row of r.rows) for (const v of Object.values(row)) if (typeof v === 'number') nums.push(v);
  }
  return nums;
}
