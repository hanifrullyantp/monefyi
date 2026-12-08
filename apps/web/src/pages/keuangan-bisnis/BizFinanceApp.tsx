/**
 * Keuangan Bisnis (BizFinance ERP) — shell modul untuk Froyek.
 *
 * Diadaptasi dari paket `bizfinance-erp-development-plan` (mode integrasi B:
 * React module). Dirender di dalam `<Layout>` Froyek sehingga sidebar/topbar host
 * tetap dipakai; navigasi internal memakai tab (PageTabs) dan sinkron dengan URL
 * `/app/finance-v2/bisnis/:page`.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Bell, Plus, RefreshCw, Database, FlaskConical, AlertTriangle, Loader2, Scale, Layers } from 'lucide-react';
import { AppProvider, useApp, type AppProviderProps } from './context/AppContext';
import ToastContainer from './components/ui/Toast';
import Dashboard from './pages/Dashboard';
import Kas from './pages/Kas';
import Aset from './pages/Aset';
import PiutangHutang from './pages/PiutangHutang';
import Operasional from './pages/Operasional';
import Investor from './pages/Investor';
import Laporan from './pages/Laporan';
import Pengaturan from './pages/Pengaturan';
import Notifikasi from './pages/Notifikasi';
import AnalisaUsaha from './pages/AnalisaUsaha';
import TaxCenter from './pages/TaxCenter';
import Transaksi from './pages/Transaksi';
import Dokumentasi from './pages/Dokumentasi';
import FiturLanjutan from './pages/FiturLanjutan';
import { cn } from './utils/cn';
import { formatRupiah } from './utils/format';
import { PageTabs } from './components/layout/PageTabs';
import { FinanceAgent } from './components/ai/FinanceAgent';
import './bizfinance.css';

export const BIZ_PAGES: Record<string, { label: string; Component: React.FC }> = {
  dashboard: { label: 'Dashboard', Component: Dashboard },
  analisa: { label: 'Analisa Usaha', Component: AnalisaUsaha },
  transaksi: { label: 'Transaksi', Component: Transaksi },
  kas: { label: 'Kas & Akun', Component: Kas },
  aset: { label: 'Aset & Inventori', Component: Aset },
  'piutang-hutang': { label: 'Piutang & Hutang', Component: PiutangHutang },
  operasional: { label: 'Budgeting Operasional', Component: Operasional },
  'tax-center': { label: 'Tax Center', Component: TaxCenter },
  investor: { label: 'Investor', Component: Investor },
  laporan: { label: 'Laporan', Component: Laporan },
  lanjutan: { label: 'Fitur Lanjutan', Component: FiturLanjutan },
  docs: { label: 'Dokumentasi Integrasi', Component: Dokumentasi },
  pengaturan: { label: 'Pengaturan', Component: Pengaturan },
  notifikasi: { label: 'Notifikasi', Component: Notifikasi },
};

const DataSourceBadge: React.FC = () => {
  const { dataSource, loadedAt, journalCount, ledger } = useApp();
  if (dataSource === 'demo') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-black uppercase tracking-wide text-amber-700">
        <FlaskConical size={12} /> Data contoh (demo)
      </span>
    );
  }
  return (
    <span
      title={loadedAt ? `Dimuat ${new Date(loadedAt).toLocaleString('id-ID')} · ${journalCount} jurnal` : undefined}
      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-black uppercase tracking-wide text-emerald-700"
    >
      <Database size={12} /> Terhubung database
      {ledger && (
        <span className={cn('ml-1 inline-flex items-center gap-1', ledger.isBalanced ? 'text-emerald-700' : 'text-red-600')}>
          <Scale size={11} /> {ledger.isBalanced ? 'Seimbang' : `Selisih ${formatRupiah(ledger.selisih)}`}
        </span>
      )}
    </span>
  );
};

const AppContent: React.FC = () => {
  const { activePage, unreadNotifikasi, setActivePage, loading, error, refresh, busy, density, businessName } = useApp();
  const page = BIZ_PAGES[activePage] ?? BIZ_PAGES.dashboard;
  const Page = page.Component;

  return (
    <div className={cn('bizfin-root w-full', `density-${density}`)} data-testid="bizfinance-root">
      <div className="max-w-[1440px] mx-auto p-3 pb-28 md:p-5 md:pb-16">
        {/* Header modul */}
        <header className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-black text-slate-900 tracking-tight truncate">
              Keuangan Bisnis <span className="text-slate-400 font-bold">· {page.label}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • {businessName}
              </p>
              <DataSourceBadge />
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:gap-2">
            <button
              onClick={() => void refresh()}
              disabled={loading || busy}
              title="Muat ulang dari database"
              className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
            >
              <RefreshCw size={18} className={cn((loading || busy) && 'animate-spin')} />
            </button>
            <button
              onClick={() => setActivePage('notifikasi')}
              className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg relative"
              title="Notifikasi"
            >
              <Bell size={18} />
              {unreadNotifikasi > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 bg-red-500 text-white text-[9px] font-black rounded-full border-2 border-white flex items-center justify-center">
                  {unreadNotifikasi > 99 ? '99+' : unreadNotifikasi}
                </span>
              )}
            </button>
            <Link
              to="/app/finance-v2/klasik"
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
              title="Buka suite keuangan klasik (rekonsiliasi bank, tutup bulan, laporan bulanan)"
            >
              <Layers size={14} /> Suite Klasik
            </Link>
            <button
              onClick={() => setActivePage('transaksi')}
              className="flex items-center gap-1.5 bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-sm hover:brightness-95 active:scale-95"
            >
              <Plus size={16} /> <span className="hidden sm:inline">Transaksi</span>
            </button>
          </div>
        </header>

        <PageTabs />

        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold">Gagal memuat data keuangan dari database.</p>
              <p className="mt-0.5 break-words">{error}</p>
            </div>
            <button onClick={() => void refresh()} className="font-bold underline">Coba lagi</button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-24 text-slate-500" data-testid="bizfinance-loading">
            <Loader2 size={28} className="animate-spin text-emerald-500" />
            <p className="text-xs font-semibold">Memuat buku besar, kas, piutang, hutang, aset & budget…</p>
          </div>
        ) : (
          <Page />
        )}

        <footer className="mt-6 pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 no-print">
          <p className="font-semibold">
            <span className="font-black text-slate-600">Froyek</span> · Keuangan Bisnis &amp; Business Intelligence
            <span className="mx-1.5 text-slate-300">|</span> modul BizFinance v2.0 · F1 ledger
          </p>
          <button onClick={() => setActivePage('docs')} className="font-bold hover:text-emerald-600">Dokumentasi &amp; Wiring</button>
        </footer>
      </div>
      <ToastContainer />
      <FinanceAgent />
    </div>
  );
};

const BizFinanceApp: React.FC<Omit<AppProviderProps, 'children'>> = (props) => (
  <AppProvider {...props}>
    <AppContent />
  </AppProvider>
);

export default BizFinanceApp;
