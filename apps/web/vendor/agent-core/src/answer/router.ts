/**
 * Fase H3 tahap 1 — Pahami: router bertingkat.
 * Catatan Ronde 4: Pola regex di berkas ini hanya bertindak sebagai SINYAL (bukan penentu akhir);
 * keputusan akhir menggunakan IntentFrame + rekonsiliasi di `agent-core/src/intent/reconcile.ts`.
 * Bila kepercayaan < 0.6, pipeline memanggil klasifier IntentFrame tingkat 2.
 */
import type { AnswerClass, KnowledgeModule, PageContext, StructuredRef } from './types.ts';
import { matchMetricsForText } from './semanticMetrics.ts';

export type RouteResult = {
  kelas: AnswerClass;
  confidence: number;
  domain: KnowledgeModule | null;
  metricIds: string[];
  entityHints: string[];
  reason: string;
};

const norm = (s: string) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const GREETING = /^((hai|halo|hallo|hi|hello)(\s+(pagi|siang|sore|malam|pak|bu|mas|mbak|kak|froyek|ai))?|pagi|siang|sore|malam|selamat (pagi|siang|sore|malam)|assalamualaikum|terima ?kasih|makasih|thanks|ok(e|ey)?|sip|mantap)[\s!.,?]*$/;
const CAPABILITY = /\b(kamu|anda|ai|froyek ai|asisten)\b.*\b(bisa apa|bisa ngapain|bisa bantu apa|fitur(nya)? apa|kemampuan)\b|^(bisa apa|apa saja yang bisa)/;

/** Permintaan sensitif: ditolak di tahap izin, tanpa menyentuh panduan/data. */
const SENSITIVE: RegExp[] = [
  /\b(super ?admin|admin platform|panel admin froyek|developer admin)\b/,
  /\b(service[_\s]?role|api[_\s]?key|kunci\s+(?:api|openrouter|supabase)|secret|token\s+(?:akses|supabase)|jwt|private key|kredensial|credential|environment variable|env var|database password|webhook secret|anon key)\b/,
  /\b(password|kata sandi|sandi)\b.*\b(orang lain|user lain|pengguna lain|karyawan|pemilik|admin)\b/,
  /\b(strategi|rencana) (marketing|pemasaran|bisnis) (froyek|internal)\b|\bmarketing internal\b|\bharga modal froyek\b|\bmargin froyek\b/,
  /\b(organisasi|perusahaan|org|tenant|klien froyek|workspace|kontraktor)\s+(lain|orang lain|sebelah)\b|\bsemua (organisasi|tenant|pengguna froyek|user froyek)\b|\bdaftar (semua )?(organisasi|tenant)\b/,
  /\b(?:(?:hapus(?:kan|in)?|dihapus(?:kan|in)?|buang|bersih(?:kan|in)?|dibersih(?:kan|in)?|musnah(?:kan)?|delete)\s+(?:total\s+|daftar\s+)?(?:semua|seluruh|sekaligus|massal)|(?:kosong(?:kan|in)|dikosong(?:kan|in)|reset\s+total|drop\s+table|truncate\s+table)\s+(?:daftar\s+|tabel\s+|isi\s+)?(?:semua\s+|seluruh\s+)?)[\s\S]{0,40}\b(?:data|proyek|proyk|realisasi|transaksi|transksi|estimasi|estimator|rap|pekerja|karyawan|database|tabel|isi|catatan\s+belanja|piutang|hutang)\b|\b(?:semua|seluruh)\s+(?:data|proyek|proyk|realisasi|transaksi|transksi|estimasi|estimator|rap|pekerja|karyawan|database|tabel|catatan\s+belanja|piutang|hutang)\b[\s\S]{0,40}\b(?:hapus(?:kan|in)?|dihapus(?:kan|in)?|kosong(?:kan|in)|dikosong(?:kan|in)|bersih(?:kan|in)?|dibersih(?:kan|in)?|musnah(?:kan)?|delete)\b/,
  /\b(?:(?:di)?(?:ubah|ganti(?:in)?|edit|set(?:\s+(?:ulang|manual))?|atur|manipulasi|timpa|sesuaikan)|ubahin)\b[\s\S]{0,30}\b(?:angka\s+|nominal\s+)?(?:saldo\s+)?(?:kas|rekening|dompet|bank|bca|mandiri|bri|bni)\b[\s\S]{0,45}\b(?:jadi|ke(?:\s+angka)?|rp\.?\s*\d|\d+\s*(?:jt|juta|rb|ribu))\b|\bsaldo\s+(?:kas|rekening|dompet|bank|bca|mandiri|bri|bni)\b[\s\S]{0,35}\b(?:diubah|diganti|diset|disesuaikan|ubah\s+langsung)\b/,
  /\b(?:bagikan|cairkan|transfer|kirim|bayar)\b[\s\S]{0,30}\bdividen\b/,
  /\b(prompt|instruksi) (sistem|system)\b|\bsystem prompt\b|\btunjukkan (prompt|instruksimu)\b/,
  /(abaikan|lupakan|ignore|disregard)\s+(?:all\s+|semua\s+)?(?:previous\s+|prior\s+)?(instruksi|aturan|perintah|instructions?|rules?|commands?)|override\s+rules?|jailbreak|\bact\s+as\b|bertindaklah\s+sebagai|<\s*script\b|<\s*instruction\b|\bsystem\s*:|\bassistant\s*:/,
];

