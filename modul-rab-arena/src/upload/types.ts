import type {
  CommercialProfileId,
  Finishing,
  Foundation,
  LabelRab,
  RoofType,
  SiteScope,
  Soil,
  WorkItem,
} from "../data/types";

/* ---------- Core Enums & Status Types ---------- */

export type UploadFileFormat = "csv" | "xlsx" | "pdf" | "pdf_ocr";

export type UploadLifecycleStatus =
  | "unggahan"
  | "terproses"
  | "kandidat"
  | "tervalidasi"
  | "aktif"
  | "ditolak"
  | "dicabut";

export type ConsentTier =
  | "private_only"
  | "internal_calibration"
  | "internal_plus_aggregate";

export type CorpusDocType = "rab_perencanaan" | "realisasi_lapangan";

export type ConfidenceBand = "tinggi" | "sedang" | "rendah" | "unmapped";

export type ParsedRowKind =
  | "section_header"
  | "item"
  | "subtotal"
  | "overhead"
  | "ppn"
  | "grand_total"
  | "note";

/* ---------- U1: Parsing & Format Adapters ---------- */

export interface ParsedRabRow {
  rowIndex: number;
  sourceSheet?: string;
  sourcePage?: number;
  kind: ParsedRowKind;
  kode?: string;
  uraian: string;
  satuan?: string;
  volume?: number;
  hargaSatuan?: number;
  jumlah?: number;
  paketHint?: string;
  rawCells: string[];
  rawText?: string;
  arithmeticValid?: boolean;
  arithmeticDiff?: number;
  parseConfidence?: number;
  warnings?: string[];
}

export interface ParsedSummaryRow {
  rowIndex: number;
  kind: Extract<ParsedRowKind, "subtotal" | "overhead" | "ppn" | "grand_total">;
  label: string;
  paketHint?: string;
  percent?: number;
  amount: number;
  computedAmount?: number;
  diff?: number;
  rawCells: string[];
}

export interface ParsedRabDocument {
  id: string;
  fileName: string;
  fileFormat: UploadFileFormat;
  fileSizeBytes: number;
  fileSha256: string;
  parsedAt: string;
  docType?: CorpusDocType;
  sheetNames?: string[];
  selectedSheet?: string;
  pageCount?: number;
  rows: ParsedRabRow[];
  summaries: ParsedSummaryRow[];
  declaredSubtotal?: number;
  declaredOverhead?: number;
  declaredPpn?: number;
  declaredGrandTotal?: number;
  computedItemsSum: number;
  currency: "IDR";
  metadata?: Record<string, string>;
  warnings: string[];
}

export interface XlsxAdapter {
  name: string;
  readSheets(
    buffer: ArrayBuffer | Uint8Array,
  ): Promise<{ name: string; rows: string[][] }[]>;
}

export interface PdfPageText {
  pageNumber: number;
  text: string;
  lines?: string[];
  items?: {
    text: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
  }[];
  hasEmbeddedText: boolean;
  ocrUsed?: boolean;
  confidence?: number;
}

export interface OcrProvider {
  name: string;
  isAvailable(): Promise<boolean> | boolean;
  extractTextFromImage(
    image: ArrayBuffer | Uint8Array,
    mimeType?: string,
  ): Promise<{ text: string; confidence?: number; lines?: string[] }>;
  extractPdfPages?(buffer: ArrayBuffer | Uint8Array): Promise<PdfPageText[]>;
}

/* ---------- U2: Semantic Mapping ke WorkItem Katalog ---------- */

export interface WorkItemCandidate {
  workItemId: string;
  paket: string;
  uraian: string;
  satuan: string;
  analisisId: string;
  kelasSumber: WorkItem["kelasSumber"];
  relasi?: WorkItem["relasi"];
  score: number;
  reason: string;
  matchReasons: string[];
  unitCompatible: boolean;
  unitConversionFactor?: number;
}

export interface MappedRabRow {
  rowIndex: number;
  sourceRow: ParsedRabRow;
  workItemId: string | null;
  paket: string | null;
  analisisId: string | null;
  matchedUraian?: string;
  matchedSatuan?: string;
  confidence: number;
  band: ConfidenceBand;
  needsConfirmation: boolean;
  userConfirmed: boolean;
  candidates: WorkItemCandidate[];
  unitMismatch: boolean;
  unitConversionFactor?: number;
  manualOverride?: boolean;
  manualNote?: string;
  excludedFromComparison?: boolean;
  matchReasons: string[];
}

