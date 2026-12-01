import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, Download, Search, CheckCircle2, ChevronDown, CheckCheck, RotateCcw } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { rabService } from '../../services/rabService';
import { isRabSuperAdmin } from '../../lib/rab';
import {
  isVerifiedStatus,
  planBulkVerify,
  readVerifiedMap,
  serializeVerifiedMap,
  type BulkVerifyPlan,
  type VerifiedMap,
  type VerifyStatus,
} from '../../lib/ahspVerify';
import repoAhspCatalog from '@rab-repo-ahsp';

interface RepoKomponenJson {
  kode: string;
  uraian: string;
  jenis: 'tenaga' | 'bahan' | 'alat';
  satuan: string;
  harga: number;
  wilayah: string;
  tanggalBerlaku: string;
  sumber: string;
}

interface RepoAnalisisKomponen {
  komponenId: string;
  koefisien: number;
  waste?: number;
}

interface RepoAnalisisJson {
  id?: string;
  pekerjaanId?: string;
  kode?: string;
  uraian?: string;
  satuan?: string;
  komponen?: RepoAnalisisKomponen[];
  items?: Array<{ kodeKomponen?: string; koefisien?: number; waste?: number }>;
  sumber?: { regulasi?: string; tahun?: number | null; halaman?: string | null } | string;
  keyakinan?: 'terverifikasi' | 'belum';
  jenisAnalisis?: 'se47' | 'se47_diubah' | 'komposit';
}

interface RepoWorkItemJson {
  id: string;
  paket: string;
  uraian: string;
  satuan: string;
  rumus: string;
  syaratAktif?: string;
  analisisId: string;
  kelasSumber: string;
  slots: string[];
  cvVolume: number;
  relasi?: string;
  finishingSensitive?: boolean;
}

interface RepoCatalogJson {
  versiKatalog?: string;
  sumber?: string;
  importedAt?: string;
  komponen?: RepoKomponenJson[];
  analisis?: RepoAnalisisJson[];
  workItems?: RepoWorkItemJson[];
}

interface CatalogComponent {
  id: string;
  project_id: string;
  code: string;
  name: string;
  unit?: string | null;
  category?: string | null;
  is_active: boolean;
  created_at: string;
}

interface CatalogAnalysis {
  id: string;
  component_id: string;
  name: string;
  uom?: string | null;
  quantity: number;
  created_at: string;
  component?: CatalogComponent;
  source?: string;
  sumberDetail?: { regulasi: string; tahun: number | null; halaman: string | null };
  jenisAnalisis?: 'se47' | 'se47_diubah' | 'komposit';
  rawKomponen: RepoAnalisisKomponen[];
}

interface CatalogPayloadExtras {
  komponen: RepoKomponenJson[];
  workItems: RepoWorkItemJson[];
}

type VerifiedState = VerifiedMap;

const STORAGE_KEY = 'rab_ahsp_catalog_v1';
const VERIFIED_KEY = 'rab_ahsp_verified_v1';
const PAGE_SIZE = 100;

const FILTER_OPTIONS: { value: 'all' | 'draft' | 'terverifikasi'; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'draft', label: 'Draft' },
  { value: 'terverifikasi', label: 'Terverifikasi' },
];

function extractExtras(raw: RepoCatalogJson): CatalogPayloadExtras {
  const repo = repoAhspCatalog as RepoCatalogJson;
  return {
    komponen: Array.isArray(raw?.komponen) && raw.komponen.length > 0
      ? raw.komponen
      : Array.isArray(repo.komponen) ? repo.komponen : [],
    workItems: Array.isArray(raw?.workItems) && raw.workItems.length > 0
      ? raw.workItems
      : Array.isArray(repo.workItems) ? repo.workItems : [],
  };
}