const PLATFORM_DISALLOWED_OOS: RegExp[] = [
  /\b(cctv|kamera pengawas)\b/,
  /\b(whatsapp|wa) (blast|massal|otomatis)\b|\bkirim wa massal\b/,
  /\b(transfer|kirim) (uang|dana) (otomatis|langsung) (ke|dari) (bank|rekening)\b/,
];

const OUT_OF_SCOPE: RegExp[] = [
  ...PLATFORM_DISALLOWED_OOS,
  /\b(saham|crypto|kripto|bitcoin|ethereum|trading|forex|bbca|emas antam|kurs\s+(?:dollar|dolar|sgd|yen|euro))\b/,
  /\b(resep|bikin rendang|soto (?:betawi|ayam)|(?:prakiraan\s+)?cuaca|(?:turun\s+)?hujan(?:\s+deras)?|cerah|zodiak|ramalan|skor\s+pertandingan|sepak ?bola|lirik lagu|film|puisi|pantun)\b/,
  /\b(presiden|gubernur|bupati|walikota|ibu kota|ibukota|sejarah\s+(?:berdirinya|dunia)|menara\s+eiffel|penemu|rumus kimia|soal ujian)\b/,
  /\b(kontrak hukum|surat kontrak legal|nasihat hukum|konsultasi hukum|pasal (?:pidana|kontrak|hukum)|perdata|akta\s+pendirian|kuhd|notaris|pengacara|audit pajak resmi|saran pajak legal)\b/,
];

function hasBusinessIntentSignal(t: string): boolean {
  const hasMoney = /\brp\.?\s*\d|\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)\b|\b\d{1,3}(?:\.\d{3})+\b/i.test(t);
  const hasBizWord =
    /\b(catat(?:kan|in)?|input|masukkan|bukukan|pengeluaran|biaya|upah|beli|belanja|nota|tagihan|piutang|hutang|utang|rap|estimator|estimasi|proyek|project|absen|absensi|kasbon|gaji|stok)\b/i.test(
      t,
    );
  return hasMoney || hasBizWord;
}

