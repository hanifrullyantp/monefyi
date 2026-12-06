import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { ActualRecord, Finishing } from "../../data/types";
import type { CalibrationReport } from "../../integration/engineClient";
import { CONFIG, FINISHING_LABEL, PACKAGE_LABELS } from "../../data/config";
import {
  REALISASI_CSV_TEMPLATE,
  REALISASI_JSON_TEMPLATE,
  T1_MIN_PROJECTS_PER_REGION,
  actualTotalOf,
  buildVerifiedRealisasiPayload,
  isVerifiedRealisasiRecord,
  parseRealisasiImport,
  rabTotalOf,
  summarizeCalibrationReadiness,
} from "../../integration/actualsExchange";
import { downloadText } from "../../integration/exporters";
import { useEstimator, useRab } from "../context";
import { Badge, Button, Card, EmptyState, Eyebrow, Field, inputClass } from "../components";
import { ScreenTitle } from "../Shell";
import { formatDate, numberId, rupiah, shortRupiah } from "../format";
import { cn } from "../../utils/cn";

type InputMode = "mandiri" | "estimator";

const LOCATION_SUGGESTIONS = Array.from(
  new Set([
    ...Object.keys(CONFIG.regionIndex).filter((k) => k !== "Lainnya"),
    "Padang",
    "Palembang",
    "Pontianak",
    "Banjarmasin",
    "Samarinda",
    "Malang",
    "Cimahi",
    "Depok",
    "Pagar Alam",
  ]),
);

function parseRupiahDigits(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Math.round(Number(digits)) : 0;
}

function parsePackageMap(raw: Record<string, string>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const val = parseRupiahDigits(v);
    if (val > 0) out[k] = val;
  }
  return out;
}

