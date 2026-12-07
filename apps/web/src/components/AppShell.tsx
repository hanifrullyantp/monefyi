import { Routes, Route, Navigate, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Layout from './Layout';
import Dashboard from '../pages/Dashboard';
import Projects from '../pages/Projects';
import FinanceV2Routes from '../pages/finance-v2/FinanceV2Routes';
import Finance from '../pages/Finance';
import DatabaseMaster from '../pages/DatabaseMaster';
import Settings from '../pages/Settings';
import HrEmployees from '../pages/HrEmployees';
import WorkerDashboard from '../pages/WorkerDashboard';
import EstimatorRoutes from '../pages/estimator/EstimatorRoutes';
import RabGuard from './rab/RabGuard';
import RabPage from '../pages/rab/RabPage';
import AdminRoute from './AdminRoute';
import OnboardingChecklist from './OnboardingChecklist';
import { useAppStore } from '../store/appStore';
import { isSandboxFinance } from '../lib/financeVersion';
import { showWorkerShell, canAccessManagerFeatures } from '../utils/platformUi';
import { useEntitlement } from '../hooks/useEntitlement';
import { isAdminFullAccess, isEstimatorOnlyPlan } from '../lib/entitlement';
import PlannerModuleGuard from './entitlement/PlannerModuleGuard';
import AgentTrialPage from '../pages/AgentTrialPage';
import { mapKantorAgenTabToView } from '../lib/dashboard/dashboardView';
import { hydrateAIConfigFromAccount } from '../services/aiConfigSync';
import {
  clearTelegramLocalCache,
  fetchFieldMemberContactsFromSupabase,
  fetchTelegramConfigFromSupabase,
} from '../services/telegramService';

function AppContent() {
  const { id: projectIdParam } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    user, tenant, activeTab, isDemoMode, setOnline, setSyncStatus,
    setSelectedProjectId, setActiveTab, platformRole, uiViewMode, financeVersion, entitlementPreviewMode,
  } = useAppStore();
  const entitlement = useEntitlement();
  const adminFullAccess = isAdminFullAccess(platformRole, user?.email, entitlementPreviewMode);
  const isWorker = showWorkerShell(user?.role, platformRole, user?.email, uiViewMode);
  const canAccessHr = canAccessManagerFeatures(user?.role, platformRole, user?.email, uiViewMode);

  useEffect(() => {
    if (user?.id && !isDemoMode && tenant?.id !== 'demo') {
      void hydrateAIConfigFromAccount(user.id);
    }
  }, [user?.id, isDemoMode, tenant?.id]);

  useEffect(() => {
    if (!tenant?.id || isDemoMode || tenant.id === 'demo') return;
    if (canAccessHr) {
      void fetchTelegramConfigFromSupabase(tenant.id);
      void fetchFieldMemberContactsFromSupabase(tenant.id);
    } else {
      // Non-manager (worker/staff) tidak boleh membaca atau menyimpan cache bot/kontak Telegram di perangkat bersama
      clearTelegramLocalCache();
    }
  }, [tenant?.id, isDemoMode, canAccessHr]);

  const urlSyncKey = projectIdParam
    ? `project:${projectIdParam}`
    : `tab:${searchParams.get('tab') ?? ''}`;
  const urlTargetTab = projectIdParam ? 'projects' : (searchParams.get('tab') || 'home');
  const syncedUrlKeyRef = useRef<string | null>(null);
  const effectiveTab = syncedUrlKeyRef.current !== urlSyncKey ? urlTargetTab : activeTab;

  useEffect(() => {
    syncedUrlKeyRef.current = urlSyncKey;
    if (projectIdParam) {
      setSelectedProjectId(projectIdParam);
      setActiveTab('projects');
      return;
    }
    const tab = searchParams.get('tab');
    setActiveTab(tab || 'home');
  }, [urlSyncKey, projectIdParam, searchParams, setSelectedProjectId, setActiveTab]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      setSyncStatus('syncing');
      setTimeout(() => setSyncStatus('synced'), 1500);
    };
    const handleOffline = () => {
      setOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnline, setSyncStatus]);

  useEffect(() => {
    if (effectiveTab === 'estimator') {
      navigate('/app/estimator', { replace: true });
      return;
    }
    if (effectiveTab === 'database') {
      navigate('/app/database', { replace: true });
      return;
    }
    if (effectiveTab !== 'finance') return;
    if (isSandboxFinance(financeVersion)) {
      navigate('/app/finance-v2', { replace: true });
    }
  }, [effectiveTab, financeVersion, navigate]);

  useEffect(() => {
    if (isWorker || entitlement.isLoading || adminFullAccess) return;
    if (!isEstimatorOnlyPlan(entitlement)) return;
    const blockedTabs = new Set(['home', 'database', 'finance', 'hr', 'team']);
    const onAllowedModule =
      effectiveTab === 'projects'
      || effectiveTab === 'estimator'
      || effectiveTab === 'settings'
      || Boolean(projectIdParam);
    if (!onAllowedModule || blockedTabs.has(effectiveTab)) {
      setActiveTab('projects');
      navigate('/app?tab=projects', { replace: true });
    }
  }, [
    effectiveTab,
    projectIdParam,
    adminFullAccess,
    entitlement,
    entitlement.isLoading,
    isWorker,
    navigate,
    setActiveTab,
  ]);

  const renderPage = () => {
    if (effectiveTab === 'settings') return <Settings />;
    if (isWorker) return <WorkerDashboard />;
    switch (effectiveTab) {
      case 'home':
        return (
          <PlannerModuleGuard module="home">
            <Dashboard onOpenProject={id => navigate(`/app/projects/${id}`)} />
          </PlannerModuleGuard>
        );
      case 'projects':
        return (
          <Projects
            initialProjectId={projectIdParam}
            onOpenProject={id => navigate(`/app/projects/${id}`)}
            onCloseProject={() => navigate('/app?tab=projects')}
          />
        );
      case 'finance':
        return (
          <PlannerModuleGuard module="finance">
            {financeVersion === 'v1' ? <Finance /> : null}
          </PlannerModuleGuard>
        );
      case 'hr':
      case 'team':
        return (
          <PlannerModuleGuard module="hr">
            {canAccessHr ? <HrEmployees /> : null}
          </PlannerModuleGuard>
        );
      case 'estimator':
      case 'database':
        return null;
      default:
        return <Dashboard onOpenProject={id => navigate(`/app/projects/${id}`)} />;
    }
  };

  const pageContent = renderPage();
  const showChecklist = isWorker || user?.role === 'manager';

  return (
    <Layout>
      {showChecklist && <OnboardingChecklist />}
      <AnimatePresence mode="wait">
        <motion.div
          key={effectiveTab + (projectIdParam || '')}
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -10 }}
          transition={{ duration: 0.2 }}
        >
          {pageContent}
        </motion.div>
      </AnimatePresence>
    </Layout>
  );
}

