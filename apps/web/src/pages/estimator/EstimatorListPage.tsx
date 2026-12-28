import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import { Loader2, BookOpen, ChevronRight, Plus, Receipt, Tag, Columns3, LayoutList } from 'lucide-react';
import { RabEditorialAside, RabEditorialHero } from '../../components/common/RabEditorialShell';
import { formatDashboardValue } from '../../lib/estimatorListDashboard';
import { useAppStore } from '../../store/appStore';
import { useUiStore } from '../../store/uiStore';
import EstimationKanbanView from '../../components/estimator/EstimationKanbanView';
import ConvertEstimationWizard from '../../components/estimator/ConvertEstimationWizard';
import EstimatorOnboardingWizard from '../../components/estimator/EstimatorOnboardingWizard';
import ShareWhatsAppModal from '../../components/estimator/ShareWhatsAppModal';
import KwitansiModal from '../../components/estimator/KwitansiModal';
import UpgradeModal from '../../components/entitlement/UpgradeModal';
import PostPurchaseBanner, {
  dismissPostPurchaseBanner,
  readPostPurchaseBanner,
} from '../../components/entitlement/PostPurchaseBanner';
import EstimatorListDashboard from '../../components/estimator/list/EstimatorListDashboard';
import EstimatorListToolbar from '../../components/estimator/list/EstimatorListToolbar';
import EstimatorListOptionsSheet, { type SortKey } from '../../components/estimator/list/EstimatorListOptionsSheet';
import EstimatorStatusPickerSheet from '../../components/estimator/list/EstimatorStatusPickerSheet';
import EstimatorBulkStatusPickerSheet from '../../components/estimator/list/EstimatorBulkStatusPickerSheet';
import EstimatorListBulkActionBar from '../../components/estimator/list/EstimatorListBulkActionBar';
import EstimatorArchiveConfirmDialog from '../../components/estimator/list/EstimatorArchiveConfirmDialog';
import EstimatorListExpandBar from '../../components/estimator/list/EstimatorListExpandBar';
import EstimationListCard from '../../components/estimator/list/EstimationListCard';
import EstimationListSkeleton from '../../components/estimator/list/EstimationListSkeleton';
import EstimatorListEmpty from '../../components/estimator/list/EstimatorListEmpty';
import type { PipelineTabId } from '../../components/estimator/EstimationPipelineTabs';
import {
  PIPELINE_GROUP_META,
  countEstimationsByStatus,
  getPipelineSummaryBucket,
  normalizeEstimationStatus,
} from '../../lib/estimationStatus';
import {
  groupEstimationsForList,
  statusSortIndex,
  type EstimationGroupMode,
} from '../../lib/estimationListGrouping';
import {
  ESTIMATION_LIST_VIEW_OPTIONS,
  persistEstimationListViewMode,
  readEstimationListViewMode,
  type EstimationListViewMode,
} from '../../lib/estimationListView';
import { getEstimationListStats } from '../../lib/estimatorListStats';
import {
  DASHBOARD_FILTER_LABEL,
  getEstimatorDashboardStats,
  isEstimationArchived,
  isEstimationStale,
  matchesDashboardFilter,
  sortEstimationsForDashboard,
  type DashboardListFilter,
} from '../../lib/estimatorListDashboard';
import { ESTIMATOR_LIST_PAGE_SIZE } from '../../lib/estimatorListThresholds';
import {
  ESTIMATION_UPDATED_EVENT,
  countLifetimeEstimations,
  deleteEstimation,
  duplicateEstimation,
  estimationToFormDraft,
  loadEstimation,
  loadEstimations,
  unlinkEstimationProject,
  updateEstimationOrder,
  updateEstimationStatus,
} from '../../services/estimatorService';
import { assertEstimationConvertible } from '../../services/estimationConvertService';
import { getProject } from '../../services/projectService';
import { shouldShowEstimatorOnboarding } from '../../services/estimatorOnboardingService';
import {
  loadWhatsAppTemplate,
  defaultWhatsAppTemplateConfig,
} from '../../services/quotationTemplateService';
import { loadPdfSettings } from '../../services/pdfSettingsService';
import {
  canCreateEstimation,
  canGenerateKwitansi,
  FREE_ESTIMATION_LIMIT,
} from '../../lib/entitlement';
import { useEntitlement } from '../../hooks/useEntitlement';
import { analytics } from '../../lib/analytics/events';
import { ESTIMATION_STATUS_LABEL } from '../../lib/estimatorFormat';
import type { EstimationFormDraft } from '../../types/estimator';
import type { PdfSettings } from '../../types/pdfSettings';
import type { WhatsAppTemplateConfig } from '../../lib/whatsappQuotationMessage';
import type { Estimation, EstimationStatus, EstimationWorkflowStatus } from '../../types/estimator';
import type { UpgradeModalTrigger } from '../../types/entitlement';
import { ManagerCommandBar } from '../../components/estimator/manager/ManagerWorkspace';

export function buildEstimatorManagerPath(command: string): string {
  return `/app/estimator/manager?q=${encodeURIComponent(command)}`;
}

const STATUS_FILTERS: Array<{ value: '' | EstimationStatus; label: string }> = [
  { value: '', label: 'Semua' },
  { value: 'wa', label: 'WA' },
  { value: 'survei', label: 'Survei' },
  { value: 'penawaran', label: 'Penawaran' },
  { value: 'closing', label: 'Closing' },
  { value: 'proses', label: 'Proses' },
  { value: 'finishing', label: 'Finishing' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'converted', label: 'Jadi Proyek' },
];

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'manual', label: 'Urutan Custom (Drag & Drop)' },
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
  { value: 'status', label: 'Status pipeline' },
  { value: 'value_desc', label: 'Nilai Tertinggi' },
  { value: 'value_asc', label: 'Nilai Terendah' },
  { value: 'profit_desc', label: 'Profit Tertinggi' },
];