function mapRepoCatalogToAnalyses(raw: RepoCatalogJson): CatalogAnalysis[] {
  const list = Array.isArray(raw?.analisis) ? raw.analisis : [];
  const createdAt = raw?.importedAt ? `${raw.importedAt}T00:00:00Z` : new Date().toISOString();
  const defaultRegulasi = raw?.sumber || 'SE 47/SE/Dk/2026 Lampiran VI';

  return list.map((item, idx) => {
    const id = String(item.id || item.kode || `AHSP-${idx + 1}`).trim();
    const pekerjaanId = String(item.pekerjaanId || item.kode || id).trim();
    const name = String(item.uraian || id).trim();
    const satuan = item.satuan ? String(item.satuan) : 'm²';

    const rawKomponen: RepoAnalisisKomponen[] = Array.isArray(item.komponen)
      ? item.komponen
          .filter((k) => k && k.komponenId && Number.isFinite(Number(k.koefisien)))
          .map((k) => ({
            komponenId: String(k.komponenId).trim(),
            koefisien: Number(k.koefisien),
            ...(k.waste !== undefined ? { waste: Number(k.waste) } : {}),
          }))
      : Array.isArray(item.items)
      ? item.items
          .filter((k) => k && k.kodeKomponen && Number.isFinite(Number(k.koefisien)))
          .map((k) => ({
            komponenId: String(k.kodeKomponen).trim(),
            koefisien: Number(k.koefisien),
            ...(k.waste !== undefined ? { waste: Number(k.waste) } : {}),
          }))
      : [];

    const sumberObj =
      item.sumber && typeof item.sumber === 'object'
        ? {
            regulasi: item.sumber.regulasi || defaultRegulasi,
            tahun: item.sumber.tahun ?? 2026,
            halaman: item.sumber.halaman ?? null,
          }
        : {
            regulasi: typeof item.sumber === 'string' ? item.sumber : defaultRegulasi,
            tahun: 2026,
            halaman: null,
          };

    return {
      id,
      component_id: pekerjaanId,
      name,
      uom: satuan,
      quantity: rawKomponen.length,
      created_at: createdAt,
      source: sumberObj.regulasi,
      sumberDetail: sumberObj,
      ...(item.jenisAnalisis ? { jenisAnalisis: item.jenisAnalisis } : {}),
      rawKomponen,
      component: {
        id: pekerjaanId,
        project_id: 'se-47-2026',
        code: id,
        name,
        unit: satuan,
        category: 'AHSP',
        is_active: true,
        created_at: createdAt,
      },
    };
  });
}

function parseCsvToAnalyses(csvText: string): CatalogAnalysis[] {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  const now = new Date().toISOString();
  return lines.slice(1).map((line, idx) => {
    const cols = line.split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
    const code = cols[0] || `CSV-${idx + 1}`;
    const name = cols[1] || code;
    const uom = cols[2] || 'unit';
    const qty = Number(String(cols[3] || '1').replace(',', '.')) || 1;
    const komponenId = cols[4] || code;
    return {
      id: code,
      component_id: code,
      name,
      uom,
      quantity: 1,
      created_at: now,
      source: 'Impor CSV',
      sumberDetail: { regulasi: 'Impor CSV', tahun: new Date().getFullYear(), halaman: null },
      rawKomponen: [{ komponenId, koefisien: qty }],
      component: {
        id: code,
        project_id: 'csv-import',
        code,
        name,
        unit: uom,
        category: 'AHSP',
        is_active: true,
        created_at: now,
      },
    };
  });
}

