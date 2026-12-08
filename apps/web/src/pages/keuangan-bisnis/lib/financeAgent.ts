// Froyek — AI Finance Agent (rules engine + intent planner)
// Pure functions: no React. The UI layer executes returned commands via the app context.

export type AgentTone = 'info' | 'success' | 'warning' | 'danger';

export interface AgentLine {
  label: string;
  value: string;
  hint?: string;
  tone?: AgentTone;
}

export interface AgentCommand {
  type:
    | 'create_transaction'
    | 'create_budget'
    | 'realize_budget'
    | 'create_receivable'
    | 'create_payable';
  payload: Record<string, any>;
  summary: string;
}

export interface AgentReply {
  text: string;
  lines?: AgentLine[];
  insights?: { tone: AgentTone; text: string }[];
  suggestions?: string[];
  command?: AgentCommand;
  needsConfirm?: boolean;
}

export interface AgentSnapshot {
  businessName: string;
  today: string;
  kas: { id: string; nama: string; jenis: string; saldo: number }[];
  totalKas: number;
  piutang: { id: string; nama: string; jumlah: number; jatuhTempo: string; status: string }[];
  hutang: { id: string; nama: string; jumlah: number; jatuhTempo: string; status: string }[];
  stok: { id: string; nama: string; jumlah: number; satuan: string; minimum: number; nilai: number }[];
  propertiNilai: number;
  budget: { id: string; nama: string; anggaran: number; realisasi: number }[];
  projectAktif: { id: string; nama: string; status: string; kontrak: number; hpp: number }[];
  labaBersih: number;
  omzet: number;
  hpp: number;
  opsBulanIni: number;
  kasBisnis: number;
  kasProject: number;
  totalAset: number;
  totalKewajiban: number;
  totalModal: number;
  modalInvestor: number;
  labaDitahan: number;
  pajakBelum: number;
  categories: { id: string; nama: string; jenis: string }[];
  projects: { id: string; nama: string }[];
}

const rp = (n: number) => 'Rp ' + Math.round(n).toLocaleString('id-ID');
const jt = (n: number) => (n / 1_000_000).toFixed(1).replace('.', ',') + ' Jt';

/** Parse "5,5jt", "500rb", "1.2m", "Rp 2.000.000", "1500000", "2 miliar". */
export function parseAmount(raw: string): number | null {
  const s = raw.toLowerCase().replace(/rp\.?/g, '').trim();
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|rb|ribu|k|m)?/);
  if (!m) return null;
  let value = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  const unit = m[2] ?? '';
  if (/miliar|milyar/.test(unit)) value *= 1_000_000_000;
  else if (/juta|jt/.test(unit)) value *= 1_000_000;
  else if (/rb|ribu|k/.test(unit)) value *= 1_000;
  else if (unit === 'm') value *= 1_000_000;
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

export function daysUntil(date: string): number {
  const d = new Date(date).getTime();
  const t = new Date().setHours(0, 0, 0, 0);
  return Math.round((d - t) / 86400000);
}

