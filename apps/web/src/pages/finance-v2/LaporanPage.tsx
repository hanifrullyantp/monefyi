import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, FileDown, FileSpreadsheet, ShieldAlert, CheckCircle2, Lock } from 'lucide-react';
import { monthRangeWib, todayWib, yearStartWib } from '@domain/dates';
import {
  buildMonthlyFinanceReport,
  type MonthlyFinanceReport,
} from '@domain/monthlyFinanceReport';
import { useAppStore } from '../../store/appStore';
import { showToast } from '../../store/uiStore';
import { supabase } from '../../lib/supabase';
import { formatFinanceRupiah } from '../../lib/financeV2Calc';
import { formatDateId } from '../../lib/estimatorFormat';
import { loadAccounts } from '../../services/financeV2/accountService';
import { loadOpexCategories } from '../../services/financeV2/opexService';
import { loadReceivables } from '../../services/financeV2/receivableService';
import { loadPayables } from '../../services/financeV2/payableService';
import {
  buildFinanceReportBundle,
  type FinanceReportBundle,
  type ReportKind,
} from '../../lib/financeV2/reports';
import {
  loadAllJournalLinesUpToWithDiagnostics,
  loadEnrichedJournalLinesWithDiagnostics,
} from '../../lib/financeV2/reports/loadReportData';
import { downloadFinanceReportPdf } from '../../lib/financeV2/reports/exportPdf';
import { downloadFinanceReportXlsx } from '../../lib/financeV2/reports/exportXlsx';
import {
  closeFinancePeriod,
  listPeriodSnapshots,
  previewMonthCloseGate,
  type MonthCloseGatePreview,
} from '../../services/financeV2/periodCloseService';
import type { FinanceAccount } from '../../types/financeV2';

const REPORT_TABS: { id: ReportKind; label: string }[] = [
  { id: 'monthly', label: 'Bulanan (1 Hal)' },
  { id: 'pl', label: 'Laba Rugi' },
  { id: 'neraca', label: 'Neraca' },
  { id: 'cashflow', label: 'Arus Kas' },
  { id: 'project', label: 'Per Proyek' },
  { id: 'investor', label: 'Investor' },
];

function currentMonthYm(): string {
  return todayWib().slice(0, 7);
}

function monthStartISO(): string {
  return monthRangeWib(todayWib()).dateFrom;
}

function todayISO(): string {
  return todayWib();
}

function yearStartISO(): string {
  return yearStartWib();
}

const REPORT_PRESETS = [
  { id: 'mtd', label: 'Bulan ini', from: monthStartISO, to: todayISO },
  { id: 'ytd', label: 'YTD', from: yearStartISO, to: todayISO },
] as const;

