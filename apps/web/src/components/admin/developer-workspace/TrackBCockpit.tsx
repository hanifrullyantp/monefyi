import { Activity, GitBranch, ListChecks, ShieldCheck } from 'lucide-react';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import { FEATURE_NODES, FEATURE_TREE, READINESS_LAYERS, READINESS_LAYER_LABELS, SYSTEM_INDEX, featureCounts } from '../../../data/developerWorkspaceTrackB';
import { Card, ProgressBar, SectionTitle } from './workspaceUi';

const SCORE_KEY_BY_LAYER: Record<(typeof READINESS_LAYERS)[number], keyof ReadinessLedger['modules'][number]['subScores']> = {
  frontend: 'kelengkapanFitur',
  backend: 'stabilitas',
  database: 'akurasiData',
  systemInfra: 'keamananDeploy',
  testing: 'pengujianOtomatis',
};

export default function TrackBCockpit({ ledger, onNavigate }: { ledger: ReadinessLedger; onNavigate: (zone: string) => void }) {
  const counts = featureCounts();
  const critical = ledger.modules.flatMap((module) => module.remainingItems.filter((item) => item.severity === 'KRITIS'));
  const liveEvidence = FEATURE_NODES.filter((node) => node.evidence?.some((item) => item.status === 'live')).length;
  const modulesWithConnections = SYSTEM_INDEX.modules.filter((module) => (module.counts?.connections ?? 0) > 0).length;
  const layerScores = READINESS_LAYERS.map((layer) => ({ layer, score: Math.round(ledger.modules.reduce((sum, module) => sum + (module.subScores[SCORE_KEY_BY_LAYER[layer]] ?? 0) * module.weight, 0)) }));
  return (
    <div className="space-y-5">
      <SectionTitle title="Track B · Developer Command Center" subtitle="Satu cockpit untuk bukti fitur, hubungan sistem, aksi target, dokumen, dan bootstrap agen. Sumber tetap statis dan dapat diaudit." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={ShieldCheck} label="Skor readiness" value={`${ledger.overall.score}/100`} note={ledger.overall.verdictCode} />
        <Metric icon={ListChecks} label="Feature atoms" value={String(counts.L4)} note={`${liveEvidence} punya bukti live`} />
        <Metric icon={GitBranch} label="Modul ber-koneksi" value={String(modulesWithConnections)} note={`${SYSTEM_INDEX.counts?.connections ?? 0} koneksi terindeks`} />
        <Metric icon={Activity} label="Blocker kritis" value={String(critical.length)} note="Tetap terlihat sebagai blocker" />
      </div>
      <Card className="border-slate-300 bg-slate-950 text-white">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">Track B source health</p>
            <h3 className="mt-1 text-xl font-black">{FEATURE_TREE.title}</h3>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">Index {SYSTEM_INDEX.generatedBy} · {FEATURE_NODES.length} node tree · generated data tidak diedit dari UI.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['tree', 'graph', 'kanban', 'docs', 'agents'] as const).map((zone) => (
              <button key={zone} type="button" onClick={() => onNavigate(zone)} className="min-h-10 rounded-lg border border-white/20 px-3 py-2 text-xs font-bold text-white hover:bg-white/10">Buka {zone}</button>
            ))}
          </div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-5">
          {(['L0', 'L1', 'L2', 'L3', 'L4'] as const).map((level) => (
            <div key={level} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="flex justify-between text-xs font-bold"><span>{level}</span><span>{counts[level]}</span></div>
              <ProgressBar value={counts.L4 ? (counts[level] / counts.L4) * 100 : 0} tone="bg-emerald-400" />
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <SectionTitle title="5-layer readiness heatmap" subtitle="Rata-rata berbobot dari ledger readiness. Nilai ini tidak mengubah skor jujur atau blocker cap." />
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {layerScores.map(({ layer, score }) => <div key={layer} className="rounded-xl border border-slate-200 p-3" style={{ backgroundColor: `hsl(${Math.max(0, score) * 1.2}, 70%, 94%)` }}><p className="text-[11px] font-bold text-slate-600">{READINESS_LAYER_LABELS[layer]}</p><p className="mt-1 text-2xl font-black text-slate-950">{score}</p><ProgressBar value={score} tone={score < 60 ? 'bg-rose-500' : score < 80 ? 'bg-amber-500' : 'bg-emerald-500'} /></div>)}
        </div>
      </Card>
    </div>
  );
}

function Metric({ icon: Icon, label, value, note }: { icon: typeof ShieldCheck; label: string; value: string; note: string }) {
  return <Card><Icon className="h-4 w-4 text-emerald-600" /><p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-3xl font-black text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-600">{note}</p></Card>;
}
