import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  FileText,
  FlaskConical,
  History,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  BACKUP_TABLE_CATALOG,
  getTableDisplayLabel,
  INTERO_ORG_ID,
  isPartialRestoreAllowed,
} from '@agent-core/backup/catalog';
import { sanitizeUntrustedAuditText } from '@agent-core/backup/redaction';
import {
  type SnapshotDiffSummary,
} from '@agent-core/backup/diffEngine';
import {
  type AuditEventRow,
  type TestRecordRow,
} from '@agent-core/backup/reportBuilder';
import {
  DEFAULT_BACKUP_SETTINGS,
  type BackupSettingsShape,
  type SnapshotMetadata,
} from '@agent-core/backup/snapshotEngine';
import {
  applyPartialRestore,
  createBackupSnapshot,
  fetchBackupAuditStatus,
  generateAuditReportDocument,
  openSnapshotInTimeMachine,
  previewPartialRestore,
  recordAuditCorrection,
  restoreSnapshotToNewCopy,
  runDemoTestScenarios,
  runSnapshotRetention,
  saveBackupSettings,
  undoPartialRestore,
  verifySnapshotIntegrity,
  type AuditReportRow,
  type BackupAuditStatusPayload,
} from '../../services/backupAuditService';
import { isPlatformAdmin } from '../../services/adminService';
import { useAppStore } from '../../store/appStore';
import { formatTimeMachineBannerLabel, useTimeMachineStore } from '../../store/timeMachineStore';
import { showToast } from '../../store/uiStore';

export interface BackupAuditOrgOption {
  id: string;
  name: string;
  slug?: string;
}

export interface BackupAuditSettingsPanelProps {
  orgId?: string;
  orgName?: string;
  organizations?: BackupAuditOrgOption[];
  canAccess?: boolean;
  onTimeMachineOpened?: () => void;
}

const TRIGGER_LABELS: Record<string, string> = {
  terjadwal: 'Terjadwal',
  manual: 'Manual',
  sebelum_perubahan_besar: 'Sebelum perubahan besar',
  sebelum_pemulihan: 'Snapshot pengaman',
};

const ACTOR_LABELS: Record<string, string> = {
  pengguna: 'Pengguna',
  ai: 'AI',
  sistem: 'Sistem',
};