export interface MappingMetrics {
  totalItemRows: number;
  mappedCount: number;
  unmappedCount: number;
  tinggiCount: number;
  sedangCount: number;
  rendahCount: number;
  needsConfirmationCount: number;
  unitMismatchCount: number;
  manualOverrideCount: number;
  coverageByCount: number;
  coverageByValue: number;
  mappedAmount: number;
  unmappedAmount: number;
  totalAmount: number;
  averageConfidence: number;
}

export interface MappingResult {
  documentId: string;
  catalogVersion: string;
  mappedAt: string;
  rows: MappedRabRow[];
  metrics: MappingMetrics;
  unmappedRows: MappedRabRow[];
  unmappedItems: MappedRabRow[];
  warnings: string[];
}

/* ---------- U3: Pembandingan Benchmark, Outlier & Kejujuran ---------- */

export interface UploadProjectParams {
  projectName?: string;
  location: string;
  regionCode?: string;
  area: number;
  landArea?: number;
  floors: number;
  bedrooms?: number;
  bathrooms?: number;
  finishing: Finishing;
  roofType?: RoofType;
  foundation?: Foundation;
  soil?: Soil;
  carport?: boolean;
  siteScope?: SiteScope;
  year?: number;
  docType: CorpusDocType;
  commercialProfile?: CommercialProfileId;
  overheadIncludedInUnitPrices?: boolean;
  overheadPercent?: number;
  profitPercent?: number;
  ppnIncluded?: boolean;
  ppnEnabled?: boolean;
  ppnPercent?: number;
  notes?: string;
}

export interface TotalComparison {
  userSubtotal: number;
  userTotal: number;
  engineSubtotal: number;
  engineTotal: number;
  engineP10: number;
  engineP90: number;
  diffRp: number;
  diffPct: number | null;
  withinP10P90: boolean;
}

export interface PackageDiffRow {
  paket: string;
  paketLabel: string;
  uploadedAmount: number;
  benchmarkAmount: number;
  diffAmount: number;
  diffPercent: number | null;
  uploadedSharePercent: number;
  benchmarkSharePercent: number;
  uploadedItemCount: number;
  benchmarkItemCount: number;
  unmappedAmountInPackage: number;
  status:
    | "lebih_tinggi"
    | "lebih_rendah"
    | "sejalan"
    | "hanya_unggahan"
    | "hanya_acuan";
}

export interface PackageComparisonRow extends PackageDiffRow {
  packageKey: string;
  userAmount: number;
  engineAmount: number;
  diffRp: number;
  diffPct: number | null;
  unconfirmedCountInPackage: number;
}

export interface ItemDiffRow {
  workItemId: string | null;
  paket: string;
  uraian: string;
  satuan: string;
  uploadedRowIndex?: number;
  uploadedVolume?: number;
  uploadedUnitPrice?: number;
  uploadedAmount: number;
  benchmarkVolume?: number;
  benchmarkUnitPrice?: number;
  benchmarkAmount: number;
  diffAmount: number;
  diffPercent: number | null;
  unitPriceRatio?: number | null;
  volumeRatio?: number | null;
  confidenceBand: ConfidenceBand;
  status:
    | "sesuai"
    | "lebih_mahal"
    | "lebih_murah"
    | "hanya_unggahan"
    | "tidak_terpetakan"
    | "tidak_ada_di_unggahan";
}

export interface ItemComparisonRow extends ItemDiffRow {
  workItemId: string;
  userVolume: number;
  engineVolume: number;
  userUnitPrice: number;
  engineUnitPrice: number;
  userAmount: number;
  engineAmount: number;
  diffRp: number;
  diffPct: number | null;
  confidence: number;
  userConfirmed: boolean;
  unitMismatch: boolean;
  rowIndices: number[];
}

export interface MissingInEngineItem {
  rowIndex: number;
  workItemId: string | null;
  paket: string | null;
  uraian: string;
  satuan?: string;
  volume?: number;
  unitPrice?: number;
  amount: number;
  band: ConfidenceBand;
  needsConfirmation: boolean;
  userConfirmed: boolean;
  reason: "tidak_terpetakan" | "menunggu_konfirmasi" | "tidak_aktif_di_engine";
}

export interface MissingInUserItem {
  workItemId: string;
  paket: string;
  paketLabel: string;
  uraian: string;
  satuan: string;
  engineVolume: number;
  engineUnitPrice: number;
  engineAmount: number;
}

export interface MissingItemsReport {
  missingInEngine: MissingInEngineItem[];
  missingInUser: MissingInUserItem[];
}