/** Proactive checks — used both in chat and for the badge. */
export function buildInsights(s: AgentSnapshot): { tone: AgentTone; text: string; action?: string }[] {
  const out: { tone: AgentTone; text: string; action?: string }[] = [];

  const overdueRecv = s.piutang.filter(p => p.status === 'belum_lunas' && daysUntil(p.jatuhTempo) < 0);
  if (overdueRecv.length) {
    const sum = overdueRecv.reduce((a, b) => a + b.jumlah, 0);
    out.push({ tone: 'danger', text: `${overdueRecv.length} piutang lewat jatuh tempo (${rp(sum)}). Segera ingatkan klien.`, action: 'piutang' });
  }

  const dueDebt = s.hutang.filter(h => h.status === 'belum_lunas' && daysUntil(h.jatuhTempo) <= 7);
  if (dueDebt.length) {
    out.push({ tone: 'warning', text: `${dueDebt.length} hutang jatuh tempo ≤7 hari (${rp(dueDebt.reduce((a, b) => a + b.jumlah, 0))}).`, action: 'hutang' });
  }

  const low = s.stok.filter(x => x.jumlah <= x.minimum);
  if (low.length) out.push({ tone: 'warning', text: `Stok rendah: ${low.map(x => x.nama).slice(0, 3).join(', ')}.`, action: 'stok' });

  const over = s.budget.filter(b => b.anggaran > 0 && b.realisasi > b.anggaran);
  if (over.length) {
    out.push({ tone: 'danger', text: `${over.length} pos biaya over budget: ${over.map(b => b.nama).slice(0, 3).join(', ')}.`, action: 'budget' });
  }

  const opsSafe = s.opsBulanIni > 0 ? s.totalKas / s.opsBulanIni : 99;
  if (opsSafe < 1.5) out.push({ tone: 'danger', text: `Kas hanya menutup ${opsSafe.toFixed(1)} bulan operasional. Batas aman 2 bulan.`, action: 'kas' });

  const selisih = Math.abs(s.totalAset - (s.totalKewajiban + s.totalModal));
  if (selisih > 1000) out.push({ tone: 'danger', text: `Neraca tidak seimbang: selisih ${rp(selisih)}. Periksa transaksi atau posting ganda.` });
  else out.push({ tone: 'success', text: 'Neraca seimbang — Aset = Kewajiban + Modal.' });

  if (overdueRecv.length === 0 && dueDebt.length === 0 && s.totalKas > 0) {
    out.push({ tone: 'info', text: 'Tidak ada tunggakan mendesak. Arus kas terkendali.' });
  }
  return out;
}

function pickKas(s: AgentSnapshot, text: string): AgentSnapshot['kas'][number] | undefined {
  const t = text.toLowerCase();
  const named = s.kas.find(k => t.includes(k.nama.toLowerCase().replace('kas ', '')));
  if (named) return named;
  if (/proyek|project/.test(t)) return s.kas.find(k => k.jenis === 'project');
  if (/utama|bisnis|bca/.test(t)) return s.kas.find(k => k.jenis === 'bisnis');
  return s.kas.find(k => k.jenis === 'bisnis') ?? s.kas[0];
}

function pickCategory(s: AgentSnapshot, text: string): { id: string; nama: string } {
  const t = text.toLowerCase();
  const rules: [RegExp, RegExp][] = [
    [/gaji|payroll|upah/, /gaji/i],
    [/listrik|air|internet|utilitas|wifi/, /sewa|utilitas/i],
    [/sewa|kantor/, /sewa|utilitas/i],
    [/material|semen|cat|besi|bahan|stok/, /material/i],
    [/tukang|tenaga|mandor|upah/, /tenaga/i],
    [/pajak|pph|ppn/, /pajak/i],
    [/jual|jasa|project|proyek|invoice|termin|klien/, /pendapatan/i],
    [/transport|bensin|tol|bbm/, /operasional/i],
  ];
  for (const [kw, cat] of rules) {
    if (kw.test(t)) {
      const found = s.categories.find(c => cat.test(c.nama));
      if (found) return { id: found.id, nama: found.nama };
    }
  }
  const fallback = s.categories.find(c => /operasional|lain/i.test(c.nama)) ?? s.categories[0];
  return { id: fallback.id, nama: fallback.nama };
}

const HELP: AgentReply = {
  text:
    'Saya Froyek Agent, penjaga keuangan bisnis Anda. Saya bisa membaca data, menghitung, menganalisa, dan menulis transaksi — dengan konfirmasi Anda.',
  lines: [
    { label: 'Tanya data', value: '"ringkasan" · "kas" · "piutang" · "hutang" · "stok" · "budget" · "laba" · "pajak" · "proyek"' },
    { label: 'Analisa', value: '"analisa keuangan" · "cek kesehatan" · "apa yang salah" · "rekomendasi"' },
    { label: 'Catat cepat', value: '"catat pengeluaran 500rb listrik dari kas utama"' },
    { label: 'Budgeting', value: '"buat anggaran sewa 3jt" · "realisasi gaji 10jt dari kas utama"' },
    { label: 'Piutang / hutang', value: '"catat piutang PT Maju 15jt tempo 2026-03-01"' },
    { label: 'Navigasi', value: '"buka laporan" · "buka transaksi" · "buka budget"' },
  ],
  suggestions: ['ringkasan', 'analisa keuangan', 'catat pengeluaran 500rb listrik dari kas utama', 'cek kesehatan'],
};

