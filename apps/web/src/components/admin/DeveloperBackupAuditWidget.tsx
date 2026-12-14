import { useCallback, useEffect, useState } from 'react';
import { getTableDisplayLabel } from '@agent-core/backup/catalog';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchBackupAuditStatus,
  type AuditReportRow,
  type BackupAuditStatusPayload,
} from '../../services/backupAuditService';
import { listLocalAiIncidents } from '../../services/aiErrorReportService';
import { useAppStore } from '../../store/appStore';

interface DeveloperBackupAuditWidgetProps {
  onOpenBackupSettings?: () => void;
  onOpenAiIncidents?: () => void;
}

function fmtDate(iso: string | null | undefined): string {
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

export default function DeveloperBackupAuditWidget({
  onOpenBackupSettings,
  onOpenAiIncidents,
}: DeveloperBackupAuditWidgetProps) {
  const { tenant, isDemoMode } = useAppStore();
  const activeOrgId = tenant?.id || (isDemoMode ? 'demo' : '');
  const [status, setStatus] = useState<BackupAuditStatusPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const localAiIncidents = listLocalAiIncidents(activeOrgId || undefined);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const data = await fetchBackupAuditStatus(activeOrgId);
      setStatus(data);
    } catch {
      // Tetap tampilkan ringkasan fallback tanpa memblokir tab Developer
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    load();
  }, [load]);

  const latestSnap = status?.snapshots[0] ?? null;
  const latestEvents = (status?.auditEvents ?? []).slice(0, 4);
  const testRecords = status?.testRecords ?? [];
  const passedTests = testRecords.filter((t) => t.status === 'lulus').length;
  const latestReport: AuditReportRow | null = status?.reports[0] ?? null;

  const handleDownloadLatest = () => {
    if (!latestReport) return;
    const blob = new Blob([latestReport.dokumen_markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-audit-${latestReport.versi.replace(/[^a-zA-Z0-9._-]/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      data-testid="developer-backup-audit-widget"
      className="bg-white rounded-3xl border border-[#E5EAE8] p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-black uppercase tracking-wider text-[#059669] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Mesin Waktu, Backup &amp; Jejak Audit (Fase I)
          </div>
          <h3 className="text-base font-extrabold text-[#0F172A] mt-0.5">
            Sumber Pemulihan, Snapshot Terakhir, Jejak &amp; Dokumen Laporan
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-[#E5EAE8] bg-white hover:bg-slate-50 text-xs font-semibold text-[#5B6B7A] inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Segarkan
          </button>
          {onOpenAiIncidents && (
            <button
              type="button"
              onClick={onOpenAiIncidents}
              className="px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Laporan Kesalahan AI ({localAiIncidents.length})
            </button>
          )}
          {onOpenBackupSettings && (
            <button
              type="button"
              onClick={onOpenBackupSettings}
              className="px-3.5 py-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              Buka Cadangan &amp; Uji <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-1">
          <div className="text-[#5B6B7A] font-semibold flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-[#059669]" /> Sumber Pemulihan Aktif
          </div>
          <div className="font-extrabold text-[#0F172A] text-sm">
            {status?.recoverySource === 'pitr' ? 'PITR' : 'Snapshot logis'}
          </div>
          <div className="text-[11px] text-[#5B6B7A]">
            {status?.pitrAvailable
              ? 'PITR aktif'
              : 'Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal.'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-1">
          <div className="text-[#5B6B7A] font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" /> Snapshot Terakhir
          </div>
          <div className="font-extrabold text-[#0F172A] text-sm">
            {latestSnap ? `${latestSnap.status.toUpperCase()} (${latestSnap.total_baris} baris)` : 'Belum ada snapshot'}
          </div>
          <div className="text-[11px] text-[#5B6B7A]">
            {latestSnap ? fmtDate(latestSnap.dibuat_at) : 'Buat snapshot dari menu Cadangan & Uji'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-1">
          <div className="text-[#5B6B7A] font-semibold flex items-center gap-1.5">
            <FlaskConical className="w-3.5 h-3.5 text-[#059669]" /> Hasil Uji Terakhir
          </div>
          <div className="font-extrabold text-[#0F172A] text-sm">
            {testRecords.length > 0 ? `${passedTests}/${testRecords.length} Lulus` : 'Belum dijalankan'}
          </div>
          <div className="text-[11px] text-[#5B6B7A]">
            {testRecords[0] ? `${testRecords[0].skenario_id} · ${fmtDate(testRecords[0].waktu)}` : 'Uji hanya berjalan di org demo'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-1">
          <div className="text-[#5B6B7A] font-semibold flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#059669]" /> Dokumen Laporan Terakhir
          </div>
          <div className="font-extrabold text-[#0F172A] text-sm truncate">
            {latestReport ? `${latestReport.fase} (${latestReport.versi})` : 'Belum ada laporan'}
          </div>
          {latestReport ? (
            <button
              type="button"
              onClick={handleDownloadLatest}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#059669] hover:underline"
            >
              <Download className="w-3 h-3" /> Unduh Dokumen Laporan
            </button>
          ) : (
            <div className="text-[11px] text-[#5B6B7A]">Buat dari Cadangan &amp; Uji atau Chat AI</div>
          )}
        </div>
      </div>

      {latestEvents.length > 0 && (
        <div className="rounded-2xl border border-[#E5EAE8] bg-[#F8FAF9] p-3.5 space-y-2 text-xs">
          <div className="font-bold text-[#0F172A]">Jejak Audit Terbaru (Append-Only)</div>
          <div className="space-y-1">
            {latestEvents.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between gap-2 text-[11px] text-[#5B6B7A]">
                <span className="truncate">
                  <strong className="text-[#0F172A]">{ev.aktor.toUpperCase()}</strong> ·{' '}
                  {(ev.catatan || getTableDisplayLabel(ev.entitas)).replace(/Otomatis dari perubahan\s+[a-z0-9_]+/i, `Perubahan otomatis (${getTableDisplayLabel(ev.entitas)})`)}
                </span>
                <span className="shrink-0">{fmtDate(ev.waktu)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