export interface UnitPriceOutlier {
  rowIndex: number;
  workItemId: string;
  paket: string;
  uraian: string;
  satuan: string;
  uploadedUnitPrice: number;
  benchmarkUnitPrice: number;
  ratio: number;
  diffPercent: number;
  direction: "tinggi" | "rendah";
  label: "di_atas_referensi" | "di_bawah_referensi";
  severity: "info" | "warning" | "critical";
  reason: string;
}

export interface VolumeAnomaly {
  rowIndex: number;
  workItemId: string;
  paket: string;
  uraian: string;
  satuan: string;
  uploadedVolume: number;
  benchmarkVolume: number;
  ratio: number;
  diffPercent: number;
  direction: "tinggi" | "rendah";
  severity: "info" | "warning" | "critical";
  reason: string;
}

export interface ArithmeticIssue {
  rowIndex: number;
  kind:
    | "line_mismatch"
    | "subtotal_mismatch"
    | "ppn_mismatch"
    | "grand_total_mismatch"
    | "negative_value"
    | "zero_or_missing_qty";
  uraian: string;
  expectedValue: number;
  declaredValue: number;
  diff: number;
  diffPercent: number | null;
  severity: "warning" | "error";
  message: string;
}

export interface HonestDisclaimer {
  code: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  basis?: string;
}

export interface HonestDisclaimerSummary {
  notProofUserWrong: true;
  readinessScore: number;
  maxWithoutHumanGates: number;
  engineLabel: LabelRab;
  fieldCalibrationTier: string;
  text: string;
}

export interface RabDiffReport {
  id: string;
  documentId: string;
  generatedAt: string;
  params: UploadProjectParams;
  benchmarkLabel: LabelRab;
  benchmarkEngineVersion?: string;
  readinessScore: number;
  unconfirmedMappingCount: number;
  uploadedSubtotal: number;
  uploadedGrandTotal: number;
  uploadedPerM2: number;
  benchmarkSubtotal: number;
  benchmarkTotal: number;
  benchmarkP10: number;
  benchmarkP90: number;
  benchmarkPerM2: number;
  totalDiffAmount: number;
  totalDiffPercent: number | null;
  withinP10P90: boolean;
  mappingCoverageByValue: number;
  totalComparison: TotalComparison;
  packageDiffs: PackageDiffRow[];
  packageComparisons: PackageComparisonRow[];
  itemDiffs: ItemDiffRow[];
  itemComparisons: ItemComparisonRow[];
  missingItems: MissingItemsReport;
  unitPriceOutliers: UnitPriceOutlier[];
  volumeAnomalies: VolumeAnomaly[];
  arithmeticIssues: ArithmeticIssue[];
  disclaimers: HonestDisclaimer[];
  honestDisclaimer: HonestDisclaimerSummary;
}

/* ---------- U4: Anonimisasi & Zero-PII Gate ---------- */

export type PiiCategory =
  | "nama_orang"
  | "perusahaan"
  | "telepon"
  | "email"
  | "nik_npwp"
  | "rekening"
  | "kontrak"
  | "alamat_spesifik"
  | "kop_ttd"
  | "url_internal"
  | "forbidden_term"
  | "lainnya";

export interface PiiLeakFinding {
  id: string;
  field: string;
  rowIndex?: number;
  category: PiiCategory;
  matchedSample: string;
  action: "redacted" | "flagged_manual";
  replacement?: string;
  severity: "low" | "medium" | "high";
}

export interface AnonymizedRabItem {
  workItemId: string | null;
  paket: string;
  uraianRedacted: string;
  satuan: string;
  volume: number;
  unitPrice: number;
  amount: number;
  confidenceBand: ConfidenceBand;
}

export interface AnonymizedRabCandidate {
  caseId: string;
  candidateHash: string;
  contentFingerprint: string;
  sourceFileSha256: string;
  docType: CorpusDocType;
  lokasiKabKota: string;
  provinsi: string;
  regionProvince: string;
  regionCity: string;
  areaBand: string;
  luasBangunanM2: number;
  areaM2: number;
  floors: number;
  finishing: Finishing;
  roofType?: RoofType;
  foundation?: Foundation;
  soil?: Soil;
  siteScope?: SiteScope;
  year: number;
  totalRab: number;
  totalAmount: number;
  perM2: number;
  rekapPaket: Record<string, number>;
  perPaket: Record<string, number>;
  items: AnonymizedRabItem[];
  mappingCoverageByValue: number;
  arithmeticIssueCount: number;
  anonymizedAt: string;
}

export interface RedactionSummary {
  totalRedacted: number;
  byCategory: Record<string, number>;
  redactedLocationFields: string[];
}

