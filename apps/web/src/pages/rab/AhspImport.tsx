import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, Download, Search, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { rabService } from '../../services/rabService';
import { isRabSuperAdmin } from '../../lib/rab';
import repoAhspCatalog from '@rab-repo-ahsp';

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
}

interface VerifiedState {
  [analysisId: string]: 'draft' | 'terverifikasi';
}

interface RepoCatalogJson {
  versiKatalog?: string;
  sumber?: string;
  importedAt?: string;
  analisis?: Array<{
    kode?: string;
    uraian?: string;
    satuan?: string;
    items?: Array<{ kodeKomponen?: string; koefisien?: number }>;
  }>;
}

const STORAGE_KEY = 'rab_ahsp_catalog_v1';
const VERIFIED_KEY = 'rab_ahsp_verified_v1';

const FILTER_OPTIONS: { value: 'all' | 'draft' | 'terverifikasi'; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'draft', label: 'Draft' },
  { value: 'terverifikasi', label: 'Terverifikasi' },
];

function mapRepoCatalogToAnalyses(raw: RepoCatalogJson): CatalogAnalysis[] {
  const list = Array.isArray(raw?.analisis) ? raw.analisis : [];
  const createdAt = raw?.importedAt ? `${raw.importedAt}T00:00:00Z` : new Date().toISOString();
  return list.map((item, idx) => {
    const code = String(item.kode || `AHSP-${idx + 1}`).trim();
    const id = `repo-${code}-${idx}`;
    return {
      id,
      component_id: code,
      name: String(item.uraian || code).trim(),
      uom: item.satuan ? String(item.satuan) : 'm²',
      quantity: Array.isArray(item.items) ? item.items.length : 1,
      created_at: createdAt,
      source: raw?.sumber || 'SE 47/SE/Dk/2026 Lampiran VI',
      component: {
        id: code,
        project_id: 'se-47-2026',
        code,
        name: String(item.uraian || code).trim(),
        unit: item.satuan ? String(item.satuan) : null,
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
    return {
      id: `csv-${code}-${idx}-${Date.now()}`,
      component_id: code,
      name,
      uom,
      quantity: qty,
      created_at: now,
      source: 'Impor CSV',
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
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [verified, setVerified] = useState<VerifiedState>(() => {
    try {
      const saved = localStorage.getItem(VERIFIED_KEY);
      return saved ? (JSON.parse(saved) as VerifiedState) : {};
    } catch {
      return {};
    }
  });
  const [verifying, setVerifying] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'terverifikasi'>('all');
  const [query, setQuery] = useState('');

  const loadAnalyses = useCallback(async () => {
    setLoading(true);
    try {
      const localRaw = localStorage.getItem(STORAGE_KEY);
      if (localRaw) {
        const parsed = JSON.parse(localRaw) as CatalogAnalysis[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAnalyses(parsed);
          setLoading(false);
          return;
        }
      }

      const { data, error } = await rabService.list('rab_catalog_analyses');
      if (!error && Array.isArray(data) && data.length > 0) {
        const rows = (data as CatalogAnalysis[]).sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        );
        setAnalyses(rows);
      } else {
        setAnalyses([]);
      }
    } catch {
      setAnalyses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isRabSuperAdmin(user?.email, emailVerified)) {
      navigate('/app/rab', { replace: true });
      return;
    }
    void loadAnalyses();
  }, [user, emailVerified, navigate, loadAnalyses]);

  const saveAnalyses = useCallback((rows: CatalogAnalysis[], msg: string) => {
    setAnalyses(rows);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch {
      // Abaikan jika kuota localStorage penuh
    }
    setImportMessage(msg);
  }, []);

  const handleImportRepo = useCallback(() => {
    setImporting(true);
    try {
      const rows = mapRepoCatalogToAnalyses(repoAhspCatalog as RepoCatalogJson);
      saveAnalyses(
        rows,
        `Berhasil mengimpor ${rows.length} analisis AHSP dari data repo (SE 47/SE/Dk/2026 Lampiran VI).`,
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
        if (file.name.toLowerCase().endsWith('.json')) {
          const parsed = JSON.parse(text) as RepoCatalogJson | CatalogAnalysis[];
          rows = Array.isArray(parsed) ? parsed : mapRepoCatalogToAnalyses(parsed);
        } else {
          rows = parseCsvToAnalyses(text);
        }
        if (rows.length === 0) {
          setImportMessage('File tidak berisi baris analisis yang valid.');
        } else {
          saveAnalyses(rows, `Berhasil mengimpor ${rows.length} analisis dari ${file.name}.`);
        }
      } catch (err) {
        setImportMessage(`Gagal membaca file: ${err instanceof Error ? err.message : 'Format tidak valid'}`);
      } finally {
        setImporting(false);
        e.target.value = '';
      }
    },
    [saveAnalyses],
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
            row_id: analysisId,
            meta: {
              verified_at: new Date().toISOString(),
              source: 'SE 47/SE/Dk/2026 Lampiran VI',
              actor: actorEmail,
            },
          })
          .catch(() => undefined);

        setVerified((prev) => {
          const next: VerifiedState = { ...prev, [analysisId]: 'terverifikasi' };
          try {
            localStorage.setItem(VERIFIED_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } finally {
        setVerifying(null);
      }
    },
    [user],
  );

  const q = query.trim().toLowerCase();
  const filtered = analyses.filter((a) => {
    const statusOk = statusFilter === 'all' || (verified[a.id] ?? 'draft') === statusFilter;
    if (!statusOk) return false;
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      (a.component?.code || '').toLowerCase().includes(q)
    );
  });

  const total = analyses.length;
  const verifiedCount = analyses.filter((a) => verified[a.id] === 'terverifikasi').length;
  const draftCount = total - verifiedCount;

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
      <div className="max-w-6xl mx-auto p-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">AhspImport — Impor &amp; Verifikasi Katalog AHSP</h1>
            <p className="text-slate-600 text-sm mt-1">
              Sumber: SE 47/SE/Dk/2026 Lampiran VI (Cipta Karya). Hanya super admin terverifikasi yang dapat mengakses.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={handleImportRepo}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#157F5F] text-white rounded-lg text-sm font-semibold hover:bg-[#0E6B4E] disabled:opacity-50 transition"
            >
              <Download className="w-4 h-4" />
              Impor AHSP Repo (SE 47/2026)
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5EAE8] rounded-lg text-sm font-medium text-slate-700 hover:bg-[#F0F4F2] disabled:opacity-50 transition"
            >
              <Upload className="w-4 h-4" />
              Impor File JSON / CSV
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
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5EAE8] rounded-lg text-sm text-slate-700 hover:bg-[#F0F4F2] transition"
            >
              ← Kembali ke Workspace RAB
            </Link>
          </div>
        </div>

        {importMessage && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#A7D7C6] bg-[#E9F6F0] px-4 py-3 text-sm text-[#064E3B]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{importMessage}</span>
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
                onClick={() => setStatusFilter(opt.value)}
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
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kode atau uraian AHSP…"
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
              {filtered.slice(0, 100).map((a) => {
                const status = verified[a.id] ?? 'draft';
                const isVerified = status === 'terverifikasi';
                return (
                  <tr key={a.id} className="border-b border-[#E5EAE8] hover:bg-[#F0F4F2] transition last:border-0">
                    <td className="px-4 py-3 text-sm text-slate-700 font-mono">
                      {a.component?.code ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-800">{a.name}</td>
                    <td className="px-4 py-3 text-sm text-slate-600">{a.uom ?? '—'}</td>
                    <td className="px-4 py-3 text-sm text-slate-600 text-center">
                      {a.quantity.toLocaleString('id-ID')}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ${
                        isVerified
                          ? 'bg-[#E3F7EC] text-[#157F5F] border border-[#157F5F]/30'
                          : 'bg-[#FEF3E5] text-[#B4533C] border border-[#B4533C]/30'
                      }`}>
                        {isVerified ? '●' : '○'} {status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {!isVerified ? (
                        <button
                          disabled={verifying === a.id}
                          onClick={() => handleVerify(a.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#157F5F] text-white text-xs rounded-md hover:bg-[#0E6B4E] disabled:opacity-50 disabled:cursor-not-allowed transition"
                        >
                          {verifying === a.id ? 'Menyimpan…' : 'Verifikasi'}
                        </button>
                      ) : (
                        <span className="text-[10px] text-[#157F5F] font-medium">Sudah diverifikasi</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Belum ada data analisis AHSP. Klik tombol <strong>Impor AHSP Repo (SE 47/2026)</strong> di atas untuk memuat 429 analisis dari repositori, atau unggah file JSON/CSV.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filtered.length > 100 && (
            <div className="px-4 py-2.5 bg-[#F8FAF9] border-t border-[#E5EAE8] text-xs text-slate-500">
              Menampilkan 100 dari {filtered.length} analisis. Gunakan kotak pencarian untuk menyaring item spesifik.
            </div>
          )}
        </div>

        {/* Catatan */}
        <div className="mt-6 p-4 bg-[#FEF3E5] border border-[#B4533C]/20 rounded-lg text-sm text-slate-700">
          <p className="font-semibold text-[#B4533C] mb-2">Penting:</p>
          <ul className="list-disc list-inside space-y-1 text-sm">
            <li>AHSP hanya menyimpan koefisien, bukan harga. Harga dasar bahan/upah tetap dari input pengguna/HSD daerah.</li>
            <li>Analisis yang belum diverifikasi ditandai "draft" dan tidak dihitung dalam RAB.</li>
            <li>Hanya super admin terverifikasi ({user?.email}) yang dapat mengakses halaman ini.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