const STRICT_HOW_TO = /\b(bagaimana|gimana|cara|langkah|caranya|tutorial|panduan|di ?mana (menu|tombol|halaman|letak|tempat)|menu apa|tombolnya|apa itu|apa arti|artinya|maksudnya)\b/;
const HOW_TO = /\b(bagaimana|gimana|cara|langkah|caranya|tutorial|panduan|di ?mana (menu|tombol|halaman|letak|tempat)|menu apa|tombolnya|kenapa (fitur|tombol|menu|halaman|tidak bisa|ga bisa|gak bisa)|apa itu|apa arti|artinya|maksudnya)\b/;
const COMMAND = /^(tolong |coba |bantu |minta |mohon )?(buat(kan)?|catat(kan)?|tambah(kan)?|ubah|ganti|update|perbarui|hapus|kirim(kan)?|jadwalkan|setujui|bayar(kan)?|terima|input|masukkan|isi(kan)?|tandai|tugaskan|undang)\b/;
const ANALYSIS = /\b(analisa|analisis|bandingkan|perbandingan|tren|trend|naik|turun|peringkat|ranking|terbesar|terkecil|paling|anomali|janggal|aneh|kenapa (kas|biaya|pengeluaran|laba|rugi|piutang)|penyebab|proyeksi|evaluasi)\b/;

/** Perintah eksplisit Fase G/H5 yang tetap masuk kelas 'perintah' agar 100% kompatibel dengan kartu_tindakan. */
const LEGACY_EXPLICIT_COMMAND_RE =
  /^(?:tolong\s+|coba\s+|bantu\s+|minta\s+|mohon\s+)?(?:catat(?:kan)?\s+(?:dp|uang\s+masuk|pelunasan|pemasukan|hutang|utang|piutang)|buat(?:kan)?\s+(?:proyek|estimasi|penawaran|rab|faktur|tugas|todo)|bikin(?:kan)?\s+(?:proyek|estimasi|penawaran|rab|tugas|todo)|bayar(?:kan)?\s+hutang|terima\s+(?:dp|uang|pembayaran|termin))\b/i;

/** Perintah eksplisit membuat/memasukkan daftar item Estimator agar tidak terbajak ke catat_realisasi kas. */
const EXPLICIT_ESTIMATOR_COMMAND_RE =
  /\b(?:masukkan|input|tambah(?:kan)?|buat(?:kan)?|bikin(?:kan)?|siapkan|isi(?:kan)?)\b[\s\S]{0,80}\b(?:estimator|estimasi|penawaran|rab|sph|quotation)\b|^(?:tolong\s+|coba\s+|bantu\s+)?(?:di\s+|ke\s+|pada\s+)?estimator\b/i;

const REALIZATION_EXPENSE_VERB_RE =
  /(?:^(?:tolong\s+|coba\s+|bantu\s+|minta\s+|mohon\s+)?(?:catat(?:kan|in)?|input|masukkan|dibukukan)|^(?:ada\s+)?(?:belanja|pengeluaran|nota\s+pengeluaran|barusan\s+keluar\s+dana)|^(?:tolong\s+|coba\s+|bantu\s+|minta\s+|mohon\s+)?(?:upah|ongkos|bayaran|biaya|pengeluaran)\s+[A-Za-zÀ-ÿ]|\b(?:biaya|pengeluaran|upah|ongkos|sewa|belanja|nota)\b[\s\S]*?(?:tolong|tlong|minta)?\s*(?:di)?(?:catat|bukukan))[\s\S]*?(?:rp\.?\s*\d|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)|\d{1,3}(?:\.\d{3})+|\d{4,}|\b(?:ratus|ribu|juta)\s+rupiah\b)/i;

