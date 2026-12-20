import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import AdminIntegrationMapPanel from '../AdminIntegrationMapPanel';
import {
  GAP_CATEGORIES,
  GAP_ITEMS,
  INTEGRATION_ARROWS,
  type GapSeverity,
} from '../../../data/developerWorkspaceData';
import {
  Card,
  LayerBadge,
  SectionTitle,
  SeverityBadge,
} from './workspaceUi';

interface GapTruthMatrixTabProps {
  onOpenModule?: (code: string) => void;
}

type CategoryFilter = 'ALL' | string;
type SeverityFilter = 'ALL' | GapSeverity;

const SEVERITIES: SeverityFilter[] = ['ALL', 'KRITIS', 'TINGGI', 'SEDANG', 'RENDAH'];

function categoryLabel(id: string): string {
  return GAP_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export default function GapTruthMatrixTab({ onOpenModule }: GapTruthMatrixTabProps) {
  const [category, setCategory] = useState<CategoryFilter>('ALL');
  const [severity, setSeverity] = useState<SeverityFilter>('ALL');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAP_ITEMS.filter((g) => {
      if (category !== 'ALL' && g.category !== category) return false;
      if (severity !== 'ALL' && g.severity !== severity) return false;
      if (!q) return true;
      return [g.id, g.title, g.detail, g.evidence, g.impact, g.fix, g.moduleCode, g.category, g.layer]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [category, severity, query]);

  return (
    <div className="space-y-5">
      <SectionTitle
        title={`Matriks Gap & Audit Kebenaran (${GAP_ITEMS.length} gap)`}
        subtitle={`Kumpulan ketidaksesuaian nyata antara fitur yang diklaim dan kondisi sebenarnya di kode/produksi. Dataset mencatat ${INTEGRATION_ARROWS.length} panah, ${GAP_ITEMS.length} gap dalam ${GAP_CATEGORIES.length} kategori. Gunakan filter, pencarian, lalu jalankan Live DB Health Check di bagian bawah.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <button
          type="button"
          aria-pressed={category === 'ALL'}
          onClick={() => setCategory('ALL')}
          className={`rounded-2xl border p-3 text-left transition ${
            category === 'ALL' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
          }`}
        >
          <p className="text-xs font-bold uppercase tracking-wide opacity-80">Semua Kategori</p>
          <p className="mt-1 text-2xl font-black">{GAP_ITEMS.length}</p>
          <p className="mt-1 text-[11px] leading-relaxed opacity-80">Tampilkan seluruh gap lintas modul.</p>
        </button>
        {GAP_CATEGORIES.map((cat) => {
          const count = GAP_ITEMS.filter((g) => g.category === cat.id).length;
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(active ? 'ALL' : cat.id)}
              className={`rounded-2xl border p-3 text-left transition ${
                active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
              }`}
            >
              <p className="text-xs font-bold uppercase tracking-wide opacity-80">{cat.label}</p>
              <p className="mt-1 text-2xl font-black">{count}</p>
              <p className="mt-1 text-[11px] leading-relaxed opacity-80">{cat.description}</p>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative flex min-w-[220px] flex-1 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul, bukti, dampak, atau modul…"
              aria-label="Cari gap"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Tingkat</span>
            {SEVERITIES.map((sev) => {
              const active = severity === sev;
              const count = sev === 'ALL' ? GAP_ITEMS.length : GAP_ITEMS.filter((g) => g.severity === sev).length;
              return (
                <button
                  key={sev}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSeverity(sev)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {sev === 'ALL' ? 'Semua' : sev} ({count})
                </button>
              );
            })}
          </div>
          <span className="text-xs font-semibold text-slate-600">
            {filtered.length} dari {GAP_ITEMS.length}
          </span>
        </div>
        {category !== 'ALL' || severity !== 'ALL' || query ? (
          <button
            type="button"
            onClick={() => {
              setCategory('ALL');
              setSeverity('ALL');
              setQuery('');
            }}
            className="mt-2 text-xs font-semibold text-slate-700 underline decoration-dotted hover:text-slate-950"
          >
            Reset filter gap
          </button>
        ) : null}
      </Card>

      {filtered.length === 0 ? (
        <Card className="text-sm text-slate-600">Tidak ada gap yang cocok dengan filter saat ini.</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((gap) => (
            <article key={gap.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <SeverityBadge severity={gap.severity} />
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800">
                  {categoryLabel(gap.category)}
                </span>
                <LayerBadge layer={gap.layer} />
                {onOpenModule ? (
                  <button
                    type="button"
                    onClick={() => onOpenModule(gap.moduleCode)}
                    className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800 hover:border-slate-600"
                  >
                    Modul {gap.moduleCode}
                  </button>
                ) : (
                  <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800">
                    Modul {gap.moduleCode}
                  </span>
                )}
                <span className="ml-auto text-xs font-black text-slate-600">{gap.id}</span>
              </div>
              <h3 className="mt-2 text-base font-bold leading-snug text-slate-900">{gap.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{gap.detail}</p>
              <div className="mt-3 space-y-2 text-xs leading-relaxed">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <span className="font-bold text-slate-700">Bukti:</span> <span className="text-slate-700">{gap.evidence}</span>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-950">
                  <span className="font-bold">Dampak:</span> {gap.impact}
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-emerald-950">
                  <span className="font-bold">Perbaikan:</span> {gap.fix}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <AdminIntegrationMapPanel />
    </div>
  );
}