export default function LaporanPage() {
  const { tenant, user, projects } = useAppStore();
  const [tab, setTab] = useState<ReportKind>('monthly');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthYm());
  const [dateFrom, setDateFrom] = useState(monthRangeWib(currentMonthYm()).dateFrom);
  const [dateTo, setDateTo] = useState(monthRangeWib(currentMonthYm()).dateTo);
  const [projectId, setProjectId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [bundle, setBundle] = useState<FinanceReportBundle | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyFinanceReport | null>(null);
  const [closeGate, setCloseGate] = useState<MonthCloseGatePreview | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [closingPeriod, setClosingPeriod] = useState(false);
  const [periodSnapshots, setPeriodSnapshots] = useState<Awaited<ReturnType<typeof listPeriodSnapshots>>>([]);

  useEffect(() => {
    if (!tenant?.id) return;
    loadAccounts(tenant.id).then(setAccounts).catch(() => { });
    loadOpexCategories(tenant.id).then(setCategories).catch(() => { });
    listPeriodSnapshots(tenant.id).then(setPeriodSnapshots).catch(() => { });
  }, [tenant?.id]);

  const handleMonthChange = (ym: string) => {
    setSelectedMonth(ym);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      const r = monthRangeWib(ym);
      setDateFrom(r.dateFrom);
      setDateTo(r.dateTo);
    }
  };

  const load = useCallback(async () => {
    if (!tenant?.id) return;
    setLoading(true);
    try {
      const monthRange = monthRangeWib(selectedMonth);
      const [data, snapshots, periodLoaded, upToLoaded, receivables, payables, rapRes, opexRealRes, gate] = await Promise.all([
        buildFinanceReportBundle({
          orgId: tenant.id,
          dateFrom,
          dateTo,
          projectId: projectId || undefined,
          accountId: accountId || undefined,
          categoryId: categoryId || undefined,
        }),
        listPeriodSnapshots(tenant.id, 36).catch(() => []),
        loadEnrichedJournalLinesWithDiagnostics({
          orgId: tenant.id,
          dateFrom: monthRange.dateFrom,
          dateTo: monthRange.dateTo,
        }),
        loadAllJournalLinesUpToWithDiagnostics(tenant.id, monthRange.dateTo),
        loadReceivables(tenant.id).catch(() => []),
        loadPayables(tenant.id).catch(() => []),
        projects.length > 0
          ? Promise.resolve(
              supabase
                .from('planner_rap_items')
                .select('project_id, quantity, unit_price')
                .in('project_id', projects.map(p => p.id)),
            ).catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
        Promise.resolve(
          supabase
            .from('planner_opex_realizations')
            .select('id, category_id')
            .eq('org_id', tenant.id),
        ).catch(() => ({ data: [] })),
        previewMonthCloseGate(tenant.id, selectedMonth, {
          bankReconciliationOverrideReason: overrideReason,
        }).catch(() => null),
      ]);

      setPeriodSnapshots(snapshots);
      setCloseGate(gate);
      setBundle(data);

      const projectNames: Record<string, string> = {};
      for (const p of projects) projectNames[p.id] = p.name;

      const opexCategoryNames: Record<string, string> = {};
      for (const c of categories) opexCategoryNames[c.id] = c.name;

      const opexRealizationCategory: Record<string, string> = {};
      for (const r of ((opexRealRes as { data?: Array<{ id?: string; category_id?: string }> | null })?.data ?? [])) {
        if (r.id && r.category_id) opexRealizationCategory[r.id] = r.category_id;
      }

      const rapPlannedByProject: Record<string, number> = {};
      for (const item of ((rapRes as { data?: Array<{ project_id?: string; quantity?: number; unit_price?: number }> | null })?.data ?? [])) {
        if (!item.project_id) continue;
        rapPlannedByProject[item.project_id] = (rapPlannedByProject[item.project_id] || 0)
          + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
      }

      const closedMonths = snapshots.map((s) => String(s.period_month).slice(0, 7));
      const matchedSnap = snapshots.find((s) => String(s.period_month).slice(0, 7) === monthRange.monthYm);

      const builtMonthly = buildMonthlyFinanceReport({
        orgName: tenant.name || 'Organisasi',
        periodMonth: monthRange.periodMonth,
        periodLines: periodLoaded.lines,
        allLinesUpToMonthEnd: upToLoaded.lines,
        projectNames,
        opexCategoryNames,
        opexRealizationCategory,
        rapPlannedByProject,
        receivables: receivables.map((r) => ({
          id: r.id,
          partyId: r.party_id || r.debtor_name || r.id,
          partyName: r.debtor_name,
          outstandingAmount: Math.max(0, (Number(r.amount) || 0) - (Number(r.paid_amount) || 0)),
          dueDate: r.due_date || monthRange.dateTo,
          issuedDate: r.created_at ? r.created_at.slice(0, 10) : undefined,
        })),
        payables: payables.map((p) => ({
          id: p.id,
          partyId: p.party_id || p.creditor_name || p.id,
          partyName: p.creditor_name,
          outstandingAmount: Math.max(0, (Number(p.amount) || 0) - (Number(p.paid_amount) || 0)),
          dueDate: p.due_date || monthRange.dateTo,
          issuedDate: p.created_at ? p.created_at.slice(0, 10) : undefined,
        })),
        closedPeriods: closedMonths,
        closedAt: matchedSnap?.closed_at ? String(matchedSnap.closed_at) : null,
        loaderWarnings: [
          ...periodLoaded.integrityWarnings,
          ...upToLoaded.integrityWarnings,
        ],
      });
      setMonthlyReport(builtMonthly);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat laporan', 'error');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, tenant?.name, selectedMonth, dateFrom, dateTo, projectId, accountId, categoryId, projects, categories, overrideReason]);

  useEffect(() => { load(); }, [load]);

  const handleExportPdf = async () => {
    if (!bundle || !tenant) return;
    setExporting(true);
    try {
      await downloadFinanceReportPdf(bundle, tab, tenant.name, monthlyReport);
      showToast('PDF diunduh', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal export PDF', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportXlsx = () => {
    if (!bundle) return;
    try {
      downloadFinanceReportXlsx(bundle, tab, monthlyReport);
      showToast('Excel diunduh', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal export Excel', 'error');
    }
  };

  const applyPreset = (preset: typeof REPORT_PRESETS[number]) => {
    setDateFrom(preset.from());
    setDateTo(preset.to());
  };

  const handleClosePeriod = async () => {
    if (!tenant?.id) return;
    const targetLabel = selectedMonth || currentMonthYm();
    if (!window.confirm(`Tutup periode bulan ${targetLabel}? Seluruh gerbang checklist & invarian K1 harus lulus sebelum periode dikunci.`)) return;
    setClosingPeriod(true);
    try {
      await closeFinancePeriod({
        orgId: tenant.id,
        periodMonth: `${targetLabel}-01`,
        closedBy: user?.id,
        bankReconciliationOverrideReason: overrideReason.trim() || undefined,
      });
      showToast(`Periode ${targetLabel} ditutup (Final)`, 'success');
      setOverrideReason('');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal tutup periode', 'error');
    } finally {
      setClosingPeriod(false);
    }
  };

  const handleExportBundlePdf = async () => {
    if (!bundle || !tenant) return;
    setExporting(true);
    try {
      for (const t of REPORT_TABS) {
        await downloadFinanceReportPdf(bundle, t.id, `${tenant.name} — ${t.label}`, monthlyReport);
      }
      showToast('Paket PDF diunduh', 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal export paket', 'error');
    } finally {
      setExporting(false);
    }
  };

  const periodLabel = useMemo(
    () => `${formatDateId(dateFrom)} – ${formatDateId(dateTo)}`,
    [dateFrom, dateTo],
  );

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
        <p className="text-xs text-slate-500">
          Pilih bulan untuk <strong>Laporan Bulanan 1 Halaman</strong> (status Final/Sementara + SHA-256) atau atur rentang tanggal khusus.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2">
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Bulan Laporan</label>
            <input type="month" value={selectedMonth} onChange={e => handleMonthChange(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Dari</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Sampai</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Proyek</label>
            <select value={projectId} onChange={e => setProjectId(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm">
              <option value="">Semua</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Akun</label>
            <select value={accountId} onChange={e => setAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm">
              <option value="">Semua</option>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 mb-1 block">Kategori Opex</label>
            <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm">
              <option value="">Semua</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {REPORT_PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              {p.label}
            </button>
          ))}
          <button type="button" onClick={load} className="p-2.5 border border-slate-200 rounded-xl hover:bg-slate-50" aria-label="Muat ulang laporan">
            <RefreshCw className={`w-4 h-4 text-slate-500 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={handleExportPdf} disabled={!bundle || exporting} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold disabled:opacity-50">
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} PDF
          </button>
          <button type="button" onClick={handleExportXlsx} disabled={!bundle} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold disabled:opacity-50">
            <FileSpreadsheet className="w-4 h-4" /> Excel
          </button>
          <button type="button" onClick={handleExportBundlePdf} disabled={!bundle || exporting} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold disabled:opacity-50">
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} Paket PDF
          </button>
          <button
            type="button"
            onClick={handleClosePeriod}
            disabled={closingPeriod || Boolean(closeGate?.isAlreadyClosed)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl border border-violet-200 bg-violet-50 text-violet-700 text-sm font-bold disabled:opacity-50"
          >
            {closingPeriod ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            {closeGate?.isAlreadyClosed ? 'Sudah Final' : `Tutup Bulan ${selectedMonth}`}
          </button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {REPORT_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap ${tab === t.id ? 'bg-emerald-100 text-emerald-700' : 'bg-white border text-slate-600'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <p className="text-xs text-slate-600">{periodLabel}</p>

      {bundle?.invariants && !bundle.invariants.ok && (
        <div role="alert" className="bg-rose-50 border-2 border-rose-300 text-rose-900 rounded-2xl p-4 space-y-2">
          <div className="font-black text-sm">PERINGATAN INTEGRITAS DATA — ANGKA LAPORAN BELUM VALID</div>
          <p className="text-xs">{bundle.invariants.bannerMessage}</p>
          <ul className="list-disc pl-5 text-xs space-y-1">
            {bundle.invariants.failedChecks.map(fc => (
              <li key={fc.code}><strong>{fc.label}:</strong> {fc.detail}</li>
            ))}
          </ul>
        </div>
      )}

      {loading && !bundle ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-emerald-600" /></div>
      ) : tab === 'monthly' && monthlyReport ? (
        <MonthlyReportView
          report={monthlyReport}
          closeGate={closeGate}
          overrideReason={overrideReason}
          onOverrideReasonChange={setOverrideReason}
        />
      ) : bundle ? (
        <ReportContent tab={tab} bundle={bundle} />
      ) : null}

      {periodSnapshots.length > 0 && (
        <section className="bg-white rounded-2xl border overflow-hidden">
          <div className="px-5 py-4 border-b font-bold text-slate-800">Riwayat Tutup Periode</div>
          <div className="sm:hidden divide-y divide-slate-100">
            {periodSnapshots.map(row => {
              const snap = (row.snapshot_json || {}) as {
                profitLoss?: { netProfit?: number };
                totalKas?: number;
                totalKasAsOf?: number;
                deterministicHash?: string;
              };
              const kasVal = snap.totalKasAsOf ?? snap.totalKas ?? 0;
              return (
                <div key={row.id as string} className="p-4 space-y-1 text-xs">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>{String(row.period_month).slice(0, 7)} (Final)</span>
                    <span className="text-violet-700">{formatFinanceRupiah(snap.profitLoss?.netProfit || 0)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Kas As-Of Akhir Bulan</span>
                    <span>{formatFinanceRupiah(kasVal)}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Ditutup {formatDateId(String(row.closed_at).slice(0, 10))}
                  </div>
                </div>
              );
            })}
          </div>
          <table className="w-full text-sm hidden sm:table">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-left p-3">Bulan</th>
                <th className="text-right p-3">Laba Bersih</th>
                <th className="text-right p-3">Kas As-Of Akhir Bulan</th>
                <th className="text-right p-3">Ditutup</th>
              </tr>
            </thead>
            <tbody>
              {periodSnapshots.map(row => {
                const snap = (row.snapshot_json || {}) as {
                  profitLoss?: { netProfit?: number };
                  totalKas?: number;
                  totalKasAsOf?: number;
                };
                const kasVal = snap.totalKasAsOf ?? snap.totalKas ?? 0;
                return (
                  <tr key={row.id as string} className="border-t border-slate-50">
                    <td className="p-3 font-semibold">{String(row.period_month).slice(0, 7)}</td>
                    <td className="p-3 text-right font-bold text-violet-700">
                      {formatFinanceRupiah(snap.profitLoss?.netProfit || 0)}
                    </td>
                    <td className="p-3 text-right">{formatFinanceRupiah(kasVal)}</td>
                    <td className="p-3 text-right text-xs text-slate-500">
                      {formatDateId(String(row.closed_at).slice(0, 10))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function MonthlyReportView({
  report,
  closeGate,
  overrideReason,
  onOverrideReasonChange,
}: {
  report: MonthlyFinanceReport;
  closeGate: MonthCloseGatePreview | null;
  overrideReason: string;
  onOverrideReasonChange: (v: string) => void;
}) {
  const healthBadgeClass =
    report.health.status === 'SEHAT'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : report.health.status === 'WASPADA'
        ? 'bg-amber-100 text-amber-800 border-amber-200'
        : 'bg-rose-100 text-rose-800 border-rose-300';

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-lg text-slate-900">Laporan Keuangan Bulanan — {report.periodLabel}</h2>
            <p className="text-xs text-slate-500 font-mono break-all">SHA-256: {report.deterministicHash}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`px-3 py-1 rounded-full text-xs font-bold border ${report.status === 'final' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
              {report.statusLabel}
            </span>
            <span className={`px-3 py-1 rounded-full text-xs font-bold border ${healthBadgeClass}`}>
              Kesehatan: {report.health.status}
            </span>
          </div>
        </div>

        <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-700 space-y-1">
          <div className="font-bold">Ringkasan Alasan Kesehatan:</div>
          <ul className="list-disc pl-4 space-y-0.5">
            {report.health.reasons.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="border rounded-xl p-3 space-y-1">
            <div className="font-bold text-slate-500 uppercase">Laba Rugi</div>
            <Row label="Pendapatan" value={report.profitLoss.revenue} />
            <Row label="HPP" value={report.profitLoss.hpp} />
            <Row label="Laba Kotor" value={report.profitLoss.grossProfit} bold />
            <Row label="Opex" value={report.profitLoss.opex} />
            <Row label="Laba Bersih" value={report.profitLoss.netProfit} bold />
          </div>
          <div className="border rounded-xl p-3 space-y-1">
            <div className="font-bold text-slate-500 uppercase">Arus Kas Bulan Ini</div>
            <Row label="Saldo Awal" value={report.cashFlow.openingBalance} />
            <Row label="Kas Masuk" value={report.cashFlow.inflows} />
            <Row label="Kas Keluar" value={report.cashFlow.outflows} />
            <Row label="Saldo Akhir" value={report.cashFlow.closingBalance} bold />
          </div>
          <div className="border rounded-xl p-3 space-y-1">
            <div className="font-bold text-slate-500 uppercase">Neraca &amp; Aging</div>
            <Row label="Total Aktiva" value={report.balanceSheet.totalAktiva} />
            <Row label="Total Pasiva" value={report.balanceSheet.totalPasiva} />
            <Row label="Piutang Terbuka" value={report.aging.receivables.totalOutstanding} />
            <Row label="Hutang Terbuka" value={report.aging.payables.totalOutstanding} />
          </div>
        </div>
      </div>

      {/* Anomali */}
      <div className="bg-white rounded-2xl border p-4 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
          {report.anomalies.length > 0 ? <ShieldAlert className="w-4 h-4 text-amber-600" /> : <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
          Deteksi Anomali Bulan Ini ({report.anomalies.length})
        </div>
        {report.anomalies.length === 0 ? (
          <p className="text-xs text-slate-500">Tidak ada duplikat, nominal janggal, maupun HPP tanpa proyek.</p>
        ) : (
          <div className="space-y-2">
            {report.anomalies.map(a => (
              <div key={a.id} className={`rounded-xl p-3 text-xs border ${a.severity === 'high' ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                <div className="font-bold">{a.title} ({formatFinanceRupiah(a.amountRupiah)})</div>
                <div>{a.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RAP vs Realisasi Proyek (Desktop Table + Mobile Cards <640px) */}
      <div className="bg-white rounded-2xl border overflow-hidden">
        <div className="px-4 py-3 border-b font-bold text-sm text-slate-800">RAP vs Realisasi &amp; Laba Akuntansi vs Posisi Kas</div>
        {report.projects.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">Tidak ada transaksi proyek pada bulan ini.</p>
        ) : (
          <>
            <div className="sm:hidden divide-y divide-slate-100">
              {report.projects.map(p => (
                <div key={p.projectId} className="p-4 space-y-1.5 text-xs">
                  <div className="font-bold text-slate-900">{p.projectName}</div>
                  <div className="flex justify-between"><span>RAP / Realisasi</span><span>{formatFinanceRupiah(p.rapPlanned)} / {formatFinanceRupiah(p.rapActual)} ({p.rapUsagePct}%)</span></div>
                  <div className="flex justify-between"><span>Laba Akuntansi</span><span className={p.accountingProfit >= 0 ? 'font-bold text-emerald-700' : 'font-bold text-rose-600'}>{formatFinanceRupiah(p.accountingProfit)}</span></div>
                  <div className="flex justify-between"><span>Posisi Kas Proyek</span><span className={p.cashPosition >= 0 ? 'font-bold text-blue-700' : 'font-bold text-rose-600'}>{formatFinanceRupiah(p.cashPosition)}</span></div>
                  <p className="text-[11px] text-slate-500">{p.profitExplanation}</p>
                </div>
              ))}
            </div>
            <table className="w-full text-sm hidden sm:table">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="text-left p-3">Proyek</th>
                  <th className="text-right p-3">RAP</th>
                  <th className="text-right p-3">Realisasi</th>
                  <th className="text-right p-3">Laba Akuntansi</th>
                  <th className="text-right p-3">Posisi Kas</th>
                </tr>
              </thead>
              <tbody>
                {report.projects.map(p => (
                  <tr key={p.projectId} className="border-t border-slate-50">
                    <td className="p-3">
                      <div className="font-semibold">{p.projectName}</div>
                      <div className="text-xs text-slate-500">{p.profitExplanation}</div>
                    </td>
                    <td className="p-3 text-right">{formatFinanceRupiah(p.rapPlanned)}</td>
                    <td className="p-3 text-right">{formatFinanceRupiah(p.rapActual)} ({p.rapUsagePct}%)</td>
                    <td className={`p-3 text-right font-bold ${p.accountingProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{formatFinanceRupiah(p.accountingProfit)}</td>
                    <td className={`p-3 text-right font-bold ${p.cashPosition >= 0 ? 'text-blue-700' : 'text-rose-600'}`}>{formatFinanceRupiah(p.cashPosition)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {/* Gerbang Tutup Bulan */}
      {closeGate && !closeGate.isAlreadyClosed && (
        <div className="bg-white rounded-2xl border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900">Gerbang Checklist Tutup Bulan ({report.monthYm})</h3>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${closeGate.readyToClose ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
              {closeGate.readyToClose ? 'Siap Ditutup' : `${closeGate.blockingReasons.length} Syarat Belum Terpenuhi`}
            </span>
          </div>
          {!closeGate.priorMonthOk && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-xs text-rose-800 font-semibold">
              Bulan sebelumnya ({closeGate.priorPeriodMonth.slice(0, 7)}) wajib ditutup terlebih dahulu.
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-2 text-xs">
            {closeGate.checklist.items.map(item => (
              <div key={item.code} className={`rounded-xl p-2.5 border ${item.status === 'pass' ? 'bg-emerald-50/50 border-emerald-200' : item.status === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-rose-50 border-rose-200'}`}>
                <div className="font-bold">{item.label} [{item.status.toUpperCase()}]</div>
                <div className="text-slate-600">{item.detail}</div>
              </div>
            ))}
          </div>
          {closeGate.checklist.items.some(i => i.code === 'bank_reconciled' && i.status === 'block') && (
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700 block">Alasan Pengecualian Rekonsiliasi Bank (wajib jika tetap menutup bulan):</label>
              <input
                value={overrideReason}
                onChange={e => onOverrideReasonChange(e.target.value)}
                placeholder="Contoh: Mutasi akhir bulan masih kliring dan sudah diverifikasi manual pemilik"
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between py-1.5 border-b border-slate-50 ${bold ? 'font-black text-slate-900' : 'text-slate-700'}`}>
      <span>{label}</span>
      <span>{formatFinanceRupiah(value)}</span>
    </div>
  );
}

function ReportContent({ tab, bundle }: { tab: ReportKind; bundle: FinanceReportBundle }) {
  const pl = bundle.profitLoss;
  const bs = bundle.balanceSheet;
  const cf = bundle.cashFlow;

  if (tab === 'pl') {
    const grossMarginPct = pl.revenue > 0 ? Math.round((pl.grossProfit / pl.revenue) * 1000) / 10 : 0;
    const netMarginPct = pl.revenue > 0 ? Math.round((pl.netProfit / pl.revenue) * 1000) / 10 : 0;
    return (
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border p-5 space-y-1 text-sm">
          <h3 className="font-black text-lg mb-3">Laba Rugi (Buku Besar Kategori)</h3>
          <Row label="Pendapatan" value={pl.revenue} bold />
          {pl.revenueByProject.map(r => <Row key={r.projectId || 'umum'} label={`  Omzet: ${r.projectName}`} value={r.amount} />)}
          <Row label="HPP" value={pl.hpp} />
          {pl.hppBreakdown.map(r => <Row key={r.label} label={`  ${r.label}`} value={r.amount} />)}
          <Row label={`Laba Kotor (Margin ${grossMarginPct}%)`} value={pl.grossProfit} bold />
          <Row label="Beban Operasional" value={pl.opex} />
          {pl.opexBreakdown.map(r => <Row key={r.categoryId} label={`  ${r.categoryName}`} value={r.amount} />)}
          <Row label="Beban Lainnya" value={pl.otherExpense} />
          <Row label={`Laba Bersih (Margin ${netMarginPct}%)`} value={pl.netProfit} bold />
        </div>
        {bundle.projects.length > 0 && (
          <div className="bg-white rounded-2xl border overflow-hidden">
            <div className="px-5 py-3 border-b font-bold text-sm text-slate-800">Profitabilitas per Proyek (Buku Besar)</div>
            <div className="sm:hidden divide-y divide-slate-100">
              {bundle.projects.map(p => (
                <div key={p.projectId} className="p-4 space-y-1 text-xs">
                  <div className="font-bold text-slate-900">{p.projectName}</div>
                  <div className="flex justify-between"><span>Pendapatan / HPP</span><span>{formatFinanceRupiah(p.revenue)} / {formatFinanceRupiah(p.expense)}</span></div>
                  <div className="flex justify-between"><span>Laba Akuntansi</span><span className="font-bold">{formatFinanceRupiah(p.accountingProfit)}</span></div>
                  <div className="flex justify-between"><span>Posisi Kas</span><span className="font-bold text-blue-700">{formatFinanceRupiah(p.cashPosition)}</span></div>
                </div>
              ))}
            </div>
            <table className="w-full text-sm hidden sm:table">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="text-left p-3">Proyek</th>
                  <th className="text-right p-3">Pendapatan</th>
                  <th className="text-right p-3">HPP</th>
                  <th className="text-right p-3">Laba Akuntansi</th>
                  <th className="text-right p-3">Posisi Kas Proyek</th>
                </tr>
              </thead>
              <tbody>
                {bundle.projects.map(p => (
                  <tr key={p.projectId} className="border-t border-slate-50">
                    <td className="p-3">
                      <div className="font-semibold">{p.projectName}</div>
                      <div className="text-xs text-slate-500">{p.profitExplanation}</div>
                    </td>
                    <td className="p-3 text-right">{formatFinanceRupiah(p.revenue)}</td>
                    <td className="p-3 text-right text-rose-600">{formatFinanceRupiah(p.expense)}</td>
                    <td className={`p-3 text-right font-bold ${p.accountingProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatFinanceRupiah(p.accountingProfit)}
                    </td>
                    <td className={`p-3 text-right font-bold ${p.cashPosition >= 0 ? 'text-blue-700' : 'text-rose-600'}`}>
                      {formatFinanceRupiah(p.cashPosition)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'neraca') {
    return (
      <div className="grid md:grid-cols-2 gap-4 text-sm">
        <div className="bg-white rounded-2xl border p-5">
          <h3 className="font-bold text-emerald-700 mb-3">Aktiva</h3>
          {bs.aktiva.map(r => <Row key={r.name} label={r.name} value={r.balance} />)}
          <Row label="Total Aktiva" value={bs.totalAktiva} bold />
        </div>
        <div className="bg-white rounded-2xl border p-5">
          <h3 className="font-bold text-emerald-700 mb-3">Pasiva & Ekuitas</h3>
          {bs.pasiva.map(r => <Row key={r.name} label={r.name} value={r.balance} />)}
          <Row label="Total Pasiva" value={bs.totalPasiva} bold />
          <span className={`inline-block mt-2 text-xs font-bold px-2 py-1 rounded-full ${bs.isBalanced ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
            {bs.isBalanced ? 'Seimbang' : 'Tidak seimbang'}
          </span>
        </div>
      </div>
    );
  }

  if (tab === 'cashflow') {
    return (
      <div className="bg-white rounded-2xl border p-5 space-y-1 text-sm">
        <h3 className="font-black text-lg mb-3">Arus Kas</h3>
        <Row label="Saldo Awal" value={cf.openingBalance} />
        <Row label="Penerimaan" value={cf.inflows} />
        <Row label="Pengeluaran" value={cf.outflows} />
        <Row label="Perubahan Bersih" value={cf.netChange} bold />
        <Row label="Saldo Akhir" value={cf.closingBalance} bold />
        {cf.byAccount.length > 0 && (
          <div className="mt-4 pt-3 border-t">
            <h4 className="text-sm font-bold text-slate-600 mb-2">Per Akun Kas</h4>
            {cf.byAccount.map(a => <Row key={a.name} label={a.name} value={a.net} />)}
          </div>
        )}
      </div>
    );
  }

  if (tab === 'project') {
    return (
      <div className="bg-white rounded-2xl border overflow-hidden">
        <p className="px-4 py-3 text-xs text-slate-600 bg-slate-50 border-b">
          <strong>Laba Akuntansi</strong> = Pendapatan diakui − HPP. <strong>Posisi Kas Proyek</strong> = Kas masuk (termasuk DP) − kas keluar. Minus akuntansi saat kas positif berarti DP masih berada di akun Uang Muka Klien.
        </p>
        <div className="sm:hidden divide-y divide-slate-100">
          {bundle.projects.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-600">Tidak ada data proyek pada periode ini.</p>
          ) : bundle.projects.map(r => (
            <div key={r.projectId} className="p-4 space-y-1 text-xs">
              <div className="font-bold text-slate-900">{r.projectName}</div>
              <div className="flex justify-between"><span>Pendapatan / Biaya</span><span>{formatFinanceRupiah(r.revenue)} / {formatFinanceRupiah(r.expense)}</span></div>
              <div className="flex justify-between"><span>Laba Akuntansi</span><span className="font-bold">{formatFinanceRupiah(r.accountingProfit)}</span></div>
              <div className="flex justify-between"><span>Posisi Kas Proyek</span><span className="font-bold text-blue-700">{formatFinanceRupiah(r.cashPosition)}</span></div>
              <p className="text-[11px] text-slate-500">{r.profitExplanation}</p>
            </div>
          ))}
        </div>
        <table className="w-full text-sm hidden sm:table">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="text-left p-3">Proyek</th>
              <th className="text-right p-3">Pendapatan</th>
              <th className="text-right p-3">Biaya (HPP)</th>
              <th className="text-right p-3">Laba Akuntansi</th>
              <th className="text-right p-3">Posisi Kas Proyek</th>
            </tr>
          </thead>
          <tbody>
            {bundle.projects.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-slate-600">Tidak ada data proyek pada periode ini.</td></tr>
            ) : bundle.projects.map(r => (
              <tr key={r.projectId} className="border-t border-slate-50">
                <td className="p-3">
                  <div className="font-semibold">{r.projectName}</div>
                  <div className="text-xs text-slate-500">{r.profitExplanation}</div>
                </td>
                <td className="p-3 text-right text-emerald-700">{formatFinanceRupiah(r.revenue)}</td>
                <td className="p-3 text-right text-rose-600">{formatFinanceRupiah(r.expense)}</td>
                <td className={`p-3 text-right font-bold ${r.accountingProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {formatFinanceRupiah(r.accountingProfit)}
                </td>
                <td className={`p-3 text-right font-bold ${r.cashPosition >= 0 ? 'text-blue-700' : 'text-rose-600'}`}>
                  {formatFinanceRupiah(r.cashPosition)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border overflow-hidden">
      <div className="sm:hidden divide-y divide-slate-100">
        {bundle.investors.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-600">Tidak ada data investor.</p>
        ) : bundle.investors.map(r => (
          <div key={r.investorId} className="p-4 space-y-1 text-xs">
            <div className="font-bold text-slate-900">{r.investorName} {r.sharePct != null ? `(${r.sharePct}%)` : ''}</div>
            <div className="flex justify-between"><span>Investasi / Tarik</span><span>{formatFinanceRupiah(r.invested)} / {formatFinanceRupiah(r.withdrawn)}</span></div>
            <div className="flex justify-between"><span>Dividen / Saran</span><span className="font-bold text-emerald-700">{formatFinanceRupiah(r.dividends)} / {formatFinanceRupiah(r.suggestedDividend)}</span></div>
          </div>
        ))}
      </div>
      <table className="w-full text-sm hidden sm:table">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            <th className="text-left p-3">Investor</th>
            <th className="text-right p-3">Investasi</th>
            <th className="text-right p-3">Tarik</th>
            <th className="text-right p-3">Dividen</th>
            <th className="text-right p-3">Saran</th>
          </tr>
        </thead>
        <tbody>
          {bundle.investors.length === 0 ? (
            <tr><td colSpan={5} className="p-8 text-center text-slate-600">Tidak ada data investor.</td></tr>
          ) : bundle.investors.map(r => (
            <tr key={r.investorId} className="border-t border-slate-50">
              <td className="p-3">
                <div className="font-semibold">{r.investorName}</div>
                {r.sharePct != null && <div className="text-xs text-slate-600">{r.sharePct}%</div>}
              </td>
              <td className="p-3 text-right">{formatFinanceRupiah(r.invested)}</td>
              <td className="p-3 text-right">{formatFinanceRupiah(r.withdrawn)}</td>
              <td className="p-3 text-right">{formatFinanceRupiah(r.dividends)}</td>
              <td className="p-3 text-right font-bold text-emerald-700">{formatFinanceRupiah(r.suggestedDividend)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
