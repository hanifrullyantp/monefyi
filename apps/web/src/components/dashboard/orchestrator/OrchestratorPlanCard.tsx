import { ArrowRight, CheckCircle2, Clock3, Layers, MessageSquare, XCircle } from 'lucide-react';
import {
  summarizePlanByAgents,
  type AgentPlanRecord,
  type AgentPlanStepRecord,
} from '../../../services/agentPlanService';
import { formatWorkRatioBadge, humanizePlanStatus, sanitizeOwnerText } from '../../../lib/agent/workItemLabels';
import { getOfficialAgent } from '@agent-core/officialAgents';

interface OrchestratorPlanCardProps {
  plan: AgentPlanRecord | null;
  steps: readonly AgentPlanStepRecord[];
  onOpenPlan: (planId: string) => void;
  onOpenExecution: (planId: string) => void;
  onDiscussPlan: (plan: AgentPlanRecord) => void;
}

const STATUS_BADGE: Record<string, string> = {
  menyusun: 'bg-sky-100 text-sky-900 border-sky-200',
  siap: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  menunggu_persetujuan: 'bg-amber-100 text-amber-900 border-amber-200',
  disetujui: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  berjalan: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  dijeda: 'bg-amber-100 text-amber-900 border-amber-200',
  selesai: 'bg-emerald-700 text-white border-emerald-800',
  sebagian: 'bg-amber-100 text-amber-900 border-amber-200',
  dibatalkan: 'bg-slate-200 text-slate-800 border-slate-300',
  gagal: 'bg-rose-100 text-rose-900 border-rose-200',
};

export default function OrchestratorPlanCard({
  plan,
  steps,
  onOpenPlan,
  onOpenExecution,
  onDiscussPlan,
}: OrchestratorPlanCardProps) {
  if (!plan) return null;

  const byAgents = summarizePlanByAgents(steps);
  const approvedCount = steps.filter((s) => s.status === 'disetujui').length;
  const waitingCount = steps.filter((s) => s.status === 'diusulkan' && s.fixClass !== 'D_keterbatasan_sistem').length;
  const doneCount = steps.filter((s) => s.status === 'selesai').length;
  const failedCount = steps.filter((s) => s.status === 'gagal').length;

  return (
    <section
      aria-label="Rencana Orkestrator"
      data-testid="orchestrator-plan-card"
      className="panel p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald">
              <Layers size={12} /> Rencana Kerja Tim AI · v{plan.version}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${
                STATUS_BADGE[plan.status] ?? 'bg-slate-100 text-slate-800 border-slate-200'
              }`}
            >
              {humanizePlanStatus(plan.status)}
            </span>
            {plan.modelUsed && /demo/i.test(plan.modelUsed) && (
              <span className="text-[11px] text-mist font-medium">(Simulasi Demo)</span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-bold text-bone leading-snug">
            {sanitizeOwnerText(plan.title.replace(/Orkestrasi/gi, 'Kerja Tim AI'))}
          </h3>
          <p className="text-xs text-mist leading-relaxed">
            {sanitizeOwnerText(
              plan.summary.replace(/:\s*\d+\s*Kelas\s*[A-D][^.]*/gi, ''),
            )}{' '}
            <span className="text-muted">({steps.length} langkah disiapkan di rencana ini)</span>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onDiscussPlan(plan)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-bone hover:border-emerald/40"
          >
            <MessageSquare size={12} /> Bahas di Chat
          </button>
          <button
            type="button"
            onClick={() => onOpenExecution(plan.id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-xs font-semibold text-bone hover:border-emerald/40"
          >
            Hasil &amp; Undo ({doneCount}/{steps.length})
          </button>
          <button
            type="button"
            onClick={() => onOpenPlan(plan.id)}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald px-3.5 py-2 text-xs font-bold text-on-accent hover:bg-emerald-deep"
          >
            Buka Halaman Rencana <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {/* Ringkasan Angka */}
      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-mist">
        <span className="inline-flex items-center gap-1 text-emerald font-semibold">
          <CheckCircle2 size={12} /> Selesai: {doneCount}
        </span>
        <span className="inline-flex items-center gap-1 text-amber font-semibold">
          <Clock3 size={12} /> Disetujui siap jalan: {approvedCount} · Menunggu review: {waitingCount}
        </span>
        {failedCount > 0 && (
          <span className="inline-flex items-center gap-1 text-rose font-semibold">
            <XCircle size={12} /> Gagal: {failedCount}
          </span>
        )}
      </div>

      {/* Kemajuan per 6 Agen Aktif dengan penamaan seragam */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {byAgents.map((ag) => {
          const pct = ag.total > 0 ? Math.round((ag.done / ag.total) * 100) : 0;
          const badge = formatWorkRatioBadge(ag.done, ag.total, true);
          const officialName = getOfficialAgent(ag.agent === 'sdm' ? 'hr' : ag.agent).name;
          return (
            <div key={ag.agent} className="panel-flat min-w-0 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-bone">
                <span className="truncate">{officialName}</span>
                <span className="text-[10.5px] font-semibold text-mist shrink-0">
                  {badge}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="text-[10px] text-mist flex flex-wrap justify-between gap-1">
                <span>{ag.waitingApproval > 0 ? `Perlu Anda: ${ag.waitingApproval}` : ag.total > 0 ? 'Semua aman' : 'Belum ada tugas'}</span>
                {ag.failed > 0 && <span className="text-rose font-semibold">{ag.failed} kendala</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