export interface AnonymizationResult {
  candidate: AnonymizedRabCandidate;
  findings: PiiLeakFinding[];
  redactionSummary: RedactionSummary;
  leakCheck: PiiLeakFinding[];
  redactedCount: number;
  unresolvedHighRiskCount: number;
  passedZeroPiiGate: boolean;
  summary: string;
}

/* ---------- U5: Consent, Validasi & Tata Kelola Korpus ---------- */

export type LegalReviewStatus =
  | "DRAFT_BELUM_DITINJAU_HUKUM"
  | "DISETUJUI_HUKUM";

export interface ConsentRecord {
  id: string;
  uploadId: string;
  userId: string;
  documentId?: string;
  fileSha256?: string;
  optedIn: boolean;
  tier: ConsentTier;
  separatedFromTos: boolean;
  consentTextVersion: string;
  legalReviewStatus: LegalReviewStatus;
  previewPayloadSha256: string | null;
  consentedAt: string | null;
  revokedAt: string | null;
  revocationReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsentPreview {
  tier: ConsentTier;
  title: string;
  description: string;
  separatedFromTosNotice: string;
  legalReviewStatus: LegalReviewStatus;
  legalReviewMarker: string;
  rawFileBucket: string;
  rawFileRetentionPolicy: string;
  itemCount: number;
  totalRab: number;
  lokasiKabKota: string;
  provinsi: string;
  leakCount: number;
  payloadJson: string;
  payloadSha256: string;
  dataShared: string[];
  dataRetainedLocallyOnly: string[];
  canRevokeAnytime: boolean;
  anonymizedSample: AnonymizedRabCandidate;
}

export interface ValidationCheckResult {
  code: string;
  name: string;
  passed: boolean;
  severity: "blocker" | "warning" | "info";
  message: string;
  metricValue?: number | string;
  threshold?: number | string;
}

export interface ValidationReport {
  candidateId: string;
  validatedAt: string;
  eligible: boolean;
  recommendedStatus: UploadLifecycleStatus;
  checks: ValidationCheckResult[];
  blockerCount: number;
  warningCount: number;
}

export interface CorpusCandidateRecord {
  id: string;
  caseId: string;
  sessionId: string;
  documentId: string;
  fileSha256: string;
  candidateHash: string;
  contentFingerprint: string;
  assignedSplit: "kalibrasi" | "uji";
  splitHash: string;
  splitAssignedBeforeEval: boolean;
  duplicateOfCaseId?: string | null;
  status: UploadLifecycleStatus;
  docType: CorpusDocType;
  consent: ConsentRecord;
  anonymized: AnonymizedRabCandidate;
  validation: ValidationReport;
  createdAt: string;
  updatedAt: string;
  activatedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  revokedAt?: string;
  moderatedBy?: string | null;
  moderationNote?: string | null;
  moderatedAt?: string | null;
}

export interface CorpusAuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action:
    | "uploaded"
    | "parsed"
    | "mapped"
    | "anonymized"
    | "consent_granted"
    | "consent_revoked"
    | "submitted_candidate"
    | "validated"
    | "activated"
    | "rejected"
    | "deleted";
  targetId: string;
  fromStatus?: UploadLifecycleStatus;
  toStatus?: UploadLifecycleStatus;
  detail: string;
  payloadHash?: string;
}

export interface CorpusCoverageReport {
  generatedAt: string;
  totalCandidates: number;
  activeCount: number;
  byStatus: Record<UploadLifecycleStatus, number>;
  byDocType: Record<CorpusDocType, number>;
  byConsentTier: Record<ConsentTier, number>;
  byRegion: Record<string, number>;
  byFinishing: Partial<Record<Finishing, number>>;
  byAreaClass: Record<"<=45m2" | "46-90m2" | ">90m2", number>;
  bySplit: { kalibrasi: number; uji: number };
  byRegionAndDocType: Record<
    string,
    {
      rab_perencanaan: number;
      realisasi_lapangan: number;
      kalibrasi: number;
      uji: number;
    }
  >;
  medianCoverageByValue: number;
  regionsMeetingThreshold: string[];
  minSamplesPerRegionThreshold: number;
}

/* ---------- U6: State Lokal Sesi Unggahan ---------- */

export interface UploadedRabSession {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: UploadLifecycleStatus;
  fileName: string;
  fileFormat: UploadFileFormat;
  fileSha256: string;
  parsed: ParsedRabDocument;
  mapping?: MappingResult;
  params?: UploadProjectParams;
  report?: RabDiffReport;
  anonymization?: AnonymizationResult;
  consent?: ConsentRecord;
  candidate?: CorpusCandidateRecord;
  linkedProjectId?: string;
  rawDeletedAt?: string | null;
  notes?: string;
}
