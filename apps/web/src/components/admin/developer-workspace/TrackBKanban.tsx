import { useEffect, useMemo, useState } from 'react';
import { ClipboardCopy, FileText, Plus } from 'lucide-react';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import { BACKLOG_ITEMS, generateBacklogPrompt, type WorkspaceBacklogItem } from '../../../data/developerWorkspaceData';
import { loadDeveloperActions, saveDeveloperAction } from '../../../services/developerWorkspaceTrackBService';
import { Card, copyToClipboard, SectionTitle } from './workspaceUi';

const COLUMNS = ['Inbox', 'Triaged', 'Ready', 'In progress', 'Review', 'Done'] as const;
type Column = typeof COLUMNS[number];
const TEAMS = ['ALL', 'team_1', 'team_2', 'ai_agent', 'owner', 'unassigned'];
const LAYERS = ['ALL', 'L1', 'L2', 'L3', 'L4'];
type ActionState = { status: Column; team: string; layer: string };

const defaultActionState = (layer: string): ActionState => ({ status: 'Inbox', team: 'unassigned', layer });

function blockerItems(ledger: ReadinessLedger): WorkspaceBacklogItem[] {
  return ledger.modules.flatMap((module) => module.remainingItems.map((item) => ({
    id: item.id, track: 'B' as const, priority: item.severity === 'KRITIS' ? 'P0' as const : item.severity === 'TINGGI' ? 'P1' as const : 'P2' as const,
    title: item.title, moduleCode: module.code, arrowIds: [], layer: 'L1' as const, impact: item.impact, problem: item.nextAction,
    files: module.repoPaths, definitionOfDone: [item.nextAction], testCommands: [],
  })));
}

function mergeItems(ledger: ReadinessLedger, initialItem?: { id: string; title: string; moduleCode: string } | null): WorkspaceBacklogItem[] {
  const initial = initialItem && !BACKLOG_ITEMS.some((item) => item.id === initialItem.id)
    ? [{ id: initialItem.id, track: 'B' as const, priority: 'P1' as const, title: initialItem.title, moduleCode: initialItem.moduleCode, arrowIds: [], layer: 'L1' as const, impact: 'Target action dari feature tree', problem: 'Verifikasi atom fitur terpilih', files: [], definitionOfDone: [], testCommands: [] }]
    : [];
  const byKey = new Map<string, WorkspaceBacklogItem>();
  for (const item of [...BACKLOG_ITEMS, ...blockerItems(ledger), ...initial]) byKey.set(item.id, item);
  return [...byKey.values()];
}