export function ActualsScreen({ projectId }: { projectId?: string }) {
  const {
    projects,
    state,
    engine,
    recordActuals,
    importActuals,
    deleteActual,
    applyCalibration,
    revertCalibration,
    activeCalibration,
    toast,
  } = useEstimator();

  const active = projects.filter((p) => !p.archived);
  const [selected, setSelected] = useState(projectId ?? active[0]?.id ?? "");
  const project = active.find((p) => p.id === selected) ?? null;
  const { rab } = useRab(project);

  // Mode input: "mandiri" (default agar pemilik mudah input proyek historis) vs "estimator"
  const [mode, setMode] = useState<InputMode>(projectId ? "estimator" : "mandiri");

  // State form proyek estimator
  const [values, setValues] = useState<Record<string, string>>({});
  const [estSumber, setEstSumber] = useState("");
  const [progress, setProgress] = useState("");
  const [estError, setEstError] = useState<string | null>(null);

  // State form proyek mandiri / eksternal
  const [manName, setManName] = useState("");
  const [manLocation, setManLocation] = useState(project?.model.location || "Yogyakarta");
  const [manArea, setManArea] = useState("70");
  const [manFloors, setManFloors] = useState("1");
  const [manFinishing, setManFinishing] = useState<Finishing>("menengah");
  const [manRabTotal, setManRabTotal] = useState("");
  const [manActualTotal, setManActualTotal] = useState("");
  const [manSumber, setManSumber] = useState("");
  const [manShowPackages, setManShowPackages] = useState(false);
  const [manPackages, setManPackages] = useState<Record<string, string>>({});
  const [manError, setManError] = useState<string | null>(null);

  // State impor massal JSON/CSV
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importPreview, setImportPreview] = useState<{
    records: ActualRecord[];
    errors: string[];
    kind: "json" | "csv";
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [report, setReport] = useState<CalibrationReport | null>(null);

  useEffect(() => {
    let alive = true;
    engine
      .getCalibration()
      .then((r) => alive && setReport(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [engine, state.actuals, state.calibrations]);

  useEffect(() => {
    setValues({});
    setProgress("");
    setEstSumber("");
    setEstError(null);
  }, [selected]);

  const activeLocForSummary =
    mode === "mandiri" ? manLocation.trim() : project?.model.location?.trim() || "—";

  const readiness = useMemo(
    () => summarizeCalibrationReadiness(state.actuals, activeLocForSummary),
    [state.actuals, activeLocForSummary],
  );

  const saveEstimator = () => {
    if (!project || !rab) return;
    const perPaket = parsePackageMap(values);
    if (!Object.keys(perPaket).length) {
      setEstError("Isi minimal satu paket biaya aktual terlebih dahulu.");
      return;
    }
    if (!estSumber.trim()) {
      setEstError("Sumber / referensi dokumen wajib diisi agar proyek sah untuk kalibrasi T1.");
      return;
    }
    setEstError(null);
    const actualTotal = Object.values(perPaket).reduce((s, v) => s + v, 0);
    const record: ActualRecord = {
      id: `act-${project.id}-${Date.now()}`,
      projectId: project.id,
      projectName: project.name,
      tanggal: new Date().toISOString(),
      perPaket,
      actualTotal,
      sumber: estSumber.trim(),
      synthetic: false,
      progress: progress.trim()
        ? progress
            .split(/[,;\s]+/)
            .map(Number)
            .filter((n) => Number.isFinite(n))
        : undefined,
      estimateAtRecord: {
        total: rab.total,
        perPaket: Object.fromEntries(
          rab.packages.map((p) => [p.key, Math.round(p.amount * (rab.total / Math.max(1, rab.subtotal)))]),
        ),
      },
      context: {
        finishing: project.model.finishing,
        location: project.model.location,
        area: project.model.area,
        floors: project.model.floors,
      },
    };
    recordActuals(record);
    setValues({});
    setEstSumber("");
    setProgress("");
  };

  const manPackageMap = useMemo(() => parsePackageMap(manPackages), [manPackages]);
  const manPackageSum = useMemo(
    () => Object.values(manPackageMap).reduce((s, v) => s + v, 0),
    [manPackageMap],
  );

  const saveMandiri = () => {
    const daerah = manLocation.trim();
    const luas = Number(manArea.replace(",", "."));
    const lantai = Math.round(Number(manFloors));
    const rabTotal = parseRupiahDigits(manRabTotal);
    const typedActual = parseRupiahDigits(manActualTotal);
    const actualTotal = typedActual > 0 ? typedActual : manPackageSum;
    const sumber = manSumber.trim();

    if (!daerah) {
      setManError("Daerah / lokasi proyek wajib diisi.");
      return;
    }
    if (!Number.isFinite(luas) || luas <= 0) {
      setManError("Luas bangunan (m²) harus lebih dari 0.");
      return;
    }
    if (!Number.isFinite(lantai) || lantai < 1 || lantai > 4) {
      setManError("Jumlah lantai harus antara 1 sampai 4.");
      return;
    }
    if (rabTotal <= 0) {
      setManError("Total RAB awal (Rp) harus lebih dari 0.");
      return;
    }
    if (actualTotal <= 0) {
      setManError("Total realisasi aktual (Rp) atau rincian paket harus lebih dari 0.");
      return;
    }
    if (!sumber) {
      setManError("Sumber / referensi dokumen wajib diisi (mis. BAST, kontrak, rekap nota).");
      return;
    }

    setManError(null);
    const ts = Date.now();
    const record: ActualRecord = {
      id: `act-man-${ts}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: `ext-${ts}`,
      projectName: manName.trim() || `Proyek ${daerah} ${luas} m²`,
      tanggal: new Date().toISOString(),
      perPaket: manPackageMap,
      actualTotal,
      sumber,
      synthetic: false,
      estimateAtRecord: { total: rabTotal, perPaket: {} },
      context: {
        finishing: manFinishing,
        location: daerah,
        area: luas,
        floors: lantai,
      },
    };
    recordActuals(record);
    setManName("");
    setManRabTotal("");
    setManActualTotal("");
    setManSumber("");
    setManPackages({});
  };

  const handleExportJson = () => {
    const { payload, skippedCount } = buildVerifiedRealisasiPayload(state.actuals, projects);
    if (payload.projects.length === 0) {
      toast(
        "Belum ada proyek terverifikasi",
        "Tambahkan minimal 1 proyek realisasi non-sintetik dengan sumber sah sebelum ekspor.",
        "warning",
      );
      return;
    }
    downloadText(
      "realisasi-terverifikasi.json",
      JSON.stringify(payload, null, 2) + "\n",
      "application/json",
    );
    toast(
      "Ekspor JSON berhasil",
      `${payload.projects.length} proyek non-sintetik diekspor ke realisasi-terverifikasi.json${skippedCount > 0 ? ` (${skippedCount} belum terverifikasi dilewati)` : ""}.`,
    );
  };

  const handleParseImport = (text: string, name = "") => {
    const res = parseRealisasiImport(text, name);
    setImportPreview(res);
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setImportText(text);
    handleParseImport(text, file.name);
  };

  const handleApplyImport = () => {
    if (!importPreview || importPreview.records.length === 0) return;
    importActuals(importPreview.records);
    setImportText("");
    setImportPreview(null);
    setImportOpen(false);
  };

  const records = state.actuals.slice().reverse();

  return (
    <div className="max-w-5xl space-y-4">
      <ScreenTitle
        title="Realisasi & kalibrasi"
        subtitle="Catat atau impor proyek realisasi nyata bersumber sah untuk membuka kalibrasi lapangan T1/T2/T3. Tanpa data fiktif bawaan; kalibrasi baru aktif setelah disetujui."
        right={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setImportOpen((v) => !v)}
              aria-expanded={importOpen}
            >
              <Upload className="h-3.5 w-3.5" /> Impor JSON/CSV
            </Button>
            <Button
              size="sm"
              onClick={handleExportJson}
              disabled={readiness.verifiedRecords.length === 0}
              aria-label="Ekspor JSON realisasi terverifikasi"
            >
              <Download className="h-3.5 w-3.5" /> Ekspor JSON ({readiness.verifiedRecords.length})
            </Button>
          </div>
        }
      />

      {/* Kartu Status Kalibrasi Lapangan T1 / T2 / T3 */}
      <Card className="p-4" data-testid="calibration-tier-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-accent" />
            <Eyebrow>Status Kalibrasi Lapangan (Tier T1 / T2 / T3)</Eyebrow>
          </div>
          <span data-testid="tier-t1-status">
            <Badge tone={readiness.t1Ready ? "green" : "red"}>{readiness.t1Label}</Badge>
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {/* T1 */}
          <div className="rounded-xl border border-line bg-[#fbfdfc] p-3" data-testid="tier-t1-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-ink">Tier T1 · Dasar Daerah</span>
              <Badge tone={readiness.t1Ready ? "green" : "amber"}>
                {readiness.bestRegion?.count ?? 0}/{T1_MIN_PROJECTS_PER_REGION}
              </Badge>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e9efec]">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  readiness.t1Ready ? "bg-accent" : "bg-[#d97706]",
                )}
                style={{
                  width: `${Math.min(100, Math.round(((readiness.bestRegion?.count ?? 0) / T1_MIN_PROJECTS_PER_REGION) * 100))}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-muted">
              {readiness.t1Ready
                ? `Syarat T1 tercapai di ${readiness.bestRegion?.location} (${readiness.regionsReadyT1} daerah >= 5 proyek nyata bersumber sah).`
                : `Membutuhkan >= ${T1_MIN_PROJECTS_PER_REGION} proyek nyata non-sintetik & sumber sah di 1 daerah.`}
            </p>
          </div>

          {/* T2 */}
          <div className="rounded-xl border border-line bg-[#fbfdfc] p-3" data-testid="tier-t2-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-ink">Tier T2 · Multi-Daerah</span>
              <span data-testid="tier-t2-status">
                <Badge tone={readiness.t2Ready ? "green" : "neutral"}>{readiness.t2Label}</Badge>
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e9efec]">
              <div
                className="h-full rounded-full bg-finance transition-all"
                style={{
                  width: `${Math.min(100, Math.round((readiness.verifiedRecords.length / 10) * 100))}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-muted">
              Target T2: &gt;= 10 proyek nyata terverifikasi di &gt;= 2 daerah (masing-masing &gt;= 5 sampel).
            </p>
          </div>

          {/* T3 */}
          <div className="rounded-xl border border-line bg-[#fbfdfc] p-3" data-testid="tier-t3-card">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-ink">
                Tier T3 · {readiness.activeRegion.location}
              </span>
              <span data-testid="tier-t3-status">
                <Badge tone={readiness.activeRegion.readyT3 ? "green" : "amber"}>
                  {readiness.activeRegion.count} / {T1_MIN_PROJECTS_PER_REGION} proyek
                </Badge>
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e9efec]">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${Math.min(100, Math.round((readiness.activeRegion.count / T1_MIN_PROJECTS_PER_REGION) * 100))}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-muted">
              {readiness.activeRegion.readyT3
                ? `Target T3 tercapai untuk ${readiness.activeRegion.location} (${readiness.activeRegion.withPackagesCount} dengan rincian paket).`
                : `Tambahkan ${T1_MIN_PROJECTS_PER_REGION - readiness.activeRegion.count} proyek realisasi lagi di ${readiness.activeRegion.location} untuk kalibrasi T3.`}
            </p>
          </div>
        </div>

        {(readiness.byRegion.length > 0 ||
          readiness.unverifiedCount > 0 ||
          readiness.syntheticRejectedCount > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-[11px]">
            {readiness.byRegion.map((reg) => (
              <Badge key={reg.key} tone={reg.readyT1 ? "green" : "neutral"}>
                {reg.location}: {reg.count}/{T1_MIN_PROJECTS_PER_REGION}
              </Badge>
            ))}
            {readiness.unverifiedCount > 0 && (
              <Badge tone="amber">
                {readiness.unverifiedCount} entri tanpa sumber sah (tidak dihitung T1)
              </Badge>
            )}
            {readiness.syntheticRejectedCount > 0 && (
              <Badge tone="red">
                {readiness.syntheticRejectedCount} entri sintetik diabaikan (Rule A5)
              </Badge>
            )}
          </div>
        )}
      </Card>

      {/* Panel Impor JSON / CSV Massal */}
      {importOpen && (
        <Card className="p-4" data-testid="bulk-import-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Eyebrow>Impor Massal Proyek Realisasi (JSON / CSV)</Eyebrow>
              <p className="mt-0.5 text-[11px] text-muted">
                Mendukung JSON format <code>realisasi-terverifikasi.json</code> atau CSV kolom:{" "}
                <code>daerah,luas,lantai,finishing,rab_total,actual_total,sumber</code> (opsional:{" "}
                <code>nama_proyek,aktual_&lt;paket&gt;</code>). Data <code>synthetic: true</code> otomatis ditolak.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImportText(REALISASI_CSV_TEMPLATE);
                  setImportPreview(null);
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" /> Header CSV
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  downloadText(
                    "template-realisasi-terverifikasi.json",
                    REALISASI_JSON_TEMPLATE,
                    "application/json",
                  )
                }
              >
                Template JSON
              </Button>
              <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> Pilih berkas
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.csv,application/json,text/csv"
                className="sr-only"
                aria-label="Unggah berkas JSON atau CSV realisasi"
                onChange={(e) => void handleFileChange(e.target.files?.[0])}
              />
            </div>
          </div>

          <label htmlFor="act-import-text" className="mt-3 mb-1 block text-[11px] font-bold text-[#405160]">
            Tempel JSON atau CSV realisasi
          </label>
          <textarea
            id="act-import-text"
            aria-label="Tempel JSON atau CSV realisasi"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={6}
            spellCheck={false}
            placeholder='{"synthetic":false,"projects":[{"daerah":"Yogyakarta","luas":70,"lantai":2,"finishing":"menengah","rabTotal":350000000,"actualTotal":342000000,"sumber":"BAST #01/2026"}]}'
            className="w-full rounded-xl border border-line bg-[#fbfdfc] px-3 py-2 font-mono text-[11px] leading-5 outline-none focus:border-[#a7d7c6]"
          />

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!importText.trim()}
              onClick={() => handleParseImport(importText)}
            >
              Validasi &amp; pratinjau
            </Button>
            {importPreview && importPreview.records.length > 0 && (
              <Button size="sm" onClick={handleApplyImport}>
                <CheckCircle2 className="h-3.5 w-3.5" /> Impor {importPreview.records.length} proyek realisasi
              </Button>
            )}
          </div>

          {importPreview && (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <Badge tone={importPreview.records.length > 0 ? "green" : "neutral"}>
                  {importPreview.records.length} baris valid ({importPreview.kind.toUpperCase()})
                </Badge>
                {importPreview.errors.length > 0 && (
                  <Badge tone="red">{importPreview.errors.length} baris ditolak</Badge>
                )}
              </div>
              {importPreview.errors.length > 0 && (
                <div role="alert" className="rounded-xl border border-[#fecaca] bg-[#fef2f2] p-3 text-[11px] text-[#991b1b]">
                  <p className="flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" /> Baris tidak valid / ditolak:
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {importPreview.errors.slice(0, 8).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-2">
        {/* Kolom Kiri: Form Input Realisasi */}
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Eyebrow>Input Proyek Realisasi Nyata</Eyebrow>
            <div className="flex gap-1 rounded-xl border border-line bg-[#f7faf8] p-1">
              <button
                type="button"
                aria-pressed={mode === "mandiri"}
                onClick={() => setMode("mandiri")}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors",
                  mode === "mandiri" ? "bg-white text-ink shadow-xs" : "text-muted hover:text-ink",
                )}
              >
                Proyek Mandiri
              </button>
              <button
                type="button"
                aria-pressed={mode === "estimator"}
                onClick={() => setMode("estimator")}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors",
                  mode === "estimator" ? "bg-white text-ink shadow-xs" : "text-muted hover:text-ink",
                )}
              >
                Proyek Estimator
              </button>
            </div>
          </div>

          {mode === "mandiri" ? (
            <div className="space-y-3" data-testid="actuals-mandiri-form">
              <Field label="Nama proyek (opsional)" htmlFor="act-man-name">
                <input
                  id="act-man-name"
                  value={manName}
                  onChange={(e) => setManName(e.target.value)}
                  placeholder="mis. Rumah Pak Hendra (Kontrak 2025)"
                  className={inputClass}
                />
              </Field>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field label="Daerah / lokasi *" htmlFor="act-man-location">
                  <input
                    id="act-man-location"
                    list="act-location-list"
                    value={manLocation}
                    onChange={(e) => setManLocation(e.target.value)}
                    placeholder="mis. Yogyakarta"
                    className={inputClass}
                  />
                  <datalist id="act-location-list">
                    {LOCATION_SUGGESTIONS.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </Field>
                <Field label="Luas bangunan (m²) *" htmlFor="act-man-area">
                  <input
                    id="act-man-area"
                    inputMode="decimal"
                    value={manArea}
                    onChange={(e) => setManArea(e.target.value)}
                    placeholder="70"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field label="Jumlah lantai *" htmlFor="act-man-floors">
                  <select
                    id="act-man-floors"
                    value={manFloors}
                    onChange={(e) => setManFloors(e.target.value)}
                    className={inputClass}
                  >
                    <option value="1">1 lantai</option>
                    <option value="2">2 lantai</option>
                    <option value="3">3 lantai</option>
                  </select>
                </Field>
                <Field label="Finishing *" htmlFor="act-man-finishing">
                  <select
                    id="act-man-finishing"
                    value={manFinishing}
                    onChange={(e) => setManFinishing(e.target.value as Finishing)}
                    className={inputClass}
                  >
                    {(Object.keys(FINISHING_LABEL) as Finishing[]).map((f) => (
                      <option key={f} value={f}>
                        {FINISHING_LABEL[f]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Field label="Total RAB awal / kontrak (Rp) *" htmlFor="act-man-rab">
                  <input
                    id="act-man-rab"
                    inputMode="numeric"
                    value={manRabTotal}
                    onChange={(e) => setManRabTotal(e.target.value)}
                    placeholder="mis. 350000000"
                    className={inputClass}
                  />
                </Field>
                <Field
                  label="Total realisasi aktual (Rp) *"
                  hint={manPackageSum > 0 && !manActualTotal ? `dari paket ${shortRupiah(manPackageSum)}` : undefined}
                  htmlFor="act-man-actual"
                >
                  <input
                    id="act-man-actual"
                    inputMode="numeric"
                    value={manActualTotal}
                    onChange={(e) => setManActualTotal(e.target.value)}
                    placeholder={manPackageSum > 0 ? String(manPackageSum) : "mis. 342000000"}
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field
                label="Sumber / referensi dokumen *"
                hint="Wajib untuk verifikasi T1"
                htmlFor="act-man-sumber"
              >
                <input
                  id="act-man-sumber"
                  value={manSumber}
                  onChange={(e) => setManSumber(e.target.value)}
                  placeholder="mis. BAST Kontrak #04/2026 / Rekap Nota Proyek"
                  className={inputClass}
                />
              </Field>

              <div className="rounded-xl border border-line bg-[#fbfdfc] p-2.5">
                <button
                  type="button"
                  onClick={() => setManShowPackages((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-bold text-[#405160]"
                >
                  <span>Rincian per paket (opsional — untuk kalibrasi per paket)</span>
                  <span className="text-accent">{manShowPackages ? "Sembunyikan" : "Buka"}</span>
                </button>
                {manShowPackages && (
                  <div className="mt-2.5 space-y-1.5">
                    {Object.entries(PACKAGE_LABELS).map(([key, label]) => (
                      <div key={key} className="grid grid-cols-1 items-center gap-1 sm:grid-cols-[1fr_140px]">
                        <label htmlFor={`act-man-pkg-${key}`} className="text-[11px] text-[#405160]">
                          {label}
                        </label>
                        <input
                          id={`act-man-pkg-${key}`}
                          inputMode="numeric"
                          value={manPackages[key] ?? ""}
                          onChange={(e) =>
                            setManPackages((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          placeholder="Rp aktual"
                          className={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {manError && (
                <p role="alert" className="rounded-lg bg-[#fef2f2] px-3 py-2 text-[11px] font-medium text-[#991b1b]">
                  <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                  {manError}
                </p>
              )}

              <Button className="w-full" onClick={saveMandiri}>
                <ClipboardList className="h-4 w-4" /> Simpan proyek realisasi
              </Button>
            </div>
          ) : (
            <div data-testid="actuals-estimator-form">
              <Field label="Proyek" htmlFor="act-project">
                <select
                  id="act-project"
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                  className={inputClass}
                >
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!project || !rab ? (
                <p className="mt-3 text-[12px] text-muted">Pilih proyek.</p>
              ) : (
                <>
                  <p className="mt-3 text-[12px] text-muted">
                    Estimasi engine sekarang: <strong className="text-ink">{rupiah(rab.total)}</strong>. Isi paket yang
                    biayanya kamu ketahui (termasuk overhead &amp; PPN); paket kosong diabaikan.
                  </p>
                  <div className="mt-3">
                    <Field label="Sumber / referensi dokumen *" hint="Wajib untuk T1" htmlFor="act-est-sumber">
                      <input
                        id="act-est-sumber"
                        value={estSumber}
                        onChange={(e) => setEstSumber(e.target.value)}
                        placeholder="mis. BAST Kontrak #01/2026 / Kwitansi Akhir"
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    {rab.packages.map((p) => {
                      const est = Math.round(p.amount * (rab.total / Math.max(1, rab.subtotal)));
                      const v = parseRupiahDigits(values[p.key] ?? "");
                      const diff = v > 0 ? Math.round(((v - est) / est) * 1000) / 10 : null;
                      return (
                        <div
                          key={p.key}
                          className="grid grid-cols-1 items-center gap-1.5 sm:grid-cols-[1fr_140px] sm:gap-2"
                        >
                          <label htmlFor={`act-${p.key}`} className="text-[12px] text-[#405160]">
                            {PACKAGE_LABELS[p.key]}
                            <span className="block text-[10px] text-label">
                              estimasi {shortRupiah(est)}
                              {diff !== null && (
                                <span
                                  className={cn(
                                    "ml-1 font-bold",
                                    diff > 0 ? "text-[#b45309]" : "text-accent",
                                  )}
                                >
                                  {diff > 0 ? "+" : ""}
                                  {diff}%
                                </span>
                              )}
                            </span>
                          </label>
                          <input
                            id={`act-${p.key}`}
                            inputMode="numeric"
                            value={values[p.key] ?? ""}
                            onChange={(e) => setValues((prev) => ({ ...prev, [p.key]: e.target.value }))}
                            placeholder="Rp aktual"
                            className={inputClass}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3">
                    <Field
                      label="Progres kumulatif per minggu (%) — opsional"
                      hint="mis. 5, 14, 30"
                      htmlFor="act-progress"
                    >
                      <input
                        id="act-progress"
                        value={progress}
                        onChange={(e) => setProgress(e.target.value)}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  {estError && (
                    <p
                      role="alert"
                      className="mt-2 rounded-lg bg-[#fef2f2] px-3 py-2 text-[11px] font-medium text-[#991b1b]"
                    >
                      <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                      {estError}
                    </p>
                  )}
                  <Button
                    className="mt-3 w-full"
                    onClick={saveEstimator}
                    disabled={!Object.values(values).some((v) => parseRupiahDigits(v) > 0)}
                  >
                    <ClipboardList className="h-4 w-4" /> Simpan realisasi
                  </Button>
                </>
              )}
            </div>
          )}
        </Card>

        {/* Kolom Kanan: Usulan, Versi & Riwayat */}
        <div className="space-y-3">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Eyebrow>Usulan kalibrasi</Eyebrow>
              <Badge tone="neutral">{report?.sampleSize ?? 0} realisasi</Badge>
            </div>
            {!report || report.sampleSize === 0 ? (
              <p className="mt-2 text-[12px] text-muted">
                Belum ada data realisasi non-sintetik. Usulan muncul setelah data dimasukkan; minimal{" "}
                {CONFIG.calibration.minSample} sampel per kelompok, dan faktor disusutkan ke 1 bila sampel kecil.
              </p>
            ) : (
              <>
                <div className="mt-2 space-y-1.5">
                  {report.proposal.details.map((d) => (
                    <div
                      key={`${d.group}-${d.key}`}
                      className="rounded-lg border border-line bg-[#fbfdfc] px-2.5 py-2 text-[12px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="capitalize text-[#405160]">
                          {d.group} · {d.key} <Badge tone="neutral">{d.n} proyek</Badge>
                        </span>
                        <strong className={d.proposed === 1 ? "text-label" : "text-ink"}>
                          × {numberId(d.proposed, 3)}
                        </strong>
                      </div>
                      <p className="text-[10px] text-label">{d.reason}</p>
                    </div>
                  ))}
                </div>
                {report.proposal.details.some((d) => d.proposed !== 1) ? (
                  <Button
                    className="mt-3 w-full"
                    onClick={() =>
                      applyCalibration(report.proposal.factors, `${report.sampleSize} realisasi`)
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" /> Setujui &amp; terapkan (versi baru)
                  </Button>
                ) : (
                  <p className="mt-2 text-[11px] text-label">
                    Semua usulan = 1 (sampel belum cukup). Tidak ada yang bisa diterapkan.
                  </p>
                )}
              </>
            )}
          </Card>

          <Card className="p-4">
            <Eyebrow>Versi kalibrasi</Eyebrow>
            {state.calibrations.length === 0 ? (
              <p className="mt-2 text-[12px] text-muted">Belum ada kalibrasi. Engine memakai faktor 1.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {state.calibrations.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-[12px]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-ink">
                        {c.label}{" "}
                        <Badge tone={c.status === "aktif" ? "green" : "neutral"}>{c.status}</Badge>
                      </p>
                      <p className="text-[10px] text-label">
                        {c.basis}
                        {c.factors.sampleCounts ? ` (${c.factors.sampleCounts.total} proyek)` : ""} ·{" "}
                        {formatDate(c.createdAt)}
                      </p>
                    </div>
                    {c.id === activeCalibration?.id && (
                      <Button variant="secondary" onClick={() => revertCalibration(c.id)}>
                        <RotateCcw className="h-4 w-4" /> Batalkan
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <Eyebrow>Riwayat realisasi</Eyebrow>
              <Badge tone="neutral">{records.length} catatan</Badge>
            </div>
            {records.length === 0 ? (
              <EmptyState
                compact
                icon={<ClipboardList className="h-5 w-5" />}
                title="Belum ada data realisasi"
                description="Data realisasi hanya berasal dari input atau impor proyek nyata pengguna."
              />
            ) : (
              <div className="mt-2 space-y-1.5">
                {records.map((r) => {
                  const p = projects.find((x) => x.id === r.projectId);
                  const actTot = actualTotalOf(r);
                  const rabTot = rabTotalOf(r);
                  const diffPct =
                    rabTot > 0 ? Math.round(((actTot - rabTot) / rabTot) * 1000) / 10 : null;
                  const verified = isVerifiedRealisasiRecord(r);
                  return (
                    <div
                      key={r.id}
                      className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-[12px]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-bold text-ink">
                            {r.projectName ?? p?.name ?? r.projectId}
                          </p>
                          <Badge tone={r.synthetic ? "red" : verified ? "green" : "amber"}>
                            {r.synthetic
                              ? "Sintetik"
                              : verified
                                ? "Terverifikasi"
                                : "Perlu sumber"}
                          </Badge>
                        </div>
                        <p className="text-[10px] text-label">
                          {r.context.location} · {r.context.area} m² · {r.context.floors} lt ·{" "}
                          {FINISHING_LABEL[r.context.finishing] ?? r.context.finishing} ·{" "}
                          {formatDate(r.tanggal)}
                        </p>
                        <p className="text-[10px] text-muted">
                          RAB {shortRupiah(rabTot)} → Aktual {shortRupiah(actTot)}
                          {diffPct !== null && (
                            <span
                              className={cn(
                                "ml-1 font-bold",
                                diffPct > 0 ? "text-[#b45309]" : "text-accent",
                              )}
                            >
                              ({diffPct > 0 ? "+" : ""}
                              {diffPct}%)
                            </span>
                          )}
                          {Object.keys(r.perPaket).length > 0 &&
                            ` · ${Object.keys(r.perPaket).length} paket`}
                        </p>
                        <p className="truncate text-[10px] text-label">
                          Sumber: {r.sumber?.trim() || "— (belum diisi)"}
                        </p>
                      </div>
                      <button
                        aria-label="Hapus realisasi"
                        onClick={() => deleteActual(r.id)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line text-muted hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
