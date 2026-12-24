import { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import type { BundledDocItem } from '../ReadinessDocViewerModal';
import { Card, SectionTitle } from './workspaceUi';

export default function TrackBDocs({ docs, onOpenDoc }: { docs: BundledDocItem[]; onOpenDoc: (doc: BundledDocItem) => void }) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => docs.filter((doc) => `${doc.title} ${doc.path} ${doc.category}`.toLowerCase().includes(query.toLowerCase())), [docs, query]);
  return <div className="space-y-5"><SectionTitle title="Docs Search & Viewer" subtitle="Pusat dokumen menggunakan bundle yang sudah dipakai readiness viewer. Klik dokumen untuk membuka viewer yang ada." /><Card><label className="relative block"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari judul, path, kategori" className="h-11 w-full rounded-xl border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-slate-700 focus:outline-none" /></label><p className="mt-2 text-xs text-slate-500">{filtered.length} dari {docs.length} dokumen</p></Card><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{filtered.map((doc) => <button key={doc.path} type="button" onClick={() => onOpenDoc(doc)} className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-slate-500"><BookOpen className="h-4 w-4 text-emerald-600" /><p className="mt-2 text-sm font-bold text-slate-900">{doc.title}</p><p className="mt-1 break-all font-mono text-[11px] text-slate-500">{doc.path}</p><span className="mt-3 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600">{doc.category}</span></button>)}</div></div>;
}