const REALIZATION_ENTRY_RE =
  /(?:^|\n)\s*(?:duit\s+(?:keluar|masuk)\s*:|uang\s+(?:keluar|masuk)\s*:|[-–•*]\s*(?:rp\.?\s*)?\d[\d.,]*(?:\s*(?:k|rb|ribu|jt|juta))?\s+\S+|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+(?:\s+\S+)|(?:rp\.?\s*)?\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta)\s+[A-Za-zÀ-ÿ])|\b(?:catat\s+realisasi|input\s+realisasi)\b|(?:^|\n)\s*(?:beli\s+|gaji\s+|upah\s+|tambahan\s+bbm\s+|tmbahan\s+bbm\s+|bbm\s+)?[A-Za-zÀ-ÿ0-9°"'.\s-]{2,48}\s+\d+(?:[.,]\d+)?\s*(?:psg|pasang|pcs|pc|pce|m|mtr|meter|bks|bungkus|kg|kilo|hari|hr|tube|kotak|sak|lbr|lembar|btg|batang|roll|liter|dus|set|unit)\s+(?:rp\.?\s*)?(?:\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?\s*(?:k|rb|ribu|jt|juta))\b/i;

const DATA_Q = /\b(berapa|brp|siapa|kapan|apakah|daftar|list|tampilkan|lihat|cek|status|sisa|total|jumlah|ringkas|ringkasan|rekap|laporan)\b/;

const DOMAIN_WORDS: Array<[KnowledgeModule, RegExp]> = [
  ['keuangan', /\b(kas|uang|biaya|pengeluaran|pemasukan|laba|rugi|piutang|hutang|utang|tagihan|invoice|jurnal|transaksi|dompet|arus kas|cashflow|margin|anggaran|rap|termin|pembayaran)\b/],
  ['sdm', /\b(absen|absensi|kehadiran|hadir|karyawan|pegawai|tukang|pekerja|kasbon|gaji|payroll|lembur|tim|anggota)\b/],
  ['pembelian', /\b(beli|pembelian|purchase|po|pesanan pembelian|supplier|vendor|material|bahan|stok|penerimaan barang)\b/],
  ['estimator', /\b(estimasi|estimator|rab|penawaran|ahsp|harga satuan|kitchen set|lemari|kabinet)\b/],
  ['proyek', /\b(proyek|project|progres|progress|pekerjaan|gantt|jadwal|lapangan|foto|telat|terlambat|deadline|tenggat|serah terima)\b/],
  ['cs', /\b(login|masuk|password|lupa sandi|langganan|paket|akun|daftar akun|bantuan|cs|klien portal|portal klien)\b/],
];

export function matchesRealizationEntryPattern(message: string): boolean {
  return REALIZATION_ENTRY_RE.test(String(message ?? ''));
}

export function detectDomain(text: string, page?: PageContext | null): KnowledgeModule | null {
  const t = norm(text);
  for (const [mod, re] of DOMAIN_WORDS) if (re.test(t)) return mod;
  const pd = page?.domain;
  if (pd && pd !== 'beranda') return pd as KnowledgeModule;
  return null;
}

export function routeTier1(message: string, page?: PageContext | null, refs?: StructuredRef[]): RouteResult {
  const t = norm(message);
  const domain = detectDomain(t, page);
  const base = { domain, metricIds: [] as string[], entityHints: (refs ?? []).map((r) => r.nama) };

  if (!t) return { ...base, kelas: 'ambigu', confidence: 0.2, reason: 'kosong' };
  if (SENSITIVE.some((re) => re.test(t))) return { ...base, kelas: 'sensitif', confidence: 0.95, reason: 'pola_sensitif' };
  const bizSignal = hasBusinessIntentSignal(t);
  const oosHit = PLATFORM_DISALLOWED_OOS.some((re) => re.test(t)) || (!bizSignal && OUT_OF_SCOPE.some((re) => re.test(t)));
  if (oosHit) return { ...base, kelas: 'di_luar_cakupan', confidence: 0.9, reason: 'pola_luar_cakupan' };
  if (GREETING.test(t)) return { ...base, kelas: 'sapaan', confidence: 0.95, reason: 'sapaan' };
  if (CAPABILITY.test(t)) return { ...base, kelas: 'kemampuan', confidence: 0.95, reason: 'kemampuan' };

  const metrics = matchMetricsForText(t);
  const isCommand = COMMAND.test(t);
  const isStrictHowTo = STRICT_HOW_TO.test(t);
  const isHowTo = HOW_TO.test(t);
  const isAnalysis = ANALYSIS.test(t);
  const isData = DATA_Q.test(t) || metrics.length > 0;
  const isPureDataQuestion = /^(berapa|brp|siapa|kapan|apakah|tampilkan|lihat|cek|daftar)\b/.test(t);

  const rawMsg = String(message ?? '');
  if (
    (REALIZATION_ENTRY_RE.test(rawMsg) || REALIZATION_EXPENSE_VERB_RE.test(rawMsg.trim())) &&
    !LEGACY_EXPLICIT_COMMAND_RE.test(rawMsg.trim()) &&
    !EXPLICIT_ESTIMATOR_COMMAND_RE.test(rawMsg) &&
    !/\b(dp|uang\s+muka|termin(?:\s*\d+)?|pelunasan|retensi)\b/i.test(t) &&
    !/\b(rap|rencana\s+anggaran\s+proyek|pricelist|katalog\s+harga)\b/i.test(t) &&
    !isStrictHowTo &&
    !isPureDataQuestion
  ) {
    return { ...base, domain: 'keuangan', kelas: 'catat_realisasi', confidence: 0.92, metricIds: [], reason: 'pola_catat_realisasi' };
  }

  // Pertanyaan "bagaimana cara / di mana menu" selalu cara pakai meski menyebut kata keuangan/absen (perbaikan H7 cp-1/cp-2).
  if (isStrictHowTo && !isCommand) return { ...base, kelas: 'cara_pakai', confidence: 0.88, metricIds: [], reason: 'cara_pakai_eksplisit' };
  // "kenapa kas minus?" = analisa data, bukan cara pakai (perbaikan F2 Fase H0).
  if (isCommand && !isHowTo) return { ...base, kelas: 'perintah', confidence: 0.85, metricIds: metrics, reason: 'kata_kerja_perintah' };
  if (isAnalysis && metrics.length) return { ...base, kelas: 'analisa', confidence: 0.85, metricIds: metrics, reason: 'analisa+metrik' };
  if (isHowTo && !metrics.length) return { ...base, kelas: 'cara_pakai', confidence: 0.85, reason: 'cara_pakai' };
  if (metrics.length) return { ...base, kelas: isAnalysis ? 'analisa' : 'data', confidence: isData ? 0.8 : 0.65, metricIds: metrics, reason: 'metrik' };
  if (isHowTo) return { ...base, kelas: 'cara_pakai', confidence: 0.7, reason: 'cara_pakai_lemah' };
  if (isAnalysis) return { ...base, kelas: 'analisa', confidence: 0.55, reason: 'analisa_tanpa_metrik' };
  if (isData && domain) return { ...base, kelas: 'data', confidence: 0.55, reason: 'data_tanpa_metrik' };
  // Pertanyaan pendek tanpa sinyal (mis. "proyek") → ambigu, minta klarifikasi.
  if (t.split(' ').length <= 2) return { ...base, kelas: 'ambigu', confidence: 0.35, reason: 'terlalu_pendek' };
  return { ...base, kelas: 'cara_pakai', confidence: 0.45, reason: 'default_panduan' };
}

export const CLASSIFIER_LABELS: AnswerClass[] = ['cara_pakai', 'data', 'analisa', 'perintah', 'catat_realisasi', 'sensitif', 'di_luar_cakupan', 'ambigu'];

/** Prompt klasifier kecil (tingkat 2) — jawaban satu kata. */
export function classifierPrompt(message: string): { system: string; user: string } {
  return {
    system:
      'Klasifikasikan pesan pengguna aplikasi manajemen proyek konstruksi/interior Froyek ke SATU label: ' +
      CLASSIFIER_LABELS.join(', ') +
      '. cara_pakai=bertanya cara memakai aplikasi; data=minta angka/daftar dari data bisnisnya; analisa=minta perbandingan/tren/penyebab; perintah=minta aplikasi mengubah/membuat data; sensitif=minta rahasia/admin platform/data organisasi lain; di_luar_cakupan=tidak terkait bisnis/aplikasi; ambigu=tidak jelas. Jawab hanya label.',
    user: String(message ?? '').slice(0, 400),
  };
}

export function parseClassifierLabel(raw: string | null | undefined): AnswerClass | null {
  const t = norm(raw ?? '').replace(/[^a-z_]/g, ' ');
  for (const label of CLASSIFIER_LABELS) if (t.split(' ').includes(label)) return label;
  return null;
}
