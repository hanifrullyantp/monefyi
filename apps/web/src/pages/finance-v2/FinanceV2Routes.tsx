import { useCallback, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';
import { useShellStore } from '../../store/shellStore';
import FinanceAccessGuard from '../../components/entitlement/FinanceAccessGuard';
import { loadFinanceVersion } from '../../lib/financeVersion';
import { LEGACY_FINANCE_REDIRECTS } from '../../types/sandboxFinance';
import FinanceV2Layout from './FinanceV2Layout';
import FinanceV2Dashboard from './FinanceV2Dashboard';
import KasPage from './KasPage';
import OpexPage from './OpexPage';
import AsetPage from './AsetPage';
import StokPage from './StokPage';
import LaporanPage from './LaporanPage';
import FinanceHutangPiutangTab, { FinanceLabaRugiTab } from './FinanceSandboxTabsContent';
import FinancePlanningPage from './FinancePlanningPage';
import FinanceBudgetPage from './FinanceBudgetPage';
import BizFinanceApp, { BIZ_PAGES } from '../keuangan-bisnis/BizFinanceApp';

function LegacyRedirect({ from }: { from: string }) {
  const to = LEGACY_FINANCE_REDIRECTS[from] || 'klasik';
  return <Navigate to={`/app/finance-v2/${to}`} replace />;
}

/**
 * Halaman utama Keuangan Bisnis (BizFinance ERP) — menggantikan overview lama.
 * URL: `/app/finance-v2` (dashboard) dan `/app/finance-v2/bisnis/:page`.
 */
function BizFinanceRoute() {
  const { page } = useParams();
  const navigate = useNavigate();
  const { tenant, user, projects, isDemoMode, refreshData } = useAppStore();
  const { setShellMeta, clearShellMeta } = useShellStore();
  const activePage = page && BIZ_PAGES[page] ? page : 'dashboard';
  const demo = isDemoMode || tenant?.id === 'demo';

  useEffect(() => {
    setShellMeta({
      breadcrumb: [{ label: 'Keuangan Bisnis' }, { label: BIZ_PAGES[activePage].label }],
      hideRightPanel: true,
    });
    return () => clearShellMeta();
  }, [activePage, setShellMeta, clearShellMeta]);

  const onNavigate = useCallback((next: string) => {
    navigate(next === 'dashboard' ? '/app/finance-v2' : `/app/finance-v2/bisnis/${next}`);
  }, [navigate]);

  return (
    <BizFinanceApp
      orgId={demo ? null : tenant?.id}
      userId={user?.id}
      businessName={tenant?.name || 'Froyek'}
      projects={projects}
      demo={demo}
      activePage={activePage}
      onNavigate={onNavigate}
      onProjectsChanged={refreshData}
    />
  );
}

export default function FinanceV2Routes() {
  const setActiveTab = useAppStore(s => s.setActiveTab);
  const setFinanceVersionPreference = useAppStore(s => s.setFinanceVersionPreference);
  const user = useAppStore(s => s.user);
  const tenant = useAppStore(s => s.tenant);
  const isDemoMode = useAppStore(s => s.isDemoMode);
  const demoActive = isDemoMode || tenant?.id === 'demo';

  useEffect(() => {
    setActiveTab('finance');
  }, [setActiveTab]);

  useEffect(() => {
    if (!user?.id || demoActive) return;
    let cancelled = false;
    loadFinanceVersion(user.id)
      .then(version => {
        if (cancelled) return;
        setFinanceVersionPreference(version);
      })
      .catch(() => {
        if (!cancelled) setFinanceVersionPreference('v3');
      });
    return () => { cancelled = true; };
  }, [user?.id, demoActive, setFinanceVersionPreference]);

  return (
    <FinanceAccessGuard>
      <Routes>
        {/* Keuangan Bisnis baru (BizFinance ERP terhubung database) */}
        <Route index element={<BizFinanceRoute />} />
        <Route path="bisnis" element={<Navigate to="/app/finance-v2" replace />} />
        <Route path="bisnis/:page" element={<BizFinanceRoute />} />

        {/* Suite klasik K0–K3 (rekonsiliasi bank, tutup bulan, laporan bulanan) */}
        <Route element={<FinanceV2Layout />}>
          <Route path="klasik" element={<FinanceV2Dashboard />} />
          <Route path="kasbank" element={<KasPage />} />
          <Route path="hutangpiutang" element={<FinanceHutangPiutangTab mode="combined" />} />
          <Route path="labarugi" element={<FinanceLabaRugiTab />} />
          <Route path="operasional" element={<OpexPage />} />
          <Route path="aset" element={<AsetPage />} />
          <Route path="laporan" element={<LaporanPage />} />
          <Route path="perencanaan" element={<FinancePlanningPage />} />
          <Route path="budget" element={<FinanceBudgetPage />} />
          <Route path="stok" element={<StokPage />} />
          {/* Legacy paths → sandbox tabs */}
          <Route path="kas" element={<LegacyRedirect from="kas" />} />
          <Route path="piutang" element={<LegacyRedirect from="piutang" />} />
          <Route path="hutang" element={<LegacyRedirect from="hutang" />} />
          <Route path="prabayar" element={<LegacyRedirect from="prabayar" />} />
          <Route path="investor" element={<Navigate to="/app/finance-v2/bisnis/investor" replace />} />
          <Route path="opex" element={<LegacyRedirect from="opex" />} />
        </Route>
      </Routes>
    </FinanceAccessGuard>
  );
}
