import type { BizFinanceData } from './repository';
import {
  DEMO_AS_OF_DATE,
  kasAkunData, kasTransaksiData, piutangData, stokData, propertiData,
  praBayarData, hutangDagangData, hutangPajakData, hutangLainnyaData,
  investorData, labaDitahanData, posBiayaData, projectData,
  dividenData, initialTransactions, grafikOmzetData,
} from './mockData';
import { hitungNilaiSisaPraBayarPada } from '../utils/format';
import type { LedgerTotals } from './dbAdapter';

export { DEMO_AS_OF_DATE };

export function createDemoFinanceData(): BizFinanceData {
  return {
    accounts: [],
    journals: [],
    ledger: null as unknown as LedgerTotals,
    kasAkun: kasAkunData, kasTransaksi: kasTransaksiData, transactions: initialTransactions,
    piutang: piutangData, stok: stokData, properti: propertiData, praBayar: praBayarData,
    hutangDagang: hutangDagangData, hutangPajak: hutangPajakData, hutangLainnya: hutangLainnyaData,
    investor: investorData, labaDitahan: labaDitahanData, posBiaya: posBiayaData,
    project: projectData, dividen: dividenData, reviewQueue: [], counterparties: [],
    partyDebtSummary: [], payablePayments: [], receivablePayments: [],
    journalCount: 0, loadedAt: '', journalTruncated: false,
    trend: grafikOmzetData.map(g => {
      const rows = kasTransaksiData.filter(t => t.tanggal.startsWith(g.periode));
      const sum = (jenis: 'masuk' | 'keluar') => rows.filter(t => t.jenis === jenis).reduce((s, t) => s + t.jumlah, 0);
      return {
        periode: g.periode,
        bulan: g.bulan,
        omzet: g.omzet, hpp: g.hpp,
        opex: g.opex, profit: g.profit, kasMasuk: sum('masuk'), kasKeluar: sum('keluar'),
      };
    }),
  };
}

export interface DemoFinanceTotals {
  totalKasBisnis: number;
  totalKasProject: number;
  totalPiutang: number;
  totalStok: number;
  totalProperti: number;
  totalPraBayar: number;
  totalHutangDagang: number;
  totalHutangPajak: number;
  totalHutangLainnya: number;
  totalModalInvestor: number;
  totalLabaDitahan: number;
}

export function computeDemoTotals(d: BizFinanceData, asOfDate = DEMO_AS_OF_DATE): DemoFinanceTotals {
  const totalPraBayar = d.praBayar.reduce(
    (s, p) => s + hitungNilaiSisaPraBayarPada(p.total_bayar, p.total_hari, p.tanggal_mulai, asOfDate),
    0,
  );
  return {
    totalKasBisnis: d.kasAkun.filter(k => k.jenis === 'bisnis' && k.is_active).reduce((s, k) => s + k.saldo, 0),
    totalKasProject: d.kasAkun.filter(k => k.jenis === 'project' && k.is_active).reduce((s, k) => s + k.saldo, 0),
    totalPiutang: d.piutang.filter(p => p.status === 'belum_lunas').reduce((s, p) => s + p.jumlah, 0),
    totalStok: d.stok.reduce((s, x) => s + x.total_nilai, 0),
    totalProperti: d.properti.reduce((s, p) => s + p.nilai_sekarang, 0),
    totalPraBayar,
    totalHutangDagang: d.hutangDagang.filter(h => h.status === 'belum_lunas').reduce((s, h) => s + h.jumlah, 0),
    totalHutangPajak: d.hutangPajak.filter(h => h.status === 'belum_bayar').reduce((s, h) => s + h.jumlah, 0),
    totalHutangLainnya: d.hutangLainnya.filter(h => h.status === 'aktif').reduce((s, h) => s + h.sisa_hutang, 0),
    totalModalInvestor: d.investor.filter(i => i.status_aktif).reduce((s, i) => s + i.jumlah_investasi, 0),
    totalLabaDitahan: d.labaDitahan.reduce((s, l) => s + l.jumlah, 0),
  };
}

export interface DemoBalanceSheetSummary extends DemoFinanceTotals {
  totalAset: number;
  totalKewajiban: number;
  labaBerjalan: number;
  totalPasiva: number;
  selisih: number;
}

export function computeDemoBalanceSheet(d: BizFinanceData, asOfDate = DEMO_AS_OF_DATE): DemoBalanceSheetSummary {
  const totals = computeDemoTotals(d, asOfDate);
  const totalAset = totals.totalKasBisnis + totals.totalKasProject + totals.totalPiutang
    + totals.totalStok + totals.totalProperti + totals.totalPraBayar;
  const totalKewajiban = totals.totalHutangDagang + totals.totalHutangPajak + totals.totalHutangLainnya;

  const omzet = d.trend.reduce((s, t) => s + t.omzet, 0);
  const hpp = d.trend.reduce((s, t) => s + t.hpp, 0);
  const opex = d.posBiaya.reduce((s, p) => s + p.realisasi, 0);
  const penyusutan = d.properti.reduce((s, p) => s + p.penyusutan_per_bulan, 0) * d.trend.length;
  const totalPraBayarAwal = d.praBayar.reduce((s, p) => s + p.total_bayar, 0);
  const amortisasi = totalPraBayarAwal - totals.totalPraBayar;
  const pajak = Math.round(omzet * 0.005);
  const dividenDibayar = d.dividen
    .filter(x => x.status === 'dibayar')
    .reduce((s, x) => s + x.jumlah_realisasi, 0);
  const labaBerjalan = omzet - hpp - opex - penyusutan - amortisasi - pajak - dividenDibayar;
  const totalPasiva = totalKewajiban + totals.totalModalInvestor + totals.totalLabaDitahan + labaBerjalan;

  return {
    ...totals,
    totalAset,
    totalKewajiban,
    labaBerjalan,
    totalPasiva,
    selisih: totalAset - totalPasiva,
  };
}
