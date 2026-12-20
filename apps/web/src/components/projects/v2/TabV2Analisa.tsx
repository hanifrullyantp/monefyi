import { useEffect, useState } from 'react';
import {
  Loader2, CheckCircle2, AlertTriangle, AlertOctagon, Info, Wallet, Activity, Calendar,
} from 'lucide-react';
import { analyzeProject, type AnalyzeResult } from '../../../services/analyzeService';
import type { NormalizedProjectView } from '../../../lib/migration/project-normalize';
import {
  computeAnalisaHealthScore,
  computeProjectedEndDate,
  getAnalisaFinanceBadge,
  getBehindScheduleAdvice,
} from '../../../lib/projects/projectAnalysisMetrics';
import { formatRupiah } from '../../../utils/projectUi';

type Props = {
  projectId: string;
  normalized: NormalizedProjectView;
  onNavigateTab?: (tab: 'keuangan' | 'progress' | 'laporan') => void;
};

export default function TabV2Analisa({ projectId, normalized, onNavigateTab }: Props) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState('');
  const p = normalized.project;
  const rapPct = p.rap.totalRAP > 0 ? (p.rap.realisasi / p.rap.totalRAP) * 100 : 0;
  const isCashDeficit = p.saldo < 0;
  const isOverBudget = p.rap.totalRAP > 0 && p.rap.realisasi > p.rap.totalRAP;
  const isNearBudget = !isOverBudget && p.rap.totalRAP > 0 && rapPct >= 85;
  const dev = p.progress.deviation;
  const isBehindSchedule = p.progress.actual < 100 && dev < -5;
  const evmTotalBudget = (result?.evm as { total_budget?: number } | undefined)?.total_budget;

  const healthScore = computeAnalisaHealthScore({
    totalRAP: p.rap.totalRAP,
    realisasi: p.rap.realisasi,
    saldo: p.saldo,
    estLaba: p.rap.estLaba,
    contractValue: p.contractValue,
    actualProgress: p.progress.actual,
    progressDeviation: dev,
    evm: result?.evm
      ? {
          cpi: result.evm.cpi,
          spi: result.evm.spi,
          ac: result.evm.ac,
          totalBudget: evmTotalBudget ?? p.rap.totalRAP,
        }
      : null,
  });

  const financeBadge = getAnalisaFinanceBadge({
    isCashDeficit,
    isOverBudget,
    isNearBudget,
    totalPemasukan: normalized.totalPemasukan,
    estLaba: p.rap.estLaba,
  });
  const projectedEnd = computeProjectedEndDate({
    startDate: p.startDate,
    endDate: p.endDate,
    actualProgress: p.progress.actual,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const r = await analyzeProject(projectId);
        if (!cancelled) setResult(r);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Gagal analisa');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>;

  const scoreColor = healthScore >= 80 ? '#10B981' : healthScore >= 60 ? '#F59E0B' : '#EF4444';
  const dash = (healthScore / 100) * 314;

  return (
    <div className="space-y-5">
      <div
        className="relative overflow-hidden rounded-[24px] p-6 text-white shadow-[0_18px_40px_-24px_rgba(10,77,56,0.55)]"
        style={{ background: 'linear-gradient(135deg, #0A4D38 0%, #0F7052 100%)' }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.55) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.55) 1px, transparent 1px)',
            backgroundSize: '28px 28px, 28px 28px, 100% 100%',
          }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-100/85 flex items-center gap-1.5 mb-2">
              <Activity className="w-4 h-4" /> Analisa Proyek
            </div>
            <div className="text-2xl font-black tracking-tight">{p.name}</div>
            <p className="text-sm text-emerald-50/80 mt-1">
              Realisasi {p.progress.actual}% vs rencana {p.progress.plan}% · Deviasi {dev >= 0 ? '+' : ''}{dev}%
            </p>
          </div>
          <div className="relative inline-flex items-center justify-center">
            <svg width="112" height="112" viewBox="0 0 120 120" className="rotate-[-90deg]">
              <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="10" />
              <circle cx="60" cy="60" r="50" fill="none" stroke={scoreColor} strokeWidth="10"
                strokeLinecap="round" strokeDasharray={`${dash} 314`} />
            </svg>
            <div className="absolute text-center">
              <div className="text-3xl font-black text-white">{healthScore}</div>
              <div className="text-[10px] text-emerald-100/70">/ 100</div>
            </div>
          </div>
        </div>
        <div className="relative flex flex-wrap gap-2 mt-4">
          <Badge
            icon={
              financeBadge.color === 'rose'
                ? AlertOctagon
                : financeBadge.color === 'amber'
                  ? AlertTriangle
                  : CheckCircle2
            }
            color={financeBadge.color}
            label={financeBadge.label}
          />
          {p.progress.actual >= 100 ? (
            <Badge icon={CheckCircle2} color="emerald" label="Progress: Selesai 100%" />
          ) : isBehindSchedule ? (
            <Badge icon={AlertTriangle} color="amber" label={`Progress: Terlambat (${dev}%)`} />
          ) : dev > 5 ? (
            <Badge icon={CheckCircle2} color="emerald" label={`Progress: Lebih Cepat (+${dev}%)`} />
          ) : (
            <Badge icon={CheckCircle2} color="emerald" label="Progress: Sesuai Jadwal" />
          )}
          {rapPct > 100 && <Badge icon={AlertOctagon} color="rose" label="RAP: Over Budget" />}
        </div>
      </div>

      {error && (
        <div className="rounded-[20px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Analisa AI tidak tersedia: {error}. Skor di atas tetap dihitung dari data proyek.
        </div>
      )}

      {result?.evm && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <MetricCard label="CPI" value={result.evm.cpi.toFixed(2)} hint={result.evm.cpi >= 1 ? 'Efisien biaya' : 'Boros biaya'} good={result.evm.cpi >= 1} />
          <MetricCard label="SPI" value={result.evm.spi.toFixed(2)} hint={result.evm.spi >= 1 ? 'Sesuai jadwal' : 'Terlambat'} good={result.evm.spi >= 1} />
          <MetricCard label="EAC" value={formatRupiah(result.evm.eac)} hint="Estimasi biaya akhir" />
          <MetricCard label="ETC" value={formatRupiah(result.evm.etc)} hint="Sisa biaya" />
        </div>
      )}

      {onNavigateTab && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab('keuangan')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white border border-[#E5EAE8] text-xs font-bold text-[#0A3A2E] hover:bg-[#F4F7F5]"
          >
            <Wallet className="w-3.5 h-3.5" /> Lihat Keuangan
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('progress')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white border border-[#E5EAE8] text-xs font-bold text-[#0A3A2E] hover:bg-[#F4F7F5]"
          >
            <Activity className="w-3.5 h-3.5" /> Lihat Progress
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('laporan')}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-[#0A3A2E] text-xs font-bold text-white hover:bg-[#0A4D38]"
          >
            <Calendar className="w-3.5 h-3.5" /> Buat Laporan
          </button>
        </div>
      )}

      <Section title="Analisa Keuangan" icon={Wallet}>
        {isCashDeficit ? (
          <AlertCard
            variant="danger"
            icon={AlertOctagon}
            title="Defisit Kas Operasional Proyek"
            desc={`Pengeluaran (${formatRupiah(p.rap.realisasi)}) melebihi dana masuk (${formatRupiah(normalized.totalPemasukan)}) sebesar ${formatRupiah(Math.abs(p.saldo))}. Segera ajukan penagihan termin ke klien.`}
          />
        ) : p.saldo === 0 && normalized.totalPemasukan === 0 ? (
          <AlertCard
            variant="info"
            icon={Info}
            title="Belum Ada Dana Masuk"
            desc="Proyek belum mencatat penerimaan DP atau termin dari klien."
          />
        ) : (
          <AlertCard
            variant="success"
            icon={CheckCircle2}
            title="Cashflow Proyek Positif"
            desc={`Saldo kas proyek ${formatRupiah(p.saldo)} tersedia dan sehat untuk operasional lapangan.`}
          />
        )}
        {rapPct > 100 ? (
          <AlertCard
            variant="danger"
            icon={AlertOctagon}
            title={`Realisasi Melebihi RAP +${(rapPct - 100).toFixed(0)}%`}
            desc={`Total realisasi ${formatRupiah(p.rap.realisasi)} telah melampaui plafon RAP ${formatRupiah(p.rap.totalRAP)}.`}
          />
        ) : isNearBudget ? (
          <AlertCard
            variant="warning"
            icon={AlertTriangle}
            title={`Serapan Anggaran RAP Mencapai ${rapPct.toFixed(0)}%`}
            desc={`Realisasi ${formatRupiah(p.rap.realisasi)} dari total RAP ${formatRupiah(p.rap.totalRAP)}. Kendalikan sisa belanja.`}
          />
        ) : null}
        {normalized.hutangItems.length > 0 && (
          <AlertCard
            variant="danger"
            icon={AlertOctagon}
            title="Kewajiban / Hutang Proyek Aktif"
            desc={`${normalized.hutangItems[0].name} sebesar ${formatRupiah(normalized.hutangItems[0].amount)}`}
          />
        )}
      </Section>

      <Section title="Analisa Progress" icon={Activity}>
        {p.progress.actual >= 100 ? (
          <AlertCard
            variant="success"
            icon={CheckCircle2}
            title="Pekerjaan Fisik Selesai 100%"
            desc="Seluruh bobot pekerjaan telah selesai. Pastikan berita acara serah terima (BAST) dan pelunasan termin selesai."
          />
        ) : isBehindSchedule ? (
          <AlertCard
            variant="warning"
            icon={AlertTriangle}
            title={`Deviasi Jadwal ${dev}% (Realisasi ${p.progress.actual}% vs Rencana ${p.progress.plan}%)`}
            desc={getBehindScheduleAdvice(p.type)}
          />
        ) : (
          <AlertCard
            variant="success"
            icon={CheckCircle2}
            title={`Progres Sesuai Target (Realisasi ${p.progress.actual}% vs Rencana ${p.progress.plan}%)`}
            desc="Eksekusi pekerjaan lapangan berjalan on-track terhadap jadwal proyek."
          />
        )}
        <AlertCard
          variant="info"
          icon={CheckCircle2}
          title={`${normalized.checkedCount}/${normalized.totalWorkItems} Pos RAP Memiliki Realisasi`}
          desc="Jumlah item anggaran RAP yang sudah memiliki catatan pengeluaran aktual."
        />
      </Section>

      {result?.recommendations?.map((rec, i) => {
        const desc = (rec as { description?: string; message?: string }).description || rec.message || '';
        return <AlertCard key={i} variant="info" icon={Info} title={rec.title} desc={desc} />;
      })}

      <div className="rounded-[20px] border border-[#E5EAE8] bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-[#E5EAE8]">
          <Calendar className="w-5 h-5 text-[#0A3A2E]" />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0A3A2E]">
            Proyeksi Akhir Proyek
          </span>
        </div>
        <div className="p-5 grid sm:grid-cols-3 gap-4 text-center text-sm">
          <div className="p-4 bg-[#F4F7F5] rounded-2xl">
            <div className="text-xs text-slate-500">Est. Selesai</div>
            <div className={`font-black mt-1 ${projectedEnd.isOverdue ? 'text-rose-600' : 'text-[#0A3A2E]'}`}>
              {projectedEnd.label}
            </div>
            {projectedEnd.isOverdue && projectedEnd.projectedDate && p.endDate && (
              <div className="text-[11px] text-slate-500 mt-0.5">Target awal: {p.endDate}</div>
            )}
          </div>
          <div className="p-4 bg-[#F4F7F5] rounded-2xl">
            <div className="text-xs text-slate-500">Est. Laba</div>
            <div className={`font-black mt-1 ${p.rap.estLaba < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
              {formatRupiah(p.rap.estLaba)}
            </div>
          </div>
          <div className="p-4 bg-[#F4F7F5] rounded-2xl">
            <div className="text-xs text-slate-500">Sisa Kontrak</div>
            <div className="font-black text-[#0A3A2E] mt-1">{formatRupiah(normalized.sisaKontrak)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, hint, good }: { label: string; value: string; hint: string; good?: boolean }) {
  return (
    <div className="rounded-[20px] border border-[#E5EAE8] bg-white p-4">
      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</div>
      <div className={`mt-1 text-xl font-black ${good === undefined ? 'text-[#0A3A2E]' : good ? 'text-emerald-700' : 'text-rose-600'}`}>
        {value}
      </div>
      <div className="text-[11px] text-slate-500 mt-0.5">{hint}</div>
    </div>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: typeof Wallet; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 font-bold text-slate-800 mb-3">
        <Icon className="w-5 h-5 text-slate-500" /> {title}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Badge({ icon: Icon, color, label }: { icon: typeof CheckCircle2; color: string; label: string }) {
  const cls = color === 'emerald' ? 'bg-emerald-50 text-emerald-700'
    : color === 'amber' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700';
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${cls}`}>
      <Icon className="w-3.5 h-3.5" /> {label}
    </span>
  );
}

function AlertCard({ variant, icon: Icon, title, desc }: {
  variant: 'success' | 'warning' | 'danger' | 'info';
  icon: typeof CheckCircle2;
  title: string;
  desc: string;
}) {
  const styles = {
    success: 'bg-emerald-50 border-emerald-100 text-emerald-800',
    warning: 'bg-amber-50 border-amber-100 text-amber-800',
    danger: 'bg-rose-50 border-rose-100 text-rose-800',
    info: 'bg-blue-50 border-blue-100 text-blue-800',
  };
  return (
    <div className={`flex gap-3 p-4 rounded-xl border ${styles[variant]}`}>
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <div>
        <div className="font-bold text-sm">{title}</div>
        <p className="text-xs mt-0.5 opacity-90">{desc}</p>
      </div>
    </div>
  );
}