const TEST_STATUS_STYLE: Record<string, { label: string; badge: string }> = {
  lulus: { label: 'Lulus', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  gagal: { label: 'Gagal', badge: 'bg-rose-50 text-rose-800 border-rose-200' },
  kebutuhan_konfirmasi: {
    label: 'Butuh konfirmasi',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return 'Belum tersedia';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function defaultDateInputDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export default function BackupAuditSettingsPanel({
  orgId: propOrgId,
  orgName: propOrgName,
  organizations,
  canAccess: propCanAccess,
  onTimeMachineOpened,
}: BackupAuditSettingsPanelProps) {
  const { tenant, user, isDemoMode } = useAppStore();
  const timeMachine = useTimeMachineStore();

  const defaultOrgId = propOrgId || tenant?.id || (isDemoMode ? 'demo' : '');
  const [selectedOrgId, setSelectedOrgId] = useState<string>(defaultOrgId);

  useEffect(() => {
    if (propOrgId) {
      setSelectedOrgId(propOrgId);
    } else if (!selectedOrgId && defaultOrgId) {
      setSelectedOrgId(defaultOrgId);
    }
  }, [propOrgId, defaultOrgId, selectedOrgId]);

  const activeOrgId = selectedOrgId || defaultOrgId || 'demo';
  const activeOrgName =
    organizations?.find((o) => o.id === activeOrgId)?.name ||
    propOrgName ||
    (activeOrgId === 'demo' ? 'Organisasi Demo' : tenant?.name || activeOrgId);

  const isInteroOrg = activeOrgId === INTERO_ORG_ID;
  const isOwner = user?.role === 'owner' || isDemoMode;
  const hasServerRoleAccess =
    propCanAccess ?? (isOwner || isPlatformAdmin(user?.role ?? '', user?.email));
  const readOnlyLocked = timeMachine.active;

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusData, setStatusData] = useState<BackupAuditStatusPayload | null>(null);
  const [draftSettings, setDraftSettings] = useState<BackupSettingsShape>({
    ...DEFAULT_BACKUP_SETTINGS,
    org_id: activeOrgId,
  });

  // Confirm manual snapshot dialog
  const [confirmSnapshotModal, setConfirmSnapshotModal] = useState(false);

  // Snapshot date filters
  const [snapStartDate, setSnapStartDate] = useState('');
  const [snapEndDate, setSnapEndDate] = useState('');

  // Time machine selector (date + hour)
  const [tmDate, setTmDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [tmHour, setTmHour] = useState<number>(() => new Date().getHours());
  const [tmStatusMsg, setTmStatusMsg] = useState<string | null>(null);
  const [tmNearestSnap, setTmNearestSnap] = useState<SnapshotMetadata | null>(null);

  // Recovery states
  const [selectedRestoreSnapshotId, setSelectedRestoreSnapshotId] = useState<string>('');
  const [partialTableName, setPartialTableName] = useState<string>('planner_projects');
  const [partialEntityId, setPartialEntityId] = useState<string>('');
  const [partialPreview, setPartialPreview] = useState<{
    snapshotCount: number;
    liveCount: number;
    diff: SnapshotDiffSummary;
  } | null>(null);
  const [confirmTableInput, setConfirmTableInput] = useState('');
  const [lastUndoAction, setLastUndoAction] = useState<{
    reversibleActionId: string;
    tableName: string;
    preRestoreSnapshotId: string;
  } | null>(null);

  // Audit search & correction states
  const [auditQuery, setAuditQuery] = useState('');
  const [auditActorFilter, setAuditActorFilter] = useState<'all' | 'pengguna' | 'ai' | 'sistem'>('all');
  const [auditStartDate, setAuditStartDate] = useState<string>(() => defaultDateInputDaysAgo(14));
  const [auditEndDate, setAuditEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [correctionTargetId, setCorrectionTargetId] = useState<string | null>(null);
  const [correctionNote, setCorrectionNote] = useState('');

  // Report preview modal
  const [previewReport, setPreviewReport] = useState<AuditReportRow | null>(null);

  const loadStatus = useCallback(async () => {
    if (!hasServerRoleAccess || !activeOrgId) return;
    setLoading(true);
    try {
      const data = await fetchBackupAuditStatus(activeOrgId);
      setStatusData(data);
      setDraftSettings(data.settings);
      const firstUsable = data.snapshots.find((s) => s.status === 'siap');
      if (firstUsable && !selectedRestoreSnapshotId) {
        setSelectedRestoreSnapshotId(firstUsable.id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat status cadangan', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, hasServerRoleAccess, selectedRestoreSnapshotId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const usableSnapshots = useMemo(
    () => (statusData?.snapshots ?? []).filter((s) => s.status === 'siap'),
    [statusData],
  );

  const filteredSnapshots = useMemo(() => {
    const list = statusData?.snapshots ?? [];
    return list.filter((s) => {
      const d = s.dibuat_at.slice(0, 10);
      if (snapStartDate && d < snapStartDate) return false;
      if (snapEndDate && d > snapEndDate) return false;
      return true;
    });
  }, [statusData, snapStartDate, snapEndDate]);

  const filteredAuditEvents = useMemo(() => {
    const events: AuditEventRow[] = statusData?.auditEvents ?? [];
    const q = auditQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (auditActorFilter !== 'all' && ev.aktor !== auditActorFilter) return false;
      const d = ev.waktu.slice(0, 10);
      if (auditStartDate && d < auditStartDate) return false;
      if (auditEndDate && d > auditEndDate) return false;
      if (q) {
        const hay = `${ev.entitas} ${ev.entitas_id ?? ''} ${ev.aksi} ${ev.catatan ?? ''} ${ev.aktor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [statusData, auditQuery, auditActorFilter, auditStartDate, auditEndDate]);

  if (!hasServerRoleAccess) {
    return (
      <div
        data-testid="backup-audit-access-denied"
        className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-2 shadow-sm"
      >
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="text-base font-bold text-[#0F172A]">Akses Dibatasi</h3>
        <p className="text-sm text-[#5B6B7A]">
          Halaman Cadangan &amp; Uji hanya dapat diakses oleh pemilik organisasi atau Super Admin.
        </p>
      </div>
    );
  }

  const handleSaveScheduleAndRetention = async () => {
    if (!draftSettings) return;
    if (draftSettings.retention_daily_days < 7) {
      showToast('Retensi harian minimal 7 hari.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await saveBackupSettings(activeOrgId, {
        scheduled_enabled: draftSettings.scheduled_enabled,
        schedule_frequency: draftSettings.schedule_frequency,
        schedule_hour: draftSettings.schedule_hour,
        schedule_timezone: 'Asia/Pontianak',
        retention_daily_days: draftSettings.retention_daily_days,
        retention_weekly_weeks: draftSettings.retention_weekly_weeks,
        retention_monthly_months: draftSettings.retention_monthly_months,
        excluded_tables: draftSettings.excluded_tables,
      });
      setDraftSettings(updated);
      showToast('Pengaturan cadangan disimpan & dicatat di jejak audit', 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTableScope = async (tableName: string, currentlyExcluded: boolean) => {
    if (!draftSettings) return;
    const prev = draftSettings.excluded_tables;
    const next = currentlyExcluded
      ? prev.filter((t) => t !== tableName)
      : Array.from(new Set([...prev, tableName]));
    setDraftSettings({ ...draftSettings, excluded_tables: next });
    setSaving(true);
    try {
      const updated = await saveBackupSettings(activeOrgId, { excluded_tables: next });
      setDraftSettings(updated);
      showToast('Cakupan backup diperbarui untuk snapshot berikutnya', 'success');
      await loadStatus();
    } catch (err) {
      setDraftSettings({ ...draftSettings, excluded_tables: prev });
      showToast(err instanceof Error ? err.message : 'Gagal mengubah cakupan tabel', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSnapshotConfirmed = async () => {
    setConfirmSnapshotModal(false);
    setSaving(true);
    try {
      const res = await createBackupSnapshot(activeOrgId, { pemicu: 'manual' });
      showToast(`Snapshot berhasil dibuat (${formatBytes(res.snapshot.ukuran_bytes)})`, 'success');
      await loadStatus();
      setSelectedRestoreSnapshotId(res.snapshot.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat snapshot', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifySnapshot = async (snapshotId: string) => {
    setSaving(true);
    try {
      const res = await verifySnapshotIntegrity(activeOrgId, snapshotId);
      if (res.ok) {
        showToast('Checksum SHA-256 & jumlah baris terverifikasi utuh', 'success');
      } else {
        showToast(res.reason || 'Snapshot rusak dan ditandai tidak layak pakai', 'error');
      }
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memverifikasi snapshot', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunRetention = async () => {
    setSaving(true);
    try {
      const res = await runSnapshotRetention(activeOrgId);
      showToast(
        res.expiredCount > 0
          ? `${res.expiredCount} snapshot kedaluwarsa dibersihkan & dicatat di jejak`
          : 'Belum ada snapshot yang melewati batas retensi',
        'info',
      );
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan retensi', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenTimeMachine = async (overrideSnapshotId?: string) => {
    setSaving(true);
    setTmStatusMsg(null);
    setTmNearestSnap(null);
    try {
      const hh = String(tmHour).padStart(2, '0');
      const targetIso = new Date(`${tmDate}T${hh}:00:00+08:00`).toISOString();
      const res = await openSnapshotInTimeMachine({
        orgId: activeOrgId,
        snapshotId: overrideSnapshotId,
        targetTimeIso: overrideSnapshotId ? undefined : targetIso,
      });
      if (!res.opened) {
        setTmStatusMsg(res.message);
        setTmNearestSnap(res.nearestAlternative);
        showToast(res.message, 'info');
      } else {
        setTmStatusMsg(res.message);
        showToast(res.message, 'success');
        onTimeMachineOpened?.();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuka mesin waktu', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreToNewCopy = async () => {
    if (!selectedRestoreSnapshotId) {
      showToast('Pilih snapshot yang siap dipakai terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const copy = await restoreSnapshotToNewCopy(activeOrgId, selectedRestoreSnapshotId);
      showToast(`Salinan baru "${copy.copy_name}" siap dibandingkan tanpa menyentuh produksi`, 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat salinan pemulihan', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewPartial = async () => {
    if (!selectedRestoreSnapshotId) {
      showToast('Pilih snapshot sumber lebih dulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await previewPartialRestore({
        orgId: activeOrgId,
        snapshotId: selectedRestoreSnapshotId,
        tableName: partialTableName,
        entityId: partialEntityId.trim() || undefined,
      });
      setPartialPreview(res);
      setConfirmTableInput('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat pratinjau pemulihan sebagian', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyPartialRestore = async () => {
    if (!selectedRestoreSnapshotId || !partialPreview) return;
    setSaving(true);
    try {
      const res = await applyPartialRestore({
        orgId: activeOrgId,
        snapshotId: selectedRestoreSnapshotId,
        tableName: partialTableName,
        confirmTableName: confirmTableInput,
        entityId: partialEntityId.trim() || undefined,
        ownerWrittenApproval: isInteroOrg ? undefined : 'DEMO_APPROVED',
      });
      setPartialPreview(null);
      setConfirmTableInput('');
      if (res.reversibleActionId) {
        setLastUndoAction({
          reversibleActionId: res.reversibleActionId,
          tableName: partialTableName,
          preRestoreSnapshotId: res.preRestoreSnapshotId,
        });
      }
      showToast(
        `Pemulihan sebagian selesai (${res.restoredCount} data). Snapshot pengaman otomatis dibuat.`,
        'success',
      );
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan pemulihan sebagian', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUndoPartial = async () => {
    if (!lastUndoAction) return;
    setSaving(true);
    try {
      await undoPartialRestore(activeOrgId, lastUndoAction.reversibleActionId);
      setLastUndoAction(null);
      showToast('Pemulihan sebagian berhasil dibatalkan (Undo)', 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membatalkan pemulihan', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateReport = async () => {
    setSaving(true);
    try {
      const startIso = new Date(`${auditStartDate}T00:00:00Z`).toISOString();
      const endIso = new Date(`${auditEndDate}T23:59:59Z`).toISOString();
      const rep = await generateAuditReportDocument({
        orgId: activeOrgId,
        orgName: activeOrgName,
        fase: 'Fase I',
        rangeStart: startIso,
        rangeEnd: endIso,
      });
      setPreviewReport(rep);
      showToast(`Dokumen laporan ${rep.versi} berhasil dibuat`, 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat dokumen laporan', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadReport = (rep: AuditReportRow) => {
    const blob = new Blob([rep.dokumen_markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-audit-${rep.versi.replace(/[^a-zA-Z0-9._-]/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitCorrection = async () => {
    if (!correctionTargetId || !correctionNote.trim()) return;
    setSaving(true);
    try {
      await recordAuditCorrection(activeOrgId, correctionTargetId, correctionNote.trim());
      setCorrectionTargetId(null);
      setCorrectionNote('');
      showToast('Catatan koreksi baru ditambahkan tanpa menghapus riwayat lama', 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencatat koreksi', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunTests = async () => {
    if (isInteroOrg) return;
    setSaving(true);
    try {
      const res = await runDemoTestScenarios(activeOrgId);
      setPreviewReport(res.report);
      showToast(`${res.records.length} skenario uji selesai dijalankan pada organisasi uji`, 'success');
      await loadStatus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan skenario uji', 'error');
    } finally {
      setSaving(false);
    }
  };

  const partialRestorableTables = BACKUP_TABLE_CATALOG.filter((t) => isPartialRestoreAllowed(t.tableName));

  return (
    <div className="space-y-5 text-[#0F172A]" data-testid="backup-audit-settings-panel">
      {/* Header & Org Selector */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#059669] mb-1">
            <ShieldCheck className="w-4 h-4" /> Pengaturan Cadangan, Mesin Waktu &amp; Uji
          </div>
          <h2 className="text-lg sm:text-xl font-black text-[#0F172A]">
            Cadangan &amp; Uji — {activeOrgName}
          </h2>
          <p className="text-xs sm:text-sm text-[#5B6B7A]">
            Data dilindungi dengan snapshot berkala, mode lihat per tanggal dan jam, serta catatan audit permanen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {organizations && organizations.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-semibold text-[#5B6B7A]">
              <span>Organisasi:</span>
              <select
                aria-label="Pilih organisasi"
                value={activeOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} {org.id === INTERO_ORG_ID ? '(Data Nyata — Baca Saja)' : ''}
                  </option>
                ))}
                {!organizations.some((o) => o.id === 'demo') && (
                  <option value="demo">Organisasi Demo (Aman untuk Uji)</option>
                )}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B6B7A] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
        </div>
      </section>

      {isInteroOrg && (
        <div
          data-testid="intero-readonly-notice"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5"
        >
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Mode Perlindungan Intero Aktif:</strong> Organisasi produksi hanya dapat dibaca, dibackup, dan dipulihkan ke salinan terpisah. Uji otomatis serta penimpaan langsung dinonaktifkan.
          </div>
        </div>
      )}

      {/* 1. Status sumber pemulihan (hanya baca) */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-3" data-testid="section-recovery-source">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#059669]" /> 1. Status Sumber Pemulihan
          </h3>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-[#5B6B7A]">
            Hanya baca
          </span>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-3.5">
            <div className="text-xs text-[#5B6B7A]">Sumber Aktif</div>
            <div className="font-bold text-[#0F172A] mt-0.5">
              {statusData?.recoverySource === 'pitr' ? 'PITR (Point-in-Time Recovery)' : 'Snapshot logis'}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-3.5">
            <div className="text-xs text-[#5B6B7A]">Jendela Waktu Tersedia</div>
            <div className="font-semibold text-[#0F172A] mt-0.5 text-xs">
              {statusData?.windowStart
                ? `${formatDateTimeId(statusData.windowStart)} — ${formatDateTimeId(statusData.windowEnd)}`
                : 'Belum ada snapshot tersimpan'}
            </div>
          </div>
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-3.5">
            <div className="text-xs text-[#5B6B7A]">Tanggal Backup Terakhir</div>
            <div className="font-semibold text-[#0F172A] mt-0.5 text-xs">
              {formatDateTimeId(statusData?.lastBackupAt)}
            </div>
          </div>
        </div>

        {!(statusData?.pitrAvailable ?? false) && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs sm:text-sm text-sky-900">
            Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal.
          </div>
        )}
      </section>

      {/* 2. Backup terjadwal */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-4" data-testid="section-scheduled-backup">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#059669]" /> 2. Backup Terjadwal &amp; Retensi
            </h3>
            <p className="text-xs text-[#5B6B7A]">
              Jadwal bawaan mati sampai pemilik menyalakannya. Jam mengikuti zona waktu Asia/Pontianak.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmSnapshotModal(true)}
            disabled={saving || readOnlyLocked}
            className="min-h-10 px-4 py-2 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Archive className="w-4 h-4" /> Buat snapshot sekarang
          </button>
        </div>

        {draftSettings && (
          <div className="space-y-4">
            <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] cursor-pointer">
              <div>
                <div className="text-sm font-bold text-[#0F172A]">Aktifkan backup terjadwal</div>
                <div className="text-xs text-[#5B6B7A]">
                  Menyimpan cadangan otomatis sesuai frekuensi pilihan pemilik.
                </div>
              </div>
              <input
                type="checkbox"
                checked={draftSettings.scheduled_enabled}
                onChange={(e) =>
                  setDraftSettings({ ...draftSettings, scheduled_enabled: e.target.checked })
                }
                className="w-5 h-5 accent-[#059669]"
              />
            </label>

            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Frekuensi jadwal
                <select
                  value={draftSettings.schedule_frequency}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      schedule_frequency: e.target.value === 'weekly' ? 'weekly' : 'daily',
                    })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                >
                  <option value="daily">Harian (bawaan)</option>
                  <option value="weekly">Mingguan</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Jam (Asia/Pontianak)
                <select
                  value={draftSettings.schedule_hour}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, schedule_hour: Number(e.target.value) })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00 WIB
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Retensi harian (min 7 hari)
                <input
                  type="number"
                  min={7}
                  max={90}
                  value={draftSettings.retention_daily_days}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      retention_daily_days: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                />
              </label>

              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Retensi mingguan (min 2 minggu)
                <input
                  type="number"
                  min={2}
                  max={52}
                  value={draftSettings.retention_weekly_weeks}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      retention_weekly_weeks: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                />
              </label>

              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Retensi bulanan (min 3 bulan)
                <input
                  type="number"
                  min={3}
                  max={36}
                  value={draftSettings.retention_monthly_months}
                  onChange={(e) =>
                    setDraftSettings({
                      ...draftSettings,
                      retention_monthly_months: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSaveScheduleAndRetention}
                disabled={saving || readOnlyLocked}
                className="h-10 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
              >
                Simpan Jadwal &amp; Retensi
              </button>
              <button
                type="button"
                onClick={handleRunRetention}
                disabled={saving || readOnlyLocked}
                className="h-10 px-4 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B6B7A] disabled:opacity-50"
              >
                Bersihkan Snapshot Kedaluwarsa Sekarang
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Modal Konfirmasi Buat Snapshot */}
      {confirmSnapshotModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E5EAE8] p-5 max-w-md w-full space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-[#0F172A]">Konfirmasi Buat Snapshot Sekarang</h4>
            <p className="text-sm text-[#5B6B7A]">
              Sistem akan menyalin data bisnis organisasi <strong>{activeOrgName}</strong> sesuai cakupan aktif, menghitung checksum SHA-256, dan menyimpannya di ruang terenkripsi privat. Kolom rahasia otomatis diredaksi.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSnapshotModal(false)}
                className="h-10 px-4 rounded-xl border border-[#E5EAE8] text-xs font-semibold text-[#5B6B7A]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleCreateSnapshotConfirmed}
                className="h-10 px-4 rounded-xl bg-[#059669] text-white text-xs font-bold"
              >
                Ya, Buat Snapshot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Cakupan backup */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-3" data-testid="section-backup-scope">
        <div>
          <h3 className="text-base font-bold text-[#0F172A]">3. Cakupan Backup</h3>
          <p className="text-xs text-[#5B6B7A]">
            Perubahan cakupan hanya berlaku untuk snapshot berikutnya dan dicatat di jejak audit. Bagian yang menyimpan kredensial, kunci API, atau informasi sensitif dikunci tetap dikecualikan.
          </p>
        </div>

        <div className="border border-[#E5EAE8] rounded-xl overflow-hidden">
          <table className="w-full text-xs sm:text-sm text-left">
            <thead className="bg-[#F4F7F5] text-[#5B6B7A] text-xs uppercase">
              <tr>
                <th className="p-3">Bagian Data</th>
                <th className="p-3 text-right">Perkiraan Baris</th>
                <th className="p-3 text-center">Sensitif</th>
                <th className="p-3 text-right">Sertakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE8]">
              {BACKUP_TABLE_CATALOG.map((spec) => {
                const isExcluded =
                  spec.lockedExcluded ||
                  Boolean(draftSettings?.excluded_tables.includes(spec.tableName));
                const estRows = statusData?.tableStats[spec.tableName] ?? spec.estimatedRowsDefault;
                const hasSensitiveCols = spec.sensitiveColumns.length > 0 || spec.lockedExcluded;
                return (
                  <tr key={spec.tableName} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <div className="font-semibold text-[#0F172A]">{spec.displayLabel}</div>
                      {spec.lockedExcluded && (
                        <div className="text-[11px] text-amber-700">
                          {spec.lockReason || 'Terkunci: data kredensial / sensitif'}
                        </div>
                      )}
                      <details className="text-[11px] text-[#5B6B7A] mt-0.5">
                        <summary className="cursor-pointer select-none">Detail teknis</summary>
                        <span className="font-mono">{spec.tableName}</span>
                      </details>
                    </td>
                    <td className="p-3 text-right tabular-nums">{estRows}</td>
                    <td className="p-3 text-center">
                      {hasSensitiveCols ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
                          title={
                            spec.lockedExcluded
                              ? 'Dikecualikan & terkunci'
                              : `Kolom diredaksi: ${spec.sensitiveColumns.join(', ')}`
                          }
                        >
                          <Lock className="w-3 h-3" />
                          {spec.lockedExcluded ? 'Terkunci' : 'Redaksi'}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          aria-label={`Sertakan ${spec.displayLabel}`}
                          disabled={spec.lockedExcluded || saving || readOnlyLocked}
                          checked={!isExcluded}
                          onChange={() => handleToggleTableScope(spec.tableName, isExcluded)}
                          className="w-4 h-4 accent-[#059669] disabled:opacity-50"
                        />
                        <span className="text-xs text-[#5B6B7A]">
                          {spec.lockedExcluded
                            ? 'Dikecualikan'
                            : isExcluded
                              ? 'Kecualikan'
                              : 'Sertakan'}
                        </span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Daftar snapshot */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-3" data-testid="section-snapshot-list">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#0F172A]">4. Daftar Snapshot</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-[#5B6B7A]">
              <span>Dari:</span>
              <input
                type="date"
                value={snapStartDate}
                onChange={(e) => setSnapStartDate(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E5EAE8] bg-white text-[#0F172A]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[#5B6B7A]">
              <span>Sampai:</span>
              <input
                type="date"
                value={snapEndDate}
                onChange={(e) => setSnapEndDate(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-[#E5EAE8] bg-white text-[#0F172A]"
              />
            </label>
          </div>
        </div>

        {filteredSnapshots.length === 0 ? (
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-4 text-xs sm:text-sm text-[#5B6B7A]">
            Belum ada snapshot pada rentang tanggal ini. Klik &quot;Buat snapshot sekarang&quot; di atas untuk memulai.
          </div>
        ) : (
          <div className="border border-[#E5EAE8] rounded-xl overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="bg-[#F4F7F5] text-[#5B6B7A] text-xs uppercase">
                <tr>
                  <th className="p-3">Waktu</th>
                  <th className="p-3">Pemicu</th>
                  <th className="p-3 text-right">Ukuran</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Verifikasi</th>
                  <th className="p-3 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAE8]">
                {filteredSnapshots.map((snap) => {
                  const isCorrupt = snap.status === 'rusak';
                  const isExpired = snap.status === 'kedaluwarsa';
                  return (
                    <tr
                      key={snap.id}
                      className={isCorrupt ? 'bg-rose-50 text-rose-900' : 'hover:bg-slate-50/70'}
                    >
                      <td className="p-3">
                        <div className="font-semibold">{formatDateTimeId(snap.dibuat_at)}</div>
                        <details className="text-[11px] text-[#5B6B7A]">
                          <summary className="cursor-pointer">Detail teknis</summary>
                          <div className="font-mono break-all">ID: {snap.id}</div>
                          <div className="font-mono break-all">Checksum: {snap.checksum}</div>
                        </details>
                      </td>
                      <td className="p-3">{TRIGGER_LABELS[snap.pemicu] ?? 'Cadangan'}</td>
                      <td className="p-3 text-right tabular-nums">{formatBytes(snap.ukuran_bytes)}</td>
                      <td className="p-3">
                        {isCorrupt ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-900 text-xs font-bold">
                            <XCircle className="w-3.5 h-3.5" /> Tidak bisa dipakai untuk pemulihan
                          </span>
                        ) : isExpired ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                            Kedaluwarsa
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Siap
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        {snap.checksum && snap.verified_at && !isCorrupt ? (
                          <span className="text-emerald-700 font-semibold text-xs">
                            Checksum terverifikasi ({snap.total_baris} baris)
                          </span>
                        ) : isCorrupt ? (
                          <span className="text-rose-800 font-semibold text-xs">
                            {snap.verification_error || 'Checksum / jumlah baris tidak cocok'}
                          </span>
                        ) : (
                          <span className="text-[#5B6B7A] text-xs">Belum diverifikasi ulang</span>
                        )}
                      </td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        {isCorrupt ? (
                          <button
                            type="button"
                            onClick={() => setConfirmSnapshotModal(true)}
                            disabled={saving}
                            className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold"
                          >
                            Buat ulang
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleVerifySnapshot(snap.id)}
                              disabled={saving || isExpired}
                              className="px-2.5 py-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B6B7A] disabled:opacity-50"
                            >
                              Verifikasi ulang
                            </button>
                            {snap.status === 'siap' && (
                              <button
                                type="button"
                                onClick={() => handleOpenTimeMachine(snap.id)}
                                disabled={saving}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 text-xs font-semibold"
                              >
                                Lihat di Mesin Waktu
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Mesin waktu (mode lihat) */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-3" data-testid="section-time-machine">
        <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
          <History className="w-4 h-4 text-[#059669]" /> 5. Mesin Waktu (Mode Lihat)
        </h3>
        <p className="text-xs text-[#5B6B7A]">
          Pilih tanggal dan jam untuk membuka snapshot terdekat sebelum waktu tersebut. Semua tombol ubah data dinonaktifkan saat mode lihat aktif.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-xs font-semibold text-[#5B6B7A]">
            Tanggal
            <input
              type="date"
              value={tmDate}
              onChange={(e) => setTmDate(e.target.value)}
              className="mt-1 block h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
            />
          </label>
          <label className="block text-xs font-semibold text-[#5B6B7A]">
            Jam (WIB / Asia/Pontianak)
            <select
              value={tmHour}
              onChange={(e) => setTmHour(Number(e.target.value))}
              className="mt-1 block h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, '0')}:00
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => handleOpenTimeMachine()}
            disabled={saving}
            className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold"
          >
            Buka data pada waktu ini
          </button>
          {timeMachine.active && (
            <button
              type="button"
              onClick={() => timeMachine.exitTimeMachine()}
              className="h-10 px-4 rounded-xl bg-amber-700 text-white text-xs font-bold"
            >
              Keluar dari Mode Lihat
            </button>
          )}
        </div>

        {timeMachine.active && (
          <div
            data-testid="time-machine-inline-banner"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 font-medium"
          >
            Anda melihat data per <strong>{timeMachine.displayTimestampLabel}</strong>. Mode lihat saja. Tidak ada yang berubah.
          </div>
        )}

        {tmStatusMsg && !timeMachine.active && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span>{tmStatusMsg}</span>
            {tmNearestSnap && (
              <button
                type="button"
                onClick={() => handleOpenTimeMachine(tmNearestSnap.id)}
                className="px-3 py-1.5 rounded-lg bg-[#059669] text-white font-semibold text-xs"
              >
                Buka snapshot terdekat ({formatTimeMachineBannerLabel(tmNearestSnap.dibuat_at)})
              </button>
            )}
          </div>
        )}
      </section>

      {/* 6. Pemulihan */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-4" data-testid="section-recovery">
        <div>
          <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
            <Copy className="w-4 h-4 text-[#059669]" /> 6. Pemulihan Aman
          </h3>
          <p className="text-xs text-[#5B6B7A]">
            Pilihan bawaan selalu memulihkan ke salinan terpisah agar data produksi tetap aman.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          {/* Pilihan default: Pulihkan ke salinan baru */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="font-bold text-sm text-emerald-950">
              Pulihkan ke salinan baru (Utama)
            </div>
            <p className="text-xs text-emerald-900/80">
              Membuat organisasi atau ruang salinan baru dari snapshot siap pakai tanpa menimpa data produksi yang sedang berjalan.
            </p>
            <label className="block text-xs font-semibold text-[#5B6B7A]">
              Pilih snapshot terverifikasi
              <select
                value={selectedRestoreSnapshotId}
                onChange={(e) => setSelectedRestoreSnapshotId(e.target.value)}
                className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
              >
                <option value="">-- Pilih snapshot --</option>
                {usableSnapshots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatDateTimeId(s.dibuat_at)} · {TRIGGER_LABELS[s.pemicu] ?? s.pemicu} ({s.total_baris} baris)
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={handleRestoreToNewCopy}
              disabled={saving || readOnlyLocked || !selectedRestoreSnapshotId}
              className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold disabled:opacity-50"
            >
              Pulihkan ke salinan baru
            </button>

            {(statusData?.restoreCopies ?? []).length > 0 && (
              <div className="pt-2 border-t border-emerald-200 space-y-1.5">
                <div className="text-xs font-bold text-emerald-900">Salinan yang tersedia:</div>
                {(statusData?.restoreCopies ?? []).slice(0, 4).map((c) => (
                  <div key={c.id} className="text-xs bg-white border border-emerald-100 rounded-lg px-3 py-2 flex justify-between gap-2">
                    <span className="font-semibold text-[#0F172A] truncate">{c.copy_name}</span>
                    <span className="text-[#5B6B7A] shrink-0">{formatDateTimeId(c.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pemulihan sebagian (2-langkah konfirmasi) */}
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-4 space-y-3">
            <div className="font-bold text-sm text-[#0F172A]">
              Pemulihan sebagian (opsional, perlu konfirmasi 2 langkah)
            </div>
            <p className="text-xs text-[#5B6B7A]">
              Memulihkan satu bagian atau satu entitas dengan pratinjau perubahan dan snapshot pengaman otomatis sebelum menulis.
            </p>

            <div className="grid sm:grid-cols-2 gap-2">
              <label className="block text-xs font-semibold text-[#5B6B7A]">
                Bagian data
                <select
                  value={partialTableName}
                  onChange={(e) => {
                    setPartialTableName(e.target.value);
                    setPartialPreview(null);
                  }}
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                >
                  {partialRestorableTables.map((t) => (
                    <option key={t.tableName} value={t.tableName}>
                      {t.displayLabel}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-[#5B6B7A]">
                ID Entitas (opsional)
                <input
                  type="text"
                  value={partialEntityId}
                  onChange={(e) => setPartialEntityId(e.target.value)}
                  placeholder="Kosongkan untuk semua baris"
                  className="mt-1 w-full h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={handlePreviewPartial}
              disabled={saving || readOnlyLocked || !selectedRestoreSnapshotId || isInteroOrg}
              className="h-10 px-4 rounded-xl bg-white border border-[#E5EAE8] hover:bg-slate-50 text-xs font-bold text-[#0F172A] disabled:opacity-50"
            >
              Langkah 1: Pratinjau Perubahan
            </button>

            {partialPreview && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2.5 text-xs">
                <div className="font-bold text-amber-950">
                  Pratinjau: {partialPreview.snapshotCount} baris di snapshot vs {partialPreview.liveCount} baris saat ini
                </div>
                <p className="text-amber-900">{partialPreview.diff.plainSummaryId}</p>
                <div className="text-amber-900">
                  Langkah 2: Ketik ulang nama bagian untuk menyetujui (snapshot pengaman dibuat otomatis):
                  <details className="mt-1 text-[11px]">
                    <summary className="cursor-pointer font-semibold">Lihat kode konfirmasi tepat</summary>
                    <code className="bg-white px-1.5 py-0.5 rounded font-mono mt-1 inline-block">{partialTableName}</code>
                  </details>
                </div>
                <input
                  type="text"
                  value={confirmTableInput}
                  onChange={(e) => setConfirmTableInput(e.target.value)}
                  placeholder="Ketik ulang nama bagian konfirmasi"
                  className="w-full h-9 px-3 rounded-lg border border-amber-300 bg-white font-mono text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  onClick={handleApplyPartialRestore}
                  disabled={saving || readOnlyLocked || confirmTableInput.trim() !== partialTableName}
                  className="h-9 px-3.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold disabled:opacity-50"
                >
                  Konfirmasi Pulihkan Sebagian
                </button>
              </div>
            )}

            {lastUndoAction && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-sky-900 font-semibold">
                  Pemulihan sebagian baru saja diterapkan. Bisa dibatalkan kapan saja.
                </span>
                <button
                  type="button"
                  onClick={handleUndoPartial}
                  disabled={saving || readOnlyLocked}
                  className="px-3 py-1.5 rounded-lg bg-sky-700 text-white font-bold inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Batalkan (Undo)
                </button>
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-[#5B6B7A] pt-1">Penimpaan produksi tidak tersedia dari sini.</p>
      </section>

      {/* 7. Pencatatan (jejak audit) */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-4" data-testid="section-audit-log">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#059669]" /> 7. Pencatatan (Jejak Audit Permanen)
            </h3>
            <p className="text-xs text-[#5B6B7A]">
              Catatan hanya bisa ditambah (tidak pernah diubah atau dihapus). Kunci dan kredensial otomatis disembunyikan.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateReport}
            disabled={saving || readOnlyLocked}
            className="h-10 px-4 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-4 h-4" /> Buat dokumen laporan
          </button>
        </div>

        <label className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60">
          <div>
            <div className="text-sm font-bold text-emerald-950">
              Catat semua perubahan data dan aksi AI
            </div>
            <div className="text-xs text-emerald-900/80">
              Aktif permanen dan tidak dapat dimatikan untuk menjamin keterlacakan audit.
            </div>
          </div>
          <input
            type="checkbox"
            checked={true}
            disabled={true}
            readOnly
            className="w-5 h-5 accent-[#059669] cursor-not-allowed"
          />
        </label>

        {/* Filter pencarian jejak */}
        <div className="grid sm:grid-cols-4 gap-2 text-xs">
          <div className="relative sm:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
              placeholder="Cari entitas, transaksi, atau catatan..."
              className="w-full h-10 pl-8 pr-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
            />
          </div>
          <select
            aria-label="Filter aktor"
            value={auditActorFilter}
            onChange={(e) => setAuditActorFilter(e.target.value as 'all' | 'pengguna' | 'ai' | 'sistem')}
            className="h-10 px-3 rounded-xl border border-[#E5EAE8] bg-white text-sm text-[#0F172A]"
          >
            <option value="all">Semua Aktor</option>
            <option value="pengguna">Pengguna</option>
            <option value="ai">AI</option>
            <option value="sistem">Sistem</option>
          </select>
          <div className="flex gap-1.5">
            <input
              type="date"
              aria-label="Tanggal mulai jejak"
              value={auditStartDate}
              onChange={(e) => setAuditStartDate(e.target.value)}
              className="w-1/2 h-10 px-2 rounded-xl border border-[#E5EAE8] bg-white text-xs text-[#0F172A]"
            />
            <input
              type="date"
              aria-label="Tanggal selesai jejak"
              value={auditEndDate}
              onChange={(e) => setAuditEndDate(e.target.value)}
              className="w-1/2 h-10 px-2 rounded-xl border border-[#E5EAE8] bg-white text-xs text-[#0F172A]"
            />
          </div>
        </div>

        {/* Daftar jejak */}
        <div className="border border-[#E5EAE8] rounded-xl divide-y divide-[#E5EAE8] max-h-80 overflow-y-auto">
          {filteredAuditEvents.length === 0 ? (
            <div className="p-4 text-xs text-[#5B6B7A]">Belum ada catatan jejak pada filter ini.</div>
          ) : (
            filteredAuditEvents.slice(0, 40).map((ev) => (
              <div key={ev.id} className="p-3 text-xs space-y-1 hover:bg-slate-50/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px]">
                      {ACTOR_LABELS[ev.aktor] ?? ev.aktor}
                    </span>
                    <span>
                      {sanitizeUntrustedAuditText(
                        (ev.catatan || getTableDisplayLabel(ev.entitas)).replace(
                          /Otomatis dari perubahan\s+[a-z0-9_]+/i,
                          `Perubahan otomatis (${getTableDisplayLabel(ev.entitas)})`,
                        ),
                      )}
                    </span>
                    {ev.merujuk_ke && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[10px]">
                        Koreksi
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[#5B6B7A]">
                    <span>{formatDateTimeId(ev.waktu)}</span>
                    <button
                      type="button"
                      disabled={readOnlyLocked}
                      onClick={() => {
                        setCorrectionTargetId(ev.id);
                        setCorrectionNote('');
                      }}
                      className="text-[#059669] hover:underline font-semibold disabled:opacity-50"
                    >
                      Beri koreksi
                    </button>
                  </div>
                </div>
                <details className="text-[11px] text-[#5B6B7A]">
                  <summary className="cursor-pointer">Detail teknis entitas &amp; sumber</summary>
                  <div className="mt-1 font-mono bg-slate-50 p-2 rounded-lg border border-slate-200 break-all">
                    <div>ID: {ev.id} · Entitas: {ev.entitas} ({ev.entitas_id ?? '-'}) · Sumber: {ev.sumber} · Hasil: {ev.hasil}</div>
                    {ev.merujuk_ke && <div>Merujuk ke: {ev.merujuk_ke}</div>}
                  </div>
                </details>
              </div>
            ))
          )}
        </div>

        {correctionTargetId && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 space-y-2 text-xs">
            <div className="font-bold text-sky-900">
              Tambah entri koreksi baru (catatan lama tetap utuh):
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                placeholder="Tuliskan penjelasan koreksi..."
                className="flex-1 h-9 px-3 rounded-lg border border-sky-200 bg-white text-[#0F172A]"
              />
              <button
                type="button"
                onClick={handleSubmitCorrection}
                disabled={saving || readOnlyLocked || !correctionNote.trim()}
                className="h-9 px-3 rounded-lg bg-sky-700 text-white font-bold disabled:opacity-50"
              >
                Simpan Koreksi
              </button>
              <button
                type="button"
                onClick={() => setCorrectionTargetId(null)}
                className="h-9 px-3 rounded-lg border border-sky-200 bg-white text-sky-800"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {/* Daftar dokumen laporan tersimpan */}
        {(statusData?.reports ?? []).length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#0F172A]">Dokumen Laporan Tersimpan</div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {(statusData?.reports ?? []).slice(0, 6).map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#0F172A] truncate">
                      Laporan {rep.fase} ({rep.versi})
                    </div>
                    <div className="text-[#5B6B7A]">{formatDateTimeId(rep.dibuat_at)}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewReport(rep)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-slate-50 font-semibold text-[#0F172A]"
                    >
                      Lihat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadReport(rep)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#059669] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Unduh
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modal preview laporan */}
      {previewReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E5EAE8] max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E5EAE8] flex items-center justify-between bg-[#F4F7F5]">
              <div className="font-bold text-sm text-[#0F172A]">
                Dokumen Laporan {previewReport.fase} ({previewReport.versi})
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadReport(previewReport)}
                  className="px-3 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh (.md)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReport(null)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5EAE8] bg-white text-xs font-semibold text-[#5B6B7A]"
                >
                  Tutup
                </button>
              </div>
            </div>
            <pre className="p-5 overflow-y-auto text-xs font-mono whitespace-pre-wrap text-[#0F172A]">
              {previewReport.dokumen_markdown}
            </pre>
          </div>
        </div>
      )}

      {/* 8. Uji */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-3" data-testid="section-test-scenarios">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#059669]" /> 8. Uji Keamanan &amp; Pemulihan
            </h3>
            <p className="text-xs text-[#5B6B7A]">
              Menjalankan skenario uji end-to-end dengan bukti snapshot, jejak audit, dan laporan terhitung otomatis.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              data-testid="run-test-scenarios-btn"
              disabled={isInteroOrg || saving || readOnlyLocked}
              onClick={handleRunTests}
              className="h-10 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Play className="w-4 h-4" /> Jalankan skenario uji
            </button>
            {isInteroOrg && (
              <span className="text-xs font-semibold text-rose-700" data-testid="intero-test-disabled-msg">
                Uji tidak berjalan di data nyata.
              </span>
            )}
          </div>
        </div>

        {(statusData?.testRecords ?? []).length === 0 ? (
          <div className="rounded-xl border border-[#E5EAE8] bg-[#F4F7F5] p-4 text-xs text-[#5B6B7A]">
            Belum ada catatan hasil uji untuk organisasi ini.
          </div>
        ) : (
          <div className="space-y-2">
            {(statusData?.testRecords ?? []).slice(0, 12).map((rec) => {
              const st = TEST_STATUS_STYLE[rec.status] ?? {
                label: rec.status,
                badge: 'bg-slate-100 text-slate-700 border-slate-200',
              };
              return (
                <div
                  key={rec.id}
                  className="rounded-xl border border-[#E5EAE8] p-3 text-xs space-y-1.5 hover:bg-slate-50/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#0F172A] flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${st.badge}`}>
                        {st.label}
                      </span>
                      <span>{rec.skenario_id}</span>
                      <span className="text-[#5B6B7A] font-normal">· Peran: {rec.peran}</span>
                    </div>
                    <span className="text-[#5B6B7A]">{formatDateTimeId(rec.waktu)}</span>
                  </div>
                  <div className="text-[#0F172A]">{rec.hasil_aktual}</div>
                  <details className="text-[11px] text-[#5B6B7A]">
                    <summary className="cursor-pointer">Bukti uji &amp; detail</summary>
                    <div className="mt-1 font-mono bg-slate-50 p-2 rounded-lg border border-slate-200 space-y-0.5 break-all">
                      <div>Input: {rec.input_ringkas}</div>
                      <div>Harapan: {rec.hasil_diharapkan}</div>
                      {rec.bukti?.snapshotId && <div>Bukti Snapshot: {rec.bukti.snapshotId}</div>}
                      {rec.bukti?.auditEventIds && rec.bukti.auditEventIds.length > 0 && (
                        <div>Bukti Jejak: {rec.bukti.auditEventIds.join(', ')}</div>
                      )}
                      {rec.bukti?.screenshotPath && <div>Bukti Tangkapan: {rec.bukti.screenshotPath}</div>}
                      {rec.model_dipakai && <div>Model: {rec.model_dipakai}</div>}
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 9. Batas keamanan halaman ini */}
      <section className="bg-white rounded-2xl border border-[#E5EAE8] p-5 shadow-sm space-y-2" data-testid="section-security-bounds">
        <h3 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#059669]" /> 9. Batas Keamanan Halaman
        </h3>
        <ul className="text-xs text-[#5B6B7A] space-y-1 list-disc pl-4">
          <li>Hanya pemilik organisasi dan Super Admin yang dapat membuka atau mengubah pengaturan ini (pemeriksaan RLS dan server aktif).</li>
          <li>Setiap perubahan pengaturan jadwal, retensi, dan cakupan backup otomatis tercatat di jejak audit permanen.</li>
          <li>Halaman dan ekspor laporan tidak pernah menampilkan kunci API, secret, kata sandi, atau isi data pembayaran.</li>
        </ul>
      </section>
    </div>
  );
}
