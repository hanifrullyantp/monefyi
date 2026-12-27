import { useMemo, useState } from 'react';
import { Bot, GitBranch, KanbanSquare, Network, Search, ShieldCheck, TreePine } from 'lucide-react';
import type { BundledDocItem } from '../ReadinessDocViewerModal';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import type { FeatureNode } from '../../../data/developerWorkspaceTrackB';
import TrackBAgents from './TrackBAgents';
import TrackBConnectionGraph from './TrackBConnectionGraph';
import TrackBCockpit from './TrackBCockpit';
import TrackBDocs from './TrackBDocs';
import TrackBFeatureTree from './TrackBFeatureTree';
import TrackBKanban from './TrackBKanban';

type Zone = 'cockpit' | 'tree' | 'graph' | 'kanban' | 'docs' | 'agents';
const ZONES: Array<{ id: Zone; label: string; icon: typeof ShieldCheck }> = [
  { id: 'cockpit', label: 'Cockpit', icon: ShieldCheck },
  { id: 'tree', label: 'Feature Tree', icon: TreePine },
  { id: 'graph', label: 'Connection Graph', icon: Network },
  { id: 'kanban', label: 'Kanban Actions', icon: KanbanSquare },
  { id: 'docs', label: 'Docs', icon: Search },
  { id: 'agents', label: 'Agent Reports', icon: Bot },
];

export default function TrackBCommandCenter({ ledger, docs, onOpenDoc }: { ledger: ReadinessLedger; docs: BundledDocItem[]; onOpenDoc: (path: string, title?: string, category?: string) => void }) {
  const [zone, setZone] = useState<Zone>('cockpit');
  const [collapsed, setCollapsed] = useState(true);
  const [target, setTarget] = useState<{ id: string; title: string; moduleCode: string } | null>(null);
  const openDoc = (doc: BundledDocItem | string) => typeof doc === 'string' ? onOpenDoc(doc) : onOpenDoc(doc.path, doc.title, doc.category);
  const title = useMemo(() => ZONES.find((item) => item.id === zone)?.label ?? 'Cockpit', [zone]);
  const navigate = (next: string) => { if (ZONES.some((item) => item.id === next)) setZone(next as Zone); };
  return (
    <section className="space-y-4 rounded-2xl border border-slate-300 bg-[#F8FAF9] p-3 shadow-sm sm:p-4">
      <header className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-white"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2 text-emerald-300"><GitBranch className="h-4 w-4" /><span className="text-[11px] font-black uppercase tracking-[0.18em]">Track B</span></div><h2 className="mt-1 text-xl font-black">Developer Command Center</h2><p className="mt-1 max-w-3xl text-sm text-slate-300">Six zona terhubung untuk menjalankan pekerjaan developer dari sumber readiness kanonik.</p></div><span className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-xs font-bold text-emerald-200">{title}</span></div></header>
      <nav aria-label="Track B zones" className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2">{ZONES.map((item) => { const Icon = item.icon; const active = item.id === zone; return <button key={item.id} type="button" onClick={() => setZone(item.id)} aria-current={active ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}><Icon className="h-3.5 w-3.5" />{item.label}</button>; })}<button type="button" aria-pressed={!collapsed} onClick={() => setCollapsed((value) => !value)} className="ml-auto min-h-10 shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-700">◨ Inspector</button></nav>
      {!collapsed ? <aside className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">Pilih item dari Feature Tree, Pipeline, atau Kanban untuk membuka detail inspeksi.</aside> : null}
      {zone === 'cockpit' ? <TrackBCockpit ledger={ledger} onNavigate={navigate} /> : null}
      {zone === 'tree' ? <TrackBFeatureTree ledger={ledger} onOpenDoc={(path) => openDoc(path)} onOpenKanban={(node: FeatureNode) => { setTarget({ id: node.id, title: node.name, moduleCode: node.id.slice(0, 2) }); setZone('kanban'); }} /> : null}
      {zone === 'graph' ? <TrackBConnectionGraph ledger={ledger} /> : null}
      {zone === 'kanban' ? <TrackBKanban ledger={ledger} initialItem={target} /> : null}
      {zone === 'docs' ? <TrackBDocs docs={docs} onOpenDoc={openDoc} /> : null}
      {zone === 'agents' ? <TrackBAgents ledger={ledger} onOpenDoc={(path) => openDoc(path)} /> : null}
    </section>
  );
}
