import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderPlus,
  Info,
  Layers,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CONFIG, FINISHING_LABEL, PACKAGE_LABELS } from "../../data/config";
import type { Finishing, Foundation, RoofType, Soil } from "../../data/types";
import { analyzeUploadedRab, CURRENT_RAB_READINESS_STATUS } from "../../upload/analyzer";
import { anonymizeRabUpload } from "../../upload/anonymizer";
import {
  buildConsentPreview,
  CONSENT_TEXT_VERSION,
  CONSENT_TIER_OPTIONS,
  createDefaultConsent,
  filterActiveContributedRecords,
  grantConsent,
  isConsentActiveForCorpus,
  LEGAL_REVIEW_MARKER,
  LEGAL_REVIEW_STATUS,
  revokeConsent,
  SEPARATED_FROM_TOS_NOTICE,
} from "../../upload/consent";
import { mapRabRowsToCatalog, reconfirmMappingRow } from "../../upload/mapper";
import { createCorpusCandidate } from "../../upload/validator";
import type {
  AnonymizationResult,
  ConfidenceBand,
  ConsentRecord,
  ConsentTier,
  CorpusCandidateRecord,
  CorpusDocType,
  MappedRabRow,
  MappingResult,
  ParsedRabDocument,
  RabDiffReport,
  UploadedRabSession,
  UploadLifecycleStatus,
  UploadProjectParams,
} from "../../upload/types";
import { useEstimator } from "../context";
import { Badge, Button, Card, EmptyState, ErrorState, Eyebrow, Field, inputClass } from "../components";
import { numberId, rupiah, shortRupiah } from "../format";
import { ScreenTitle } from "../Shell";
import { cn } from "../../utils/cn";

type WizardStep = 1 | 2 | 3;

const LOCATION_SUGGESTIONS = Array.from(
  new Set([
    ...Object.keys(CONFIG.regionIndex).filter((k) => k !== "Lainnya"),
    "Minahasa Utara",
    "Manado",
    "Padang",
    "Palembang",
    "Pontianak",
    "Banjarmasin",
    "Malang",
    "Depok",
  ]),
);

const BAND_TONE: Record<ConfidenceBand, "green" | "amber" | "red" | "neutral"> = {
  tinggi: "green",
  sedang: "amber",
  rendah: "red",
  unmapped: "neutral",
};

const BAND_LABEL: Record<ConfidenceBand, string> = {
  tinggi: "Keyakinan tinggi",
  sedang: "Keyakinan sedang",
  rendah: "Keyakinan rendah",
  unmapped: "Tak terpetakan",
};

const MISSING_REASON_LABEL = {
  tidak_terpetakan: "Tak terpetakan",
  menunggu_konfirmasi: "Menunggu konfirmasi U9",
  tidak_aktif_di_engine: "Tidak aktif di skenario engine",
} as const;

function defaultParamsFromDoc(doc?: ParsedRabDocument | null): UploadProjectParams {
  return {
    projectName: doc ? doc.fileName.replace(/\.[^.]+$/, "") : "",
    location: "Yogyakarta",
    area: 70,
    landArea: 108,
    floors: 1,
    bedrooms: 2,
    bathrooms: 1,
    finishing: "menengah",
    roofType: "pelana",
    foundation: "batu_kali",
    soil: "sedang",
    carport: true,
    docType: doc?.docType ?? "rab_perencanaan",
    overheadIncludedInUnitPrices: false,
    overheadPercent: 0,
    profitPercent: 10,
    ppnIncluded: true,
    ppnEnabled: true,
    ppnPercent: 11,
  };
}

function formatSignedRupiah(amount: number): string {
  const abs = rupiah(Math.abs(amount));
  if (amount === 0) return rupiah(0);
  return `${amount > 0 ? "+" : "-"}${abs}`;
}

function formatSignedPercent(pct: number | null): string {
  if (pct === null || !Number.isFinite(pct)) return "—";
  const rounded = Math.round(pct * 10) / 10;
  if (rounded === 0) return "0%";
  return `${pct > 0 ? "+" : "-"}${numberId(Math.abs(rounded), 1)}%`;
}

