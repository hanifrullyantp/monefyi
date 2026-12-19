/**
 * Bridge kecerdasan keuangan BizFinance (`keuangan-bisnis`) ke Chat AI utama Froyek (`chatCommandEngine.ts`).
 *
 * - Mengadaptasi logika analisa kesehatan, neraca, kas, hutang, budgeting opex, stok/aset/prabayar,
 *   estimasi pajak (PPh Final 0,5%), laba rugi, dan investor dari modul Keuangan Bisnis ke blok kaya Chat AI.
 * - Membaca data langsung dari Supabase via `loadBizFinanceData` (cache 20 detik per orgId)
 *   dan fallback aman ke `rawData` bila dalam mode demo/offline/unit-test.
 */
import {
  loadBizFinanceData,
  loadBizPayablesOnly,
  loadBizStockOnly,
  type BizFinanceData,
} from '../pages/keuangan-bisnis/data/repository';
import { formatIdr, sanitizeUntrustedData, type ChatEngineResponse } from './chatCommandEngine';
import type { ExtendedAgentOfficeRawData } from './hqAgentOfficeService';
import type { ChatRichBlock } from '../lib/chat/chatBlocks';
import type { Project as StoreProject } from '../store/appStore';

const CACHE_TTL_MS = 20_000;
const cache = new Map<string, { at: number; data: BizFinanceData }>();
const payablesCache = new Map<string, { at: number; data: Awaited<ReturnType<typeof loadBizPayablesOnly>> }>();
const stockCache = new Map<string, { at: number; data: Awaited<ReturnType<typeof loadBizStockOnly>> }>();

export function clearBizFinanceChatCache(): void {
  cache.clear();
  payablesCache.clear();
  stockCache.clear();
}

