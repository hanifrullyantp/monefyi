import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { FEATURE_TREE, type FeatureNode, moduleForFeature } from '../../../data/developerWorkspaceTrackB';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import { Card, SectionTitle } from './workspaceUi';

export default function TrackBFeatureTree({ ledger, onOpenDoc, onOpenKanban }: { ledger: ReadinessLedger; onOpenDoc: (path: string) => void; onOpenKanban: (node: FeatureNode) => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FeatureNode | null>(null);
  const matches = (node: FeatureNode): boolean => !query || [node.id, node.name, ...(node.codePaths ?? []), ...(node.docPaths ?? [])].join(' ').toLowerCase().includes(query.toLowerCase()) || Boolean(node.children?.some(matches));
  return <div className="space-y-5"><SectionTitle title="Feature Tree L0 → L4" subtitle="Telusuri domain, capability, workflow, implementation surface, hingga atom yang dapat diverifikasi. Setiap node menampilkan check, path, dokumen, dan target action." /><div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"><Card><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari node, path, atau dokumen" className="mb-3 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-slate-700 focus:outline-none" /><div className="space-y-1">{FEATURE_TREE.domains.map((node) => <TreeNode key={node.id} node={node} depth={0} matches={matches} selected={selected?.id === node.id} onSelect={setSelected} />)}</div></Card><Card>{selected ? <NodeInspector node={selected} ledger={ledger} onOpenDoc={onOpenDoc} onOpenKanban={onOpenKanban} /> : <p className="text-sm leading-relaxed text-slate-600">Pilih node untuk membuka inspector checks, evidence, source paths, dan dokumen.</p>}</Card></div></div>;
}

function TreeNode({ node, depth, matches, selected, onSelect }: { node: FeatureNode; depth: number; matches: (node: FeatureNode) => boolean; selected: boolean; onSelect: (node: FeatureNode) => void }) {
  const [open, setOpen] = useState(depth < 2);
  const visible = matches(node);
  if (!visible) return null;
  const hasChildren = Boolean(node.children?.length);
  return <div><button type="button" onClick={() => { setOpen((value) => !value); onSelect(node); }} className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left text-sm ${selected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'}`} style={{ paddingLeft: `${8 + depth * 18}px` }}>{hasChildren ? (open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />) : <span className="w-4" />}<span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-black text-slate-700">{node.level}</span><span className="min-w-0 flex-1 truncate font-semibold">{node.name}</span>{node.score != null ? <span className="text-xs font-black">{node.score}</span> : null}</button>{open && node.children?.map((child) => <TreeNode key={child.id} node={child} depth={depth + 1} matches={matches} selected={false} onSelect={onSelect} />)}</div>;
}

function NodeInspector({ node, ledger, onOpenDoc, onOpenKanban }: { node: FeatureNode; ledger: ReadinessLedger; onOpenDoc: (path: string) => void; onOpenKanban: (node: FeatureNode) => void }) {
  const module = moduleForFeature(node);
  const readinessModule = ledger.modules.find((item) => item.code === node.id.slice(0, 2));
  return <div className="space-y-4"><div><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{node.id} · {node.level}</p><h3 className="mt-1 text-lg font-black text-slate-900">{node.name}</h3><p className="mt-1 text-sm text-slate-600">{node.mvpTarget || readinessModule?.honestSummary || 'Evidence atom dari feature tree kanonik.'}</p></div><div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Score</span><strong className="block text-lg">{node.score ?? '—'}</strong></div><div className="rounded-lg bg-slate-50 p-2"><span className="text-slate-500">Module index</span><strong className="block text-lg">{module?.code ?? '—'}</strong></div></div><List label="Checks" values={node.checks} /><List label="Code paths" values={node.codePaths} mono /><List label="Evidence" values={node.evidence?.map((item) => `${item.kind}: ${item.path} (${item.status})`)} mono /><div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Dokumen</p><div className="mt-1 space-y-1">{node.docPaths?.map((path) => <button key={path} type="button" onClick={() => onOpenDoc(path)} className="flex w-full items-center gap-1 text-left text-xs font-semibold text-emerald-700 hover:underline"><ExternalLink className="h-3 w-3" />{path}</button>)}</div></div><button type="button" onClick={() => onOpenKanban(node)} className="min-h-11 w-full rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700">Buat target action Kanban</button></div>;
}

function List({ label, values, mono = false }: { label: string; values?: string[]; mono?: boolean }) { return <div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p><ul className={`mt-1 space-y-1 text-xs text-slate-700 ${mono ? 'font-mono' : ''}`}>{(values?.length ? values : ['Belum tercatat']).map((value) => <li key={value} className="rounded bg-slate-50 px-2 py-1 break-all">{value}</li>)}</ul></div>; }
