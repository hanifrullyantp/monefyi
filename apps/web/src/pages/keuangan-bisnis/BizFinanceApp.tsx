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
import { AlertTriangle, Database, Loader2, Plus, RefreshCw, Wand2 } from 'lucide-react';
import { AppProvider, useApp, type AppProviderProps } from './context/AppContext';
import { FINANCE_LOAD_STAGE_LABELS } from './data/repository';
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
import RapikanKeuanganWizard from './pages/RapikanKeuanganWizard';
import { cn } from './utils/cn';
import { PageTabs } from './components/layout/PageTabs';
import './bizfinance.css';

export const BIZ_PAGES: Record<string, { label: string; Component: React.FC }> = {
  dashboard: { label: 'Keuangan Bisnis', Component: Dashboard },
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
  rapikan: { label: 'Rapikan Keuangan Lama', Component: RapikanKeuanganWizard },
  docs: { label: 'Dokumentasi Integrasi', Component: Dokumentasi },
  pengaturan: { label: 'Pengaturan', Component: Pengaturan },
};

const AppContent: React.FC = () => {
  const {
    activePage, setActivePage, loading, error, errorInfo, refresh, density,
    hasData, isEmpty, dataSource,
  } = useApp();
  const page = BIZ_PAGES[activePage] ?? BIZ_PAGES.dashboard;
  const Page = page.Component;
  const showEmptyState = !loading && !error && hasData && isEmpty && dataSource === 'database';
  const showErrorState = !loading && Boolean(error) && !hasData && dataSource === 'database';

  return (
    <div className={cn('bizfin-root w-full', `density-${density}`)} data-testid="bizfinance-root">
      <div className="max-w-[1400px] mx-auto px-3 py-2.5 pb-24 md:px-5 md:py-3.5 md:pb-12">
        <PageTabs />

        {error && hasData && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-bold">Data terakhir gagal disegarkan dari database.</p>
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
        ) : showErrorState ? (
          <div
            className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
            data-testid="bizfinance-error-state"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle size={22} className="shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1">
                <h2 className="text-base font-bold">Gagal memuat data keuangan dari database.</h2>
                <p className="mt-1 break-words text-xs">{error}</p>
                {errorInfo && (
                  <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-red-700/80">
                    Tahap: {FINANCE_LOAD_STAGE_LABELS[errorInfo.stage] ?? errorInfo.stage}
                    {errorInfo.code ? ` · kode ${errorInfo.code}` : ''}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                  >
                    <RefreshCw size={14} /> Coba Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePage('pengaturan')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <Database size={14} /> Buka Pengaturan
                  </button>
                </div>
                <details className="mt-4 text-[11px] text-red-700/80">
                  <summary className="cursor-pointer font-semibold">Detail teknis</summary>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-mono">{errorInfo?.detail ?? error}</pre>
                </details>
              </div>
            </div>
          </div>
        ) : showEmptyState ? (
          <div
            className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-sm text-slate-700"
            data-testid="bizfinance-empty-state"
          >
            <h2 className="text-base font-bold text-slate-800">Belum ada data keuangan di organisasi ini</h2>
            <p className="mt-1 text-xs text-slate-600">
              Chart of Accounts bawaan sudah disiapkan. Mulai dari mencatat transaksi pertama, menarik data
              proyek yang sudah berjalan, atau rapikan data keuangan lama.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActivePage('transaksi')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Plus size={14} /> Catat Transaksi Pertama
              </button>
              <button
                type="button"
                onClick={() => setActivePage('rapikan')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
              >
                <Wand2 size={14} /> Tarik Data Proyek
              </button>
              <button
                type="button"
                onClick={() => setActivePage('pengaturan')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Profil Pajak &amp; Pengaturan
              </button>
            </div>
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
