import { useMemo, useState } from 'react';
import { ArrowRight, CircleAlert, Search } from 'lucide-react';
import type { ReadinessLedger, ReadinessRelation } from '../AdminHelicopterReadinessTab';
import { Card, SectionTitle } from './workspaceUi';

export default function TrackBConnectionGraph({ ledger }: { ledger: ReadinessLedger }) {
  const [brokenOnly, setBrokenOnly] = useState(false);
  const [unverifiedOnly, setUnverifiedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadinessRelation | null>(null);
  const relations = useMemo(() => (ledger.relations ?? []).filter((relation) => {
    const from = ledger.modules.find((module) => module.id === relation.from);
    const to = ledger.modules.find((module) => module.id === relation.to);
    const unverified = from?.status !== 'SIAP_PAKAI' || to?.status !== 'SIAP_PAKAI';
    const broken = !relation.protocol || unverified;
    const matches = `${relation.id} ${relation.label} ${relation.from} ${relation.to} ${relation.protocol ?? ''}`.toLowerCase().includes(query.toLowerCase());
    return matches && (!brokenOnly || broken) && (!unverifiedOnly || unverified);
  }), [ledger.modules, ledger.relations, brokenOnly, query, unverifiedOnly]);

  return (
    <div className="space-y-5">
      <SectionTitle title="Connection Graph & Inspector" subtitle="Graph memakai relations[] kanonik. Search, broken, dan unverified filters menampilkan hubungan yang perlu ditindak." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <label className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari relasi, modul, protocol" className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm text-slate-900" /></label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={brokenOnly} onChange={(event) => setBrokenOnly(event.target.checked)} /> Broken</label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={unverifiedOnly} onChange={(event) => setUnverifiedOnly(event.target.checked)} /> Unverified</label>
          </div>
          <p className="mb-3 text-xs font-bold text-slate-600">{relations.length} hubungan ditampilkan</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {relations.map((relation) => <button key={relation.id} type="button" onClick={() => setSelected(relation)} className={`rounded-xl border p-3 text-left ${selected?.id === relation.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-50 hover:border-slate-500'}`}><div className="flex items-center gap-2 text-xs font-black"><span>{relation.from.slice(0, 2)}</span><ArrowRight className="h-3.5 w-3.5" /><span>{relation.to.slice(0, 2)}</span><span className="ml-auto rounded bg-white/70 px-1.5 py-0.5 text-[10px] text-slate-700">{relation.kind}</span></div><p className="mt-2 text-sm font-bold">{relation.label}</p><p className={`mt-1 text-xs ${selected?.id === relation.id ? 'text-slate-300' : 'text-slate-600'}`}>{relation.protocol || 'Protocol belum dicatat'}</p></button>)}
          </div>
        </Card>
        <Card>{selected ? <div className="space-y-3"><div className="flex items-center gap-2"><CircleAlert className="h-4 w-4 text-amber-600" /><span className="text-xs font-black">{selected.id}</span></div><h3 className="text-lg font-black">{selected.label}</h3><p className="text-sm leading-relaxed text-slate-700">{selected.description || 'Deskripsi belum dicatat.'}</p><dl className="space-y-2 text-xs"><div><dt className="font-bold text-slate-500">From</dt><dd>{selected.from}</dd></div><div><dt className="font-bold text-slate-500">To</dt><dd>{selected.to}</dd></div><div><dt className="font-bold text-slate-500">Protocol</dt><dd className="break-words">{selected.protocol || 'Belum diverifikasi'}</dd></div></dl></div> : <p className="text-sm leading-relaxed text-slate-600">Pilih hubungan untuk membuka inspector protocol dan status evidence.</p>}</Card>
      </div>
    </div>
  );
}
