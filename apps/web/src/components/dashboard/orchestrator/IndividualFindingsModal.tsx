import { ArrowUpRight, Download, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DOMAIN_LABELS,
  IMPACT_KIND_META,
  type OperationalDomain,
  type PriorityTier,
} from '@agent-core/businessAuditor';
import { formatHonestIdr } from '../../../lib/dashboard/honestNumberFormat';
import {
  exportFindingsToCsv,
  type AgentFindingRecord,
} from '../../../services/agentPlanService';

interface IndividualFindingsModalProps {
  open: boolean;
  findings: readonly AgentFindingRecord[];
  initialDomain?: string;
  initialDetector?: string;
  onClose: () => void;
  onNavigateRoute: (route: string) => void;
  onAskAi?: (finding: AgentFindingRecord) => void;
}

const TIER_BADGES: Record<PriorityTier, { label: string; cls: string }> = {
  mendesak: { label: 'Mendesak', cls: 'bg-rose-100 text-rose-900 border-rose-300' },
  penting: { label: 'Penting', cls: 'bg-amber-100 text-amber-900 border-amber-300' },
  catatan: { label: 'Catatan', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const PAGE_SIZE = 25;

export default function IndividualFindingsModal({
  open,
  findings,
  initialDomain = 'all',
  initialDetector = 'all',
  onClose,
  onNavigateRoute,
  onAskAi,
}: IndividualFindingsModalProps) {
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState(initialDomain);
  const [tierFilter, setTierFilter] = useState<'all' | PriorityTier>('all');
  const [detectorFilter, setDetectorFilter] = useState(initialDetector);
  const [sortBy, setSortBy] = useState<'rupiah_desc' | 'age_desc' | 'date_desc'>('rupiah_desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) {
      setDomainFilter(initialDomain || 'all');
      setDetectorFilter(initialDetector || 'all');
      setPage(1);
    }
  }, [open, initialDomain, initialDetector]);

  const detectorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of findings) {
      if (domainFilter === 'all' || f.domain === domainFilter) set.add(f.detector);
    }
    return Array.from(set).sort();
  }, [findings, domainFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = findings.filter((f) => {
      if (f.domain === 'kandidat_detektor') return false;
      if (domainFilter !== 'all' && f.domain !== domainFilter) return false;
      if (tierFilter !== 'all' && f.priorityTier !== tierFilter) return false;
      if (detectorFilter !== 'all' && f.detector !== detectorFilter) return false;
      if (q) {
        const hay = `${f.entityDisplayName} ${f.title} ${f.reasonFlagged} ${f.suggestedFix} ${f.detector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'age_desc') return b.ageDays - a.ageDays || b.rupiahImpact - a.rupiahImpact;
      if (sortBy === 'date_desc') return String(b.eventDate || '').localeCompare(String(a.eventDate || ''));
      return b.rupiahImpact - a.rupiahImpact || b.ageDays - a.ageDays;
    });
  }, [findings, search, domainFilter, tierFilter, detectorFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  if (!open) return null;

  const handleDownloadCsv = () => {
    const csv = exportFindingsToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daftar-catatan-froyek-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const modal = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Daftar Lengkap Catatan Perlu Dirapikan"
      data-testid="individual-findings-modal"
    >
      <div className="flex flex-col w-full max-w-4xl max-h-[92vh] rounded-2xl border border-slate-200 bg-white shadow-2xl text-[#0F172A] overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 bg-[#F8FAF9]">
          <div>
            <h3 className="text-sm sm:text-base font-black text-[#0F172A]">
              Daftar Catatan Satu per Satu ({filtered.length} item)
            </h3>
            <p className="text-[11px] text-[#475569]">
              Setiap baris terhubung ke sumber catatan di aplikasi. Tidak ada data yang dihapus.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0F172A]"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              Unduh CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup daftar temuan"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 border-b border-slate-200 p-3 bg-white">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama proyek, tagihan, alasan..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-8 pr-3 text-xs"
            />
          </div>
          <select
            aria-label="Filter bidang"
            value={domainFilter}
            onChange={(e) => {
              setDomainFilter(e.target.value);
              setDetectorFilter('all');
              setPage(1);
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs font-semibold bg-white"
          >
            <option value="all">Semua Bidang</option>
            {(['keuangan', 'proyek', 'sdm', 'kualitas_data', 'purchasing', 'cs'] as OperationalDomain[]).map(
              (d) => (
                <option key={d} value={d}>
                  {DOMAIN_LABELS[d]}
                </option>
              ),
            )}
          </select>
          <select
            aria-label="Filter tingkat prioritas"
            value={tierFilter}
            onChange={(e) => {
              setTierFilter(e.target.value as 'all' | PriorityTier);
              setPage(1);
            }}
            className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs font-semibold bg-white"
          >
            <option value="all">Semua Prioritas</option>
            <option value="mendesak">Mendesak saja</option>
            <option value="penting">Penting saja</option>
            <option value="catatan">Catatan ringan / lama</option>
          </select>
          <div className="flex gap-1.5">
            <select
              aria-label="Filter jenis masalah"
              value={detectorFilter}
              onChange={(e) => {
                setDetectorFilter(e.target.value);
                setPage(1);
              }}
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-300 px-2.5 text-xs font-semibold bg-white"
            >
              <option value="all">Semua Jenis Masalah</option>
              {detectorOptions.map((det) => (
                <option key={det} value={det}>
                  {det.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <select
              aria-label="Urutkan temuan"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="min-h-[44px] rounded-xl border border-slate-300 px-2.5 text-xs font-semibold bg-white"
            >
              <option value="rupiah_desc">Nominal terbesar</option>
              <option value="age_desc">Paling lama</option>
              <option value="date_desc">Tanggal terbaru</option>
            </select>
          </div>
        </div>

        {/* Rows */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {paged.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#475569]">
              Tidak ada catatan yang cocok dengan saringan ini.
            </div>
          ) : (
            paged.map((f) => {
              const tier = TIER_BADGES[f.priorityTier] ?? TIER_BADGES.penting;
              const kindMeta = IMPACT_KIND_META[f.impactKind];
              return (
                <div
                  key={f.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAF9] p-3 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${tier.cls}`}>
                          {tier.label}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] font-semibold">
                          {DOMAIN_LABELS[f.domain as OperationalDomain] || f.domain}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] text-[#475569]">
                          {kindMeta?.shortLabel || f.impactKind}
                        </span>
                        {f.eventDate && (
                          <span className="font-mono text-[10.5px] text-[#475569]">
                            {f.eventDate} {f.ageDays > 0 ? `(${f.ageDays} hr)` : ''}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-sm text-[#0F172A] break-words">
                        {f.entityDisplayName || f.title}
                      </div>
                      <p className="text-[#334155]">
                        <strong>Kenapa ditandai:</strong> {f.reasonFlagged}
                      </p>
                      <p className="text-emerald-900 font-medium">
                        <strong>Saran perbaikan:</strong> {f.suggestedFix}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0 w-full sm:w-auto">
                      {f.rupiahImpact > 0 && (
                        <div className="font-mono text-sm font-black text-[#0F172A]">
                          {formatHonestIdr(f.rupiahImpact, { exact: true })}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onAskAi && (
                          <button
                            type="button"
                            onClick={() => onAskAi(f)}
                            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-[#0F172A]"
                          >
                            Tanya AI
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onNavigateRoute(f.appRoute)}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          Buka di aplikasi
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 bg-[#F8FAF9] text-xs">
          <span className="text-[#475569]">
            Halaman {safePage} dari {totalPages} ({filtered.length} catatan)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold disabled:opacity-45"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold disabled:opacity-45"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