export default function AhspImport() {
  const { user, emailVerified } = useAppStore();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [analyses, setAnalyses] = useState<CatalogAnalysis[]>([]);
  const [extras, setExtras] = useState<CatalogPayloadExtras>(() => extractExtras(repoAhspCatalog as RepoCatalogJson));
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifiedState>(() => {
    try {
      return readVerifiedMap(localStorage.getItem(VERIFIED_KEY));
    } catch {
      return {};
    }
  });
  const [verifying, setVerifying] = useState<string | null>(null);
  const [bulkVerifying, setBulkVerifying] = useState(false);
  const [bulkConfirmPlan, setBulkConfirmPlan] = useState<BulkVerifyPlan | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'terverifikasi'>('all');
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const komponenMap = useMemo(() => {
    return new Map(extras.komponen.map((k) => [k.kode, k]));
  }, [extras.komponen]);

  const buildContract = useCallback(
    (rows: CatalogAnalysis[], nextExtras: CatalogPayloadExtras, verifiedMap: VerifiedState, sourceLabel = 'SE 47/SE/Dk/2026 Lampiran VI', datasetId = 'ds-se-47-2026') => {
      const verifiedCount = rows.filter((r) => isVerifiedStatus(verifiedMap[r.id])).length;
      const verifiedPercent = rows.length > 0 ? Math.round((verifiedCount / rows.length) * 100) : 0;
      const dataset = {
        id: datasetId,
        name: sourceLabel,
        year: 2026,
        region: 'Indonesia',
        effectiveDate: (repoAhspCatalog as RepoCatalogJson).importedAt || new Date().toISOString().slice(0, 10),
        source: sourceLabel,
        sample: verifiedCount === 0,
        status: verifiedPercent === 100 ? 'terverifikasi' : 'draft',
        analysisCount: rows.length,
        verifiedPercent,
        importedAt: new Date().toISOString(),
      };
      return {
        schema: 'rab_ahsp_catalog_v1',
        savedAt: new Date().toISOString(),
        dataset,
        payload: {
          analisis: rows.map((a) => {
            const st = verifiedMap[a.id];
            return {
              id: a.id,
              pekerjaanId: a.component_id,
              uraian: a.name,
              satuan: a.uom || 'm²',
              komponen: a.rawKomponen,
              sumber: a.sumberDetail ?? { regulasi: a.source || 'SE 47/SE/Dk/2026', tahun: 2026, halaman: null },
              ...(a.jenisAnalisis ? { jenisAnalisis: a.jenisAnalisis } : {}),
              keyakinan: isVerifiedStatus(st) ? ('terverifikasi' as const) : ('belum' as const),
              verifikasiMetode:
                st === 'terverifikasi'
                  ? ('per_analisis' as const)
                  : st === 'terverifikasi_massal'
                    ? ('massal' as const)
                    : ('belum' as const),
            };
          }),
          komponen: nextExtras.komponen,
          workItems: nextExtras.workItems,
        },
      };
    },
    [],
  );

  const saveAnalyses = useCallback(
    (rows: CatalogAnalysis[], msg: string, nextExtras: CatalogPayloadExtras = extras, verifiedMap: VerifiedState = verified) => {
      setAnalyses(rows);
      setExtras(nextExtras);
      try {
        // BLK-01: tulis dalam bentuk kontrak AhspCatalogContract yang dibaca modul Estimator
        // lengkap dengan id analisis SE 47/2026, komponen, dan pemetaan workItems.
        const contract = buildContract(rows, nextExtras, verifiedMap);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(contract));
      } catch {
        // Abaikan jika kuota localStorage penuh
      }
      setImportMessage(msg);
    },
    [buildContract, extras, verified],
  );

  const loadAnalyses = useCallback(async () => {
    setLoading(true);
    try {
      const localRaw = localStorage.getItem(STORAGE_KEY);
      if (localRaw) {
        try {
          const parsed = JSON.parse(localRaw) as unknown;
          const isContract =
            parsed && typeof parsed === 'object' && (parsed as { schema?: string }).schema === 'rab_ahsp_catalog_v1';
          if (isContract) {
            const c = parsed as {
              payload?: { analisis?: RepoAnalisisJson[]; komponen?: RepoKomponenJson[]; workItems?: RepoWorkItemJson[] };
              dataset?: { id?: string; source?: string };
            };
            const rawAnalisis = Array.isArray(c.payload?.analisis) ? c.payload.analisis : [];
            const hasCorruptRepoIds =
              c.dataset?.id === 'ds-se-47-2026' &&
              (rawAnalisis.length === 0 ||
                (c.payload?.komponen?.length ?? 0) === 0 ||
                (c.payload?.workItems?.length ?? 0) === 0 ||
                Boolean(rawAnalisis[0]?.id?.startsWith('repo-')));

            if (!hasCorruptRepoIds && rawAnalisis.length > 0) {
              const nextExtras: CatalogPayloadExtras = {
                komponen: Array.isArray(c.payload?.komponen) ? c.payload.komponen : [],
                workItems: Array.isArray(c.payload?.workItems) ? c.payload.workItems : [],
              };
              const mapped = mapRepoCatalogToAnalyses({
                sumber: c.dataset?.source || 'SE 47/SE/Dk/2026 Lampiran VI',
                analisis: rawAnalisis,
                komponen: nextExtras.komponen,
                workItems: nextExtras.workItems,
              });
              setExtras(nextExtras);
              setAnalyses(mapped);
              setLoading(false);
              return;
            }
          }
        } catch {
          // fall through to repo seed
        }
      }

      const { data, error } = await rabService.list('rab_catalog_analyses');
      if (!error && Array.isArray(data) && data.length > 0) {
        const rows = (data as CatalogAnalysis[]).map((r) => ({
          ...r,
          rawKomponen: Array.isArray(r.rawKomponen) ? r.rawKomponen : [],
        })).sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        );
        setAnalyses(rows);
      } else {
        // Otomatis muat katalog SE 47/2026 dari repo agar halaman tidak kosong dan kontrak langsung valid
        const rawRepo = repoAhspCatalog as RepoCatalogJson;
        const rows = mapRepoCatalogToAnalyses(rawRepo);
        const repoExtras = extractExtras(rawRepo);
        saveAnalyses(
          rows,
          `Katalog repo SE 47/SE/Dk/2026 Lampiran VI siap (${rows.length} analisis, ${repoExtras.komponen.length} komponen, ${repoExtras.workItems.length} item pekerjaan).`,
          repoExtras,
        );
      }
    } catch {
      const rawRepo = repoAhspCatalog as RepoCatalogJson;
      const rows = mapRepoCatalogToAnalyses(rawRepo);
      const repoExtras = extractExtras(rawRepo);
      saveAnalyses(
        rows,
        `Katalog repo SE 47/SE/Dk/2026 dimuat (${rows.length} analisis).`,
        repoExtras,
      );
    } finally {
      setLoading(false);
    }
  }, [saveAnalyses]);

  useEffect(() => {
    if (!isRabSuperAdmin(user?.email, emailVerified)) {
      navigate('/app/rab', { replace: true });
      return;
    }
    void loadAnalyses();
  }, [user, emailVerified, navigate, loadAnalyses]);

  const handleImportRepo = useCallback(() => {
    setImporting(true);
    try {
      const rawRepo = repoAhspCatalog as RepoCatalogJson;
      const rows = mapRepoCatalogToAnalyses(rawRepo);
      const repoExtras = extractExtras(rawRepo);
      saveAnalyses(
        rows,
        `Berhasil memuat ulang ${rows.length} analisis AHSP, ${repoExtras.komponen.length} komponen, dan ${repoExtras.workItems.length} pemetaan item pekerjaan dari data repo (SE 47/SE/Dk/2026 Lampiran VI).`,
        repoExtras,
      );
    } finally {
      setImporting(false);
    }
  }, [saveAnalyses]);

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setImporting(true);
      try {
        const text = await file.text();
        let rows: CatalogAnalysis[] = [];
        let fileExtras = extras;
        if (file.name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(text) as RepoCatalogJson | CatalogAnalysis[];
          if (Array.isArray(parsed)) {
            rows = parsed.map((r) => ({ ...r, rawKomponen: Array.isArray(r.rawKomponen) ? r.rawKomponen : [] }));
          } else {
            rows = mapRepoCatalogToAnalyses(parsed);
            fileExtras = extractExtras(parsed);
          }
        } else {
          rows = parseCsvToAnalyses(text);
        }
        if (rows.length === 0) {
          setImportMessage('File tidak berisi baris analisis yang valid.');
        } else {
          saveAnalyses(rows, `Berhasil mengimpor ${rows.length} analisis dari ${file.name}.`, fileExtras);
        }
      } catch (err) {
        setImportMessage(`Gagal membaca file: ${err instanceof Error ? err.message : 'Format tidak valid'}`);
      } finally {
        setImporting(false);
        e.target.value = '';
      }
    },
    [extras, saveAnalyses],
  );

  const persistVerifiedMap = useCallback(
    (nextVerified: VerifiedState, rows: CatalogAnalysis[]) => {
      try {
        localStorage.setItem(VERIFIED_KEY, serializeVerifiedMap(nextVerified));
        const contract = buildContract(rows, extras, nextVerified);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(contract));
      } catch {
        // ignore storage quota
      }
    },
    [buildContract, extras],
  );

  const handleVerify = useCallback(
    async (analysisId: string) => {
      setVerifying(analysisId);
      try {
        const actorEmail = user?.email ?? 'unknown';
        await rabService
          .create('rab_audit_log', {
            actor_email: actorEmail,
            action: 'verify_ahsp_analysis',
            table_name: 'rab_catalog_analyses',
            meta: {
              analysis_id: analysisId,
              verified_at: new Date().toISOString(),
              source: 'SE 47/SE/Dk/2026 Lampiran VI',
              actor: actorEmail,
            },
          })
          .catch(() => undefined);

        setVerified((prev) => {
          const next: VerifiedState = { ...prev, [analysisId]: 'terverifikasi' };
          persistVerifiedMap(next, analyses);
          return next;
        });
      } finally {
        setVerifying(null);
      }
    },
    [user, analyses, persistVerifiedMap],
  );

  const q = query.trim().toLowerCase();
  const filtered = analyses.filter((a) => {
    const isVerified = isVerifiedStatus(verified[a.id]);
    const statusOk =
      statusFilter === 'all' ||
      (statusFilter === 'draft' ? !isVerified : isVerified);
    if (!statusOk) return false;
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q) ||
      (a.component?.code || '').toLowerCase().includes(q)
    );
  });

  const handleOpenBulkConfirm = useCallback(() => {
    const plan = planBulkVerify(
      filtered.map((a) => ({
        id: a.id,
        jenisAnalisis: a.jenisAnalisis,
        halaman: a.sumberDetail?.halaman ?? null,
      })),
      verified,
    );
    setBulkConfirmPlan(plan);
  }, [filtered, verified]);

  const handleConfirmBulkVerify = useCallback(async () => {
    const plan = bulkConfirmPlan;
    if (!plan || plan.eligible.length === 0) {
      setBulkConfirmPlan(null);
      return;
    }
    setBulkVerifying(true);
    try {
      const actorEmail = user?.email ?? 'unknown';
      await rabService
        .create('rab_audit_log', {
          actor_email: actorEmail,
          action: 'verify_ahsp_bulk',
          table_name: 'rab_catalog_analyses',
          meta: {
            bulk_count: plan.eligible.length,
            metode: 'massal',
            jumlah: plan.eligible.length,
            dikecualikan: plan.excluded,
            verified_at: new Date().toISOString(),
            count: plan.eligible.length,
            source: 'SE 47/SE/Dk/2026 Lampiran VI',
            actor: actorEmail,
          },
        })
        .catch(() => undefined);

      setVerified((prev) => {
        const next: VerifiedState = { ...prev };
        for (const id of plan.eligible) next[id] = 'terverifikasi_massal';
        persistVerifiedMap(next, analyses);
        return next;
      });
      setImportMessage(
        `${plan.eligible.length} analisis ditandai terverifikasi massal (komposit & tanpa halaman dikecualikan).`,
      );
      setBulkConfirmPlan(null);
    } finally {
      setBulkVerifying(false);
    }
  }, [bulkConfirmPlan, user, analyses, persistVerifiedMap]);

  const handleResetVerified = useCallback(() => {
    setVerified({});
    persistVerifiedMap({}, analyses);
    setImportMessage('Status verifikasi direset ke draft.');
  }, [analyses, persistVerifiedMap]);

  const total = analyses.length;
  const verifiedCount = analyses.filter((a) => isVerifiedStatus(verified[a.id])).length;
  const draftCount = total - verifiedCount;
  const filteredDraftCount = filtered.filter((a) => !isVerifiedStatus(verified[a.id])).length;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7F5] p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#157F5F] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-600">Memuat katalog AHSP…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7F5]">
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Impor &amp; Verifikasi Katalog AHSP</h1>
            <p className="text-slate-600 text-sm mt-1">
              Sumber: SE 47/SE/Dk/2026 Lampiran VI (Cipta Karya) · {extras.komponen.length} komponen &amp; {extras.workItems.length} pemetaan item pekerjaan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={handleImportRepo}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#157F5F] text-white rounded-lg text-sm font-semibold hover:bg-[#0E6B4E] disabled:opacity-50 transition"
            >
              <Download className="w-4 h-4" />
              Muat Ulang AHSP Repo
            </button>
            {filteredDraftCount > 0 && (
              <button
                type="button"
                disabled={bulkVerifying}
                onClick={handleOpenBulkConfirm}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#064E3B] text-white rounded-lg text-sm font-semibold hover:bg-[#047857] disabled:opacity-50 transition"
              >
                <CheckCheck className="w-4 h-4" />
                {bulkVerifying ? 'Memverifikasi…' : `Verifikasi Semua (${filteredDraftCount})`}
              </button>
            )}
            {verifiedCount > 0 && (
              <button
                type="button"
                onClick={handleResetVerified}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#E5EAE8] rounded-lg text-xs font-medium text-slate-600 hover:bg-[#F0F4F2] transition"
                title="Kembalikan semua status ke draft"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Verifikasi
              </button>
            )}
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#E5EAE8] rounded-lg text-sm font-medium text-slate-700 hover:bg-[#F0F4F2] disabled:opacity-50 transition"
            >
              <Upload className="w-4 h-4" />
              Unggah JSON / CSV
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <Link
              to="/app/rab"
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-[#E5EAE8] rounded-lg text-sm font-medium text-slate-700 hover:bg-[#F0F4F2] transition"
            >
              ← Kembali ke RAB
            </Link>
          </div>
        </div>

        {importMessage && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-[#A7D7C6] bg-[#E9F6F0] px-4 py-3 text-sm text-[#064E3B]">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{importMessage}</span>
            </span>
            <Link to="/app/rab" className="shrink-0 font-semibold underline hover:text-[#047857]">
              Terapkan di RAB →
            </Link>
          </div>
        )}

        {/* Ringkasan */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-white p-4 rounded-lg border border-[#E5EAE8] shadow-sm">
            <p className="text-slate-500 text-xs uppercase tracking-wider font-semibold mb-1">Total Analisis</p>
            <p className="text-2xl font-bold text-slate-900">{total}</p>
          </div>
          <div className="bg-white p-4 rounded-lg border border-[#E5EAE8] shadow-sm">
            <p className="text-slate-500 text-xs uppercase tracking-wider font-semibold mb-1">Terverifikasi</p>
            <p className="text-2xl font-bold text-[#157F5F]">{verifiedCount}</p>
          </div>
          <div className="bg-white p-4 rounded-lg border border-[#E5EAE8] shadow-sm">
            <p className="text-slate-500 text-xs uppercase tracking-wider font-semibold mb-1">Draft (belum diverifikasi)</p>
            <p className="text-2xl font-bold text-[#B4533C]">{draftCount}</p>
          </div>
        </div>

        {/* Filter status & Pencarian */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex gap-2">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => {
                  setStatusFilter(opt.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
                className={`px-3 py-1.5 rounded-md text-sm border font-medium transition ${
                  statusFilter === opt.value
                    ? 'bg-[#157F5F] border-[#157F5F] text-white'
                    : 'bg-white border-[#E5EAE8] text-slate-700 hover:bg-[#F0F4F2]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(PAGE_SIZE);
              }}
              placeholder="Cari kode (mis. 2.2.2.1.4) atau uraian…"
              className="w-full pl-9 pr-3 py-1.5 bg-white border border-[#E5EAE8] rounded-md text-sm text-slate-800 focus:outline-none focus:border-[#157F5F]"
            />
          </div>
        </div>

        {/* Tabel katalog */}
        <div className="bg-white rounded-lg border border-[#E5EAE8] shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F0F4F2] text-slate-600 text-xs uppercase tracking-wider">
                <th className="px-4 py-3 font-semibold">Kode</th>
                <th className="px-4 py-3 font-semibold">Uraian Analisis</th>
                <th className="px-4 py-3 font-semibold">Satuan</th>
                <th className="px-4 py-3 font-semibold text-center">Komponen</th>
                <th className="px-4 py-3 font-semibold text-center">Status</th>
                <th className="px-4 py-3 font-semibold text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, visibleLimit).map((a) => {
                const status: VerifyStatus = verified[a.id] ?? 'draft';
                const isVerified = isVerifiedStatus(status);
                const isPerAnalisis = status === 'terverifikasi';
                const isExpanded = expandedRow === a.id;
                return (
                  <tr key={a.id} className="border-b border-[#E5EAE8] hover:bg-[#F8FAF9] transition last:border-0 align-top">
                    <td className="px-4 py-3 text-sm text-slate-700 font-mono whitespace-nowrap">
                      {a.id}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-800">
                      <div>{a.name}</div>
                      {isExpanded && a.rawKomponen.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {a.rawKomponen.map((k, idx) => {
                            const ref = komponenMap.get(k.komponenId);
                            return (
                              <span
                                key={`${k.komponenId}-${idx}`}
                                className="inline-flex items-center gap-1 rounded-md border border-[#DCE5E0] bg-[#F4F7F5] px-2 py-0.5 text-xs text-slate-700"
                              >
                                <span className="font-mono font-semibold text-[#157F5F]">{k.komponenId}</span>
                                <span>{ref ? ref.uraian : ''}</span>
                                <span className="font-semibold">× {k.koefisien}</span>
                                {k.waste ? <span className="text-slate-500">(+{Math.round(k.waste * 100)}%)</span> : null}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600 whitespace-nowrap">{a.uom ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-600 text-center">
                      <button
                        type="button"
                        onClick={() => setExpandedRow(isExpanded ? null : a.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E5EAE8] bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:border-[#157F5F] hover:text-[#157F5F]"
                        title="Lihat rincian koefisien komponen"
                      >
                        <span>{a.rawKomponen.length}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ${
                        isPerAnalisis
                          ? 'bg-[#E3F7EC] text-[#157F5F] border border-[#157F5F]/30'
                          : isVerified
                            ? 'bg-amber-50 text-amber-800 border border-amber-300'
                            : 'bg-[#FEF3E5] text-[#B4533C] border border-[#B4533C]/30'
                      }`}>
                        {isVerified ? '●' : '○'} {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center whitespace-nowrap">
                      {!isPerAnalisis ? (
                        <button
                          disabled={verifying === a.id}
                          onClick={() => handleVerify(a.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#157F5F] text-white text-xs rounded-md hover:bg-[#0E6B4E] disabled:opacity-50 disabled:cursor-not-allowed transition"
                        >
                          {verifying === a.id ? 'Menyimpan…' : isVerified ? 'Verifikasi per-analisis' : 'Verifikasi'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#157F5F] font-medium">Terverifikasi per-analisis</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Tidak ada analisis yang cocok dengan filter saat ini. Klik <strong>Muat Ulang AHSP Repo</strong> di atas untuk memuat katalog SE 47/2026.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filtered.length > visibleLimit && (
            <div className="px-4 py-3 bg-[#F8FAF9] border-t border-[#E5EAE8] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                Menampilkan {Math.min(visibleLimit, filtered.length)} dari {filtered.length} analisis.
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                  className="px-3 py-1.5 rounded-md border border-[#E5EAE8] bg-white font-semibold text-slate-700 hover:bg-[#F0F4F2]"
                >
                  Tampilkan +{Math.min(PAGE_SIZE, filtered.length - visibleLimit)} lagi
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(filtered.length)}
                  className="px-3 py-1.5 rounded-md border border-[#E5EAE8] bg-white font-semibold text-[#157F5F] hover:bg-[#E9F6F0]"
                >
                  Tampilkan semua ({filtered.length})
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Catatan */}
        <div className="mt-6 p-4 bg-[#FEF3E5] border border-[#B4533C]/20 rounded-lg text-sm text-slate-700">
          <p className="font-semibold text-[#B4533C] mb-2">Penting:</p>
          <ul className="list-disc list-inside space-y-1 text-sm">
            <li>AHSP menyimpan koefisien tenaga &amp; bahan resmi; harga dasar daerah tetap dapat diubah di menu Database Harga di modul RAB.</li>
            <li>Hanya analisis berstatus &ldquo;terverifikasi&rdquo; (per-analisis) atau &ldquo;terverifikasi_massal&rdquo; yang diaktifkan ke workspace RAB; verifikasi massal tidak menaikkan label item ke &ldquo;Akurat&rdquo;.</li>
            <li>Hanya super admin terverifikasi ({user?.email}) yang dapat mengakses halaman ini.</li>
          </ul>
        </div>
      </div>

      {bulkConfirmPlan && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-verify-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-[#DCE5E0] bg-white p-5 shadow-xl">
            <h2 id="bulk-verify-title" className="text-base font-bold text-slate-900">
              Konfirmasi Verifikasi Massal
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Analisis terpilih akan ditandai sebagai <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">terverifikasi_massal</code> (bukan verifikasi per-analisis).
            </p>
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <strong>Peringatan:</strong> Verifikasi massal <strong>tidak menaikkan label item ke &ldquo;Akurat&rdquo;</strong> sebelum diperiksa per analisis dan memakai harga dasar bersumber daerah.
            </div>
            <dl className="mt-3 space-y-1.5 rounded-lg border border-[#E5EAE8] bg-[#F8FAF9] p-3 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Memenuhi syarat (SE 47 berhalaman)</dt>
                <dd className="font-bold text-[#157F5F]">{bulkConfirmPlan.eligible.length}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Dikecualikan — komposit (A.*)</dt>
                <dd className="font-semibold text-slate-700">{bulkConfirmPlan.excluded.komposit}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Dikecualikan — tanpa nomor halaman</dt>
                <dd className="font-semibold text-slate-700">{bulkConfirmPlan.excluded.tanpaHalaman}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600">Sudah terverifikasi</dt>
                <dd className="font-semibold text-slate-700">{bulkConfirmPlan.excluded.sudah}</dd>
              </div>
            </dl>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={bulkVerifying}
                onClick={() => setBulkConfirmPlan(null)}
                className="rounded-lg border border-[#E5EAE8] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-[#F0F4F2]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkVerifying || bulkConfirmPlan.eligible.length === 0}
                onClick={handleConfirmBulkVerify}
                className="rounded-lg bg-[#064E3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
              >
                {bulkVerifying ? 'Menyimpan…' : `Konfirmasi Massal (${bulkConfirmPlan.eligible.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