const NAV: Record<string, string> = {
  dashboard: 'dashboard', laporan: 'laporan', report: 'laporan', transaksi: 'transaksi',
  kas: 'kas', aset: 'aset', stok: 'aset', piutang: 'piutang-hutang', hutang: 'piutang-hutang',
  budget: 'operasional', budgeting: 'operasional', pajak: 'tax-center', tax: 'tax-center',
  analisa: 'analisa', investor: 'investor', dokumentasi: 'docs', docs: 'docs',
};

/** Main command interpreter. */
export function runAgent(input: string, s: AgentSnapshot): AgentReply {
  const text = input.toLowerCase().trim();

  // ── HELP ──
  if (!text || /^(help|bantuan|bantu|perintah|command|apa yang bisa|bisa apa)/.test(text)) return HELP;

  // ── WRITE: transaksi ──
  if (/(catat|tambah|buat|input|simpan|record)/.test(text) && /(masuk|keluar|pengeluaran|pemasukan|beli|bayar|terima|pendapatan|biaya)/.test(text) && !/budget|anggaran|piutang|hutang/.test(text)) {
    const amount = parseAmount(text);
    if (!amount) {
      return { text: 'Saya butuh nominal. Contoh: "catat pengeluaran 500rb listrik dari kas utama".' };
    }
    const isIncome = /(masuk|pemasukan|terima|pendapatan|jual|invoice)/.test(text);
    const kas = pickKas(s, text);
    const cat = pickCategory(s, text);
    const desc = text
      .replace(/(catat|tambah|buat|input|simpan|masuk|keluar|pengeluaran|pemasukan|dari|kas|utama|bisnis|proyek|project|rp)/g, ' ')
      .replace(/(\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|rb|ribu|k|m)?/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const title = desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : (isIncome ? 'Pemasukan via agent' : 'Pengeluaran via agent');
    return {
      text: isIncome
        ? `Siap mencatat pemasukan ${rp(amount)} ke ${kas?.nama ?? 'kas'}.`
        : `Siap mencatat pengeluaran ${rp(amount)} dari ${kas?.nama ?? 'kas'}.`,
      lines: [
        { label: 'Jenis', value: isIncome ? 'Kas masuk' : 'Kas keluar', tone: isIncome ? 'success' : 'warning' },
        { label: 'Nominal', value: rp(amount) },
        { label: 'Keterangan', value: title },
        { label: 'Kategori', value: cat.nama },
        { label: 'Akun kas', value: kas?.nama ?? '—', hint: kas ? `Saldo ${rp(kas.saldo)} → ${rp(kas.saldo + (isIncome ? amount : -amount))}` : undefined },
      ],
      insights: kas && !isIncome && amount > kas.saldo
        ? [{ tone: 'danger', text: `Nominal melebihi saldo ${kas.nama} (${rp(kas.saldo)}). Transaksi akan membuat kas minus.` }]
        : undefined,
      command: {
        type: 'create_transaction',
        summary: `${isIncome ? 'Masuk' : 'Keluar'} ${rp(amount)} — ${title}`,
        payload: {
          kasId: kas?.id, amount, jenis: isIncome ? 'masuk' : 'keluar',
          kategori: cat.nama, kategoriId: cat.id, deskripsi: title,
          tanggal: s.today,
        },
      },
      needsConfirm: true,
      suggestions: ['ringkasan', 'analisa keuangan'],
    };
  }

  // ── WRITE: budget baru ──
  if (/(buat|tambah|set)/.test(text) && /(budget|anggaran)/.test(text)) {
    const amount = parseAmount(text);
    const nama = text.replace(/(buat|tambah|set|budget|anggaran|untuk|pos|rp)/g, ' ')
      .replace(/(\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|rb|ribu|k|m)?/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!amount || !nama) return { text: 'Format: "buat anggaran sewa kantor 3jt".' };
    const clean = nama.charAt(0).toUpperCase() + nama.slice(1);
    return {
      text: `Siap membuat pos anggaran "${clean}" sebesar ${rp(amount)}.`,
      command: { type: 'create_budget', summary: `Anggaran ${clean} ${rp(amount)}`, payload: { nama: clean, anggaran: amount, bulan: s.today.slice(0, 7) } },
      needsConfirm: true,
    };
  }

  // ── WRITE: realisasi budget ──
  if (/realisasi|catat bayar/.test(text) && /(budget|anggaran|pos|gaji|sewa|listrik|internet)/.test(text)) {
    const amount = parseAmount(text);
    const pos = s.budget.find(b => text.includes(b.nama.toLowerCase().split(' ')[0]));
    if (!amount || !pos) return { text: 'Format: "realisasi gaji 10jt dari kas utama".' };
    const kas = pickKas(s, text);
    return {
      text: `Siap mencatat realisasi ${pos.nama} ${rp(amount)} dari ${kas?.nama}.`,
      lines: [
        { label: 'Pos biaya', value: pos.nama },
        { label: 'Anggaran', value: rp(pos.anggaran), hint: `Realisasi sekarang ${rp(pos.realisasi)}` },
        { label: 'Setelah bayar', value: rp(pos.realisasi + amount), hint: `Selisih ${rp(pos.anggaran - pos.realisasi - amount)}` },
      ],
      command: { type: 'realize_budget', summary: `Realisasi ${pos.nama} ${rp(amount)}`, payload: { posId: pos.id, amount, kasId: kas?.id, tanggal: s.today, catatan: `Realisasi ${pos.nama} via agent` } },
      needsConfirm: true,
    };
  }

  // ── WRITE: piutang ──
  if (/piutang|tagihan/.test(text) && /(catat|tambah|buat)/.test(text)) {
    const amount = parseAmount(text);
    if (!amount) return { text: 'Format: "catat piutang PT Maju 15jt tempo 2026-03-01".' };
    const dateMatch = text.match(/\d{4}-\d{2}-\d{2}/);
    const nama = text.replace(/(catat|tambah|buat|piutang|tagihan|rp|tempo)/g, ' ')
      .replace(/(\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|rb|ribu|k|m)?/g, ' ')
      .replace(/\d{4}-\d{2}-\d{2}/, ' ')
      .replace(/\s+/g, ' ').trim();
    const due = dateMatch?.[0] ?? new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const peminjam = nama ? nama.charAt(0).toUpperCase() + nama.slice(1) : 'Klien';
    return {
      text: `Siap mencatat piutang ${peminjam} ${rp(amount)} jatuh tempo ${due}.`,
      command: { type: 'create_receivable', summary: `Piutang ${peminjam} ${rp(amount)}`, payload: { nama: peminjam, amount, jatuhTempo: due, tanggal: s.today } },
      needsConfirm: true,
    };
  }

  // ── WRITE: hutang ──
  if (/hutang|utang/.test(text) && /(catat|tambah|buat)/.test(text)) {
    const amount = parseAmount(text);
    if (!amount) return { text: 'Format: "catat hutang supplier semen 8jt tempo 2026-03-05".' };
    const dateMatch = text.match(/\d{4}-\d{2}-\d{2}/);
    const name = text.replace(/(catat|tambah|buat|hutang|utang|supplier|rp|tempo)/g, ' ')
      .replace(/(\d+(?:[.,]\d+)?)\s*(miliar|milyar|juta|jt|rb|ribu|k|m)?/g, ' ')
      .replace(/\d{4}-\d{2}-\d{2}/, ' ')
      .replace(/\s+/g, ' ').trim();
    const due = dateMatch?.[0] ?? new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const kreditur = name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Supplier';
    return {
      text: `Siap mencatat hutang ${kreditur} ${rp(amount)} jatuh tempo ${due}.`,
      command: { type: 'create_payable', summary: `Hutang ${kreditur} ${rp(amount)}`, payload: { nama: kreditur, amount, jatuhTempo: due, tanggal: s.today } },
      needsConfirm: true,
    };
  }

  // ── NAVIGASI ──
  if (/^(buka|go|pergi|navigasi|ke)\s/.test(text)) {
    const key = Object.keys(NAV).find(k => text.includes(k));
    if (key) return { text: `Membuka halaman ${key}.`, command: { type: 'create_transaction', summary: `Navigasi ${key}`, payload: { navigate: NAV[key] } } as any };
  }

  // ── READ: ringkasan ──
  if (/(ringkas|overview|kondisi|status|posisi)/.test(text)) {
    return {
      text: `${s.businessName} per ${s.today}.`,
      lines: [
        { label: 'Kas total', value: rp(s.totalKas), hint: `Bisnis ${rp(s.kasBisnis)} · Proyek ${rp(s.kasProject)}` },
        { label: 'Piutang aktif', value: rp(s.piutang.filter(p => p.status === 'belum_lunas').reduce((a, b) => a + b.jumlah, 0)) },
        { label: 'Hutang aktif', value: rp(s.hutang.filter(h => h.status === 'belum_lunas').reduce((a, b) => a + b.jumlah, 0)) },
        { label: 'Laba bersih', value: rp(s.labaBersih), tone: 'success', hint: `Omzet ${jt(s.omzet)} · HPP ${jt(s.hpp)}` },
        { label: 'Aset', value: rp(s.totalAset) },
        { label: 'Kewajiban + Modal', value: rp(s.totalKewajiban + s.totalModal), tone: Math.abs(s.totalAset - s.totalKewajiban - s.totalModal) < 1000 ? 'success' : 'danger' },
      ],
      suggestions: ['analisa keuangan', 'piutang', 'budget', 'cek kesehatan'],
    };
  }

  // ── READ: kas ──
  if (/\bkas\b|saldo/.test(text)) {
    return {
      text: `Total kas ${rp(s.totalKas)} di ${s.kas.length} akun.`,
      lines: s.kas.map(k => ({ label: k.nama, value: rp(k.saldo), hint: k.jenis === 'project' ? 'Kas proyek' : 'Kas bisnis' })),
      insights: s.opsBulanIni > 0
        ? [{ tone: s.totalKas / s.opsBulanIni >= 2 ? 'success' : 'warning', text: `Kas menutup ${(s.totalKas / s.opsBulanIni).toFixed(1)} bulan operasional (${rp(s.opsBulanIni)}/bln).` }]
        : undefined,
    };
  }

  // ── READ: piutang ──
  if (/piutang|tagihan/.test(text)) {
    const list = s.piutang.filter(p => p.status === 'belum_lunas');
    const total = list.reduce((a, b) => a + b.jumlah, 0);
    return {
      text: `${list.length} piutang aktif, total ${rp(total)}.`,
      lines: list.slice(0, 8).map(p => {
        const d = daysUntil(p.jatuhTempo);
        return { label: p.nama, value: rp(p.jumlah), hint: d < 0 ? `Lewat ${Math.abs(d)} hari` : `${d} hari lagi`, tone: d < 0 ? 'danger' : d <= 7 ? 'warning' : 'info' };
      }),
      insights: list.some(p => daysUntil(p.jatuhTempo) < 0) ? [{ tone: 'danger', text: 'Ada piutang lewat jatuh tempo — kirim pengingat atau tandai lunas di menu Piutang.' }] : undefined,
    };
  }

  // ── READ: hutang ──
  if (/hutang|utang|kewajiban/.test(text)) {
    const list = s.hutang.filter(h => h.status === 'belum_lunas');
    const total = list.reduce((a, b) => a + b.jumlah, 0);
    return {
      text: `${list.length} hutang aktif, total ${rp(total)}.`,
      lines: list.slice(0, 8).map(h => ({ label: h.nama, value: rp(h.jumlah), hint: `Tempo ${h.jatuhTempo}`, tone: daysUntil(h.jatuhTempo) <= 7 ? 'warning' : 'info' })),
      insights: [{ tone: 'info', text: `Rasio kewajiban terhadap aset ${((s.totalKewajiban / Math.max(s.totalAset, 1)) * 100).toFixed(1)}%.` }],
    };
  }

  // ── READ: stok ──
  if (/stok|inventori|bahan/.test(text)) {
    const low = s.stok.filter(x => x.jumlah <= x.minimum);
    return {
      text: `${s.stok.length} jenis bahan, nilai ${rp(s.stok.reduce((a, b) => a + b.nilai, 0))}.`,
      lines: s.stok.slice(0, 8).map(x => ({ label: x.nama, value: `${x.jumlah} ${x.satuan}`, hint: x.jumlah <= x.minimum ? 'Di bawah minimum' : `Min ${x.minimum}`, tone: x.jumlah <= x.minimum ? 'warning' : 'info' })),
      insights: low.length ? [{ tone: 'warning', text: `${low.length} bahan perlu restock: ${low.map(l => l.nama).join(', ')}.` }] : undefined,
    };
  }

  // ── READ: budget ──
  if (/budget|anggaran|realisasi|operasional/.test(text)) {
    const t = s.budget.reduce((a, b) => a + b.anggaran, 0);
    const r = s.budget.reduce((a, b) => a + b.realisasi, 0);
    return {
      text: `Realisasi ${rp(r)} dari anggaran ${rp(t)} (${t ? ((r / t) * 100).toFixed(0) : 0}%).`,
      lines: s.budget.map(b => ({
        label: b.nama, value: `${rp(b.realisasi)} / ${rp(b.anggaran)}`,
        hint: b.realisasi > b.anggaran ? `Over ${rp(b.realisasi - b.anggaran)}` : `Sisa ${rp(b.anggaran - b.realisasi)}`,
        tone: b.realisasi > b.anggaran ? 'danger' : 'success',
      })),
      insights: [{ tone: 'info', text: 'Pos yang belum direalisasi penuh sebaiknya dievaluasi sebelum akhir bulan.' }],
    };
  }

  // ── READ: laba ──
  if (/laba|profit|untung|margin/.test(text)) {
    const margin = s.omzet > 0 ? (s.labaBersih / s.omzet) * 100 : 0;
    return {
      text: `Laba bersih ${rp(s.labaBersih)} (margin ${margin.toFixed(1)}%).`,
      lines: [
        { label: 'Omzet', value: rp(s.omzet) },
        { label: 'HPP', value: rp(s.hpp), hint: `Rasio HPP ${s.omzet ? ((s.hpp / s.omzet) * 100).toFixed(1) : 0}%`, tone: s.omzet && s.hpp / s.omzet > 0.65 ? 'warning' : 'info' },
        { label: 'Biaya operasional', value: rp(s.opsBulanIni) },
        { label: 'Laba bersih', value: rp(s.labaBersih), tone: s.labaBersih >= 0 ? 'success' : 'danger' },
      ],
    };
  }

  // ── READ: pajak ──
  if (/pajak|pph|ppn|spt/.test(text)) {
    return {
      text: `Kewajiban pajak yang belum disetor ${rp(s.pajakBelum)}.`,
      lines: [
        { label: 'PPh Final 0,5%', value: 'Estimasi 0,5% × omzet = ' + rp(s.omzet * 0.005) },
        { label: 'Hutang pajak tercatat', value: rp(s.pajakBelum), tone: s.pajakBelum > 0 ? 'warning' : 'success' },
      ],
      insights: [{ tone: 'info', text: 'Buka Tax Center untuk laporan bulanan, kalender jatuh tempo, dan pricelist jasa pajak.' }],
    };
  }

  // ── READ: proyek ──
  if (/proyek|project/.test(text)) {
    const running = s.projectAktif.filter(p => p.status === 'berjalan');
    return {
      text: `${running.length} proyek berjalan.`,
      lines: running.slice(0, 6).map(p => ({
        label: p.nama, value: rp(p.kontrak), hint: `HPP ${((p.hpp / Math.max(p.kontrak, 1)) * 100).toFixed(0)}%`,
        tone: p.hpp / Math.max(p.kontrak, 1) > 0.8 ? 'danger' : 'info',
      })),
      insights: [{ tone: 'info', text: 'HPP proyek di atas 80% kontrak perlu review material/tenaga kerja.' }],
    };
  }

  // ── ANALISA / KESEHATAN ──
  if (/analisa|analisis|insight|saran|rekomendasi|sehat|kesehatan|evaluasi|apa yang salah|audit/.test(text)) {
    const ins = buildInsights(s);
    const hppRatio = s.omzet ? s.hpp / s.omzet : 0;
    const score =
      100
      - (Math.abs(s.totalAset - s.totalKewajiban - s.totalModal) > 1000 ? 25 : 0)
      - (hppRatio > 0.65 ? 15 : 0)
      - (s.opsBulanIni > 0 && s.totalKas / s.opsBulanIni < 2 ? 15 : 0)
      - (s.piutang.filter(p => p.status === 'belum_lunas' && daysUntil(p.jatuhTempo) < 0).length > 0 ? 10 : 0)
      - (s.budget.some(b => b.realisasi > b.anggaran) ? 10 : 0);
    return {
      text: `Skor kesehatan keuangan ${Math.max(score, 0)}/100. Ringkasan temuan:`,
      insights: ins,
      lines: [
        { label: 'Margin bersih', value: `${(s.omzet ? (s.labaBersih / s.omzet) * 100 : 0).toFixed(1)}%`, tone: s.labaBersih >= 0 ? 'success' : 'danger' },
        { label: 'Rasio HPP', value: `${(hppRatio * 100).toFixed(1)}%`, hint: 'Target sehat ≤ 60–65%', tone: hppRatio > 0.65 ? 'warning' : 'success' },
        { label: 'Neraca', value: Math.abs(s.totalAset - s.totalKewajiban - s.totalModal) < 1000 ? 'Seimbang' : 'Selisih ' + rp(Math.abs(s.totalAset - s.totalKewajiban - s.totalModal)), tone: Math.abs(s.totalAset - s.totalKewajiban - s.totalModal) < 1000 ? 'success' : 'danger' },
        { label: 'Buffer kas', value: `${s.opsBulanIni ? (s.totalKas / s.opsBulanIni).toFixed(1) : '∞'} bulan`, tone: s.opsBulanIni && s.totalKas / s.opsBulanIni < 2 ? 'warning' : 'success' },
      ],
      suggestions: ['piutang', 'budget', 'laba', 'neraca'],
    };
  }

  // ── NERACA ──
  if (/neraca|balance|aset|aktiva|pasiva/.test(text)) {
    const sel = s.totalAset - s.totalKewajiban - s.totalModal;
    return {
      text: `Neraca: Aset ${rp(s.totalAset)} = Kewajiban ${rp(s.totalKewajiban)} + Modal ${rp(s.totalModal)}.`,
      lines: [
        { label: 'Selisih', value: rp(Math.abs(sel)), tone: Math.abs(sel) < 1000 ? 'success' : 'danger' },
        { label: 'Kas bisnis', value: rp(s.kasBisnis) },
        { label: 'Kas proyek', value: rp(s.kasProject) },
        { label: 'Piutang', value: rp(s.piutang.filter(p => p.status === 'belum_lunas').reduce((a, b) => a + b.jumlah, 0)) },
        { label: 'Stok', value: rp(s.stok.reduce((a, b) => a + b.nilai, 0)) },
        { label: 'Properti', value: rp(s.propertiNilai) },
      ],
      insights: Math.abs(sel) >= 1000 ? [{ tone: 'danger', text: `Neraca selisih ${rp(Math.abs(sel))}. Periksa transaksi tanpa pasangan atau data master yang belum disinkronkan.` }] : [{ tone: 'success', text: 'Neraca seimbang.' }],
    };
  }

  return {
    text: 'Saya belum yakin maksud perintahnya. Coba pilih salah satu contoh di bawah, atau ketik "bantuan" untuk daftar perintah lengkap.',
    suggestions: ['ringkasan', 'analisa keuangan', 'piutang', 'bantuan'],
  };
}