const GROUP_OPTIONS: Array<{ value: EstimationGroupMode; label: string }> = [
  { value: 'none', label: 'Tanpa kelompok' },
  { value: 'status', label: 'Kelompok status' },
  { value: 'product', label: 'Kelompok produk' },
  { value: 'client', label: 'Kelompok klien' },
];

function matchesSearch(est: Estimation, query: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  return (
    est.code.toLowerCase().includes(q) ||
    est.title.toLowerCase().includes(q) ||
    (est.customer_name || '').toLowerCase().includes(q)
  );
}

function sortRows(rows: Estimation[], key: SortKey): Estimation[] {
  if (key === 'manual') {
    return [...rows].sort((a, b) => {
      const orderA = Number(a.sort_order ?? 0);
      const orderB = Number(b.sort_order ?? 0);
      if (orderA !== orderB) return orderA - orderB;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }
  if (key === 'newest') return sortEstimationsForDashboard(rows);
  const copy = [...rows];
  switch (key) {
    case 'oldest':
      return copy.sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
    case 'value_desc':
      return copy.sort((a, b) => Number(b.total_selling_price) - Number(a.total_selling_price));
    case 'value_asc':
      return copy.sort((a, b) => Number(a.total_selling_price) - Number(b.total_selling_price));
    case 'profit_desc':
      return copy.sort((a, b) => Number(b.total_profit) - Number(a.total_profit));
    case 'status':
      return copy.sort((a, b) => {
        const byStatus = statusSortIndex(a.status) - statusSortIndex(b.status);
        if (byStatus !== 0) return byStatus;
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      });
    default:
      return sortEstimationsForDashboard(copy);
  }
}

export default function EstimatorListPage() {
  const navigate = useNavigate();
  const { tenant, user, projects, isDemoMode, addProject } = useAppStore();
  const demoActive = isDemoMode || tenant?.id === 'demo';
  const showToast = useUiStore(s => s.showToast);
  const entitlement = useEntitlement();

  const [rows, setRows] = useState<Estimation[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [lifetimeCount, setLifetimeCount] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<'filter' | 'sort'>('filter');
  const [statusFilter, setStatusFilter] = useState<'' | EstimationStatus>('');
  const [pipelineTab, setPipelineTab] = useState<PipelineTabId>('all');
  const [dashboardFilter, setDashboardFilter] = useState<DashboardListFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [groupMode, setGroupMode] = useState<EstimationGroupMode>('none');
  const [listViewMode, setListViewMode] = useState<EstimationListViewMode>(readEstimationListViewMode);
  const [visibleCount, setVisibleCount] = useState(ESTIMATOR_LIST_PAGE_SIZE);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [statusPickerId, setStatusPickerId] = useState<string | null>(null);
  const [convertOpen, setConvertOpen] = useState(false);
  const [convertEstimation, setConvertEstimation] = useState<Estimation | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [postPurchaseProduct, setPostPurchaseProduct] = useState<'estimator' | 'pro' | null>(
    () => readPostPurchaseBanner(),
  );
  const [waShareOpen, setWaShareOpen] = useState(false);
  const [waDraft, setWaDraft] = useState<EstimationFormDraft | null>(null);
  const [waPdfSettings, setWaPdfSettings] = useState<PdfSettings | null>(null);
  const [waTemplate, setWaTemplate] = useState<WhatsAppTemplateConfig>(defaultWhatsAppTemplateConfig());
  const [waEstimationId, setWaEstimationId] = useState<string | undefined>();
  const [waProjectName, setWaProjectName] = useState<string | null>(null);
  const [waLoadingId, setWaLoadingId] = useState<string | null>(null);
  const [kwitansiOpen, setKwitansiOpen] = useState(false);
  const [kwitansiDraft, setKwitansiDraft] = useState<EstimationFormDraft | null>(null);
  const [kwitansiPdfSettings, setKwitansiPdfSettings] = useState<PdfSettings | null>(null);
  const [kwitansiLoadingId, setKwitansiLoadingId] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeTrigger, setUpgradeTrigger] = useState<UpgradeModalTrigger>('estimator_pro_feature');
  const [upgradeFeatureName, setUpgradeFeatureName] = useState('Generator Kwitansi Pro');
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false);
  const [archiveConfirmCount, setArchiveConfirmCount] = useState(0);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const archiveConfirmRunner = useRef<(() => Promise<void>) | null>(null);
  const [listSectionOpen, setListSectionOpen] = useState(true);

  const setListView = (mode: EstimationListViewMode) => {
    setListViewMode(mode);
    persistEstimationListViewMode(mode);
  };

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    if (!tenant?.id) return;
    if (demoActive) {
      // Mode demo melewati query estimasi ke Supabase (org_id='demo' -> UUID 22P02).
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await loadEstimations(tenant.id);
      setRows(data);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat estimasi', 'error');
    } finally {
      setLoading(false);
    }
  }, [tenant?.id, demoActive, showToast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onExternalUpdate = () => {
      void load();
    };
    window.addEventListener(ESTIMATION_UPDATED_EVENT, onExternalUpdate);
    return () => window.removeEventListener(ESTIMATION_UPDATED_EVENT, onExternalUpdate);
  }, [load]);

  useEffect(() => {
    if (!tenant?.id || demoActive) return;
    void countLifetimeEstimations(tenant.id)
      .then(setLifetimeCount)
      .catch(error => console.error('Kuota estimasi gagal dimuat:', error));
  }, [tenant?.id, demoActive, rows]);

  useEffect(() => {
    if (!tenant?.id || !user?.id || loading || onboardingChecked || demoActive) return;
    void shouldShowEstimatorOnboarding(user.id, tenant.id, tenant.name).then(should => {
      setOnboardingChecked(true);
      if (should) setOnboardingOpen(true);
    });
  }, [tenant?.id, tenant?.name, user?.id, loading, onboardingChecked, demoActive]);

  const statusCounts = useMemo(() => countEstimationsByStatus(rows), [rows]);
  const listStats = useMemo(() => getEstimationListStats(rows), [rows]);
  const dashboardStats = useMemo(() => getEstimatorDashboardStats(rows), [rows]);

  const searchedRows = useMemo(
    () => rows.filter(r => matchesSearch(r, debouncedSearch)),
    [rows, debouncedSearch],
  );

  const filteredRows = useMemo(() => {
    if (dashboardFilter !== 'all') {
      return searchedRows.filter(r => matchesDashboardFilter(r, dashboardFilter));
    }
    if (statusFilter) {
      return searchedRows.filter(r => normalizeEstimationStatus(r.status) === statusFilter);
    }
    if (pipelineTab === 'archive') {
      return searchedRows.filter(r => isEstimationArchived(r.status));
    }
    if (pipelineTab === 'all') {
      return searchedRows.filter(r => !isEstimationArchived(r.status));
    }
    return searchedRows.filter(r => getPipelineSummaryBucket(r.status) === pipelineTab);
  }, [searchedRows, dashboardFilter, statusFilter, pipelineTab]);

  const sortedRows = useMemo(() => sortRows(filteredRows, sortKey), [filteredRows, sortKey]);
  const groupedRows = useMemo(() => groupEstimationsForList(sortedRows, groupMode), [sortedRows, groupMode]);

  const newestId = sortedRows[0]?.id ?? null;

  const kanbanRows = useMemo(
    () => sortedRows.filter(r => {
      const s = normalizeEstimationStatus(r.status);
      return !isEstimationArchived(s);
    }),
    [sortedRows],
  );

  const pipelineCounts = useMemo(() => {
    const counts: Record<PipelineTabId, number> = {
      all: 0,
      wa: 0,
      survei: 0,
      closing: 0,
      archive: 0,
    };
    for (const row of rows) {
      if (isEstimationArchived(row.status)) {
        counts.archive += 1;
        continue;
      }
      counts.all += 1;
      const bucket = getPipelineSummaryBucket(row.status);
      if (bucket) counts[bucket] += 1;
    }
    return counts;
  }, [rows]);

  const statusFilterOptions = useMemo(
    () => STATUS_FILTERS.map(f => ({
      ...f,
      count: f.value ? statusCounts[f.value] : statusCounts.all,
    })),
    [statusCounts],
  );

  const listTitle = (() => {
    if (dashboardFilter !== 'all') return DASHBOARD_FILTER_LABEL[dashboardFilter];
    if (statusFilter) return STATUS_FILTERS.find(f => f.value === statusFilter)?.label ?? 'Filter';
    if (pipelineTab !== 'all') {
      if (pipelineTab === 'archive') return 'Arsip';
      return PIPELINE_GROUP_META[pipelineTab].title;
    }
    return DASHBOARD_FILTER_LABEL.all;
  })();

  const hasActiveFilter = dashboardFilter !== 'all' || Boolean(statusFilter) || pipelineTab !== 'all';

  useEffect(() => {
    setVisibleCount(ESTIMATOR_LIST_PAGE_SIZE);
    setExpandedId(null);
  }, [dashboardFilter, statusFilter, pipelineTab, debouncedSearch, sortKey, groupMode]);

  useEffect(() => {
    if (listViewMode === 'kanban' && selectionMode) {
      setSelectionMode(false);
      setSelectedIds(new Set());
    }
  }, [listViewMode, selectionMode]);

  const selectableRows = useMemo(
    () => sortedRows.filter(r => normalizeEstimationStatus(r.status) !== 'converted'),
    [sortedRows],
  );

  const selectedCount = useMemo(
    () => selectableRows.filter(r => selectedIds.has(r.id)).length,
    [selectableRows, selectedIds],
  );

  const toggleSelectionMode = () => {
    if (listViewMode === 'kanban') {
      showToast('Checklist hanya di tampilan list', 'info');
      return;
    }
    setSelectionMode(prev => {
      if (prev) setSelectedIds(new Set());
      return !prev;
    });
    setExpandedId(null);
  };

  const toggleRowSelected = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    const allIds = selectableRows.map(r => r.id);
    const allSelected = allIds.length > 0 && allIds.every(id => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(allIds));
  };

  const clearListFilter = () => {
    setDashboardFilter('all');
    setStatusFilter('');
    setPipelineTab('all');
  };

  const toggleDashboardFilter = (filter: Exclude<DashboardListFilter, 'all'>) => {
    setDashboardFilter(prev => (prev === filter ? 'all' : filter));
    setStatusFilter('');
    setPipelineTab('all');
  };

  const handlePipelineTabChange = (tab: PipelineTabId) => {
    setPipelineTab(tab);
    setStatusFilter('');
    setDashboardFilter('all');
  };

  const handleStatusFilterChange = (value: '' | EstimationStatus) => {
    setStatusFilter(value);
    if (value) setPipelineTab('all');
    setDashboardFilter('all');
  };

  const handleDelete = async (id: string, title: string) => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    if (!window.confirm(`Hapus estimasi "${title}"?\nEstimasi akan dipindahkan ke arsip selama 30 hari sebelum dihapus permanen.`)) return;
    try {
      await deleteEstimation(id, user?.id);
      showToast('Estimasi dipindahkan ke arsip (dihapus setelah 30 hari)', 'success');
      void load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal menghapus', 'error');
    }
  };

  const handleDuplicate = async (id: string) => {
    if (!tenant?.id || !user?.id) return;
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    try {
      const used = lifetimeCount ?? await countLifetimeEstimations(tenant.id);
      if (!canCreateEstimation(entitlement, used)) {
        setUpgradeTrigger('estimator_paywall');
        setUpgradeFeatureName(`Kuota gratis ${FREE_ESTIMATION_LIMIT} estimasi habis`);
        setUpgradeOpen(true);
        return;
      }
      const copy = await duplicateEstimation(id, tenant.id, user.id);
      showToast('Estimasi diduplikasi', 'success');
      navigate(`/app/estimator/${copy.id}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal menduplikasi', 'error');
    }
  };

  const handleConvert = async (id: string) => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    try {
      const est = await loadEstimation(id);
      if (!est) throw new Error('Estimasi tidak ditemukan');
      assertEstimationConvertible(est, projects);
      setConvertEstimation(est);
      setConvertOpen(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Tidak bisa dijadikan proyek', 'error');
    }
  };

  const handleShareWhatsApp = async (id: string) => {
    if (!tenant?.id) return;
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    setWaLoadingId(id);
    try {
      const est = await loadEstimation(id);
      if (!est) throw new Error('Estimasi tidak ditemukan');
      const [draft, settings, template] = await Promise.all([
        estimationToFormDraft(est),
        loadPdfSettings(tenant.id, tenant.name),
        loadWhatsAppTemplate(tenant.id),
      ]);
      const projectName = est.project_id
        ? projects.find(p => p.id === est.project_id)?.name || est.title
        : est.title;
      setWaDraft(draft);
      setWaPdfSettings(settings);
      setWaTemplate(template);
      setWaEstimationId(id);
      setWaProjectName(projectName);
      setWaShareOpen(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat data share', 'error');
    } finally {
      setWaLoadingId(null);
    }
  };

  const handleKwitansi = async (id: string) => {
    if (!tenant?.id) return;
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    if (!canGenerateKwitansi(entitlement)) {
      setUpgradeTrigger('estimator_pro_feature');
      setUpgradeFeatureName('Generator Kwitansi Pro');
      setUpgradeOpen(true);
      return;
    }
    setKwitansiLoadingId(id);
    try {
      const est = await loadEstimation(id);
      if (!est) throw new Error('Estimasi tidak ditemukan');
      const [draft, settings] = await Promise.all([
        estimationToFormDraft(est),
        loadPdfSettings(tenant.id, tenant.name),
      ]);
      setKwitansiDraft(draft);
      setKwitansiPdfSettings(settings);
      setKwitansiOpen(true);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat data kwitansi', 'error');
    } finally {
      setKwitansiLoadingId(null);
    }
  };

  const handleStatusChange = async (estId: string, next: EstimationWorkflowStatus | 'rejected') => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    const est = rows.find(r => r.id === estId);
    if (!est) return;
    const prevStatus = normalizeEstimationStatus(est.status);
    if (prevStatus === next || prevStatus === 'converted') return;

    setStatusUpdatingId(estId);
    setRows(prev =>
      prev.map(r => (r.id === estId ? { ...r, status: next, updated_at: new Date().toISOString() } : r)),
    );

    try {
      const updated = await updateEstimationStatus(estId, next);
      setRows(prev => prev.map(r => (r.id === estId ? updated : r)));
      analytics.estimationStatusChanged({ estimationId: estId, from: prevStatus, to: next });
      if (next === 'closing') {
        const daysFromCreated = est.created_at
          ? Math.max(0, Math.floor((Date.now() - new Date(est.created_at).getTime()) / 86_400_000))
          : 0;
        analytics.estimationAccepted({
          estimationId: estId,
          total: Number(est.total_selling_price || 0),
          profit: Number(est.total_profit || 0),
          daysFromCreated,
        });
      }
      showToast(`Status diubah ke ${ESTIMATION_STATUS_LABEL[next]}`, 'success');
    } catch (e) {
      setRows(prev => prev.map(r => (r.id === estId ? est : r)));
      showToast(e instanceof Error ? e.message : 'Gagal mengubah status', 'error');
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const openArchiveConfirm = (count: number, run: () => Promise<void>) => {
    archiveConfirmRunner.current = run;
    setArchiveConfirmCount(count);
    setArchiveConfirmOpen(true);
  };

  const closeArchiveConfirm = () => {
    if (bulkBusy || archiveBusy) return;
    setArchiveConfirmOpen(false);
    archiveConfirmRunner.current = null;
  };

  const confirmArchive = () => {
    const run = archiveConfirmRunner.current;
    if (!run) {
      closeArchiveConfirm();
      return;
    }
    setArchiveConfirmOpen(false);
    void run().finally(() => {
      archiveConfirmRunner.current = null;
    });
  };

  const handleArchive = (est: Estimation) => {
    if (isEstimationArchived(est.status)) return;
    openArchiveConfirm(1, async () => {
      await handleStatusChange(est.id, 'rejected');
    });
  };

  const handleBulkDelete = () => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    const targets = bulkSelectedEstimations();
    if (targets.length === 0) {
      showToast('Tidak ada estimasi yang dipilih', 'info');
      return;
    }
    if (!window.confirm(`Hapus ${targets.length} estimasi terpilih?\nEstimasi akan dipindahkan ke arsip selama 30 hari sebelum dihapus permanen.`)) return;
    setBulkBusy(true);
    (async () => {
      try {
        for (const est of targets) {
          await deleteEstimation(est.id, user?.id);
        }
        showToast(`${targets.length} estimasi dipindahkan ke arsip (30 hari)`, 'success');
        setSelectedIds(new Set());
        setSelectionMode(false);
        void load();
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Gagal menghapus estimasi', 'error');
        void load();
      } finally {
        setBulkBusy(false);
      }
    })();
  };

  const bulkSelectedEstimations = useCallback(() => {
    return rows.filter(r => selectedIds.has(r.id) && normalizeEstimationStatus(r.status) !== 'converted');
  }, [rows, selectedIds]);

  const handleBulkArchive = () => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    const targets = bulkSelectedEstimations().filter(r => !isEstimationArchived(r.status));
    if (targets.length === 0) {
      showToast('Tidak ada estimasi yang bisa diarsipkan', 'info');
      return;
    }
    openArchiveConfirm(targets.length, async () => {
      setBulkBusy(true);
      try {
        for (const est of targets) {
          await updateEstimationStatus(est.id, 'rejected');
        }
        showToast(`${targets.length} estimasi diarsipkan`, 'success');
        setSelectedIds(new Set());
        setSelectionMode(false);
        void load();
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Gagal mengarsipkan', 'error');
        void load();
      } finally {
        setBulkBusy(false);
      }
    });
  };

  const handleBulkStatusPick = async (next: EstimationWorkflowStatus | 'rejected') => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    const targets = bulkSelectedEstimations();
    if (targets.length === 0) return;
    setBulkBusy(true);
    setBulkStatusOpen(false);
    try {
      for (const est of targets) {
        const prev = normalizeEstimationStatus(est.status);
        if (prev === next || prev === 'converted') continue;
        await updateEstimationStatus(est.id, next);
      }
      showToast(`Status ${targets.length} estimasi diubah ke ${ESTIMATION_STATUS_LABEL[next]}`, 'success');
      setSelectedIds(new Set());
      setSelectionMode(false);
      void load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal mengubah status', 'error');
      void load();
    } finally {
      setBulkBusy(false);
    }
  };

  const handleArchiveStale = () => {
    if (demoActive) {
      showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
      return;
    }
    const stale = rows.filter(r => isEstimationStale(r));
    if (stale.length === 0) return;
    openArchiveConfirm(stale.length, async () => {
      setArchiveBusy(true);
      try {
        for (const est of stale) {
          await updateEstimationStatus(est.id, 'rejected');
        }
        showToast(`${stale.length} estimasi diarsipkan`, 'success');
        void load();
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Gagal mengarsipkan', 'error');
        void load();
      } finally {
        setArchiveBusy(false);
      }
    });
  };

  const handleConverted = async (summary: { projectId: string; projectName: string }) => {
    showToast('Proyek berhasil dibuat', 'success');
    setConvertOpen(false);
    setConvertEstimation(null);
    try {
      const project = await getProject(summary.projectId, tenant?.currency);
      if (project) addProject(project);
    } catch {
      /* non-blocking */
    }
    void load();
  };

  const renderCard = (est: Estimation, dragHandleProps?: unknown) => {
    const linkedProjId = est.converted_project_id || est.project_id || null;
    const linkedProj = linkedProjId ? projects.find(p => p.id === linkedProjId) : null;

    const isProjectActive = Boolean(linkedProj);

    return (
      <EstimationListCard
        key={est.id}
        estimation={est}
        newestId={newestId}
        dragHandleProps={dragHandleProps}
        expanded={!selectionMode && expandedId === est.id}
        onToggleExpand={() => setExpandedId(prev => (prev === est.id ? null : est.id))}
        onOpen={() => navigate(`/app/estimator/${est.id}`)}
        selectionMode={selectionMode}
        selected={selectedIds.has(est.id)}
        onToggleSelect={() => toggleRowSelected(est.id)}
        onDuplicate={() => handleDuplicate(est.id)}
        onDelete={() => handleDelete(est.id, est.title)}
        onConvert={() => handleConvert(est.id)}
        onShareWhatsApp={() => handleShareWhatsApp(est.id)}
        onChangeStatus={() => setStatusPickerId(est.id)}
        onArchive={() => { void handleArchive(est); }}
        onKwitansi={() => handleKwitansi(est.id)}
        onOpenProject={linkedProjId && isProjectActive ? () => navigate(`/app/projects/${linkedProjId}`) : undefined}
        linkedProjectName={linkedProj?.name ?? null}
        isLinkedProjectActive={isProjectActive}
        waLoading={waLoadingId === est.id}
        kwitansiLoading={kwitansiLoadingId === est.id}
        statusBusy={statusUpdatingId === est.id}
        archiveBusy={statusUpdatingId === est.id || archiveBusy}
        archiveDisabled={isEstimationArchived(est.status)}
        statusDisabled={false}
      />
    );
  };

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    const sourceIdx = result.source.index;
    const destIdx = result.destination.index;
    if (sourceIdx === destIdx) return;

    const reordered = Array.from(sortedRows);
    const [moved] = reordered.splice(sourceIdx, 1);
    reordered.splice(destIdx, 0, moved);

    if (sortKey !== 'manual') {
      setSortKey('manual');
    }

    const updatedRows = rows.map(r => {
      const foundIdx = reordered.findIndex(item => item.id === r.id);
      if (foundIdx !== -1) {
        return { ...r, sort_order: foundIdx };
      }
      return r;
    });
    setRows(updatedRows);

    const payload = reordered.map((item, idx) => ({
      id: item.id,
      sort_order: idx,
    }));
    if (!demoActive) {
      await updateEstimationOrder(payload);
    }
  };

  const quotaUsed = lifetimeCount ?? listStats.total;
  const visibleRows = sortedRows.slice(0, visibleCount);
  const statusPickerEst = rows.find(r => r.id === statusPickerId) ?? null;
  const statusPickerProjectId = statusPickerEst ? (statusPickerEst.converted_project_id || statusPickerEst.project_id) : null;
  const isStatusPickerProjectActive = statusPickerProjectId ? projects.some(p => p.id === statusPickerProjectId) : false;

  const goNew = () => {
    if (!canCreateEstimation(entitlement, quotaUsed)) {
      setUpgradeTrigger('estimator_paywall');
      setUpgradeFeatureName(`Kuota gratis ${FREE_ESTIMATION_LIMIT} estimasi habis`);
      setUpgradeOpen(true);
      return;
    }
    navigate('/app/estimator/new');
  };

  const freeRemaining =
    entitlement.isFree && entitlement.maxEstimations != null
      ? Math.max(0, entitlement.maxEstimations - quotaUsed)
      : null;

  return (
    <div className="max-w-7xl mx-auto pb-24 lg:pb-8 min-h-full bg-[#F4F7F5] overflow-x-hidden">
      {postPurchaseProduct && (
        <div className="px-4 pt-4 lg:px-0 lg:pt-4">
          <PostPurchaseBanner
            product={postPurchaseProduct}
            onDismiss={() => {
              dismissPostPurchaseBanner();
              setPostPurchaseProduct(null);
            }}
          />
        </div>
      )}

      {entitlement.isFree && freeRemaining != null && (
        <div className="mx-4 mt-4 lg:mx-0 lg:mt-4 mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-semibold">
            Paket gratis · {freeRemaining} dari {FREE_ESTIMATION_LIMIT} estimasi tersisa
          </p>
          <p className="text-xs text-amber-800 mt-0.5">
            Kuota dihitung seumur hidup. Menghapus estimasi tidak mengembalikan jatah. Upgrade ke Standard untuk unlimited.
          </p>
          <button
            type="button"
            onClick={() => {
              setUpgradeTrigger('estimator_paywall');
              setUpgradeFeatureName('Estimasi unlimited');
              setUpgradeOpen(true);
            }}
            className="mt-2 text-xs font-bold text-emerald-700 hover:underline"
          >
            Upgrade sekarang →
          </button>
        </div>
      )}

      {/* ─── MOBILE HEADER & DASHBOARD (TETAP UTUH) ─── */}
      <div className="md:hidden">
        <div className="mx-4 mt-3 mb-1 rounded-2xl bg-white border border-slate-200/90 p-3 shadow-2xs flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-black text-slate-900 truncate">
                Panduan Aplikasi Froyek Estimator Resmi
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                Kalkulator margin, rumus waste 8%, kop surat kustom, &amp; kirim WA
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/app/estimator/guide')}
            className="shrink-0 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl transition-all shadow-xs flex items-center gap-1.5"
          >
            <span>Buka Panduan</span>
            <ChevronRight className="w-3.5 h-3.5 text-emerald-400" />
          </button>
        </div>

        <ManagerCommandBar onOpen={(command) => navigate(buildEstimatorManagerPath(command))} />

        <div className="pt-2">
          <EstimatorListDashboard
            stats={dashboardStats}
            activeFilter={dashboardFilter}
            onToggleFilter={toggleDashboardFilter}
            onCreate={goNew}
            onOpenPricelist={() => navigate('/app/estimator/pricelist')}
          />
        </div>

        <EstimatorListToolbar
          title={listTitle}
          count={sortedRows.length}
          search={searchInput}
          searchOpen={searchOpen}
          onSearchOpen={() => setSearchOpen(true)}
          onSearchClose={() => {
            setSearchOpen(false);
            setSearchInput('');
          }}
          onSearchChange={setSearchInput}
          onOpenFilter={() => {
            setSheetMode('filter');
            setSheetOpen(true);
          }}
          onOpenSort={() => {
            setSheetMode('sort');
            setSheetOpen(true);
          }}
          activeFilterLabel={hasActiveFilter ? listTitle : null}
          onClearFilter={clearListFilter}
          staleArchiveCount={dashboardFilter === 'stale' ? dashboardStats.staleCount : 0}
          onArchiveStale={() => { void handleArchiveStale(); }}
          archiveStaleBusy={archiveBusy}
          selectionMode={selectionMode}
          onToggleSelectionMode={toggleSelectionMode}
          selectionModeDisabled={listViewMode === 'kanban'}
          listSectionOpen={listSectionOpen}
          onToggleListSection={
            listViewMode === 'kanban' || sortedRows.length === 0
              ? undefined
              : () => setListSectionOpen(v => !v)
          }
        />
      </div>

      {/* ─── DESKTOP EDITORIAL HERO (/app/rab style) ─── */}
      <div className="hidden md:block px-6 pt-5">
        <RabEditorialHero
          testId="estimator-rab-desktop-hero"
          icon={Receipt}
          eyebrow="FROYEK · RUANG KERJA"
          title="Estimator Penawaran"
          statusLabel={`${dashboardStats.totalOpen} estimasi aktif`}
          rightActions={
            <>
              <ManagerCommandBar compact onOpen={(command) => navigate(buildEstimatorManagerPath(command))} />
              <button
                type="button"
                onClick={() => navigate('/app/estimator/guide')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE8] bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] shadow-2xs transition-colors hover:bg-slate-50"
              >
                <BookOpen className="w-4 h-4 text-[#0A4D38]" />
                <span>Buka Panduan</span>
              </button>
            </>
          }
          assistantOverline="ASISTEN PENAWARAN & RAB"
          headline="Susun penawaran & kontrol margin."
          subtitle="Kelola lead klien, hitung RAB cepat dari pricelist master, dan kirim quotation PDF profesional via WhatsApp."
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Cari judul penawaran, klien, atau kode..."
          quickChips={[
            { label: `Aktif (${dashboardStats.activeCount})`, onClick: () => toggleDashboardFilter('active') },
            { label: `Leads (${dashboardStats.leadCount})`, onClick: () => toggleDashboardFilter('lead') },
            { label: 'Buka Pricelist', onClick: () => navigate('/app/estimator/pricelist') },
            { label: 'Estimasi baru', onClick: goNew },
          ]}
        />
      </div>

      {/* ─── SHARED PORTFOLIO BODY (Desktop 2-col / Mobile 1-col) ─── */}
      <div className="md:px-6 md:pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_310px] lg:gap-6 lg:items-start">
        <div className="min-w-0 space-y-3">
          {/* Desktop Editorial Portfolio Header + Segmented Filters */}
          <div className="hidden md:block space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B6B7A] flex items-center gap-2">
                  <span className="inline-block h-[1px] w-4 bg-[#5B6B7A]" />
                  PENAWARAN
                </p>
                <div className="mt-0.5 flex items-center gap-2.5">
                  <h2 className="text-xl font-black text-[#0F172A]">{listTitle}</h2>
                  <span className="rounded-full border border-[#E5EAE8] bg-white px-2.5 py-0.5 text-xs font-bold text-[#334155]">
                    {sortedRows.length}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/app/estimator/pricelist')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE8] bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-slate-50"
                >
                  <Tag className="w-3.5 h-3.5 text-[#0A4D38]" />
                  <span>Pricelist</span>
                </button>
                <button
                  type="button"
                  onClick={goNew}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0B5A42] hover:bg-[#0A3A2E] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Estimasi baru</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[#E5EAE8] bg-white p-1">
                {[
                  { id: 'all' as const, label: 'Semua', active: !hasActiveFilter, onClick: clearListFilter },
                  { id: 'active' as const, label: `Aktif (${dashboardStats.activeCount})`, active: dashboardFilter === 'active', onClick: () => toggleDashboardFilter('active') },
                  { id: 'lead' as const, label: `Leads (${dashboardStats.leadCount})`, active: dashboardFilter === 'lead', onClick: () => toggleDashboardFilter('lead') },
                  { id: 'stale' as const, label: `Stale (${dashboardStats.staleCount})`, active: dashboardFilter === 'stale', onClick: () => toggleDashboardFilter('stale') },
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                      item.active ? 'bg-[#0A4D38] text-white shadow-2xs' : 'text-[#5B6B7A] hover:text-[#0F172A] hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setSheetMode('filter'); setSheetOpen(true); }}
                  className="rounded-xl border border-[#E5EAE8] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-slate-50"
                >
                  Filter lanjut
                </button>
                <button
                  type="button"
                  onClick={() => setListView(listViewMode === 'kanban' ? 'standard' : 'kanban')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE8] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-slate-50"
                >
                  {listViewMode === 'kanban' ? <LayoutList className="w-3.5 h-3.5" /> : <Columns3 className="w-3.5 h-3.5" />}
                  <span>{listViewMode === 'kanban' ? 'Daftar' : 'Kanban'}</span>
                </button>
              </div>
            </div>
          </div>

      {!loading && sortedRows.length > 0 && listViewMode !== 'kanban' && !listSectionOpen && (
        <div className="pb-2">
          <EstimatorListExpandBar
            totalCount={sortedRows.length}
            visibleCount={0}
            collapsed
            pageSize={ESTIMATOR_LIST_PAGE_SIZE}
            onToggleCollapsed={() => setListSectionOpen(true)}
          />
        </div>
      )}

      {loading ? (
        <EstimationListSkeleton />
      ) : rows.length === 0 ? (
        <EstimatorListEmpty onCreate={goNew} />
      ) : sortedRows.length === 0 ? (
        <div className="mx-4 text-center py-12 px-4 text-sm text-slate-500 bg-white rounded-[14px] border border-dashed border-[#E5EAE8]">
          Tidak ada estimasi di filter ini.
        </div>
      ) : listViewMode === 'kanban' ? (
        <div className="px-4">
          <EstimationKanbanView
            rows={kanbanRows}
            onOpen={est => navigate(`/app/estimator/${est.id}`)}
            onStatusChange={handleStatusChange}
            statusUpdatingId={statusUpdatingId}
          />
        </div>
      ) : !listSectionOpen ? null : groupMode === 'none' ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="estimator-list" isDropDisabled={selectionMode}>
            {provided => (
              <div
                ref={provided.innerRef}
                {...provided.droppableProps}
                className="px-4 space-y-2"
              >
                {visibleRows.map((est, idx) => (
                  <Draggable
                    key={est.id}
                    draggableId={est.id}
                    index={idx}
                    isDragDisabled={selectionMode}
                  >
                    {dragProvided => (
                      <div
                        ref={dragProvided.innerRef}
                        {...dragProvided.draggableProps}
                      >
                        {renderCard(est, dragProvided.dragHandleProps)}
                      </div>
                    )}
                  </Draggable>
                ))}
                {provided.placeholder}
                <EstimatorListExpandBar
                  totalCount={sortedRows.length}
                  visibleCount={visibleRows.length}
                  pageSize={ESTIMATOR_LIST_PAGE_SIZE}
                  onShowAll={() => setVisibleCount(sortedRows.length)}
                  onShowLess={() => setVisibleCount(ESTIMATOR_LIST_PAGE_SIZE)}
                />
              </div>
            )}
          </Droppable>
        </DragDropContext>
      ) : (
        <div className="px-4 space-y-4">
          {groupedRows.map(group => (
            <div key={group.key}>
              {group.label && (
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2 px-1">
                  {group.label}
                  <span className="text-slate-400 font-semibold normal-case ml-1.5">({group.rows.length})</span>
                </h2>
              )}
              <div className="space-y-2">
                {group.rows.map(est => renderCard(est))}
              </div>
            </div>
          ))}
          <EstimatorListExpandBar
            totalCount={sortedRows.length}
            visibleCount={sortedRows.length}
            pageSize={ESTIMATOR_LIST_PAGE_SIZE}
            onShowLess={() => setListSectionOpen(false)}
          />
        </div>
      )}
        </div>

        {/* Desktop Right Sticky Ikhtisar & Akses Cepat */}
        <div className="hidden lg:block sticky top-5">
          {(() => {
            const totalPipeline = dashboardStats.activeValue + dashboardStats.leadValue;
            const denom = Math.max(totalPipeline, 1);
            return (
              <RabEditorialAside
                summaryTitle="Ikhtisar penawaran"
                summarySubtitle="Total nilai estimasi aktif & leads"
                totalLabel={formatDashboardValue(totalPipeline)}
                parts={[
                  {
                    label: `Aktif (${dashboardStats.activeCount} estimasi)`,
                    valueLabel: formatDashboardValue(dashboardStats.activeValue),
                    ratio: dashboardStats.activeValue / denom,
                    color: '#237f62',
                  },
                  {
                    label: `Leads (${dashboardStats.leadCount} prospek)`,
                    valueLabel: formatDashboardValue(dashboardStats.leadValue),
                    ratio: dashboardStats.leadValue / denom,
                    color: '#9ec5ab',
                  },
                  {
                    label: 'Baru (30 hari)',
                    valueLabel: `${dashboardStats.newInWindow} draf`,
                    ratio: dashboardStats.totalOpen > 0 ? (dashboardStats.newInWindow / dashboardStats.totalOpen) * 0.25 : 0,
                    color: '#e8b963',
                  },
                ]}
                summaryLinkLabel="Buka Pricelist & Margin"
                onSummaryLink={() => navigate('/app/estimator/pricelist')}
                shortcuts={[
                  {
                    label: 'Pricelist & Biaya Master',
                    hint: 'Atur biaya modal, margin & harga jual',
                    icon: Tag,
                    tone: 'green',
                    onClick: () => navigate('/app/estimator/pricelist'),
                  },
                  {
                    label: 'Panduan Estimator',
                    hint: 'Rumus waste, kop PDF & kirim WA',
                    icon: BookOpen,
                    tone: 'blue',
                    onClick: () => navigate('/app/estimator/guide'),
                  },
                  {
                    label: listViewMode === 'kanban' ? 'Tampilan Daftar' : 'Tampilan Kanban',
                    hint: 'Ubah layout pipeline penawaran',
                    icon: Columns3,
                    tone: 'purple',
                    onClick: () => setListView(listViewMode === 'kanban' ? 'standard' : 'kanban'),
                  },
                ]}
              />
            );
          })()}
        </div>
      </div>

      <EstimatorListOptionsSheet
        open={sheetOpen}
        mode={sheetMode}
        onClose={() => setSheetOpen(false)}
        listViewMode={listViewMode}
        onListViewChange={setListView}
        sortKey={sortKey}
        onSortChange={setSortKey}
        groupMode={groupMode}
        onGroupChange={setGroupMode}
        pipelineTab={pipelineTab}
        onPipelineTabChange={handlePipelineTabChange}
        pipelineCounts={pipelineCounts}
        statusFilter={statusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        statusFilters={statusFilterOptions}
        sortOptions={SORT_OPTIONS}
        groupOptions={GROUP_OPTIONS}
        onRefresh={() => void load()}
        onOpenPricelist={() => navigate('/app/estimator/pricelist')}
        onOpenSettings={() => navigate('/app?tab=settings&st=estimator')}
        onOpenPreviewMode={() => navigate('/app?tab=settings')}
        onOpenTelegramSettings={() => navigate('/app?tab=settings&st=koordinasi')}
        onOpenFullSettings={() => navigate('/app?tab=settings')}
      />

      {selectionMode && (
        <EstimatorListBulkActionBar
          selectedCount={selectedCount}
          selectableCount={selectableRows.length}
          busy={bulkBusy}
          onCancel={() => {
            setSelectionMode(false);
            setSelectedIds(new Set());
          }}
          onSelectAll={handleSelectAllVisible}
          onArchive={() => { void handleBulkArchive(); }}
          onChangeStatus={() => setBulkStatusOpen(true)}
        />
      )}

      <EstimatorArchiveConfirmDialog
        open={archiveConfirmOpen}
        count={archiveConfirmCount}
        busy={bulkBusy || archiveBusy}
        onCancel={closeArchiveConfirm}
        onConfirm={confirmArchive}
      />

      <EstimatorBulkStatusPickerSheet
        open={bulkStatusOpen}
        count={selectedCount}
        busy={bulkBusy}
        onClose={() => setBulkStatusOpen(false)}
        onPick={next => { void handleBulkStatusPick(next); }}
        onArchive={() => { void handleBulkArchive(); }}
        onDelete={() => { void handleBulkDelete(); }}
      />

      <EstimatorStatusPickerSheet
        open={Boolean(statusPickerId)}
        estimation={statusPickerEst}
        busy={Boolean(statusUpdatingId)}
        isProjectActive={isStatusPickerProjectActive}
        onUnlinkProject={async () => {
          if (!statusPickerEst) return;
          if (demoActive) {
            showToast('Aksi estimasi tidak tersedia di mode demo', 'info');
            return;
          }
          try {
            await unlinkEstimationProject(statusPickerEst.id);
            showToast('Kaitan proyek dilepas. Status diubah ke Disetujui', 'success');
            void load();
          } catch (e) {
            showToast(e instanceof Error ? e.message : 'Gagal melepas kaitan proyek', 'error');
          }
        }}
        onClose={() => setStatusPickerId(null)}
        onPick={next => {
          if (!statusPickerId) return;
          const id = statusPickerId;
          setStatusPickerId(null);
          void handleStatusChange(id, next);
        }}
        onArchive={() => {
          if (!statusPickerEst) return;
          void handleArchive(statusPickerEst);
        }}
        onDelete={() => {
          if (!statusPickerEst) return;
          void handleDelete(statusPickerEst.id, statusPickerEst.title);
        }}
      />

      {kwitansiOpen && kwitansiDraft && kwitansiPdfSettings && (
        <KwitansiModal
          open={kwitansiOpen}
          draft={kwitansiDraft}
          settings={kwitansiPdfSettings}
          onClose={() => {
            setKwitansiOpen(false);
            setKwitansiDraft(null);
            setKwitansiPdfSettings(null);
          }}
          onToast={(msg, type) => showToast(msg, type)}
        />
      )}

      <UpgradeModal
        open={upgradeOpen}
        trigger={upgradeTrigger}
        featureName={upgradeFeatureName}
        onClose={() => setUpgradeOpen(false)}
      />

      {waShareOpen && waDraft && waPdfSettings && (
        <ShareWhatsAppModal
          open={waShareOpen}
          onClose={() => {
            setWaShareOpen(false);
            setWaDraft(null);
            setWaPdfSettings(null);
          }}
          draft={waDraft}
          settings={waPdfSettings}
          projectName={waProjectName}
          estimationId={waEstimationId}
          templateConfig={waTemplate}
          onToast={(msg, type) => showToast(msg, type)}
        />
      )}

      {convertOpen && convertEstimation && (
        <ConvertEstimationWizard
          open={convertOpen}
          estimation={convertEstimation}
          onClose={() => {
            setConvertOpen(false);
            setConvertEstimation(null);
          }}
          onConverted={summary => { void handleConverted(summary); }}
        />
      )}

      {!demoActive && onboardingOpen && tenant?.id && user?.id && (
        <EstimatorOnboardingWizard
          open={onboardingOpen}
          orgId={tenant.id}
          orgName={tenant.name}
          userId={user.id}
          onClose={() => setOnboardingOpen(false)}
          onCompleted={() => {
            setOnboardingChecked(true);
            void load();
          }}
        />
      )}

      {waLoadingId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 pointer-events-none">
          <Loader2 className="w-8 h-8 animate-spin text-white drop-shadow" />
        </div>
      )}
    </div>
  );
}