export default function TrackBKanban({ ledger, initialItem }: { ledger: ReadinessLedger; initialItem?: { id: string; title: string; moduleCode: string } | null }) {
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('ALL');
  const [team, setTeam] = useState('ALL');
  const [layer, setLayer] = useState('ALL');
  const [copied, setCopied] = useState<string | null>(null);
  const [actions, setActions] = useState<Record<string, ActionState>>({});
  const [manualTitle, setManualTitle] = useState('');
  const [manualItems, setManualItems] = useState<WorkspaceBacklogItem[]>([]);
  const items = useMemo(() => [...mergeItems(ledger, initialItem), ...manualItems], [initialItem, ledger, manualItems]);

  useEffect(() => {
    let active = true;
    void loadDeveloperActions().then((saved) => {
      if (active) setActions(Object.fromEntries(saved.map((action) => [action.id, { status: (action.status as Column) || 'Inbox', team: action.assignedTeam || 'unassigned', layer: action.layer || 'L1' }])));
    });
    return () => { active = false; };
  }, []);

  const visible = items.filter((item) => {
    const state = actions[item.id] || defaultActionState(item.layer);
    return (!query || `${item.id} ${item.title} ${item.moduleCode}`.toLowerCase().includes(query.toLowerCase())) &&
      (priority === 'ALL' || item.priority === priority) && (team === 'ALL' || state.team === team) && (layer === 'ALL' || state.layer === layer);
  });

  const persist = async (item: WorkspaceBacklogItem, patch: Partial<ActionState>) => {
    const current = actions[item.id] || defaultActionState(item.layer);
    const next = { ...current, ...patch };
    setActions((value) => ({ ...value, [item.id]: next }));
    await saveDeveloperAction({ id: item.id, title: item.title, status: next.status, moduleCode: item.moduleCode, layer: next.layer, assignedTeam: next.team, featureNodeId: item.id, description: item.impact, acceptanceCriteria: item.definitionOfDone, targetPaths: item.files, docPaths: [], agentExecutionPrompt: generateBacklogPrompt(item, ledger), updatedAt: new Date().toISOString() });
  };

  const addManual = () => {
    const title = manualTitle.trim();
    if (!title) return;
    const item: WorkspaceBacklogItem = { id: `manual-${Date.now()}`, track: 'B', priority: 'P2', title, moduleCode: 'custom', arrowIds: [], layer: 'L1', impact: 'Manual target', problem: 'Input manual developer', files: [], definitionOfDone: [], testCommands: [] };
    setManualItems((current) => [item, ...current]);
    setActions((current) => ({ ...current, [item.id]: defaultActionState(item.layer) }));
    setManualTitle('');
  };

  const copy = async (item: WorkspaceBacklogItem) => {
    if (await copyToClipboard(generateBacklogPrompt(item, ledger))) {
      setCopied(item.id);
      window.setTimeout(() => setCopied((value) => value === item.id ? null : value), 1800);
    }
  };

  return <div className="space-y-5">
    <SectionTitle title="Kanban Target Action" subtitle="Enam kolom, filter team/layer, kartu manual, detail dokumen, dan prompt agen yang dapat disalin. Blocker readiness digabung berdasarkan key kartu." />
    <Card><div className="grid gap-2 md:grid-cols-5"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari action" className="h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 md:col-span-2" /><select value={priority} onChange={(event) => setPriority(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"><option value="ALL">Semua prioritas</option>{['P0', 'P1', 'P2', 'P3'].map((value) => <option key={value}>{value}</option>)}</select><select value={team} onChange={(event) => setTeam(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">{TEAMS.map((value) => <option key={value}>{value === 'ALL' ? 'Semua team' : value}</option>)}</select><select value={layer} onChange={(event) => setLayer(event.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900">{LAYERS.map((value) => <option key={value}>{value === 'ALL' ? 'Semua layer' : value}</option>)}</select></div><div className="mt-3 flex gap-2"><input value={manualTitle} onChange={(event) => setManualTitle(event.target.value)} placeholder="Tambah kartu manual" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-900" /><button type="button" onClick={addManual} className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white"><Plus className="h-3.5 w-3.5" />Tambah</button></div></Card>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">{COLUMNS.map((column) => <section key={column} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-2"><h3 className="text-[10px] font-black uppercase text-slate-500">{column}</h3>{visible.filter((item) => (actions[item.id] || defaultActionState(item.layer)).status === column).map((item) => { const state = actions[item.id] || defaultActionState(item.layer); return <article key={item.id} className="mt-2 rounded-lg border border-slate-200 bg-white p-2"><button type="button" onClick={() => persist(item, { status: COLUMNS[(COLUMNS.indexOf(column) + 1) % COLUMNS.length] })} className="text-left text-xs font-black text-slate-900">{item.title}</button><p className="mt-1 text-[10px] text-slate-500">{item.moduleCode} · {state.layer} · {state.team}</p><p className="mt-1 text-[10px] leading-relaxed text-slate-600">{item.impact}</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => copy(item)} className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700"><ClipboardCopy className="h-3 w-3" />{copied === item.id ? 'Copied' : 'Prompt'}</button><span className="inline-flex items-center gap-1 text-[10px] text-slate-500"><FileText className="h-3 w-3" />{item.files.length} files</span></div></article>; })}</section>)}</div>
  </div>;
}