function EstimatorShell() {
  return (
    <Layout>
      <PlannerModuleGuard module="estimator">
        <EstimatorRoutes />
      </PlannerModuleGuard>
    </Layout>
  );
}

function FinanceV2Shell() {
  return (
    <Layout>
      <PlannerModuleGuard module="finance">
        <FinanceV2Routes />
      </PlannerModuleGuard>
    </Layout>
  );
}

function DatabaseShell() {
  return (
    <Layout>
      <PlannerModuleGuard module="database">
        <DatabaseMaster />
      </PlannerModuleGuard>
    </Layout>
  );
}

function SettingsShell() {
  return (
    <Layout>
      <Settings />
    </Layout>
  );
}

function RabShell() {
  return (
    <AdminRoute>
      <Layout>
        <RabGuard>
          <RabPage />
        </RabGuard>
      </Layout>
    </AdminRoute>
  );
}

function KantorAgenRedirect() {
  const [params] = useSearchParams();
  const targetView = mapKantorAgenTabToView(params.get('tab'));
  return <Navigate to={`/app?tab=home&view=${targetView}`} replace />;
}

export default function AppShell() {
  return (
    <Routes>
        <Route index element={<AppContent />} />
        <Route path="projects/:id" element={<AppContent />} />
        <Route path="database" element={<DatabaseShell />} />
        <Route path="settings" element={<SettingsShell />} />
        <Route path="rab/*" element={<RabShell />} />
        <Route path="estimator/*" element={<EstimatorShell />} />
        <Route path="finance-v2/*" element={<FinanceV2Shell />} />
        <Route path="uji-agen/*" element={<Layout><AgentTrialPage /></Layout>} />
        <Route path="kantor-agen/*" element={<KantorAgenRedirect />} />
      </Routes>
  );
}
