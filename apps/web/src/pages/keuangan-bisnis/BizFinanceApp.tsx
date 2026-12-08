/**
 * Keuangan Bisnis (BizFinance ERP) — shell modul untuk Froyek.
 *
 * Diadaptasi dari paket `bizfinance-erp-development-plan` (mode integrasi B:
 * React module). Dirender di dalam `<Layout>` Froyek tanpa duplikasi topbar/notif/AI floating:
 * - Notifikasi disinkronkan ke `NotificationPanel` utama di topbar Froyek.
 * - Tombol "Tanya Froyek AI" membuka Chat AI utama Froyek (`openChat`).
 * - Navigasi internal memakai tab (`PageTabs`) sinkron dengan `/app/finance-v2/bisnis/:page`.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Plus, RefreshCw, Database, FlaskConical, AlertTriangle, Loader2, Scale, Layers, Sparkles } from 'lucide-react';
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
import AnalisaUsaha from './pages/AnalisaUsaha';
import TaxCenter from './pages/TaxCenter';
import Transaksi from './pages/Transaksi';
import Dokumentasi from './pages/Dokumentasi';
import FiturLanjutan from './pages/FiturLanjutan';
import { cn } from './utils/cn';
import { formatRupiah } from './utils/format';
import { PageTabs } from './components/layout/PageTabs';
import { openChat } from '../../lib/chat/openChat';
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
};

const DataSourceBadge: React.FC = () => {
  const { dataSource, loadedAt, journalCount, ledger } = useApp();
  if (dataSource === 'demo') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold uppercase tracking-wide text-amber-700">
        <FlaskConical size={11} /> Demo
      </span>
    );
  }
  return (
    <span
      title={loadedAt ? `Dimuat ${new Date(loadedAt).toLocaleString('id-ID')} · ${journalCount} jurnal` : undefined}
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold uppercase tracking-wide text-emerald-700"
    >
      <Database size={11} /> Terhubung database
      {ledger && (
        <span className={cn('ml-1 inline-flex items-center gap-1', ledger.isBalanced ? 'text-emerald-700' : 'text-red-600')}>
          <Scale size={11} /> {ledger.isBalanced ? 'Seimbang' : `Selisih ${formatRupiah(ledger.selisih)}`}
        </span>
      )}
    </span>
  );
};

const AppContent: React.FC = () => {
  const { activePage, setActivePage, loading, error, refresh, busy, density, businessName } = useApp();
  const page = BIZ_PAGES[activePage] ?? BIZ_PAGES.dashboard;
  const Page = page.Component;

  const handleOpenMainAi = () => {
    openChat({
      konteks: {
        routeKey: activePage === 'dashboard' ? 'keuangan' : `keuangan_${activePage}`,
        label: `Keuangan Bisnis · ${page.label}`,
        domain: 'keuangan',
      },
    });
  };

  return (
    <div className={cn('bizfin-root w-full', `density-${density}`)} data-testid="bizfinance-root">
      <div className="max-w-[1400px] mx-auto px-3 py-2.5 pb-24 md:px-5 md:py-3.5 md:pb-12">
        {/* Bar utilitas ringkas — judul utama sudah tampil di breadcrumb topbar Froyek */}
        <header className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <DataSourceBadge />
            <span className="text-[11px] text-slate-500 font-medium truncate">
              {businessName} · {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading || busy}
              title="Muat ulang dari database"
              className="h-8 w-8 inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 rounded-lg border border-slate-200/80 bg-white transition-colors disabled:opacity-50"
            >
              <RefreshCw size={14} className={cn((loading || busy) && 'animate-spin')} />
            </button>
            <Link
              to="/app/finance-v2/klasik"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              title="Buka suite keuangan klasik (rekonsiliasi bank, tutup bulan, laporan bulanan)"
            >
              <Layers size={13} /> Suite Klasik
            </Link>
            <button
              type="button"
              onClick={handleOpenMainAi}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 transition-colors"
              title="Buka Chat AI utama Froyek dengan konteks Keuangan Bisnis"
            >
              <Sparkles size={13} /> <span className="hidden sm:inline">Tanya Froyek AI</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePage('transaksi')}
              className="inline-flex items-center gap-1.5 h-8 bg-emerald-600 text-white px-3 rounded-lg text-xs font-semibold shadow-xs hover:bg-emerald-700 active:scale-95 transition-all"
            >
              <Plus size={14} /> <span className="hidden sm:inline">Transaksi</span>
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
          <div className="flex flex-col items-center justify-center gap-2 py-20 text-slate-500" data-testid="bizfinance-loading">
            <Loader2 size={24} className="animate-spin text-emerald-500" />
            <p className="text-xs font-semibold">Memuat buku besar, kas, piutang, hutang, aset & budget…</p>
          </div>
        ) : (
          <Page />
        )}

        <footer className="mt-5 pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 no-print">
          <p className="font-medium">
            <span className="font-bold text-slate-600">Froyek</span> · Keuangan Bisnis (Buku Besar F1)
          </p>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setActivePage('pengaturan')} className="font-semibold hover:text-emerald-600">Pengaturan Tampilan</button>
            <span className="text-slate-300">·</span>
            <button type="button" onClick={() => setActivePage('docs')} className="font-semibold hover:text-emerald-600">Dokumentasi &amp; Wiring</button>
          </div>
        </footer>
      </div>
      <ToastContainer />
    </div>
  );
};

const BizFinanceApp: React.FC<Omit<AppProviderProps, 'children'>> = (props) => (
  <AppProvider {...props}>
    <AppContent />
  </AppProvider>
);

export default BizFinanceApp;
