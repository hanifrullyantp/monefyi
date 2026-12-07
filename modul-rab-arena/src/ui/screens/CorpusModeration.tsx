import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { isConsentActiveForCorpus } from "../../upload/consent";
import type { CorpusCandidateRecord, UploadLifecycleStatus } from "../../upload/types";
import { buildCorpusCoverageReport, getActiveCorpusCandidates } from "../../upload/validator";
import { Badge, Button, Card, EmptyState, Eyebrow, inputClass } from "../components";
import { useEstimator } from "../context";
import { formatDate, numberId, rupiah } from "../format";
import { ScreenTitle } from "../Shell";

type FilterStatus = "semua" | "tervalidasi" | "aktif" | "ditolak" | "dicabut";

function statusTone(status: UploadLifecycleStatus): "green" | "amber" | "red" | "neutral" | "blue" {
  if (status === "aktif") return "green";
  if (status === "tervalidasi") return "blue";
  if (status === "ditolak") return "red";
  if (status === "dicabut") return "amber";
  return "neutral";
}

export function CorpusModerationScreen() {
  const { isSuperAdmin, corpusCandidates, corpusAuditLog, moderateCandidateAction, navigate } = useEstimator();
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("semua");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const report = useMemo(() => buildCorpusCoverageReport(corpusCandidates), [corpusCandidates]);
  const activeRecords = useMemo(() => getActiveCorpusCandidates(corpusCandidates), [corpusCandidates]);

  const filteredCandidates = useMemo(() => {
    if (filterStatus === "semua") return corpusCandidates;
    return corpusCandidates.filter((c) => c.status === filterStatus);
  }, [corpusCandidates, filterStatus]);

  const auditDesc = useMemo(() => [...corpusAuditLog].reverse(), [corpusAuditLog]);

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-2xl py-8" data-testid="moderation-access-denied">
        <ScreenTitle
          title="Moderasi Korpus RAB"
          subtitle="Antrean review kandidat korpus kalibrasi dan uji teranonimisasi."
        />
        <Card className="border-[#f3c6c6] bg-[#fff5f5] p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fee2e2] text-[#991b1b]">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-[16px] font-extrabold text-[#991b1b]">
                Akses ditolak: hanya Super Admin
              </h2>
              <p className="mt-1 text-[12px] leading-5 text-[#7f1d1d]">
                Halaman ini hanya tersedia untuk Super Admin yang terverifikasi. Data kandidat korpus tidak ditampilkan untuk akun non-admin.
              </p>
              <Button className="mt-4" size="sm" variant="secondary" onClick={() => navigate({ name: "home" })}>
                Kembali ke Beranda
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const handleApprove = (record: CorpusCandidateRecord) => {
    setActionError(null);
    const note = (notes[record.id] ?? "").trim() || "Lolos validasi otomatis & disetujui ke korpus aktif";
    try {
      moderateCandidateAction(record.id, { approve: true, note });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menyetujui kandidat.");
    }
  };

  const handleReject = (record: CorpusCandidateRecord) => {
    const note = (notes[record.id] ?? "").trim();
    if (note.length < 5) {
      setActionError("Catatan penolakan minimal 5 karakter.");
      return;
    }
    setActionError(null);
    try {
      moderateCandidateAction(record.id, { approve: false, note });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menolak kandidat.");
    }
  };

  return (
    <div className="space-y-6 pb-20" data-testid="corpus-moderation-screen">
      <ScreenTitle
        title="Moderasi Korpus RAB"
        subtitle="Antrean kandidat teranonimisasi (tanpa PII, tanpa nama berkas asli, pembagian split kalibrasi/uji read-only)."
        right={
          <span data-testid="moderation-admin-badge">
            <Badge tone="green">Super Admin</Badge>
          </span>
        }
      />

      {actionError && (
        <Card className="border-[#f3c6c6] bg-[#fff5f5] p-3 text-[12px] font-semibold text-[#991b1b]" data-testid="moderation-error">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        </Card>
      )}

      {/* Ringkasan Cakupan Korpus */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="coverage-report-summary">
        <Card className="p-4">
          <Eyebrow>Total Kandidat</Eyebrow>
          <p className="mt-1 text-[24px] font-extrabold text-ink" data-testid="coverage-total-candidates">
            {report.totalCandidates}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Tervalidasi: {report.byStatus.tervalidasi} · Ditolak: {report.byStatus.ditolak} · Dicabut: {report.byStatus.dicabut}
          </p>
        </Card>
        <Card className="p-4">
          <Eyebrow>Korpus Aktif</Eyebrow>
          <p className="mt-1 text-[24px] font-extrabold text-accent" data-testid="coverage-active-count">
            {report.activeCount}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Aktif &amp; izin berlaku: {activeRecords.length}
          </p>
        </Card>
        <Card className="p-4">
          <Eyebrow>Split Deterministik (Aktif)</Eyebrow>
          <p className="mt-1 text-[18px] font-extrabold text-ink" data-testid="coverage-split-counts">
            Kalibrasi {report.bySplit.kalibrasi} · Uji {report.bySplit.uji}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Terkunci per hash dokumen (read-only)
          </p>
        </Card>
        <Card className="p-4">
          <Eyebrow>Cakupan Daerah &amp; Luas</Eyebrow>
          <p className="mt-1 text-[18px] font-extrabold text-ink">
            {report.regionsMeetingThreshold.length} daerah ≥ {report.minSamplesPerRegionThreshold}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {"<=45m²"}: {report.byAreaClass["<=45m2"]} · 46–90m²: {report.byAreaClass["46-90m2"]} · {">90m²"}: {report.byAreaClass[">90m2"]}
          </p>
        </Card>
      </div>

      {/* Filter Status */}
      <div className="flex flex-wrap items-center gap-2">
        {(["semua", "tervalidasi", "aktif", "ditolak", "dicabut"] as FilterStatus[]).map((st) => (
          <Button
            key={st}
            size="sm"
            variant={filterStatus === st ? "primary" : "secondary"}
            onClick={() => setFilterStatus(st)}
            data-testid={`filter-status-${st}`}
          >
            {st === "semua" ? `Semua (${corpusCandidates.length})` : `${st} (${report.byStatus[st]})`}
          </Button>
        ))}
      </div>

      {/* Antrean Kandidat Teranonimisasi */}
      <div className="space-y-3" data-testid="moderation-queue">
        {filteredCandidates.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Belum ada kandidat pada filter ini"
            description="Kandidat baru muncul setelah pengguna menyetujui opt-in kontribusi korpus pada Langkah 3 Analisa Upload RAB."
          />
        ) : (
          filteredCandidates.map((record) => {
            const consentActive = isConsentActiveForCorpus(record.consent);
            const approveDisabled =
              !record.validation.eligible ||
              record.status === "dicabut" ||
              record.status === "aktif" ||
              !consentActive;
            const rejectDisabled =
              record.status === "dicabut" || record.status === "ditolak";
            const a = record.anonymized;
            const failedChecks = record.validation.checks.filter((chk) => !chk.passed);

            return (
              <Card key={record.id} className="p-5" data-testid={`candidate-card-${record.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-extrabold text-ink">{a.caseId}</h3>
                      <span data-testid={`candidate-status-${record.id}`}>
                        <Badge tone={statusTone(record.status)}>{record.status}</Badge>
                      </span>
                      <span data-testid={`candidate-split-${record.id}`}>
                        <Badge tone="neutral">Split (terkunci): {record.assignedSplit}</Badge>
                      </span>
                      <Badge tone={record.validation.eligible ? "green" : "red"}>
                        {record.validation.eligible ? "Lolos Cek Otomatis" : "Tidak Memenuhi Syarat"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[12px] text-muted">
                      {a.lokasiKabKota}, {a.provinsi} · {numberId(a.luasBangunanM2)} m² · {a.floors} lt · Tipe {a.docType} · Tier {record.consent.tier}
                    </p>
                    <p className="mt-0.5 text-[11px] text-label">
                      Item ternormalisasi: {a.items.length} · Total terkirim: {rupiah(a.totalRab)} ({rupiah(a.perM2)}/m²) · Hash berkas: {a.sourceFileSha256.slice(0, 12)}
                    </p>
                    {record.duplicateOfCaseId && (
                      <p className="mt-1 text-[11px] font-semibold text-[#b45309]">
                        Terdeteksi duplikat dari kasus: {record.duplicateOfCaseId}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-[11px] text-label">
                    <p>Blocker: {record.validation.blockerCount} · Peringatan: {record.validation.warningCount}</p>
                    <p>Diperbarui: {formatDate(record.updatedAt)}</p>
                  </div>
                </div>

                {/* Hasil Pemeriksaan Otomatis */}
                <div className="mt-3 rounded-xl border border-line bg-[#f8faf9] p-3">
                  <p className="text-[11px] font-bold text-ink">Hasil Cek Otomatis</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {record.validation.checks.map((chk) => (
                      <span
                        key={chk.code}
                        title={chk.message}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          chk.passed
                            ? "bg-[#ecfdf5] text-[#047857]"
                            : "bg-[#fef2f2] text-[#b91c1c]"
                        }`}
                      >
                        {chk.passed ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                        {chk.name}
                      </span>
                    ))}
                  </div>
                  {failedChecks.length > 0 && (
                    <ul className="mt-2 space-y-1 text-[11px] text-[#991b1b]">
                      {failedChecks.map((chk) => (
                        <li key={chk.code}>• {chk.name}: {chk.message}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Kontrol Moderasi */}
                <div className="mt-4 flex flex-wrap items-end gap-2">
                  <div className="min-w-[240px] flex-1">
                    <label className="mb-1 block text-[11px] font-semibold text-muted" htmlFor={`note-${record.id}`}>
                      Catatan Moderasi (wajib min. 5 karakter untuk penolakan)
                    </label>
                    <input
                      id={`note-${record.id}`}
                      data-testid={`mod-note-${record.id}`}
                      className={inputClass}
                      value={notes[record.id] ?? ""}
                      onChange={(e) => {
                        setActionError(null);
                        setNotes((prev) => ({ ...prev, [record.id]: e.target.value }));
                      }}
                      placeholder="Contoh: Item lengkap & selaras referensi wilayah"
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={approveDisabled}
                    onClick={() => handleApprove(record)}
                    data-testid={`mod-approve-${record.id}`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Setujui ke Korpus Aktif
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={rejectDisabled}
                    onClick={() => handleReject(record)}
                    data-testid={`mod-reject-${record.id}`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Tolak
                  </Button>
                </div>
                {record.moderationNote && (
                  <p className="mt-2 text-[11px] text-muted">
                    Catatan terakhir: <span className="font-semibold text-ink">{record.moderationNote}</span>
                  </p>
                )}
              </Card>
            );
          })
        )}
      </div>

      {/* Audit Log Moderasi */}
      <Card className="p-5" data-testid="moderation-audit-log">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Eyebrow>Jejak Audit Korpus</Eyebrow>
            <h2 className="mt-0.5 text-[15px] font-extrabold text-ink">Riwayat Moderasi &amp; Pencabutan</h2>
          </div>
          <Badge tone="neutral">{corpusAuditLog.length} entri</Badge>
        </div>
        {auditDesc.length === 0 ? (
          <p className="mt-3 text-[12px] text-muted">Belum ada catatan audit.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-line text-[10.5px] uppercase tracking-wide text-label">
                  <th className="py-2 pr-3">Waktu</th>
                  <th className="py-2 pr-3">Aksi</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Aktor</th>
                  <th className="py-2 pr-3">Transisi</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody>
                {auditDesc.map((entry) => (
                  <tr key={entry.id} className="border-b border-[#eef2f0] last:border-0">
                    <td className="py-2 pr-3 text-label">{formatDate(entry.timestamp)}</td>
                    <td className="py-2 pr-3 font-semibold text-ink">{entry.action}</td>
                    <td className="py-2 pr-3 font-mono text-[10.5px] text-muted">{entry.targetId}</td>
                    <td className="py-2 pr-3 text-muted">{entry.actor}</td>
                    <td className="py-2 pr-3 text-muted">
                      {(entry.fromStatus ?? "—")} → {entry.toStatus ?? "—"}
                    </td>
                    <td className="py-2 text-ink">{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