export function RabUploadReportView({
  report,
  fileName,
  fileFormat,
}: {
  report: RabDiffReport;
  fileName?: string;
  fileFormat?: string;
}) {
  const readinessFormatted = report.honestDisclaimer.readinessScore
    .toFixed(2)
    .replace(".", ",");

  return (
    <div className="space-y-4">
      {/* Banner Disclaimer Jujur U10 — Selalu terlihat di atas laporan */}
      <div
        role="note"
        data-testid="u10-honest-disclaimer"
        className="rounded-[18px] border border-[#f5dfb0] bg-[#fffaf0] p-4 text-[#7c5314]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.08em]">
            <ShieldAlert className="h-4 w-4 text-[#b45309]" />
            Disclaimer Kejujuran Engine (Aturan U10)
          </span>
          <Badge tone="amber">{report.honestDisclaimer.engineLabel}</Badge>
          <Badge tone="neutral">
            Skor Readiness {readinessFormatted} / {report.honestDisclaimer.maxWithoutHumanGates}
          </Badge>
          <Badge tone="red">Kalibrasi: {report.honestDisclaimer.fieldCalibrationTier}</Badge>
          {fileName && (
            <Badge tone="blue">
              {fileName}
              {fileFormat ? ` (${fileFormat})` : ""}
            </Badge>
          )}
        </div>
        <p className="mt-2 text-[12px] font-semibold leading-5 text-[#6b4610]">
          {report.honestDisclaimer.text}
        </p>
        {report.disclaimers.slice(1).length > 0 && (
          <div className="mt-3 space-y-1.5 border-t border-[#f3deb3] pt-2.5">
            {report.disclaimers.slice(1).map((d) => (
              <div key={d.code} className="flex items-start gap-2 text-[11px] leading-4">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b45309]" />
                <div>
                  <strong className="text-[#6b4610]">{d.title}:</strong>{" "}
                  <span className="text-[#7c5314]">{d.message}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Kartu Ringkasan Total */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <Eyebrow tone="muted">Total RAB Unggahan</Eyebrow>
          <p className="mt-1.5 text-[20px] font-extrabold tracking-[-0.03em] text-ink">
            {rupiah(report.totalComparison.userTotal)}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {rupiah(report.uploadedPerM2)}/m² · Subtotal {shortRupiah(report.uploadedSubtotal)}
          </p>
        </Card>

        <Card className="p-4">
          <Eyebrow tone="accent">Total Engine ({report.benchmarkLabel})</Eyebrow>
          <p className="mt-1.5 text-[20px] font-extrabold tracking-[-0.03em] text-ink">
            {rupiah(report.totalComparison.engineTotal)}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {rupiah(report.benchmarkPerM2)}/m² · P50 indikatif
          </p>
        </Card>

        <Card className="p-4">
          <Eyebrow tone="finance">Rentang P10–P90 Engine</Eyebrow>
          <p className="mt-1.5 text-[14px] font-extrabold text-ink">
            {rupiah(report.benchmarkP10)} – {rupiah(report.benchmarkP90)}
          </p>
          <div className="mt-1.5">
            <Badge tone={report.withinP10P90 ? "green" : "amber"}>
              {report.withinP10P90 ? "Dalam rentang P10–P90" : "Di luar rentang P10–P90"}
            </Badge>
          </div>
        </Card>

        <Card className="p-4">
          <Eyebrow tone="muted">Selisih &amp; Cakupan Pemetaan</Eyebrow>
          <p className="mt-1.5 text-[18px] font-extrabold tracking-[-0.03em] text-ink">
            {formatSignedRupiah(report.totalDiffAmount)}{" "}
            <span className="text-[12px] font-bold text-muted">
              ({formatSignedPercent(report.totalDiffPercent)})
            </span>
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Cakupan nilai terpetakan: {Math.round(report.mappingCoverageByValue * 100)}%
            {report.unconfirmedMappingCount > 0
              ? ` · ${report.unconfirmedMappingCount} menunggu konfirmasi U9`
              : ""}
          </p>
        </Card>
      </div>

      {/* Tabel Selisih per Paket */}
      <Card className="overflow-hidden">
        <div className="border-b border-line bg-[#f9fcfa] px-4 py-3">
          <Eyebrow>Perbandingan Paket</Eyebrow>
          <h3 className="mt-0.5 text-[14px] font-extrabold text-ink">
            Selisih per Paket Pekerjaan (Hanya Item Terkonfirmasi)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-line bg-[#fbfdfc] text-[10px] font-extrabold uppercase tracking-[0.06em] text-label">
                <th className="px-4 py-2.5">Paket</th>
                <th className="px-3 py-2.5 text-right">RAB User</th>
                <th className="px-3 py-2.5 text-right">Engine Indikatif</th>
                <th className="px-3 py-2.5 text-right">Selisih Rp</th>
                <th className="px-3 py-2.5 text-right">Selisih %</th>
                <th className="px-3 py-2.5 text-center">Item (U / E)</th>
                <th className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef2f0]">
              {report.packageComparisons.map((pkg) => (
                <tr key={pkg.packageKey}>
                  <td className="px-4 py-2.5 font-semibold text-ink">
                    {pkg.paketLabel}
                    {pkg.unconfirmedCountInPackage > 0 && (
                      <span className="block text-[10px] font-medium text-[#b45309]">
                        {pkg.unconfirmedCountInPackage} item ({shortRupiah(pkg.unmappedAmountInPackage)}) belum dikonfirmasi U9
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">{rupiah(pkg.uploadedAmount)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold">{rupiah(pkg.benchmarkAmount)}</td>
                  <td className="px-3 py-2.5 text-right font-bold">{formatSignedRupiah(pkg.diffAmount)}</td>
                  <td className="px-3 py-2.5 text-right">{formatSignedPercent(pkg.diffPercent)}</td>
                  <td className="px-3 py-2.5 text-center text-muted">
                    {pkg.uploadedItemCount} / {pkg.benchmarkItemCount}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge
                      tone={
                        pkg.status === "sejalan"
                          ? "green"
                          : pkg.status === "hanya_unggahan" || pkg.status === "hanya_acuan"
                            ? "blue"
                            : "amber"
                      }
                    >
                      {pkg.status.replace(/_/g, " ")}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Tabel Selisih per Item Terkonfirmasi */}
      <Card className="overflow-hidden">
        <div className="border-b border-line bg-[#f9fcfa] px-4 py-3">
          <Eyebrow>Perbandingan Item Terkonfirmasi</Eyebrow>
          <h3 className="mt-0.5 text-[14px] font-extrabold text-ink">
            Selisih per Item Terpetakan &amp; Terkonfirmasi ({report.itemComparisons.length} item)
          </h3>
        </div>
        {report.itemComparisons.length === 0 ? (
          <p className="p-4 text-[12px] text-muted">
            Belum ada item terkonfirmasi yang dapat dibandingkan per baris. Konfirmasi pemetaan di Langkah 2 untuk membuka perbandingan item.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-line bg-[#fbfdfc] text-[10px] font-extrabold uppercase tracking-[0.06em] text-label">
                  <th className="px-4 py-2.5">Item Katalog</th>
                  <th className="px-3 py-2.5 text-right">Vol User vs Engine</th>
                  <th className="px-3 py-2.5 text-right">Harga Satuan User vs Engine</th>
                  <th className="px-3 py-2.5 text-right">Jumlah User vs Engine</th>
                  <th className="px-3 py-2.5 text-right">Selisih</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f0]">
                {report.itemComparisons.map((item) => (
                  <tr key={item.workItemId}>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-ink">{item.uraian}</span>
                      <span className="block font-mono text-[10px] text-label">
                        {item.workItemId} · {PACKAGE_LABELS[item.paket] ?? item.paket}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-muted">
                      {numberId(item.userVolume, 2)} vs {numberId(item.engineVolume, 2)} {item.satuan}
                    </td>
                    <td className="px-3 py-2.5 text-right text-muted">
                      {shortRupiah(item.userUnitPrice)} vs {shortRupiah(item.engineUnitPrice)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-ink">
                      {shortRupiah(item.userAmount)} vs {shortRupiah(item.engineAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold">
                      {formatSignedPercent(item.diffPct)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        tone={
                          item.status === "sesuai"
                            ? "green"
                            : item.status === "hanya_unggahan"
                              ? "blue"
                              : "amber"
                        }
                      >
                        {item.status.replace(/_/g, " ")}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Item Hilang Dua Arah */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-extrabold text-ink">
              Ada di RAB User, tidak di Engine
            </h3>
            <Badge tone="blue">{report.missingItems.missingInEngine.length} baris</Badge>
          </div>
          {report.missingItems.missingInEngine.length === 0 ? (
            <p className="text-[11.5px] text-muted">Semua item RAB pengguna tercakup oleh engine.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {report.missingItems.missingInEngine.map((item) => (
                <div
                  key={`${item.rowIndex}-${item.uraian}`}
                  className="rounded-xl border border-line bg-[#fbfdfc] px-3 py-2 text-[11px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-ink">{item.uraian}</span>
                    <span className="shrink-0 font-bold text-ink">{rupiah(item.amount)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted">
                    <Badge tone={item.reason === "menunggu_konfirmasi" ? "amber" : "neutral"}>
                      {MISSING_REASON_LABEL[item.reason]}
                    </Badge>
                    {item.satuan && (
                      <span>
                        {item.volume ?? "—"} {item.satuan}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-extrabold text-ink">
              Ada di Engine, tidak di RAB User
            </h3>
            <Badge tone="amber">{report.missingItems.missingInUser.length} item</Badge>
          </div>
          {report.missingItems.missingInUser.length === 0 ? (
            <p className="text-[11.5px] text-muted">Semua item acuan engine ditemukan di RAB pengguna.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {report.missingItems.missingInUser.map((item) => (
                <div
                  key={item.workItemId}
                  className="rounded-xl border border-line bg-[#fbfdfc] px-3 py-2 text-[11px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-semibold text-ink">{item.uraian}</span>
                      <span className="block text-[10px] text-label">
                        {item.paketLabel} · {numberId(item.engineVolume, 2)} {item.satuan}
                      </span>
                    </div>
                    <span className="shrink-0 font-bold text-ink">{rupiah(item.engineAmount)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Outlier Harga Satuan, Anomali Volume & Inkonsistensi Aritmetika */}
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[13px] font-extrabold text-ink">Outlier Harga Satuan</h3>
            <Badge tone={report.unitPriceOutliers.length > 0 ? "amber" : "green"}>
              {report.unitPriceOutliers.length}
            </Badge>
          </div>
          {report.unitPriceOutliers.length === 0 ? (
            <p className="text-[11.5px] text-muted">Tidak ada deviasi harga satuan &ge; 35%.</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {report.unitPriceOutliers.map((o) => (
                <div key={`${o.rowIndex}-${o.workItemId}`} className="rounded-xl border border-line bg-[#fffdf7] p-2.5 text-[11px]">
                  <div className="flex items-center justify-between gap-1.5">
                    <strong className="text-ink">{o.uraian}</strong>
                    <Badge tone={o.label === "di_atas_referensi" ? "amber" : "blue"}>
                      {o.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[10.5px] leading-4 text-muted">{o.reason}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[13px] font-extrabold text-ink">Anomali Volume</h3>
            <Badge tone={report.volumeAnomalies.length > 0 ? "amber" : "green"}>
              {report.volumeAnomalies.length}
            </Badge>
          </div>
          {report.volumeAnomalies.length === 0 ? (
            <p className="text-[11.5px] text-muted">Tidak ada selisih volume &ge; 35% dari geometri model.</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {report.volumeAnomalies.map((v) => (
                <div key={`${v.rowIndex}-${v.workItemId}`} className="rounded-xl border border-line bg-[#fffdf7] p-2.5 text-[11px]">
                  <strong className="text-ink">{v.uraian}</strong>
                  <p className="mt-1 text-[10.5px] leading-4 text-muted">{v.reason}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[13px] font-extrabold text-ink">Inkonsistensi Aritmetika</h3>
            <Badge tone={report.arithmeticIssues.length > 0 ? "red" : "green"}>
              {report.arithmeticIssues.length}
            </Badge>
          </div>
          {report.arithmeticIssues.length === 0 ? (
            <p className="text-[11.5px] text-muted">Perkalian volume &times; harga, subtotal, PPN, dan grand total konsisten.</p>
          ) : (
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {report.arithmeticIssues.map((a, idx) => (
                <div key={`${a.rowIndex}-${a.kind}-${idx}`} className="rounded-xl border border-[#fecaca] bg-[#fef7f7] p-2.5 text-[11px]">
                  <strong className="text-[#991b1b]">{a.uraian}</strong>
                  <p className="mt-1 text-[10.5px] leading-4 text-[#7f1d1d]">{a.message}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function UploadRabScreen({ uploadId }: { uploadId?: string }) {
  const {
    state,
    projects,
    regionIkk,
    uploadSessions,
    parseUploadedFile,
    saveUploadSession,
    linkUploadToProject,
    createProjectFromUpload,
    deleteUploadRawFile,
    currentUserId,
    corpusCandidates,
    submitCandidateFromSession,
    revokeCandidateAction,
    navigate,
    toast,
  } = useEstimator();

  const existingSession = useMemo(
    () => (uploadId ? uploadSessions.find((s) => s.id === uploadId) ?? null : null),
    [uploadId, uploadSessions],
  );

  const [step, setStep] = useState<WizardStep>(() =>
    existingSession?.report ? 3 : existingSession?.mapping ? 2 : 1,
  );
  const [parsedDoc, setParsedDoc] = useState<ParsedRabDocument | null>(
    () => existingSession?.parsed ?? null,
  );
  const [params, setParams] = useState<UploadProjectParams>(
    () => existingSession?.params ?? defaultParamsFromDoc(existingSession?.parsed ?? null),
  );
  const [mapping, setMapping] = useState<MappingResult | null>(
    () => existingSession?.mapping ?? null,
  );
  const [report, setReport] = useState<RabDiffReport | null>(
    () => existingSession?.report ?? null,
  );
  const [sessionId, setSessionId] = useState<string | null>(
    () => existingSession?.id ?? null,
  );
  const [linkedProjectId, setLinkedProjectId] = useState<string>(
    () => existingSession?.linkedProjectId ?? "",
  );
  const [sessionStatus, setSessionStatus] = useState<UploadLifecycleStatus>(
    () => existingSession?.status ?? "terproses",
  );
  const [anonymization, setAnonymization] = useState<AnonymizationResult | null>(
    () => existingSession?.anonymization ?? null,
  );
  const [consent, setConsent] = useState<ConsentRecord | null>(
    () => existingSession?.consent ?? null,
  );
  const [candidate, setCandidate] = useState<CorpusCandidateRecord | null>(
    () => existingSession?.candidate ?? null,
  );
  const [rawDeletedAt, setRawDeletedAt] = useState<string | null>(
    () => existingSession?.rawDeletedAt ?? null,
  );

  // State UI Panel F-U2 (Opt-In Terpisah, default private_only & tidak tercentang bawaan)
  const [selectedTier, setSelectedTier] = useState<ConsentTier>(
    () => existingSession?.consent?.tier ?? "private_only",
  );
  const [checkedOptIn, setCheckedOptIn] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [checkedPreviewed, setCheckedPreviewed] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [deletingRaw, setDeletingRaw] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [mappingFilter, setMappingFilter] = useState<"all" | "needs_confirmation">("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSelectedFile = async (file: File) => {
    setParsing(true);
    setParseError(null);
    try {
      const parsed = await parseUploadedFile(file);
      const nextSessionId = `up-${parsed.fileSha256.slice(0, 12)}`;
      const nextParams = defaultParamsFromDoc(parsed);
      setParsedDoc(parsed);
      setParams(nextParams);
      setMapping(null);
      setReport(null);
      setSessionId(nextSessionId);
      setLinkedProjectId("");
      setSessionStatus("terproses");
      setAnonymization(null);
      setConsent(null);
      setCandidate(null);
      setRawDeletedAt(null);
      setSelectedTier("private_only");
      setCheckedOptIn(false);
      setPreviewOpen(false);
      setCheckedPreviewed(false);
      setConsentError(null);

      const now = new Date().toISOString();
      const draftSession: UploadedRabSession = {
        id: nextSessionId,
        createdAt: now,
        updatedAt: now,
        status: "terproses",
        fileName: parsed.fileName,
        fileFormat: parsed.fileFormat,
        fileSha256: parsed.fileSha256,
        parsed,
        params: nextParams,
      };
      await saveUploadSession(draftSession);
      toast(
        "Berkas RAB dibaca",
        `${parsed.rows.filter((r) => r.kind === "item").length} baris pekerjaan diekstrak.`,
      );
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Gagal membaca berkas unggahan RAB.",
      );
    } finally {
      setParsing(false);
    }
  };

  const handleGoStep2 = async () => {
    if (!parsedDoc) return;
    const mapped = mapRabRowsToCatalog(parsedDoc.rows, state.catalog, {
      documentId: parsedDoc.id,
    });
    const sid = sessionId ?? `up-${parsedDoc.fileSha256.slice(0, 12)}`;
    const now = new Date().toISOString();
    setMapping(mapped);
    setSessionId(sid);
    setStep(2);

    const session: UploadedRabSession = {
      id: sid,
      createdAt: existingSession?.createdAt ?? now,
      updatedAt: now,
      status: "terproses",
      fileName: parsedDoc.fileName,
      fileFormat: parsedDoc.fileFormat,
      fileSha256: parsedDoc.fileSha256,
      parsed: parsedDoc,
      mapping: mapped,
      params,
      report: report ?? undefined,
      linkedProjectId: linkedProjectId || undefined,
    };
    await saveUploadSession(session);
  };

  const handleConfirmRow = (rowIndex: number, workItemId: string | null) => {
    if (!mapping) return;
    const updated = reconfirmMappingRow(mapping, rowIndex, workItemId, state.catalog, true);
    setMapping(updated);
  };

  const handleGenerateAnalysis = async () => {
    if (!parsedDoc || !mapping) return;
    const sid = sessionId ?? `up-${parsedDoc.fileSha256.slice(0, 12)}`;
    const output = analyzeUploadedRab({
      uploadId: sid,
      parsed: parsedDoc,
      mapping,
      projectParams: params,
      catalog: state.catalog,
      settings: state.settings,
      priceRefs: state.priceReferences,
      regionIkk,
      readinessScore: CURRENT_RAB_READINESS_STATUS.readinessScore,
    });
    const now = new Date().toISOString();
    setReport(output.report);
    setAnonymization(null);
    setPreviewOpen(false);
    setCheckedPreviewed(false);
    setStep(3);

    const nextStatus: UploadLifecycleStatus =
      sessionStatus === "kandidat" ||
      sessionStatus === "tervalidasi" ||
      sessionStatus === "aktif" ||
      sessionStatus === "ditolak" ||
      sessionStatus === "dicabut"
        ? sessionStatus
        : "terproses";
    setSessionStatus(nextStatus);

    const session: UploadedRabSession = {
      id: sid,
      createdAt: existingSession?.createdAt ?? now,
      updatedAt: now,
      status: nextStatus,
      fileName: parsedDoc.fileName,
      fileFormat: parsedDoc.fileFormat,
      fileSha256: parsedDoc.fileSha256,
      parsed: parsedDoc,
      mapping,
      params,
      report: output.report,
      anonymization: anonymization ?? undefined,
      consent: consent ?? undefined,
      candidate: candidate ?? undefined,
      rawDeletedAt,
      linkedProjectId: linkedProjectId || undefined,
    };
    await saveUploadSession(session);
  };

  const handleLinkAndOpenRabDetail = async () => {
    if (!parsedDoc || !mapping || !report) return;
    const sid = sessionId ?? `up-${parsedDoc.fileSha256.slice(0, 12)}`;
    const now = new Date().toISOString();
    const session: UploadedRabSession = {
      id: sid,
      createdAt: existingSession?.createdAt ?? now,
      updatedAt: now,
      status: sessionStatus,
      fileName: parsedDoc.fileName,
      fileFormat: parsedDoc.fileFormat,
      fileSha256: parsedDoc.fileSha256,
      parsed: parsedDoc,
      mapping,
      params,
      report,
      anonymization: anonymization ?? undefined,
      consent: consent ?? undefined,
      candidate: candidate ?? undefined,
      rawDeletedAt,
      linkedProjectId: linkedProjectId || undefined,
    };
    await saveUploadSession(session);

    if (linkedProjectId) {
      linkUploadToProject(sid, linkedProjectId);
      navigate({ name: "rab", projectId: linkedProjectId });
      return;
    }

    const created = createProjectFromUpload(session);
    navigate({ name: "rab", projectId: created.id });
  };

  const activeUploadId = sessionId ?? (parsedDoc ? `up-${parsedDoc.fileSha256.slice(0, 12)}` : "up-draft");

  const activeConsentPreview = useMemo(() => {
    if (!previewOpen || !parsedDoc || !mapping) return null;
    const anon =
      anonymization ??
      anonymizeRabUpload({
        caseId: activeUploadId,
        fileName: parsedDoc.fileName,
        parsed: parsedDoc,
        mapping,
        projectParams: params,
        report: report ?? undefined,
      });
    return {
      anonymization: anon,
      preview: buildConsentPreview(anon, selectedTier),
    };
  }, [previewOpen, parsedDoc, mapping, anonymization, activeUploadId, params, report, selectedTier]);

  const handleOpenConsentPreview = () => {
    if (!parsedDoc || !mapping) return;
    setConsentError(null);
    const anon = anonymizeRabUpload({
      caseId: activeUploadId,
      fileName: parsedDoc.fileName,
      parsed: parsedDoc,
      mapping,
      projectParams: params,
      report: report ?? undefined,
    });
    setAnonymization(anon);
    setPreviewOpen(true);
    setCheckedPreviewed(false);
  };

  const handleConfirmCorpusConsent = async () => {
    if (!parsedDoc || !mapping || !report || !activeConsentPreview) return;
    setConsentError(null);
    try {
      const baseRecord =
        consent ?? createDefaultConsent(activeUploadId, currentUserId);
      const granted = grantConsent(baseRecord, {
        tier: selectedTier,
        checkedOptIn,
        preview: activeConsentPreview.preview,
        acceptedSeparateFromTos: checkedOptIn,
      });
      // U5: validasi otomatis + split deterministik sebelum review admin (TIDAK pernah langsung "aktif")
      const created = createCorpusCandidate({
        sessionId: activeUploadId,
        documentId: activeUploadId,
        fileSha256: parsedDoc.fileSha256,
        anonymized: activeConsentPreview.anonymization.candidate,
        consent: granted,
        actor: currentUserId,
        existingRecords: corpusCandidates.filter((c) => c.sessionId !== activeUploadId),
      });
      const candidateRecord = created.record;
      const nextStatus: UploadLifecycleStatus = candidateRecord.status;
      setConsent(granted);
      setAnonymization(activeConsentPreview.anonymization);
      setCandidate(candidateRecord);
      setSessionStatus(nextStatus);

      const session: UploadedRabSession = {
        id: activeUploadId,
        createdAt: existingSession?.createdAt ?? granted.createdAt,
        updatedAt: candidateRecord.updatedAt,
        status: nextStatus,
        fileName: parsedDoc.fileName,
        fileFormat: parsedDoc.fileFormat,
        fileSha256: parsedDoc.fileSha256,
        parsed: parsedDoc,
        mapping,
        params,
        report,
        anonymization: activeConsentPreview.anonymization,
        consent: granted,
        candidate: candidateRecord,
        rawDeletedAt,
        linkedProjectId: linkedProjectId || undefined,
      };
      await submitCandidateFromSession(session, candidateRecord, created.auditEntries);
      toast(
        candidateRecord.status === "tervalidasi"
          ? "Kandidat tervalidasi (menunggu moderasi admin)"
          : "Kandidat ditolak pada cek otomatis",
        `Status: ${candidateRecord.status} · Split: ${candidateRecord.assignedSplit}.`,
      );
    } catch (err) {
      setConsentError(
        err instanceof Error ? err.message : "Gagal mencatat persetujuan korpus.",
      );
    }
  };

  const handleRevokeCorpusConsent = async () => {
    if (!parsedDoc || !mapping || !consent) return;
    setConsentError(null);
    const updated = await revokeCandidateAction(activeUploadId, "Dicabut oleh pemilik data");
    const revoked = updated?.consent ?? revokeConsent(consent, "Dicabut oleh pemilik data");
    const nextStatus: UploadLifecycleStatus = "dicabut";
    setConsent(revoked);
    if (updated?.candidate) setCandidate(updated.candidate);
    setSessionStatus(nextStatus);
    setSelectedTier("private_only");
    setCheckedOptIn(false);
    setCheckedPreviewed(false);

    if (!updated) {
      const session: UploadedRabSession = {
        id: activeUploadId,
        createdAt: existingSession?.createdAt ?? revoked.createdAt,
        updatedAt: revoked.updatedAt,
        status: nextStatus,
        fileName: parsedDoc.fileName,
        fileFormat: parsedDoc.fileFormat,
        fileSha256: parsedDoc.fileSha256,
        parsed: parsedDoc,
        mapping,
        params,
        report: report ?? undefined,
        anonymization: anonymization ?? undefined,
        consent: revoked,
        candidate: candidate ?? undefined,
        rawDeletedAt,
        linkedProjectId: linkedProjectId || undefined,
      };
      await saveUploadSession(session);
    }
  };

  const handleDeleteRawFile = async () => {
    if (!parsedDoc || deletingRaw) return;
    setDeletingRaw(true);
    try {
      const deletedAt = await deleteUploadRawFile(activeUploadId);
      setRawDeletedAt(deletedAt ?? new Date().toISOString());
    } finally {
      setDeletingRaw(false);
    }
  };

  const pendingConfirmCount = useMemo(
    () =>
      mapping
        ? mapping.rows.filter((r) => r.needsConfirmation && !r.userConfirmed).length
        : 0,
    [mapping],
  );

  const visibleMappingRows: MappedRabRow[] = useMemo(() => {
    if (!mapping) return [];
    if (mappingFilter === "needs_confirmation") {
      return mapping.rows.filter((r) => r.needsConfirmation && !r.userConfirmed);
    }
    return mapping.rows;
  }, [mapping, mappingFilter]);

  const parsedItemCount = parsedDoc
    ? parsedDoc.rows.filter((r) => r.kind === "item").length
    : 0;

  return (
    <div className="pb-6">
      <ScreenTitle
        title="Analisa Upload RAB"
        subtitle="Unggah RAB Anda (.csv, .xlsx, atau .pdf), konfirmasi pemetaan katalog secara eksplisit, dan bandingkan dengan engine indikatif Froyek tanpa perlu persetujuan korpus."
        right={
          <Badge tone="green">
            <ShieldCheck className="h-3 w-3" /> Mode Privat (private_only · Aturan U1)
          </Badge>
        }
      />

      {/* Stepper 3 Langkah F-U1 */}
      <div className="mb-5 grid gap-2 sm:grid-cols-3" role="tablist" aria-label="Langkah analisa upload RAB">
        {[
          { num: 1 as const, label: "1. Unggah & Parameter Proyek" },
          { num: 2 as const, label: "2. Konfirmasi Pemetaan (U9)" },
          { num: 3 as const, label: "3. Hasil Engine & Analisa Selisih" },
        ].map((item) => {
          const enabled =
            item.num === 1 ||
            (item.num === 2 && Boolean(mapping)) ||
            (item.num === 3 && Boolean(report));
          return (
            <button
              key={item.num}
              type="button"
              role="tab"
              aria-selected={step === item.num}
              disabled={!enabled}
              onClick={() => enabled && setStep(item.num)}
              className={cn(
                "flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 py-2 text-left text-[12px] font-bold transition-colors",
                step === item.num
                  ? "border-[#a7d7c6] bg-[#eaf7f1] text-[#064E3B]"
                  : enabled
                    ? "border-line bg-white text-ink hover:bg-[#f7faf8]"
                    : "cursor-not-allowed border-line bg-[#f8faf9] text-label opacity-65",
              )}
            >
              <span>{item.label}</span>
              {step > item.num && <CheckCircle2 className="h-4 w-4 text-accent" />}
            </button>
          );
        })}
      </div>

      {/* LANGKAH 1: UNGGAH & PARAMETER PROYEK */}
      {step === 1 && (
        <div className="space-y-4">
          <Card className="p-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleSelectedFile(f);
              }}
              className={cn(
                "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors",
                dragOver
                  ? "border-accent bg-[#eef8f2]"
                  : "border-[#cfdcd6] bg-[#fbfdfc]",
              )}
            >
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-white text-accent">
                <FileUp className="h-5 w-5" />
              </span>
              <p className="text-[14px] font-extrabold text-ink">
                Jatuhkan berkas RAB Anda di sini atau pilih dari perangkat
              </p>
              <p className="mt-1 text-[12px] text-muted">
                Mendukung <strong>.csv</strong>, <strong>.txt</strong>,{" "}
                <strong>.xlsx / .xls</strong>, dan <strong>.pdf</strong> (maks. 15 MB).
                Analisis berjalan penuh secara privat tanpa syarat berbagi data.
              </p>
              <input
                ref={fileInputRef}
                id="rab-upload-file-input"
                aria-label="Pilih berkas RAB (.csv, .xlsx, .pdf)"
                type="file"
                accept=".csv,.txt,.tsv,.xlsx,.xls,.pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSelectedFile(f);
                  e.target.value = "";
                }}
              />
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  {parsing ? "Membaca berkas…" : "Pilih Berkas RAB"}
                </Button>
              </div>
            </div>

            {parseError && (
              <div className="mt-4">
                <ErrorState message={parseError} />
              </div>
            )}

            {parsedDoc && (
              <div className="mt-4 space-y-3 rounded-2xl border border-[#d7e7df] bg-[#f7fbf9] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 text-accent" />
                  <strong className="text-[13px] text-ink">{parsedDoc.fileName}</strong>
                  <Badge tone="green">{parsedDoc.fileFormat}</Badge>
                  <Badge tone="blue">
                    parseMethod: {parsedDoc.metadata?.parseMethod ?? parsedDoc.fileFormat}
                  </Badge>
                  {parsedDoc.selectedSheet && (
                    <Badge tone="neutral">Sheet: {parsedDoc.selectedSheet}</Badge>
                  )}
                  {parsedDoc.pageCount !== undefined && (
                    <Badge tone="neutral">{parsedDoc.pageCount} halaman</Badge>
                  )}
                  <Badge tone="green">Anti-double-counting aktif</Badge>
                </div>

                {parsedDoc.metadata?.requiresOcr === "true" && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-[11.5px] text-[#92400e]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <strong>Perhatian OCR:</strong> PDF ini terdeteksi minim teks tertanam
                      (kemungkinan hasil pindai gambar). Baris yang terbaca mungkin belum
                      lengkap.
                    </div>
                  </div>
                )}

                {parsedDoc.warnings.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-[#8b621d]">
                    {parsedDoc.warnings.map((w, idx) => (
                      <li key={idx}>• {w}</li>
                    ))}
                  </ul>
                )}

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-line bg-white p-3">
                    <p className="text-[10px] font-bold uppercase text-label">Item Terbaca</p>
                    <p className="mt-1 text-[16px] font-extrabold text-ink">
                      {parsedItemCount} baris
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-white p-3">
                    <p className="text-[10px] font-bold uppercase text-label">
                      Jumlah Item (computedItemsSum)
                    </p>
                    <p className="mt-1 text-[15px] font-extrabold text-ink">
                      {rupiah(parsedDoc.computedItemsSum)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-white p-3">
                    <p className="text-[10px] font-bold uppercase text-label">
                      Subtotal Tercetak
                    </p>
                    <p className="mt-1 text-[15px] font-extrabold text-ink">
                      {parsedDoc.declaredSubtotal !== undefined
                        ? rupiah(parsedDoc.declaredSubtotal)
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-white p-3">
                    <p className="text-[10px] font-bold uppercase text-label">
                      Grand Total Tercetak
                    </p>
                    <p className="mt-1 text-[15px] font-extrabold text-ink">
                      {parsedDoc.declaredGrandTotal !== undefined
                        ? rupiah(parsedDoc.declaredGrandTotal)
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <Eyebrow>Parameter Proyek Pembanding</Eyebrow>
            <h2 className="mt-1 text-[16px] font-extrabold text-ink">
              Lengkapi konteks bangunan agar engine menghasilkan pembanding yang relevan
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Nama Proyek (opsional)" htmlFor="upload-project-name">
                <input
                  id="upload-project-name"
                  className={inputClass}
                  value={params.projectName ?? ""}
                  onChange={(e) => setParams({ ...params, projectName: e.target.value })}
                  placeholder="Contoh: Rumah Tipe 70 Minahasa"
                />
              </Field>

              <Field label="Lokasi / Kab-Kota" htmlFor="upload-location">
                <input
                  id="upload-location"
                  list="upload-location-options"
                  className={inputClass}
                  value={params.location}
                  onChange={(e) => setParams({ ...params, location: e.target.value })}
                />
                <datalist id="upload-location-options">
                  {LOCATION_SUGGESTIONS.map((loc) => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>
              </Field>

              <Field label="Tipe Dokumen" htmlFor="upload-doc-type">
                <select
                  id="upload-doc-type"
                  className={inputClass}
                  value={params.docType}
                  onChange={(e) =>
                    setParams({ ...params, docType: e.target.value as CorpusDocType })
                  }
                >
                  <option value="rab_perencanaan">RAB Perencanaan / Penawaran</option>
                  <option value="realisasi_lapangan">Realisasi Lapangan</option>
                </select>
              </Field>

              <Field label="Luas Bangunan (m²)" htmlFor="upload-area">
                <input
                  id="upload-area"
                  type="number"
                  min={18}
                  max={500}
                  className={inputClass}
                  value={params.area}
                  onChange={(e) =>
                    setParams({ ...params, area: Math.max(18, Number(e.target.value) || 18) })
                  }
                />
              </Field>

              <Field label="Luas Tanah (m²)" htmlFor="upload-land-area">
                <input
                  id="upload-land-area"
                  type="number"
                  min={18}
                  max={2000}
                  className={inputClass}
                  value={params.landArea ?? 108}
                  onChange={(e) =>
                    setParams({
                      ...params,
                      landArea: Math.max(18, Number(e.target.value) || 18),
                    })
                  }
                />
              </Field>

              <Field label="Jumlah Lantai" htmlFor="upload-floors">
                <select
                  id="upload-floors"
                  className={inputClass}
                  value={params.floors}
                  onChange={(e) =>
                    setParams({ ...params, floors: Number(e.target.value) || 1 })
                  }
                >
                  <option value={1}>1 Lantai</option>
                  <option value={2}>2 Lantai</option>
                  <option value={3}>3 Lantai</option>
                </select>
              </Field>

              <Field label="Kamar Tidur" htmlFor="upload-bedrooms">
                <input
                  id="upload-bedrooms"
                  type="number"
                  min={1}
                  max={10}
                  className={inputClass}
                  value={params.bedrooms ?? 2}
                  onChange={(e) =>
                    setParams({ ...params, bedrooms: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </Field>

              <Field label="Kamar Mandi" htmlFor="upload-bathrooms">
                <input
                  id="upload-bathrooms"
                  type="number"
                  min={1}
                  max={8}
                  className={inputClass}
                  value={params.bathrooms ?? 1}
                  onChange={(e) =>
                    setParams({ ...params, bathrooms: Math.max(1, Number(e.target.value) || 1) })
                  }
                />
              </Field>

              <Field label="Kelas Finishing" htmlFor="upload-finishing">
                <select
                  id="upload-finishing"
                  className={inputClass}
                  value={params.finishing}
                  onChange={(e) =>
                    setParams({ ...params, finishing: e.target.value as Finishing })
                  }
                >
                  {Object.entries(FINISHING_LABEL).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Tipe Atap" htmlFor="upload-roof">
                <select
                  id="upload-roof"
                  className={inputClass}
                  value={params.roofType ?? "pelana"}
                  onChange={(e) =>
                    setParams({ ...params, roofType: e.target.value as RoofType })
                  }
                >
                  <option value="pelana">Pelana</option>
                  <option value="perisai">Perisai</option>
                  <option value="limasan">Limasan</option>
                  <option value="datar">Dak Beton / Datar</option>
                </select>
              </Field>

              <Field label="Jenis Tanah" htmlFor="upload-soil">
                <select
                  id="upload-soil"
                  className={inputClass}
                  value={params.soil ?? "sedang"}
                  onChange={(e) => setParams({ ...params, soil: e.target.value as Soil })}
                >
                  <option value="baik">Tanah Keras / Baik</option>
                  <option value="sedang">Tanah Sedang</option>
                  <option value="buruk">Tanah Lunak / Buruk</option>
                </select>
              </Field>

              <Field label="Pondasi" htmlFor="upload-foundation">
                <select
                  id="upload-foundation"
                  className={inputClass}
                  value={params.foundation ?? "batu_kali"}
                  onChange={(e) =>
                    setParams({ ...params, foundation: e.target.value as Foundation })
                  }
                >
                  <option value="batu_kali">Batu Kali Menerus</option>
                  <option value="footplat">Footplat / Telapak</option>
                  <option value="cerucuk">Cerucuk / Tiang Pancang</option>
                </select>
              </Field>

              <Field label="O&P / Jasa Kontraktor (%)" htmlFor="upload-profit">
                <input
                  id="upload-profit"
                  type="number"
                  min={0}
                  max={40}
                  step="0.5"
                  className={inputClass}
                  value={params.profitPercent ?? 10}
                  onChange={(e) =>
                    setParams({
                      ...params,
                      profitPercent: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </Field>

              <Field label="PPN (%)" htmlFor="upload-ppn-pct">
                <input
                  id="upload-ppn-pct"
                  type="number"
                  min={0}
                  max={20}
                  step="0.5"
                  className={inputClass}
                  value={params.ppnPercent ?? 11}
                  disabled={params.ppnIncluded === false}
                  onChange={(e) =>
                    setParams({
                      ...params,
                      ppnPercent: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </Field>

              <div className="flex flex-col justify-center gap-2 pt-2 text-[12px] font-semibold text-ink">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(params.carport)}
                    onChange={(e) => setParams({ ...params, carport: e.target.checked })}
                  />
                  Sertakan Carport
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={params.ppnIncluded !== false}
                    onChange={(e) =>
                      setParams({
                        ...params,
                        ppnIncluded: e.target.checked,
                        ppnEnabled: e.target.checked,
                      })
                    }
                  />
                  Termasuk PPN 11%
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(params.overheadIncludedInUnitPrices)}
                    onChange={(e) =>
                      setParams({ ...params, overheadIncludedInUnitPrices: e.target.checked })
                    }
                  />
                  O&amp;P termasuk di harga satuan
                </label>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-[11.5px] text-muted">
                {parsedDoc
                  ? `${parsedItemCount} baris item siap dipetakan ke katalog AHSP.`
                  : "Unggah berkas RAB terlebih dahulu untuk melanjutkan ke pemetaan item."}
              </p>
              <Button
                type="button"
                disabled={!parsedDoc || parsedItemCount === 0}
                onClick={() => void handleGoStep2()}
              >
                Lanjut ke Konfirmasi Pemetaan <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>

          {uploadSessions.length > 0 && (
            <Card className="p-4">
              <Eyebrow tone="muted">Riwayat Unggahan Lokal</Eyebrow>
              <div className="mt-2 space-y-2">
                {uploadSessions.slice(0, 5).map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-[#fbfdfc] px-3 py-2 text-[12px]"
                  >
                    <div>
                      <strong className="text-ink">{s.fileName}</strong>
                      <span className="ml-2 text-[11px] text-muted">
                        {s.fileFormat} · {s.parsed.rows.filter((r) => r.kind === "item").length} item
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setParsedDoc(s.parsed);
                        setParams(s.params ?? defaultParamsFromDoc(s.parsed));
                        setMapping(s.mapping ?? null);
                        setReport(s.report ?? null);
                        setSessionId(s.id);
                        setLinkedProjectId(s.linkedProjectId ?? "");
                        setSessionStatus(s.status);
                        setAnonymization(s.anonymization ?? null);
                        setConsent(s.consent ?? null);
                        setCandidate(s.candidate ?? null);
                        setRawDeletedAt(s.rawDeletedAt ?? null);
                        setSelectedTier(s.consent?.tier ?? "private_only");
                        setCheckedOptIn(false);
                        setPreviewOpen(false);
                        setCheckedPreviewed(false);
                        setStep(s.report ? 3 : s.mapping ? 2 : 1);
                      }}
                    >
                      Buka Sesi
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* LANGKAH 2: LAYAR KONFIRMASI PEMETAAN (ATURAN U9) */}
      {step === 2 && mapping && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-3.5">
              <Eyebrow tone="muted">Total Baris Item</Eyebrow>
              <p className="mt-1 text-[20px] font-extrabold text-ink">
                {mapping.metrics.totalItemRows}
              </p>
            </Card>
            <Card className="p-3.5">
              <Eyebrow tone="accent">Keyakinan Tinggi</Eyebrow>
              <p className="mt-1 text-[20px] font-extrabold text-ink">
                {mapping.metrics.tinggiCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <Eyebrow tone="muted">Menunggu Konfirmasi U9</Eyebrow>
              <p className="mt-1 text-[20px] font-extrabold text-[#b45309]">
                {pendingConfirmCount}
              </p>
            </Card>
            <Card className="p-3.5">
              <Eyebrow tone="finance">Cakupan Nilai</Eyebrow>
              <p className="mt-1 text-[20px] font-extrabold text-ink">
                {Math.round(mapping.metrics.coverageByValue * 100)}%
              </p>
            </Card>
          </div>

          <div
            role="note"
            className="flex items-start gap-2.5 rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-3.5 text-[11.5px] leading-5 text-[#92400e]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>Aturan U9 — Konfirmasi Eksplisit:</strong> Baris berkeyakinan sedang, rendah,
              atau tak terpetakan ditandai <em>Belum dikonfirmasi</em> dan tidak dimasukkan ke
              pencocokan item terkonfirmasi sebelum Anda setujui atau tentukan{" "}
              <code>Biarkan tak terpetakan (null)</code>.
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#f9fcfa] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={mappingFilter === "all" ? "primary" : "secondary"}
                  onClick={() => setMappingFilter("all")}
                >
                  Semua Baris ({mapping.rows.length})
                </Button>
                <Button
                  size="sm"
                  variant={mappingFilter === "needs_confirmation" ? "primary" : "secondary"}
                  onClick={() => setMappingFilter("needs_confirmation")}
                >
                  Perlu Konfirmasi ({pendingConfirmCount})
                </Button>
              </div>
              <p className="text-[11px] text-muted">
                Pilih item katalog pada dropdown untuk mengonfirmasi baris.
              </p>
            </div>

            {visibleMappingRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  compact
                  icon={<CheckCircle2 className="h-5 w-5" />}
                  title="Tidak ada baris yang menunggu konfirmasi"
                  description="Semua baris pada filter ini sudah terkonfirmasi."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-left text-[11.5px]">
                  <thead>
                    <tr className="border-b border-line bg-[#fbfdfc] text-[10px] font-extrabold uppercase tracking-[0.06em] text-label">
                      <th className="px-3 py-2.5">Uraian Asli</th>
                      <th className="px-2.5 py-2.5">Sat</th>
                      <th className="px-2.5 py-2.5 text-right">Vol</th>
                      <th className="px-2.5 py-2.5 text-right">Harga Satuan</th>
                      <th className="px-2.5 py-2.5 text-right">Jumlah</th>
                      <th className="px-3 py-2.5">Pita &amp; Skor</th>
                      <th className="px-3 py-2.5">Usulan &amp; Alasan</th>
                      <th className="px-3 py-2.5">Konfirmasi Katalog (U9)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef2f0]">
                    {visibleMappingRows.map((row) => {
                      const candidateIds = new Set(row.candidates.map((c) => c.workItemId));
                      const extraWorkItems = state.catalog.workItems.filter(
                        (w) => !candidateIds.has(w.id),
                      );
                      return (
                        <tr key={row.rowIndex} data-testid={`mapping-row-${row.rowIndex}`}>
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-ink">{row.sourceRow.uraian}</span>
                            {row.sourceRow.paketHint && (
                              <span className="block text-[10px] text-label">
                                {row.sourceRow.paketHint}
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2.5 text-muted">
                            {row.sourceRow.satuan || "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-right">
                            {row.sourceRow.volume !== undefined
                              ? numberId(row.sourceRow.volume, 2)
                              : "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-right">
                            {row.sourceRow.hargaSatuan !== undefined
                              ? shortRupiah(row.sourceRow.hargaSatuan)
                              : "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-semibold">
                            {row.sourceRow.jumlah !== undefined
                              ? rupiah(row.sourceRow.jumlah)
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5">
                            <Badge tone={BAND_TONE[row.band]}>
                              {BAND_LABEL[row.band]} · {Math.round(row.confidence * 100)}%
                            </Badge>
                            {row.needsConfirmation && !row.userConfirmed ? (
                              <span className="mt-1 block text-[10px] font-bold text-[#b45309]">
                                Belum dikonfirmasi
                              </span>
                            ) : (
                              <span className="mt-1 block text-[10px] font-bold text-accent">
                                {row.userConfirmed ? "Dikonfirmasi user" : "Terpetakan otomatis"}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-mono text-[10.5px] font-bold text-ink">
                              {row.workItemId ?? "— (null)"}
                            </span>
                            {row.matchedUraian && (
                              <span className="block text-[10.5px] text-muted">
                                {row.matchedUraian}
                              </span>
                            )}
                            {row.matchReasons.length > 0 && (
                              <span className="block text-[10px] text-label">
                                {row.matchReasons.slice(0, 2).join(" · ")}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-col gap-1.5">
                              <select
                                aria-label={`Konfirmasi pemetaan baris ${row.rowIndex}: ${row.sourceRow.uraian}`}
                                className="h-9 min-w-[210px] rounded-lg border border-line bg-white px-2 text-[11px] font-medium text-ink"
                                value={row.workItemId ?? "__NULL__"}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  handleConfirmRow(
                                    row.rowIndex,
                                    val === "__NULL__" ? null : val,
                                  );
                                }}
                              >
                                <option value="__NULL__">Biarkan tak terpetakan (null)</option>
                                {row.candidates.length > 0 && (
                                  <optgroup label="Usulan Katalog Teratas">
                                    {row.candidates.map((cand) => (
                                      <option key={cand.workItemId} value={cand.workItemId}>
                                        {cand.workItemId} — {cand.uraian} ({Math.round(cand.score * 100)}%)
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="Seluruh Item Katalog">
                                  {extraWorkItems.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.id} — {w.uraian} ({w.satuan})
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              {row.needsConfirmation && !row.userConfirmed && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="min-h-[30px] px-2 text-[11px]"
                                  onClick={() => handleConfirmRow(row.rowIndex, row.workItemId)}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  {row.workItemId ? "Setujui Usulan" : "Konfirmasi Tak Terpetakan"}
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" /> Kembali ke Langkah 1
            </Button>
            <Button onClick={() => void handleGenerateAnalysis()}>
              <Sparkles className="h-4 w-4" /> Generate Engine &amp; Analisa Selisih
            </Button>
          </div>
        </div>
      )}

      {/* LANGKAH 3: HASIL GENERATE ENGINE & ANALISA SELISIH */}
      {step === 3 && report && (
        <div className="space-y-4">
          <RabUploadReportView
            report={report}
            fileName={parsedDoc?.fileName}
            fileFormat={parsedDoc?.fileFormat}
          />

            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <Eyebrow>Tautkan ke Proyek RAB</Eyebrow>
                  <p className="mt-1 text-[12px] text-muted">
                    Simpan hasil analisa ini ke proyek baru atau proyek yang sudah ada agar dapat
                    ditinjau kapan saja pada tab <strong>Analisa Upload</strong> di Detail RAB.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {projects.filter((p) => !p.archived).length > 0 && (
                    <select
                      aria-label="Pilih proyek tujuan penautan"
                      className="h-10 rounded-xl border border-line bg-white px-3 text-[12px] font-medium text-ink"
                      value={linkedProjectId}
                      onChange={(e) => setLinkedProjectId(e.target.value)}
                    >
                      <option value="">Buat proyek pembanding baru</option>
                      {projects
                        .filter((p) => !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            Tautkan ke: {p.name}
                          </option>
                        ))}
                    </select>
                  )}
                  <Button onClick={() => void handleLinkAndOpenRabDetail()}>
                    <FolderPlus className="h-4 w-4" />
                    Buat/Tautkan ke Proyek &amp; Buka Analisa di Detail RAB
                  </Button>
                </div>
              </div>
            </Card>

            {/* Panel Opsional Kontribusi Korpus (F-U2 — Aturan U1, U2, U3, U6, U8) */}
            <Card className="space-y-4 p-5" data-testid="u4-corpus-panel">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Eyebrow tone="muted">Opsional · Kontribusi Korpus Teranonimisasi (F-U2)</Eyebrow>
                  <h3 className="mt-1 text-[15px] font-extrabold text-ink">
                    Bagikan Data Teknis Teranonimisasi (Sukarela &amp; Terpisah dari Layanan)
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span data-testid="u4-legal-status-badge">
                    <Badge tone="amber">{LEGAL_REVIEW_STATUS}</Badge>
                  </span>
                  <span data-testid="u4-session-status">
                    <Badge
                      tone={
                        sessionStatus === "aktif"
                          ? "green"
                          : sessionStatus === "kandidat" || sessionStatus === "tervalidasi"
                            ? "blue"
                            : sessionStatus === "dicabut" || sessionStatus === "ditolak"
                              ? "red"
                              : "neutral"
                      }
                    >
                      Status: {sessionStatus}
                    </Badge>
                  </span>
                </div>
              </div>

              {/* Banner Penanda Hukum U8 */}
              <div
                role="note"
                data-testid="u4-legal-review-banner"
                className="rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3.5 text-[11.5px] leading-5 text-[#92400e]"
              >
                <p className="flex items-start gap-2 font-bold">
                  <Scale className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{LEGAL_REVIEW_MARKER}</span>
                </p>
                <p className="mt-1.5 text-[11px] font-medium text-[#7c5314]">
                  {SEPARATED_FROM_TOS_NOTICE}
                </p>
              </div>

              {/* Status aktif atau dicabut */}
              {consent && isConsentActiveForCorpus(consent) ? (
                <div
                  data-testid="u4-active-consent-card"
                  className="space-y-3 rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[13px] font-extrabold text-[#1e3a8a]">
                        Persetujuan Aktif ·{" "}
                        {candidate?.status === "ditolak"
                          ? "Ditolak Cek Otomatis (bukan aktif publik)"
                          : candidate?.status === "aktif"
                            ? "Aktif di Korpus"
                            : "Kandidat Tervalidasi Menunggu Moderasi Admin (bukan aktif publik)"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#1e40af]">
                        Tingkat: <strong>{consent.tier}</strong> · Versi:{" "}
                        <code>{consent.consentTextVersion}</code> · Disetujui:{" "}
                        <span>{consent.consentedAt}</span>
                      </p>
                      {candidate && (
                        <div className="mt-2 space-y-1 text-[11px] text-[#1e3a8a]" data-testid="u5-candidate-summary">
                          <p>
                            Split deterministik (read-only):{" "}
                            <strong data-testid="u5-assigned-split">{candidate.assignedSplit}</strong> · Lolos cek otomatis:{" "}
                            <strong>{candidate.validation.eligible ? "Ya" : "Tidak"}</strong>
                            {candidate.duplicateOfCaseId ? ` · Duplikat dari ${candidate.duplicateOfCaseId}` : ""}
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {candidate.validation.checks.map((chk) => (
                              <span
                                key={chk.code}
                                title={chk.message}
                                className={cn(
                                  "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                  chk.passed
                                    ? "bg-[#dcfce7] text-[#166534]"
                                    : "bg-[#fee2e2] text-[#991b1b]",
                                )}
                              >
                                {chk.name}: {chk.passed ? "OK" : "Gagal"}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {consent.previewPayloadSha256 && (
                        <p className="mt-0.5 font-mono text-[10px] text-[#1e40af]">
                          SHA-256 pratinjau: {consent.previewPayloadSha256}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={() => void handleRevokeCorpusConsent()}
                    >
                      Cabut Persetujuan Sekarang
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {consent?.revokedAt && (
                    <div
                      data-testid="u4-revoked-banner"
                      className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-[11.5px] text-[#991b1b]"
                    >
                      <strong>Persetujuan telah dicabut</strong> pada {consent.revokedAt} (
                      {consent.revocationReason}). Status sesi menjadi <code>dicabut</code> — masuk
                      korpus aktif:{" "}
                      <strong>
                        {
                          filterActiveContributedRecords([
                            { status: sessionStatus, consent },
                          ]).length
                        }
                      </strong>
                      .
                    </div>
                  )}

                  {/* Pilihan 3 Tingkat (CONSENT_TIER_OPTIONS) */}
                  <div className="space-y-2" role="radiogroup" aria-label="Pilihan tingkat persetujuan korpus">
                    {CONSENT_TIER_OPTIONS.map((opt) => (
                      <label
                        key={opt.tier}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
                          selectedTier === opt.tier
                            ? "border-[#a7d7c6] bg-[#f4fbf7]"
                            : "border-line bg-white hover:bg-[#fafcfb]",
                        )}
                      >
                        <input
                          type="radio"
                          name="u4-consent-tier"
                          value={opt.tier}
                          checked={selectedTier === opt.tier}
                          onChange={() => {
                            setSelectedTier(opt.tier);
                            setConsentError(null);
                            if (opt.tier === "private_only") {
                              setCheckedOptIn(false);
                              setCheckedPreviewed(false);
                            }
                          }}
                          className="mt-1"
                        />
                        <div className="min-w-0 flex-1 text-[11.5px]">
                          <p className="font-bold text-ink">{opt.title}</p>
                          <p className="mt-0.5 leading-4 text-muted">{opt.description}</p>
                          {opt.dataShared.length > 0 && (
                            <p className="mt-1 text-[10.5px] text-[#047857]">
                              Dibagikan (teranonimisasi): {opt.dataShared.join(" · ")}
                            </p>
                          )}
                        </div>
                      </label>
                    ))}
                  </div>

                  {/* Checkbox 1: Opt-In Sukarela Terpisah dari ToS (tidak tercentang bawaan) */}
                  <label className="flex items-start gap-2.5 rounded-xl border border-line bg-[#fbfdfc] p-3 text-[12px] font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={checkedOptIn}
                      onChange={(e) => {
                        setCheckedOptIn(e.target.checked);
                        setConsentError(null);
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      Saya menyetujui secara sukarela (opt-in) kontribusi data teknis
                      teranonimisasi untuk berkas ini, terpisah dari Syarat Layanan Froyek.
                    </span>
                  </label>

                  {/* Tombol & Section Pratinjau Data Persis */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleOpenConsentPreview}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {previewOpen ? "Segarkan Pratinjau Data Persis" : "Lihat Pratinjau Data Persis"}
                    </Button>
                  </div>

                  {activeConsentPreview && (
                    <div
                      data-testid="u4-consent-preview"
                      className="space-y-3 rounded-2xl border border-[#d7e7df] bg-[#f8fcfa] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-[13px] text-ink">
                          Pratinjau Payload Persis yang Akan Disimpan ({activeConsentPreview.preview.tier})
                        </strong>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="blue">
                            Lokasi kasar: {activeConsentPreview.preview.lokasiKabKota},{" "}
                            {activeConsentPreview.preview.provinsi}
                          </Badge>
                          <span data-testid="u4-leak-count-badge">
                            <Badge tone={activeConsentPreview.preview.leakCount === 0 ? "green" : "red"}>
                              Kebocoran PII (leakCount): {activeConsentPreview.preview.leakCount}
                            </Badge>
                          </span>
                        </div>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-3 text-[11.5px]">
                        <div className="rounded-xl border border-line bg-white p-2.5">
                          <p className="text-[10px] font-bold uppercase text-label">Item &amp; Total</p>
                          <p className="mt-0.5 font-bold text-ink">
                            {activeConsentPreview.preview.itemCount} item teknis ·{" "}
                            {rupiah(activeConsentPreview.preview.totalRab)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-line bg-white p-2.5">
                          <p className="text-[10px] font-bold uppercase text-label">PII Dibersihkan</p>
                          <p className="mt-0.5 font-bold text-ink">
                            {activeConsentPreview.anonymization.redactionSummary.totalRedacted}{" "}
                            redaksi (lokasi &amp; teks bebas)
                          </p>
                        </div>
                        <div className="rounded-xl border border-line bg-white p-2.5">
                          <p className="text-[10px] font-bold uppercase text-label">Retensi Berkas Asli</p>
                          <p className="mt-0.5 text-[10.5px] text-muted">
                            Tetap privat di <code>{activeConsentPreview.preview.rawFileBucket}</code>{" "}
                            atau lokal saja; bisa dihapus kapan saja.
                          </p>
                        </div>
                      </div>

                      <p className="text-[11px] leading-4 text-muted">
                        {activeConsentPreview.preview.rawFileRetentionPolicy}
                      </p>

                      <pre
                        data-testid="u4-consent-preview-json"
                        className="max-h-56 overflow-auto rounded-xl border border-line bg-white p-3 font-mono text-[10.5px] leading-4 text-ink"
                      >
                        {activeConsentPreview.preview.payloadJson}
                      </pre>

                      {/* Checkbox 2: Konfirmasi telah memeriksa pratinjau */}
                      <label className="flex items-start gap-2.5 rounded-xl border border-line bg-white p-3 text-[12px] font-semibold text-ink">
                        <input
                          type="checkbox"
                          checked={checkedPreviewed}
                          onChange={(e) => {
                            setCheckedPreviewed(e.target.checked);
                            setConsentError(null);
                          }}
                          className="mt-0.5"
                        />
                        <span>
                          Saya telah memeriksa pratinjau data persis di atas dan memastikan tidak
                          ada informasi pribadi yang ikut tersimpan.
                        </span>
                      </label>
                    </div>
                  )}

                  {consentError && <ErrorState message={consentError} />}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="text-[10.5px] text-label">
                      Versi naskah: <code>{CONSENT_TEXT_VERSION}</code>
                    </span>
                    <Button
                      type="button"
                      disabled={
                        selectedTier === "private_only" ||
                        !checkedOptIn ||
                        !activeConsentPreview ||
                        !checkedPreviewed ||
                        activeConsentPreview.preview.leakCount > 0
                      }
                      onClick={() => void handleConfirmCorpusConsent()}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Konfirmasi Persetujuan Kontribusi Korpus
                    </Button>
                  </div>
                </>
              )}

              {/* Kontrol Hapus Berkas Asli kapan saja */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <div className="text-[11px] text-muted">
                  <Layers className="mr-1 inline h-3.5 w-3.5 align-text-bottom" />
                  Berkas mentah ({parsedDoc?.fileName}) tidak pernah dikirim ke korpus.
                  {rawDeletedAt && (
                    <span data-testid="u4-raw-deleted-badge" className="ml-2 inline-block">
                      <Badge tone="green">
                        Berkas asli dihapus pada {rawDeletedAt}
                      </Badge>
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={Boolean(rawDeletedAt) || deletingRaw}
                  onClick={() => void handleDeleteRawFile()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {rawDeletedAt ? "Berkas Asli Dihapus" : "Hapus Berkas Asli"}
                </Button>
              </div>
            </Card>

          <div className="flex justify-start">
            <Button variant="secondary" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" /> Kembali ke Konfirmasi Pemetaan
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
