import { useMemo, useState } from 'react';
import { Check, ClipboardCopy, FileCode2, ListChecks, Search } from 'lucide-react';
import { showToast } from '../../../store/uiStore';
import type { ReadinessLedger } from '../AdminHelicopterReadinessTab';
import {
  BACKLOG_ITEMS,
  BACKLOG_TRACKS,
  generateBacklogPrompt,
  type IntegrationPriority,
  type WorkspaceBacklogItem,
} from '../../../data/developerWorkspaceData';
import {
  Card,
  LayerBadge,
  PriorityBadge,
  SectionTitle,
  copyToClipboard,
} from './workspaceUi';

type TrackFilter = 'ALL' | 'A' | 'B' | 'C' | 'D';
type PriorityFilter = 'ALL' | IntegrationPriority;

interface DeveloperBacklogTabProps {
  ledger: ReadinessLedger;
}

const PRIORITIES: PriorityFilter[] = ['ALL', 'P0', 'P1', 'P2', 'P3'];

const TRACK_STYLE: Record<string, string> = {
  A: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  B: 'bg-sky-50 text-sky-900 border-sky-300',
  C: 'bg-violet-50 text-violet-900 border-violet-300',
  D: 'bg-amber-50 text-amber-900 border-amber-300',
};

function matchesQuery(item: WorkspaceBacklogItem, q: string): boolean {
  if (!q) return true;
  const hay = [
    item.id,
    item.title,
    item.problem,
    item.impact,
    item.moduleCode,
    item.track,
    item.priority,
    item.layer,
    ...item.files,
    ...item.definitionOfDone,
    ...item.testCommands,
    ...item.arrowIds,
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q.toLowerCase());
}

export default function DeveloperBacklogTab({ ledger }: DeveloperBacklogTabProps) {
  const [track, setTrack] = useState<TrackFilter>('ALL');
  const [priority, setPriority] = useState<PriorityFilter>('ALL');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      BACKLOG_ITEMS.filter(
        (item) =>
          (track === 'ALL' || item.track === track) &&
          (priority === 'ALL' || item.priority === priority) &&
          matchesQuery(item, query.trim()),
      ),
    [track, priority, query],
  );

  const handleCopy = async (item: WorkspaceBacklogItem) => {
    const ok = await copyToClipboard(generateBacklogPrompt(item, ledger));
    if (ok) {
      setCopiedId(item.id);
      showToast(`Prompt tugas ${item.id} disalin ke clipboard`, 'success');
      window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2200);
    } else {
      showToast('Gagal menyalin prompt tugas ke clipboard', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <SectionTitle
        title={`PR Tim & Backlog Eksekusi (${BACKLOG_ITEMS.length} item)`}
        subtitle="Tiap kartu adalah satu unit kerja yang bisa langsung diserahkan ke developer atau agen AI: badge prioritas P0–P3, dampak, file target, Definition of Done, perintah uji, dan tombol Salin Prompt Tugas."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {BACKLOG_TRACKS.map((t) => {
          const count = BACKLOG_ITEMS.filter((b) => b.track === t.id).length;
          const active = track === t.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTrack(active ? 'ALL' : t.id)}
              className={`rounded-2xl border p-3 text-left transition ${
                active ? 'border-slate-900 bg-slate-900 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${active ? 'border-white/40 bg-white/10 text-white' : TRACK_STYLE[t.id]}`}>
                  Track {t.id}
                </span>
                <span className={`text-lg font-black ${active ? 'text-white' : 'text-slate-900'}`}>{count}</span>
              </div>
              <p className={`mt-1.5 text-sm font-bold ${active ? 'text-white' : 'text-slate-900'}`}>{t.name}</p>
              <p className={`mt-1 text-[11px] leading-relaxed ${active ? 'text-slate-200' : 'text-slate-600'}`}>{t.description}</p>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Prioritas</span>
            {PRIORITIES.map((p) => {
              const active = priority === p;
              const count = p === 'ALL' ? BACKLOG_ITEMS.length : BACKLOG_ITEMS.filter((b) => b.priority === p).length;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPriority(p)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p === 'ALL' ? 'Semua' : p} ({count})
                </button>
              );
            })}
          </div>
          <label className="relative flex min-w-[200px] flex-1 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari ID, judul, file, atau modul…"
              aria-label="Cari backlog"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none"
            />
          </label>
          <span className="text-xs font-semibold text-slate-600">
            Menampilkan {filtered.length} dari {BACKLOG_ITEMS.length} PR
          </span>
        </div>
        {track !== 'ALL' || priority !== 'ALL' || query ? (
          <button
            type="button"
            onClick={() => {
              setTrack('ALL');
              setPriority('ALL');
              setQuery('');
            }}
            className="mt-2 text-xs font-semibold text-slate-700 underline decoration-dotted hover:text-slate-950"
          >
            Reset semua filter
          </button>
        ) : null}
      </Card>

      {filtered.length === 0 ? (
        <Card className="text-sm text-slate-600">Tidak ada PR yang cocok dengan filter saat ini.</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((item) => {
            const copied = copiedId === item.id;
            return (
              <article key={item.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  <PriorityBadge priority={item.priority} />
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${TRACK_STYLE[item.track]}`}>Track {item.track}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-800">Modul {item.moduleCode}</span>
                  <LayerBadge layer={item.layer} />
                  <span className="ml-auto text-xs font-black text-slate-700">{item.id}</span>
                </div>

                <h3 className="mt-2 text-base font-bold leading-snug text-slate-900">{item.title}</h3>
                <p className="mt-1 text-xs font-semibold text-slate-700">{item.impact}</p>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.problem}</p>

                {item.arrowIds.length ? (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Panah terkait</span>
                    {item.arrowIds.map((id) => (
                      <span key={id} className="rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800">
                        {id}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" /> File target
                    </p>
                    <ul className="mt-1 space-y-1">
                      {item.files.map((f) => (
                        <li key={f} className="break-all rounded bg-slate-50 px-1.5 py-1 font-mono text-[11px] leading-snug text-slate-800">
                          {f}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> Definition of Done
                    </p>
                    <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-700">
                      {item.definitionOfDone.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                {item.testCommands.length ? (
                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Perintah uji</p>
                    <ul className="mt-1 space-y-1">
                      {item.testCommands.map((cmd) => (
                        <li key={cmd} className="break-all rounded-lg bg-slate-900 px-2 py-1.5 font-mono text-[11px] leading-snug text-slate-100">
                          {cmd}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-500">Prompt menyertakan read-first, DoD, dan aturan anti-inflasi skor.</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(item)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                      copied ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white hover:bg-slate-700'
                    }`}
                  >
                    {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />}
                    {copied ? 'Prompt Disalin' : 'Salin Prompt Tugas'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
