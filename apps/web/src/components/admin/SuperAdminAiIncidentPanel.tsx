import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Download,
  ExternalLink,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  buildAiIncidentMarkdownReport,
  fetchSuperAdminAiIncidentDashboard,
  markAiIncidentRecovered,
  type AiIncidentKind,
  type AiIncidentRecord,
  type AiRecoveryStatus,
} from '../../services/aiErrorReportService';
import {
  createBackupSnapshot,
  openSnapshotInTimeMachine,
  type BackupAuditStatusPayload,
} from '../../services/backupAuditService';
import { undoFixGroupAsync } from '../../services/chatCommandEngine';
import { useAppStore } from '../../store/appStore';
import { showToast } from '../../store/uiStore';

export interface SuperAdminAiIncidentPanelProps {
  organizations?: ReadonlyArray<{ id: string; name: string; slug?: string }>;
  initialIncidentsForRender?: readonly AiIncidentRecord[];
  initialBackupStatusForRender?: BackupAuditStatusPayload | null;
  onOpenBackupSettings?: () => void;
}

type FilterTab = 'all' | 'needs_recovery' | 'salah_pekerjaan' | 'gagal_eksekusi' | 'dicegah_firewall';

const KIND_BADGE: Record<AiIncidentKind, { label: string; cls: string }> = {
  salah_pekerjaan: {
    label: 'Salah Pekerjaan / Koreksi User',
    cls: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  gagal_eksekusi: {
    label: 'Gagal Eksekusi / Error',
    cls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  dicegah_firewall: {
    label: 'Dicegah 8-Gate Firewall',
    cls: 'bg-sky-50 text-sky-900 border-sky-200',
  },
};

const RECOVERY_BADGE: Record<AiRecoveryStatus, { label: string; cls: string }> = {
  aman_dicegah: {
    label: 'Aman · Dicegah Sebelum Tulis',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  perlu_ditinjau: {
    label: 'Perlu Ditinjau / Pulihkan',
    cls: 'bg-rose-50 text-rose-800 border-rose-300',
  },
  sudah_di_undo: {
    label: 'Sudah Di-Undo',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  dipulihkan_backup: {
    label: 'Dibuka / Dipulihkan via Backup',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

function fmtTime(iso: string | null | undefined): string {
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

export default function SuperAdminAiIncidentPanel({
  organizations,
  initialIncidentsForRender,
  initialBackupStatusForRender,
  onOpenBackupSettings,
}: SuperAdminAiIncidentPanelProps) {
  const tenant = useAppStore((s) => s.tenant);
  const isDemoMode = useAppStore((s) => s.isDemoMode);
  const defaultOrgId =
    tenant?.id || organizations?.[0]?.id || (isDemoMode ? 'demo' : 'demo');

  const [selectedOrgId, setSelectedOrgId] = useState<string>(defaultOrgId);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<AiIncidentRecord[]>(
    initialIncidentsForRender ? [...initialIncidentsForRender] : [],
  );
  const [backupStatus, setBackupStatus] = useState<BackupAuditStatusPayload | null>(
    initialBackupStatusForRender ?? null,
  );
  const [activeReversibleIds, setActiveReversibleIds] = useState<Set<string>>(new Set());

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSuperAdminAiIncidentDashboard({ orgId: selectedOrgId });
      setIncidents(res.incidents);
      setBackupStatus(res.backupStatus);
      setActiveReversibleIds(res.activeReversibleUndoIds);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal memuat laporan kesalahan AI', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedOrgId]);

  useEffect(() => {
    if (initialIncidentsForRender) return;
    void loadDashboard();
  }, [loadDashboard, initialIncidentsForRender]);

  const latestReadySnapshot = useMemo(
    () => backupStatus?.snapshots.find((s) => s.status === 'siap') ?? null,
    [backupStatus],
  );

  const counts = useMemo(() => {
    const needsRecovery = incidents.filter((i) => i.recoveryStatus === 'perlu_ditinjau').length;
    const firewallBlocked = incidents.filter((i) => i.kind === 'dicegah_firewall').length;
    const wrongWork = incidents.filter((i) => i.kind === 'salah_pekerjaan').length;
    const execErrors = incidents.filter((i) => i.kind === 'gagal_eksekusi').length;
    const recovered = incidents.filter(
      (i) => i.recoveryStatus === 'sudah_di_undo' || i.recoveryStatus === 'dipulihkan_backup',
    ).length;
    return { needsRecovery, firewallBlocked, wrongWork, execErrors, recovered };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (filter === 'needs_recovery') return inc.recoveryStatus === 'perlu_ditinjau';
      if (filter === 'salah_pekerjaan') return inc.kind === 'salah_pekerjaan';
      if (filter === 'gagal_eksekusi') return inc.kind === 'gagal_eksekusi';
      if (filter === 'dicegah_firewall') return inc.kind === 'dicegah_firewall';
      return true;
    });
  }, [incidents, filter]);

  const handleCreateSafetySnapshotNow = async () => {
    setCreatingBackup(true);
    try {
      const created = await createBackupSnapshot(selectedOrgId, {
        pemicu: 'sebelum_perubahan_besar',
      });
      showToast(
        `Snapshot pengaman dibuat (${created.snapshot.total_baris} baris · SHA-256 terverifikasi).`,
        'success',
      );
      await loadDashboard();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal membuat snapshot pengaman', 'error');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleOneClickUndo = async (inc: AiIncidentRecord) => {
    if (!inc.undoGroupId) return;
    setBusyIncidentId(inc.id);
    try {
      const res = await undoFixGroupAsync({
        undoGroupId: inc.undoGroupId,
        orgId: inc.orgId || selectedOrgId,
        appendChatReply: false,
        reasonNote: 'Dibatalkan (Undo 1-Klik) oleh Super Admin melalui Laporan Kesalahan AI.',
      });
      if (res.ok) {
        markAiIncidentRecovered({
          incidentId: inc.id,
          undoGroupId: inc.undoGroupId,
          status: 'sudah_di_undo',
          note: res.note,
        });
        showToast(res.note, 'success');
        await loadDashboard();
      } else {
        showToast(res.note, 'error');
      }
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleOpenSafetyBackup = async (inc: AiIncidentRecord) => {
    setBusyIncidentId(inc.id);
    try {
      const tm = await openSnapshotInTimeMachine({
        orgId: inc.orgId || selectedOrgId,
        snapshotId: inc.safetySnapshotId || latestReadySnapshot?.id || undefined,
        targetTimeIso:
          !inc.safetySnapshotId && !latestReadySnapshot?.id ? inc.createdAt : undefined,
      });
      if (tm.opened) {
        if (inc.recoveryStatus === 'perlu_ditinjau') {
          markAiIncidentRecovered({
            incidentId: inc.id,
            status: 'dipulihkan_backup',
            note: tm.message,
          });
        }
        showToast(tm.message, 'success');
        await loadDashboard();
      } else {
        showToast(tm.message, 'info');
      }
    } catch (e) {
      showToast(
        e instanceof Error ? e.message : 'Gagal membuka snapshot pengaman di Mesin Waktu',
        'error',
      );
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildAiIncidentMarkdownReport({
      orgId: selectedOrgId,
      incidents,
      backupStatus,
    });
    if (typeof URL === 'undefined' || typeof document === 'undefined') return;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-kesalahan-ai-${selectedOrgId}-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      data-testid="super-admin-ai-incident-panel"
      style={{ colorScheme: 'light' }}
      className="space-y-5 text-slate-900"
    >
      {/* Header & Kendali Backup Pengaman */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <ShieldAlert className="h-4 w-4" />
              <span>Pusat Pengaman Kerja AI &amp; Backup Otomatis Tertanam</span>
            </div>
            <h2 className="mt-1 text-lg font-extrabold text-slate-900">
              Laporan Kesalahan AI, Blokir 8-Gate Firewall &amp; Pemulihan Undo / Backup
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Setiap aksi tulis AI otomatis mengambil titik pengaman ke sistem Backup Fase I sebelum menulis, mencatat jejak audit append-only, dan dapat di-Undo 1 klik atau dipulihkan dari snapshot.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {organizations && organizations.length > 0 && (
              <select
                aria-label="Pilih organisasi laporan AI"
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Laporan (.md)</span>
            </button>

            {onOpenBackupSettings && (
              <button
                type="button"
                onClick={onOpenBackupSettings}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Database className="h-3.5 w-3.5" />
                <span>Cadangan &amp; Pemulihan</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Kartu Ringkasan KPI */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-600">Perlu Ditinjau / Pulihkan</div>
            <div
              className={`mt-1 text-2xl font-black ${
                counts.needsRecovery > 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {counts.needsRecovery}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              {counts.needsRecovery === 0
                ? 'Semua pekerjaan AI bersih / sudah pulih'
                : 'Klik Undo 1-Klik atau buka Snapshot Pengaman'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-600">Dicegah 8-Gate Firewall</div>
            <div className="mt-1 text-2xl font-black text-sky-700">{counts.firewallBlocked}</div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              0 baris rusak · diblokir sebelum menyentuh database
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-600">
              Salah Pekerjaan Di-Undo / Pulih
            </div>
            <div className="mt-1 text-2xl font-black text-emerald-700">{counts.recovered}</div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              Total koreksi user: {counts.wrongWork} · Error teknis: {counts.execErrors}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="flex items-center justify-between gap-1 text-xs font-semibold text-emerald-900">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Backup Otomatis Tertanam
              </span>
              <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                {latestReadySnapshot ? 'TERHUBUNG' : 'SIAP BUAT'}
              </span>
            </div>
            <div className="mt-1 text-xs font-bold text-slate-900 truncate">
              {latestReadySnapshot
                ? `Snapshot SIAP (${latestReadySnapshot.total_baris} baris)`
                : 'Snapshot otomatis aktif saat AI menulis'}
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-700">
              <span className="truncate">
                {latestReadySnapshot ? fmtTime(latestReadySnapshot.dibuat_at) : 'Belum ada snapshot'}
              </span>
              <button
                type="button"
                disabled={creatingBackup}
                onClick={() => void handleCreateSafetySnapshotNow()}
                className="shrink-0 font-bold text-emerald-800 underline hover:text-emerald-950 disabled:opacity-50"
              >
                {creatingBackup ? 'Menyimpan…' : '+ Snapshot'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Kategori */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `Semua (${incidents.length})` },
            { id: 'needs_recovery', label: `Perlu Pemulihan (${counts.needsRecovery})` },
            { id: 'salah_pekerjaan', label: `Salah Pekerjaan / Undo (${counts.wrongWork})` },
            { id: 'gagal_eksekusi', label: `Gagal Eksekusi (${counts.execErrors})` },
            { id: 'dicegah_firewall', label: `Dicegah Firewall (${counts.firewallBlocked})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
              filter === item.id
                ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Daftar Laporan Kesalahan & Tombol Pemulihan */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {loading && incidents.length === 0 ? (
          <div className="flex items-center justify-center py-14">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : filteredIncidents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
            <div className="text-sm font-bold text-slate-900">
              Tidak ada kesalahan AI pada filter ini
            </div>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              Seluruh perubahan AI dijaga oleh 8-Gate Anti-Corruption Firewall, tercatat ke sistem Backup Otomatis Fase I sebelum menulis, dan memiliki tombol Urungkan (Undo).
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredIncidents.map((inc) => {
              const kindMeta = KIND_BADGE[inc.kind];
              const recMeta = RECOVERY_BADGE[inc.recoveryStatus];
              const canUndo =
                Boolean(inc.undoGroupId) &&
                inc.recoveryStatus !== 'sudah_di_undo' &&
                (inc.recoveryStatus === 'perlu_ditinjau' ||
                  activeReversibleIds.has(inc.undoGroupId!));
              const hasBackupRef = Boolean(inc.safetySnapshotId || latestReadySnapshot?.id);
              const isBusy = busyIncidentId === inc.id;

              return (
                <div key={inc.id} className="p-4 hover:bg-slate-50/70 transition-colors space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${kindMeta.cls}`}
                      >
                        {kindMeta.label}
                      </span>
                      <code className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                        {inc.errorCode}
                      </code>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${recMeta.cls}`}
                      >
                        {recMeta.label}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                      <Clock className="h-3.5 w-3.5" />
                      {fmtTime(inc.createdAt)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{inc.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-700 leading-relaxed">{inc.detail}</p>
                    {inc.userPrompt && (
                      <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                        <strong className="text-slate-900">Perintah User:</strong> &ldquo;{inc.userPrompt}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      {inc.targetPaths.length > 0 && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-800">
                          Alamat: {inc.targetPaths.slice(0, 2).join(', ')}
                        </span>
                      )}
                      {inc.baseRev && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-700">
                          Rev: {inc.baseRev}
                        </span>
                      )}
                      {inc.safetySnapshotId && (
                        <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-emerald-900">
                          Backup: {inc.safetySnapshotId.slice(0, 8)}…
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canUndo && (
                        <button
                          type="button"
                          disabled={isBusy}
                          data-testid={`superadmin-undo-${inc.id}`}
                          onClick={() => void handleOneClickUndo(inc)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          <span>Urungkan 1-Klik (Undo)</span>
                        </button>
                      )}

                      {hasBackupRef && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenSafetyBackup(inc)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>Buka Snapshot Pengaman (Mesin Waktu)</span>
                        </button>
                      )}

                      {onOpenBackupSettings && inc.recoveryStatus === 'perlu_ditinjau' && (
                        <button
                          type="button"
                          onClick={onOpenBackupSettings}
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          <span>Pulihkan Sebagian</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