async function tryLoadPayablesOnly(
  orgId: string,
  demoActive: boolean,
): Promise<Awaited<ReturnType<typeof loadBizPayablesOnly>> | null> {
  if (demoActive || !orgId || orgId === 'demo') return null;
  const fullCached = cache.get(orgId);
  if (fullCached && Date.now() - fullCached.at < CACHE_TTL_MS) {
    return {
      hutangDagang: fullCached.data.hutangDagang,
      hutangPajak: fullCached.data.hutangPajak,
      hutangLainnya: fullCached.data.hutangLainnya,
    };
  }
  const cached = payablesCache.get(orgId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;
  try {
    const loaded = await loadBizPayablesOnly(orgId);
    payablesCache.set(orgId, { at: Date.now(), data: loaded });
    return loaded;
  } catch {
    return null;
  }
}

async function tryLoadStockOnly(
  orgId: string,
  demoActive: boolean,
  opts?: { includeFixedAssets?: boolean; includePrepaid?: boolean },
): Promise<Awaited<ReturnType<typeof loadBizStockOnly>> | null> {
  if (demoActive || !orgId || orgId === 'demo') return null;
  const fullCached = cache.get(orgId);
  if (fullCached && Date.now() - fullCached.at < CACHE_TTL_MS) {
    return {
      stok: fullCached.data.stok,
      properti: fullCached.data.properti,
      praBayar: fullCached.data.praBayar,
      totalStok: fullCached.data.ledger.totalStok,
      totalProperti: fullCached.data.ledger.totalProperti,
      totalPraBayar: fullCached.data.ledger.totalPraBayar,
    };
  }
  const key = `${orgId}:${opts?.includeFixedAssets ? 1 : 0}:${opts?.includePrepaid ? 1 : 0}`;
  const cached = stockCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;
  try {
    const loaded = await loadBizStockOnly(orgId, opts);
    stockCache.set(key, { at: Date.now(), data: loaded });
    return loaded;
  } catch {
    return null;
  }
}

async function tryLoadLiveBizFinance(
  orgId: string,
  projects: StoreProject[],
  demoActive: boolean,
): Promise<BizFinanceData | null> {
  if (demoActive || !orgId || orgId === 'demo') return null;
  const cached = cache.get(orgId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.data;
  }
  try {
    const loaded = await loadBizFinanceData(orgId, projects);
    cache.set(orgId, { at: Date.now(), data: loaded });
    return loaded;
  } catch {
    return null;
  }
}

function daysUntilDate(isoDate: string): number {
  const target = Date.parse(`${isoDate}T00:00:00`);
  if (!Number.isFinite(target)) return 999;
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayMs = Date.parse(`${todayIso}T00:00:00`);
  return Math.round((target - todayMs) / 86_400_000);
}

function linkToFinance(label: string, route: string, description: string): ChatRichBlock {
  return {
    v: 1,
    type: 'tautan_halaman',
    label,
    route,
    description,
    sourceLabel: 'Buku Besar Keuangan Bisnis',
  };
}

/**
 * Menjalankan handler deterministik Keuangan Bisnis untuk query di Chat AI utama.
 * Mengembalikan `null` bila pertanyaan tidak cocok dengan domain query keuangan BizFinance.
 */
export async function tryRunBizFinanceChatQuery(params: {
  lower: string;
  orgId: string;
  demoActive: boolean;
  rawData: ExtendedAgentOfficeRawData;
}): Promise<ChatEngineResponse | null> {
  const { lower, orgId, demoActive, rawData } = params;
  const projects = rawData.projects ?? [];

  // 0. Proaktif Rapikan Keuangan Lama / Kas Minus (Agen 08c — maks 5 pertanyaan terarah)
  if (/\b(rapikan keuangan|kas minus|kas negatif|saldo kas minus|kenapa kas minus|data lama keuangan)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    const totalKas = biz ? biz.ledger.totalKasBisnis + biz.ledger.totalKasProject : (rawData.financeTotals?.netCash ?? 0);
    const negAccounts = biz ? biz.kasAkun.filter(k => k.saldo < 0).length : 0;
    const summary = `Posisi total kas saat ini ${formatIdr(totalKas)}${negAccounts > 0 ? ` (${negAccounts} akun kas bersaldo minus)` : ''}. Untuk merapikan angka lama tanpa mengubah jurnal yang sudah ada, kita hanya perlu 5 konfirmasi singkat di Wizard Rapikan Keuangan.`;
    return {
      content: summary,
      blocks: [
        {
          v: 1,
          type: 'teks',
          content:
            `${summary}\n\n` +
            `5 pertanyaan kunci sebelum memposting penyesuaian (semua dibuat sebagai draf baru / append-only):\n` +
            `1. **Saldo riil Kas Utama hari ini** (Rp berapa uang tunai/bank bisnis yang benar-benar ada?) — menentukan jurnal penyesuaian Modal Disetor atau Pinjaman Pemilik.\n` +
            `2. **Tanggal mulai pakai Froyek (cut-off)** — transaksi lama sebelum tanggal ini diringkas ke saldo awal.\n` +
            `3. **Sinkron transaksi tertunda** — posting pemasukan/biaya yang belum masuk jurnal agar tidak memicu kas minus palsu.\n` +
            `4. **Proyek lama berstatus selesai** — pilih tutup & pindahkan sisa kas ke Kas Bisnis atau biarkan sebagai arsip historis.\n` +
            `5. **Sumber dana proyek yang masih minus** — konfirmasi apakah ditutup lewat transfer dari Kas Bisnis atau Pinjaman Pemilik.`,
        },
        linkToFinance('Buka Wizard Rapikan Keuangan Lama', '/app/finance-v2/bisnis/rapikan', 'Jalankan 4 langkah terpandu dengan preview draf jurnal & perbandingan Sebelum vs Sesudah.'),
      ],
      toolSteps: ['Periksa akun kas negatif di buku besar F1', 'Susun 5 pertanyaan panduan Wizard Rapikan Keuangan'],
      modelUsed: 'Froyek Finance Advisor',
      degraded: false,
      quickReplies: ['Analisa kesehatan keuangan bisnis saya', 'Tampilkan posisi neraca'],
    };
  }

  // 1. Analisa / Audit Kesehatan Keuangan Bisnis (termasuk analisa arus kas & saran perapian)
  if (
    /\b(analisa keuangan|analisis keuangan|audit keuangan|cek kesehatan keuangan|analisa arus kas|analisis arus kas|cekk? arus kas|perbaiki arus kas|rapikan arus kas|saran perapian|perapian keuangan)\b/i.test(
      lower
    )
  ) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    if (!biz) {
      const totals = rawData.financeTotals ?? { totalInflow: 0, totalOutflow: 0, netCash: 0 };
      const openRecs = (rawData.receivables ?? []).filter(r => (r.remaining_amount ?? 0) > 0 && r.status !== 'paid');
      const totalRec = openRecs.reduce((s, r) => s + (r.remaining_amount || 0), 0);
      const summary = `Ringkasan analisa keuangan: arus kas bersih ${formatIdr(totals.netCash)} (masuk ${formatIdr(totals.totalInflow)}, keluar ${formatIdr(totals.totalOutflow)}) dan ${openRecs.length} piutang aktif senilai ${formatIdr(totalRec)}.`;
      return {
        content: summary,
        blocks: [
          { v: 1, type: 'teks', content: summary },
          linkToFinance('Buka Dashboard Keuangan Bisnis', '/app/finance-v2', 'Lihat neraca, tren 6 bulan, dan rincian piutang/hutang.'),
        ],
        toolSteps: ['Analisa cepat dari snapshot keuangan lokal'],
        modelUsed: 'Froyek Finance Advisor',
        degraded: false,
        quickReplies: ['Tampilkan posisi neraca', 'Cek estimasi pajak PPh Final'],
      };
    }

    const ledger = biz.ledger;
    const totalKas = ledger.totalKasBisnis + ledger.totalKasProject;
    const curTrend = biz.trend[biz.trend.length - 1];
    const omzetBln = curTrend?.omzet ?? 0;
    const hppBln = curTrend?.hpp ?? 0;
    const opsBln = curTrend?.opex ?? 0;
    const hppRatio = omzetBln > 0 ? (hppBln / omzetBln) * 100 : 0;
    const opsBuffer = opsBln > 0 ? totalKas / opsBln : null;
    const todayIso = new Date().toISOString().slice(0, 10);
    const overduePiutang = biz.piutang.filter(p => p.status !== 'lunas' && p.tanggal_jatuh_tempo < todayIso);
    const dueHutang = biz.hutangDagang.filter(h => h.status !== 'lunas' && daysUntilDate(h.jatuh_tempo) <= 7);

    let score = 100;
    if (!ledger.isBalanced) score -= 25;
    if (totalKas < 0) score -= 20;
    if (hppRatio > 65) score -= 15;
    if (opsBuffer !== null && opsBuffer < 2) score -= 15;
    if (overduePiutang.length > 0) score -= 10;
    if (dueHutang.length > 0) score -= 5;
    score = Math.max(0, score);

    const findings: string[] = [];
    if (!ledger.isBalanced) findings.push(`Neraca buku besar selisih ${formatIdr(ledger.selisih)} (wajib diperiksa).`);
    if (totalKas < 0) findings.push(`Total saldo kas negatif (${formatIdr(totalKas)}).`);
    if (overduePiutang.length > 0) {
      const sumOverdue = overduePiutang.reduce((s, p) => s + p.jumlah, 0);
      findings.push(`${overduePiutang.length} piutang lewat jatuh tempo (${formatIdr(sumOverdue)}).`);
    }
    if (dueHutang.length > 0) {
      const sumDebt = dueHutang.reduce((s, h) => s + h.jumlah, 0);
      findings.push(`${dueHutang.length} hutang dagang jatuh tempo <= 7 hari (${formatIdr(sumDebt)}).`);
    }
    if (opsBuffer !== null && opsBuffer < 2) {
      findings.push(`Buffer kas hanya menutup ${opsBuffer.toFixed(1)} bulan biaya operasional (target aman >= 2 bulan).`);
    }
    const noRapNames = projects
      .filter((p) => rawData.projectCompletenessById?.[p.id]?.hasRap === false)
      .map((p) => p.name);
    if (noRapNames.length > 0) {
      findings.push(
        `${noRapNames.length} proyek belum punya RAP: ${noRapNames.slice(0, 3).join(', ')}${
          noRapNames.length > 3 ? ` (+${noRapNames.length - 3} lagi)` : ''
        }.`
      );
    }
    if (findings.length === 0) findings.push('Neraca seimbang dan tidak ada tunggakan mendesak.');

    const summary = `Skor kesehatan keuangan: ${score}/100. Total kas ${formatIdr(totalKas)}, neraca ${ledger.isBalanced ? 'seimbang' : 'tidak seimbang'}, dan ${findings.length} catatan utama.`;
    return {
      content: summary,
      blocks: [
        { v: 1, type: 'teks', content: `${summary}\n\nTemuan utama:\n${findings.map(f => `- ${f}`).join('\n')}` },
        {
          v: 1,
          type: 'tabel',
          title: 'Indikator Kesehatan Keuangan',
          columns: [
            { key: 'indikator', label: 'Indikator' },
            { key: 'nilai', label: 'Nilai', align: 'right' },
            { key: 'status', label: 'Status' },
          ],
          rows: [
            { indikator: 'Neraca (Aktiva vs Pasiva)', nilai: formatIdr(ledger.totalAktiva), status: ledger.isBalanced ? 'Seimbang' : `Selisih ${formatIdr(ledger.selisih)}` },
            { indikator: 'Total Kas (Bisnis + Proyek)', nilai: formatIdr(totalKas), status: totalKas >= 0 ? 'Positif' : 'Negatif' },
            { indikator: 'Laba Berjalan (Buku Besar)', nilai: formatIdr(ledger.labaBerjalan), status: ledger.labaBerjalan >= 0 ? 'Profit' : 'Rugi' },
            { indikator: 'Piutang Lewat Tempo', nilai: `${overduePiutang.length} item`, status: overduePiutang.length > 0 ? 'Perlu tagih' : 'Aman' },
            { indikator: 'Buffer Kas Operasional', nilai: opsBuffer !== null ? `${opsBuffer.toFixed(1)} bln` : '—', status: opsBuffer !== null && opsBuffer < 2 ? 'Tipis' : 'Aman' },
          ],
        },
        linkToFinance('Buka Dashboard Keuangan Bisnis', '/app/finance-v2', 'Lihat rincian neraca, arus kas, dan laporan bulanan.'),
      ],
      toolSteps: ['Baca saldo buku besar F1 & daftar piutang/hutang/opex', `Hitung skor kesehatan keuangan: ${score}/100`],
      modelUsed: 'Froyek Finance Advisor',
      degraded: false,
      quickReplies: ['Tampilkan posisi neraca', 'Cek daftar hutang aktif', 'Cek estimasi pajak PPh Final'],
    };
  }

  // 2. Neraca / Aktiva / Pasiva
  if (/\b(neraca|aktiva|pasiva|posisi aset)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    if (!biz) {
      const totals = rawData.financeTotals ?? { totalInflow: 0, totalOutflow: 0, netCash: 0 };
      const msg = `Posisi kas bersih tercatat saat ini ${formatIdr(totals.netCash)}. Untuk melihat neraca lengkap (Aktiva = Kewajiban + Modal), buka menu Keuangan Bisnis.`;
      return {
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }, linkToFinance('Buka Neraca Keuangan', '/app/finance-v2', 'Lihat Aktiva & Pasiva dari buku besar.')],
        toolSteps: ['Ringkas posisi kas dari data lokal'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const l = biz.ledger;
    const msg = `Neraca Buku Besar F1: Total Aktiva ${formatIdr(l.totalAktiva)} · Total Pasiva ${formatIdr(l.totalPasiva)} (${l.isBalanced ? 'Seimbang' : `Selisih ${formatIdr(l.selisih)}`}).`;
    return {
      content: msg,
      blocks: [
        { v: 1, type: 'teks', content: msg },
        {
          v: 1,
          type: 'tabel',
          title: 'Ringkasan Neraca Keuangan (F1)',
          exportFileName: 'neraca-keuangan.csv',
          columns: [
            { key: 'sisi', label: 'Kelompok' },
            { key: 'pos', label: 'Akun / Pos' },
            { key: 'nilai', label: 'Saldo (Rp)', align: 'right', numeric: true },
          ],
          rows: [
            { sisi: 'Aktiva', pos: 'Kas Bisnis', nilai: l.totalKasBisnis },
            { sisi: 'Aktiva', pos: 'Kas Proyek', nilai: l.totalKasProject },
            { sisi: 'Aktiva', pos: 'Piutang Usaha & Retensi', nilai: l.totalPiutang },
            { sisi: 'Aktiva', pos: 'Stok Bahan', nilai: l.totalStok },
            { sisi: 'Aktiva', pos: 'Aset Tetap (Neto)', nilai: l.totalProperti },
            { sisi: 'Aktiva', pos: 'Biaya Pra-Bayar', nilai: l.totalPraBayar },
            { sisi: 'Pasiva', pos: 'Hutang Dagang', nilai: l.totalHutangDagang },
            { sisi: 'Pasiva', pos: 'Hutang Pajak', nilai: l.totalHutangPajak },
            { sisi: 'Pasiva', pos: 'Hutang Lain & Uang Muka', nilai: l.totalHutangLainnya },
            { sisi: 'Pasiva', pos: 'Modal Disetor & Dividen', nilai: l.totalModalInvestor },
            { sisi: 'Pasiva', pos: 'Laba Ditahan', nilai: l.totalLabaDitahan },
            { sisi: 'Pasiva', pos: 'Laba Periode Berjalan', nilai: l.labaBerjalan },
          ],
        },
        linkToFinance('Buka Neraca Interaktif', '/app/finance-v2', 'Klik setiap pos di Dashboard untuk rincian & audit.'),
      ],
      toolSteps: ['Baca saldo buku besar `planner_finance_accounts` (single-source F1)'],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
      quickReplies: ['Tampilkan daftar akun kas', 'Cek daftar hutang aktif'],
    };
  }

  // 3. Daftar Akun Kas & Saldo Kas
  if (/\b(daftar kas|akun kas|saldo kas|kas bisnis|kas proyek|buffer kas)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    if (!biz) {
      const totals = rawData.financeTotals ?? { totalInflow: 0, totalOutflow: 0, netCash: 0 };
      const msg = `Total arus kas bersih tercatat ${formatIdr(totals.netCash)}.`;
      return {
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }, linkToFinance('Buka Kas & Akun', '/app/finance-v2/bisnis/kas', 'Kelola kas bisnis, kas proyek & transfer antar kas.')],
        toolSteps: ['Baca total kas lokal'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const totalKas = biz.ledger.totalKasBisnis + biz.ledger.totalKasProject;
    const msg = `Total saldo kas ${formatIdr(totalKas)} di ${biz.kasAkun.length} akun (Kas Bisnis ${formatIdr(biz.ledger.totalKasBisnis)}, Kas Proyek ${formatIdr(biz.ledger.totalKasProject)}).`;
    return {
      content: msg,
      blocks: [
        { v: 1, type: 'teks', content: msg },
        {
          v: 1,
          type: 'tabel',
          title: 'Daftar Akun Kas',
          exportFileName: 'daftar-kas.csv',
          columns: [
            { key: 'akun', label: 'Nama Akun' },
            { key: 'jenis', label: 'Jenis' },
            { key: 'saldo', label: 'Saldo (Rp)', align: 'right', numeric: true },
          ],
          rows: biz.kasAkun.slice(0, 20).map(k => ({
            akun: sanitizeUntrustedData(k.nama_akun, 55),
            jenis: k.jenis === 'bisnis' ? 'Kas Bisnis' : 'Kas Proyek',
            saldo: k.saldo,
          })),
        },
        linkToFinance('Kelola Kas & Transfer', '/app/finance-v2/bisnis/kas', 'Catat mutasi, transfer antar kas, atau tutup kas proyek.'),
      ],
      toolSteps: [`Baca ${biz.kasAkun.length} akun kas dari buku besar`],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
      quickReplies: ['Tampilkan posisi neraca', 'Cek daftar hutang aktif'],
    };
  }

  // 4. Daftar Hutang / Kewajiban (muat ringan 1 query `planner_payables`, tanpa 17-query fan-out)
  if (
    /\b(daftar hutang|hutang aktif|hutang jatuh tempo|hutang supplier|hutang vendor|hutang pajak|kewajiban aktif|sisa hutang|cek hutang|cek utang|hutang ke|utang ke|hutang|utang)\b/i.test(lower) &&
    !/\b(catat|tambah|input|bayar|lunasi|hapus|ubah)\b/i.test(lower)
  ) {
    const biz = await tryLoadPayablesOnly(orgId, demoActive);
    const partyQueryMatch = lower.match(/\b(?:hutang|utang)\s+(?:ke|kepada|pada|di)\s+([a-z0-9.\s&-]{2,40})/i);
    const partyFilter = partyQueryMatch?.[1]
      ?.replace(/\b(sekarang|berapa|brp|apa|saja|yang|belum|lunas)\b/gi, '')
      .trim() ?? '';

    if (!biz) {
      const msg = 'Rincian hutang supplier (open, partial, overdue), hutang pajak, dan pinjaman tersedia di menu Keuangan Bisnis > Piutang & Hutang.';
      return {
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }, linkToFinance('Buka Piutang & Hutang', '/app/finance-v2/bisnis/piutang-hutang', 'Pantau jatuh tempo dan catat pembayaran hutang.')],
        toolSteps: ['Arahkan ke modul Piutang & Hutang'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    const allRows = [
      ...biz.hutangDagang
        .filter(h => h.status !== 'lunas' && Number(h.jumlah) > 0)
        .map(h => {
          const isOverdue = Boolean(h.jatuh_tempo && h.jatuh_tempo < todayIso);
          const isPartial = (Number(h.dibayar) || 0) > 0;
          return {
            kreditur: sanitizeUntrustedData(h.nama_kreditur, 55),
            jenis: isOverdue ? 'Dagang (Overdue)' : isPartial ? 'Dagang (Partial)' : 'Dagang (Open)',
            tempo: h.jatuh_tempo || '-',
            sisa: Math.round(Number(h.jumlah) || 0),
          };
        }),
      ...biz.hutangPajak
        .filter(h => h.status !== 'sudah_bayar' && Number(h.jumlah) > 0)
        .map(h => ({ kreditur: sanitizeUntrustedData(h.jenis_pajak, 55), jenis: 'Pajak', tempo: h.periode, sisa: Math.round(Number(h.jumlah) || 0) })),
      ...biz.hutangLainnya
        .filter(h => h.status !== 'lunas' && Number(h.sisa_hutang) > 0)
        .map(h => ({ kreditur: sanitizeUntrustedData(h.nama_pemberi_pinjaman, 55), jenis: 'Pinjaman/Lain', tempo: h.jatuh_tempo || '-', sisa: Math.round(Number(h.sisa_hutang) || 0) })),
    ];
    const rows = partyFilter.length >= 2
      ? allRows.filter(r => r.kreditur.toLowerCase().includes(partyFilter))
      : allRows;
    const total = rows.reduce((s, r) => s + r.sisa, 0);
    const detailPreview = rows.slice(0, 5).map(r => `${r.kreditur} (${formatIdr(r.sisa)}, ${r.jenis}, tempo ${r.tempo})`).join('; ');
    const msg = rows.length === 0
      ? `Tidak ada hutang aktif${partyFilter ? ` kepada "${partyFilter}"` : ''} yang belum lunas saat ini.`
      : `Terdapat **${rows.length} hutang belum lunas** (mencakup open, partial, & overdue)${partyFilter ? ` untuk "${partyFilter}"` : ''} dengan total sisa **${formatIdr(total)}**: ${detailPreview}.`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: msg }];
    if (rows.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: partyFilter ? `Daftar Hutang Aktif · ${partyFilter}` : 'Daftar Hutang Aktif (Open / Partial / Overdue)',
        exportFileName: 'hutang-aktif.csv',
        columns: [
          { key: 'kreditur', label: 'Kreditur / Pihak' },
          { key: 'jenis', label: 'Status / Kategori' },
          { key: 'tempo', label: 'Jatuh Tempo' },
          { key: 'sisa', label: 'Sisa (Rp)', align: 'right', numeric: true },
        ],
        rows: rows.slice(0, 25),
      });
    }
    blocks.push(linkToFinance('Buka Menu Piutang & Hutang', '/app/finance-v2/bisnis/piutang-hutang', 'Catat pelunasan atau tambah hutang baru.'));
    return {
      content: msg,
      blocks,
      toolSteps: [`Baca ${rows.length} kewajiban hutang belum lunas (open/partial/overdue)`],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
      quickReplies: ['Tampilkan tabel piutang jatuh tempo', 'Tampilkan posisi neraca'],
    };
  }

  // 5. Budgeting Operasional / Opex
  if (/\b(budget operasional|anggaran operasional|evaluasi budget|pos biaya|realisasi opex)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    const bulanIni = new Date().toISOString().slice(0, 7);
    const pos = biz ? biz.posBiaya.filter(p => p.bulan === bulanIni) : [];
    const totalAnggaran = pos.reduce((s, p) => s + p.anggaran, 0);
    const totalReal = pos.reduce((s, p) => s + p.realisasi, 0);
    const msg = !biz || pos.length === 0
      ? `Belum ada pos anggaran operasional yang ditetapkan untuk periode ${bulanIni}. Anda dapat menambah pos biaya atau memakai template bulanan di menu Budgeting.`
      : `Realisasi biaya operasional ${bulanIni}: ${formatIdr(totalReal)} dari anggaran ${formatIdr(totalAnggaran)} (${totalAnggaran > 0 ? Math.round((totalReal / totalAnggaran) * 100) : 0}%).`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: msg }];
    if (pos.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: `Budget Operasional ${bulanIni}`,
        exportFileName: `budget-${bulanIni}.csv`,
        columns: [
          { key: 'pos', label: 'Pos Biaya' },
          { key: 'anggaran', label: 'Anggaran', align: 'right', numeric: true },
          { key: 'realisasi', label: 'Realisasi', align: 'right', numeric: true },
          { key: 'sisa', label: 'Sisa', align: 'right', numeric: true },
        ],
        rows: pos.map(p => ({
          pos: sanitizeUntrustedData(p.nama, 50),
          anggaran: p.anggaran,
          realisasi: p.realisasi,
          sisa: p.anggaran - p.realisasi,
        })),
      });
    }
    blocks.push(linkToFinance('Buka Menu Budgeting', '/app/finance-v2/bisnis/operasional', 'Atur pos biaya, template bulanan & catat realisasi.'));
    return {
      content: msg,
      blocks,
      toolSteps: [`Evaluasi ${pos.length} pos anggaran operasional (${bulanIni})`],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
    };
  }

  // 6. Stok, Aset Tetap & Pra-Bayar (muat ringan 1 query `planner_inventory_items`, opsional aset/prabayar)
  if (
    /\b(cek stok|stok rendah|stok bahan|stok material|stok gudang|daftar stok|sisa stok|inventori|aset tetap|penyusutan aset|pra bayar|prabayar)\b/i.test(lower) ||
    (/\bstok\b/i.test(lower) && /\b(apa|berapa|brp|lihat|cek|daftar|tampilkan|sisa|gudang)\b/i.test(lower))
  ) {
    const wantsAssets = /\b(aset tetap|penyusutan|properti)\b/i.test(lower);
    const wantsPrepaid = /\b(pra ?bayar)\b/i.test(lower);
    const biz = await tryLoadStockOnly(orgId, demoActive, {
      includeFixedAssets: wantsAssets,
      includePrepaid: wantsPrepaid,
    });
    if (!biz) {
      const msg = 'Data stok material, aset tetap (penyusutan garis lurus), dan biaya pra-bayar tersedia di menu Keuangan Bisnis > Aset.';
      return {
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }, linkToFinance('Buka Aset & Inventori', '/app/finance-v2/bisnis/aset', 'Kelola stok bahan, aset tetap, dan pra-bayar.')],
        toolSteps: ['Arahkan ke modul Aset & Inventori'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const lowStock = biz.stok.filter(s => s.stok_minimum > 0 && s.jumlah <= s.stok_minimum);
    const itemSummaryList = biz.stok
      .slice(0, 8)
      .map(s => `${sanitizeUntrustedData(s.nama_bahan, 40)}: ${s.jumlah} ${s.satuan}`)
      .join(', ');
    const assetTail = wantsAssets ? ` Aset Tetap: ${biz.properti.length} unit (${formatIdr(biz.totalProperti)}).` : '';
    const prepaidTail = wantsPrepaid ? ` Pra-Bayar: ${biz.praBayar.length} item (${formatIdr(biz.totalPraBayar)}).` : '';
    const msg = biz.stok.length > 0
      ? `Tercatat **${biz.stok.length} item stok gudang** (${formatIdr(biz.totalStok)}${lowStock.length ? `, **${lowStock.length} menipis**` : ''}): ${itemSummaryList}.${assetTail}${prepaidTail}`
      : `Belum ada item stok tercatat (0 item).${assetTail}${prepaidTail}`;
    const blocks: ChatRichBlock[] = [{ v: 1, type: 'teks', content: msg }];
    if (biz.stok.length > 0) {
      blocks.push({
        v: 1,
        type: 'tabel',
        title: 'Daftar Stok Material & Bahan',
        exportFileName: 'stok-material.csv',
        columns: [
          { key: 'nama', label: 'Nama Material' },
          { key: 'jumlah', label: 'Jumlah' },
          { key: 'nilai', label: 'Nilai (Rp)', align: 'right', numeric: true },
          { key: 'status', label: 'Status' },
        ],
        rows: biz.stok.slice(0, 25).map(s => {
          const isLow = s.stok_minimum > 0 && s.jumlah <= s.stok_minimum;
          return {
            nama: sanitizeUntrustedData(s.nama_bahan, 55),
            jumlah: `${s.jumlah} ${s.satuan}`,
            nilai: Math.round(Number(s.total_nilai) || (Number(s.jumlah) || 0) * (Number(s.harga_satuan) || 0)),
            status: isLow ? `Menipis (min ${s.stok_minimum})` : 'Aman',
          };
        }),
      });
    }
    blocks.push(linkToFinance('Buka Aset & Inventori', '/app/finance-v2/bisnis/aset', 'Catat pemakaian stok, tambah aset tetap, atau kelola pra-bayar.'));
    return {
      content: msg,
      blocks,
      toolSteps: [`Baca rincian ${biz.stok.length} item stok, ${biz.properti.length} aset tetap, ${biz.praBayar.length} pra-bayar`],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
    };
  }

  // 7. Pajak / Tax Center / PPh Final 0,5%
  if (/\b(cek pajak|estimasi pajak|pph final|pph 21|pph 23|batas pkp|hutang pajak)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    if (!biz) {
      const msg = 'Estimasi PPh Final 0,5% UMKM (berdasarkan omzet akrual) dan daftar hutang pajak tersedia di menu Keuangan Bisnis > Pajak (Tax Center).';
      return {
        content: msg,
        blocks: [{ v: 1, type: 'teks', content: msg }, linkToFinance('Buka Tax Center', '/app/finance-v2/bisnis/tax-center', 'Lihat estimasi PPh Final 0,5%, batas PKP & kalender pajak.')],
        toolSteps: ['Arahkan ke Tax Center'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const cur = biz.trend[biz.trend.length - 1];
    const omzet6Bln = biz.trend.reduce((s, t) => s + t.omzet, 0);
    const pphFinalBln = Math.round((cur?.omzet ?? 0) * 0.005);
    const pctPkp = ((omzet6Bln / 4_800_000_000) * 100).toFixed(1);
    const openTax = biz.hutangPajak.filter(t => t.status === 'belum_bayar');
    const msg = `Estimasi PPh Final 0,5% bulan ini: ${formatIdr(pphFinalBln)} (dari omzet ${formatIdr(cur?.omzet ?? 0)}). Omzet 6 bulan tercatat ${formatIdr(omzet6Bln)} (${pctPkp}% dari batas UMKM Rp 4,8 M). Hutang pajak tercatat belum bayar: ${openTax.length} item (${formatIdr(biz.ledger.totalHutangPajak)}).`;
    return {
      content: msg,
      blocks: [
        { v: 1, type: 'teks', content: msg },
        linkToFinance('Buka Tax Center', '/app/finance-v2/bisnis/tax-center', 'Lihat jadwal pajak, kalkulator & laporan pajak.'),
      ],
      toolSteps: ['Hitung estimasi PPh Final 0,5% dari omzet akrual & cek hutang pajak'],
      modelUsed: 'Froyek Tax Advisor',
      degraded: false,
    };
  }

  // 8. Laba Rugi, Margin, Investor & Dividen
  if (/\b(laba rugi|margin bersih|rasio hpp|data investor|bagi hasil|dividen)\b/i.test(lower)) {
    const biz = await tryLoadLiveBizFinance(orgId, projects, demoActive);
    if (!biz) {
      const msg = 'Laporan Laba Rugi akrual per bulan serta daftar Investor & bagi hasil tersedia di menu Keuangan Bisnis.';
      return {
        content: msg,
        blocks: [
          { v: 1, type: 'teks', content: msg },
          linkToFinance('Buka Laporan Keuangan', '/app/finance-v2/bisnis/laporan', 'Lihat Laba Rugi, Neraca, Arus Kas & evaluasi per proyek.'),
        ],
        toolSteps: ['Arahkan ke Laporan & Investor'],
        modelUsed: 'Froyek Finance Data',
        degraded: false,
      };
    }
    const cur = biz.trend[biz.trend.length - 1];
    const omzet = cur?.omzet ?? 0;
    const hpp = cur?.hpp ?? 0;
    const opex = cur?.opex ?? 0;
    const profit = cur?.profit ?? 0;
    const margin = omzet > 0 ? ((profit / omzet) * 100).toFixed(1) : '0.0';
    const msg = `Laba Rugi periode ${cur?.periode ?? '-'}: Omzet ${formatIdr(omzet)}, HPP ${formatIdr(hpp)}, Opex ${formatIdr(opex)}, Laba ${formatIdr(profit)} (margin ${margin}%). Investor terdaftar: ${biz.investor.length} orang (total modal disetor ${formatIdr(biz.ledger.totalModalInvestor)}).`;
    return {
      content: msg,
      blocks: [
        { v: 1, type: 'teks', content: msg },
        linkToFinance('Buka Laporan Keuangan', '/app/finance-v2/bisnis/laporan', 'Lihat rincian Laba Rugi, Neraca, Arus Kas & Per Proyek.'),
      ],
      toolSteps: ['Baca tren laba rugi akrual & data investor'],
      modelUsed: 'Froyek Finance Data',
      degraded: false,
    };
  }

  return null;
}

