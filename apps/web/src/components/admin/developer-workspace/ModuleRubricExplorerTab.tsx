import { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Filter,
  Search,
  ShieldAlert,
} from 'lucide-react';
import type { ReadinessLedger, ReadinessModule } from '../AdminHelicopterReadinessTab';
import type { BundledDocItem } from '../ReadinessDocViewerModal';
import { exportWorkspaceJson, exportWorkspaceMarkdown } from '../../../data/developerWorkspaceData';
import {
  Card,
  ProgressBar,
  SectionTitle,
  SeverityBadge,
  downloadTextFile,
} from './workspaceUi';

interface ModuleRubricExplorerTabProps {
  ledger: ReadinessLedger;
  docs: BundledDocItem[];
  onOpenDoc: (path: string, title: string, category: string) => void;
  selectedModuleCode: string | null;
  onSelectModule: (code: string | null) => void;
}

const STATUS_LABEL: Record<string, string> = {
  SIAP_PAKAI: 'SIAP PAKAI',
  SIAP_TERBATAS: 'SIAP TERBATAS',
  INDIKATIF_BETA: 'INDIKATIF BETA',
  BELUM_LAYAK: 'BELUM LAYAK',
};

const STATUS_CLASS: Record<string, string> = {
  SIAP_PAKAI: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  SIAP_TERBATAS: 'bg-sky-50 text-sky-900 border-sky-300',
  INDIKATIF_BETA: 'bg-amber-50 text-amber-900 border-amber-300',
  BELUM_LAYAK: 'bg-rose-50 text-rose-900 border-rose-300',
};

const SUB_SCORE_LABEL: Record<string, string> = {
  stabilitas: 'Stabilitas',
  akurasiData: 'Akurasi Data',
  kelengkapanFitur: 'Kelengkapan Fitur',
  keamananDeploy: 'Keamanan & Deploy',
  pengujianOtomatis: 'Pengujian Otomatis',
};

interface AgentHistoryRow {
  date?: string;
  agent?: string;
  summary?: string;
  scoreAfter?: number;
}

function getAgentHistory(module: ReadinessModule): AgentHistoryRow[] {
  const raw = (module as unknown as { agentHistory?: AgentHistoryRow[] }).agentHistory;
  return Array.isArray(raw) ? raw : [];
}

export default function ModuleRubricExplorerTab({
  ledger,
  docs,
  onOpenDoc,
  selectedModuleCode,
  onSelectModule,
}: ModuleRubricExplorerTabProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [changelogModule, setChangelogModule] = useState<string>('ALL');
  const [changelogQuery, setChangelogQuery] = useState('');
  const [showAllChangelog, setShowAllChangelog] = useState(false);
  const [docQuery, setDocQuery] = useState('');

  const statuses = useMemo(() => Array.from(new Set(ledger.modules.map((m) => m.status))), [ledger.modules]);
  const filteredModules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ledger.modules.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return [m.code, m.name, m.shortName, m.honestSummary, m.capReason ?? '', m.domainRoute ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [ledger.modules, query, statusFilter]);

  const selectedModule = ledger.modules.find((m) => m.code === selectedModuleCode) ?? null;
  const changelog = useMemo(() => ledger.changelog ?? [], [ledger.changelog]);

  const changelogModules = useMemo(
    () => Array.from(new Set(changelog.map((c) => c.moduleCode))),
    [changelog],
  );
  const filteredChangelog = useMemo(() => {
    const q = changelogQuery.trim().toLowerCase();
    return [...changelog]
      .reverse()
      .filter((c) => {
        if (changelogModule !== 'ALL' && c.moduleCode !== changelogModule) return false;
        if (!q) return true;
        return [c.date, c.moduleCode, c.agent, c.summary, String(c.scoreAfter ?? '')]
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
  }, [changelog, changelogModule, changelogQuery]);
  const visibleChangelog = showAllChangelog ? filteredChangelog : filteredChangelog.slice(0, 12);

  const availableDocs = useMemo(() => {
    const q = docQuery.trim().toLowerCase();
    return docs
      .filter((d) => (q ? [d.path, d.title, d.category, ...(d.moduleIds || [])].join(' ').toLowerCase().includes(q) : true))
      .slice()
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [docs, docQuery]);

  const handleExportJson = () => {
    downloadTextFile('froyek-workspace-export.json', exportWorkspaceJson(ledger), 'application/json;charset=utf-8');
  };
  const handleExportMarkdown = () => {
    downloadTextFile('froyek-workspace-export.md', exportWorkspaceMarkdown(ledger), 'text/markdown;charset=utf-8');
  };

  const criticalCount = ledger.modules.reduce(
    (acc, m) => acc + m.remainingItems.filter((r) => r.severity === 'KRITIS').length,
    0,
  );

  return (
    <div className="space-y-5">
      <SectionTitle
        title={`Audit ${ledger.modules.length} Modul & Pusat Dokumen`}
        subtitle={`Rincian rubrik tiap modul (bobot, sub-skor, blocker kritis, riwayat agen), riwayat perubahan lintas-modul, dan seluruh dokumen yang dibundel. Ekspor bersifat read-only dan bebas secret.`}
        right={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Ekspor JSON
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Ekspor Markdown
            </button>
          </div>
        }
      />

      <Card className="border-slate-300">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Skor keseluruhan</p>
            <p className="text-2xl font-black text-slate-900">{ledger.overall.score}/100</p>
            <p className="text-xs text-slate-600">{ledger.overall.verdictLabel}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Skor mentah berbobot</p>
            <p className="text-2xl font-black text-slate-900">{ledger.overall.rawWeightedScore}</p>
            <p className="text-xs text-slate-600">target {ledger.overall.targetScore}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Item selesai / sisa</p>
            <p className="text-2xl font-black text-slate-900">
              {ledger.overall.totalDone} / {ledger.overall.totalRemaining}
            </p>
            <p className="text-xs text-slate-600">{criticalCount} blocker kritis terbuka</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Total bobot modul</p>
            <p className="text-2xl font-black text-slate-900">
              {Math.round(ledger.modules.reduce((acc, m) => acc + (m.weight || 0), 0) * 100)}%
            </p>
            <p className="text-xs text-slate-600">{ledger.modules.length} modul aktif</p>
          </div>
        </div>
        <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          {ledger.overall.honestSummary}
        </p>
        {ledger.overall.capReason ? (
          <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-950">
            <span className="font-bold">Cap aktif:</span> {ledger.overall.capReason}
          </p>
        ) : null}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex min-w-[200px] flex-1 items-center">
            <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari modul, kode, atau ringkasan…"
              aria-label="Cari modul"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" /> Status
            </span>
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                statusFilter === 'ALL' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              Semua ({ledger.modules.length})
            </button>
            {statuses.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  statusFilter === st ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {STATUS_LABEL[st] ?? st} ({ledger.modules.filter((m) => m.status === st).length})
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="space-y-2">
          {filteredModules.map((mod) => {
            const active = mod.code === selectedModuleCode;
            const crit = mod.remainingItems.filter((r) => r.severity === 'KRITIS').length;
            return (
              <button
                key={mod.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectModule(active ? null : mod.code)}
                className={`w-full rounded-2xl border p-3 text-left transition ${
                  active ? 'border-slate-900 bg-slate-900 text-white shadow' : 'border-slate-200 bg-white text-slate-900 hover:border-slate-400'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                      active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {mod.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-bold">{mod.shortName}</p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          active ? 'border-white/30 bg-white/10 text-white' : STATUS_CLASS[mod.status] ?? 'bg-slate-100 text-slate-800 border-slate-300'
                        }`}
                      >
                        {STATUS_LABEL[mod.status] ?? mod.status}
                      </span>
                      {crit > 0 ? (
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${active ? 'border-rose-300 bg-rose-500/30 text-white' : 'border-rose-300 bg-rose-50 text-rose-900'}`}>
                          {crit} kritis
                        </span>
                      ) : null}
                    </div>
                    <p className={`mt-1 text-xs leading-relaxed line-clamp-2 ${active ? 'text-slate-200' : 'text-slate-600'}`}>
                      {mod.honestSummary}
                    </p>
                    <div className="mt-2 flex items-center gap-3">
                      <span className="text-xs font-black">
                        {mod.score}
                        <span className={active ? 'text-slate-300' : 'text-slate-500'}>/100</span>
                      </span>
                      <span className={`text-[11px] ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        bobot {Math.round((mod.weight || 0) * 100)}% · raw {mod.rawScore}
                      </span>
                      <span className={`ml-auto inline-flex items-center gap-1 text-[11px] font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                        Detail <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressBar value={mod.score} tone={active ? 'bg-emerald-300' : 'bg-slate-700'} />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
          {filteredModules.length === 0 ? (
            <Card className="text-sm text-slate-600">Tidak ada modul yang cocok dengan filter.</Card>
          ) : null}
        </div>

        <div className="min-w-0">
          <div className="space-y-4 xl:sticky xl:top-4">
            {selectedModule ? (
              <Card className="border-slate-300">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg bg-slate-900 px-2 py-1 text-xs font-black text-white">{selectedModule.code}</span>
                  <h3 className="text-base font-bold text-slate-900">{selectedModule.name}</h3>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLASS[selectedModule.status] ?? 'border-slate-300 bg-slate-100 text-slate-800'}`}>
                    {STATUS_LABEL[selectedModule.status] ?? selectedModule.status}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{selectedModule.honestSummary}</p>
                {selectedModule.capReason ? (
                  <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-950">
                    <span className="font-bold">Cap:</span> {selectedModule.capReason}
                  </p>
                ) : null}

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Skor</p>
                    <p className="text-lg font-black text-slate-900">{selectedModule.score}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Raw</p>
                    <p className="text-lg font-black text-slate-900">{selectedModule.rawScore}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Bobot</p>
                    <p className="text-lg font-black text-slate-900">{Math.round((selectedModule.weight || 0) * 100)}%</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Target</p>
                    <p className="text-lg font-black text-slate-900">{selectedModule.targetScore}</p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Rincian sub-skor</p>
                  {Object.entries(selectedModule.subScores || {}).map(([key, value]) => (
                    <div key={key} className="text-xs">
                      <div className="flex justify-between text-slate-700">
                        <span className="font-semibold">{SUB_SCORE_LABEL[key] ?? key}</span>
                        <span className="font-bold">{value}</span>
                      </div>
                      <ProgressBar value={Number(value)} tone={Number(value) >= 75 ? 'bg-emerald-600' : Number(value) >= 60 ? 'bg-amber-500' : 'bg-rose-500'} />
                    </div>
                  ))}
                </div>

                {selectedModule.remainingItems.length ? (
                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Sisa pekerjaan ({selectedModule.remainingItems.length})
                    </p>
                    <ul className="mt-1.5 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {selectedModule.remainingItems.map((item) => (
                        <li key={item.id} className="rounded-lg border border-slate-200 p-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SeverityBadge severity={item.severity} />
                            <span className="font-bold text-slate-700">{item.id}</span>
                          </div>
                          <p className="mt-1 font-semibold text-slate-900">{item.title}</p>
                          {item.impact ? <p className="mt-0.5 text-slate-600">{item.impact}</p> : null}
                          {item.nextAction ? <p className="mt-0.5 text-slate-700"><span className="font-semibold">Langkah:</span> {item.nextAction}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Item selesai ({selectedModule.doneItems.length})
                  </p>
                  <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto pr-1 text-[11px] leading-relaxed text-slate-700">
                    {selectedModule.doneItems.slice(0, 10).map((item) => (
                      <li key={item.id} className="rounded-md bg-slate-50 px-2 py-1">
                        <span className="font-semibold">{item.id}</span> — {item.title}
                      </li>
                    ))}
                    {selectedModule.doneItems.length > 10 ? (
                      <li className="text-slate-500">+{selectedModule.doneItems.length - 10} item lainnya</li>
                    ) : null}
                  </ul>
                </div>

                {getAgentHistory(selectedModule).length ? (
                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Riwayat agen ({getAgentHistory(selectedModule).length})
                    </p>
                    <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto pr-1 text-[11px] text-slate-700">
                      {getAgentHistory(selectedModule)
                        .slice(-5)
                        .reverse()
                        .map((h, i) => (
                          <li key={`${h.date ?? 'x'}-${i}`} className="rounded-md border border-slate-200 px-2 py-1">
                            <span className="font-semibold">{h.date || '—'}</span> · {h.agent || 'Agent'} · {h.summary || ''}
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}

                <div className="mt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Dokumen modul</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenDoc(selectedModule.docPath, `Dokumen Modul ${selectedModule.code} — ${selectedModule.shortName}`, 'modul')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:border-slate-600"
                    >
                      <BookOpen className="h-3 w-3" aria-hidden="true" /> {selectedModule.docPath}
                    </button>
                    {(selectedModule.contextualDocs || []).map((d) => (
                      <button
                        key={d.path}
                        type="button"
                        onClick={() => onOpenDoc(d.path, d.title, d.category)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:border-slate-600"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" /> {d.title}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>
            ) : (
              <Card className="text-sm text-slate-600">
                Pilih salah satu modul di sebelah kiri untuk melihat rincian rubrik, sub-skor, blocker, dan dokumennya.
              </Card>
            )}
          </div>
        </div>
      </div>

      <Card className="border-slate-300">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Clock className="h-4 w-4" aria-hidden="true" /> Riwayat Perubahan Lintas-Modul ({changelog.length})
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Langsung terlihat tanpa membuka accordion satu per satu. Setiap perubahan kode wajib punya entri di sini (Zero-Drift Readiness Gate).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter modul riwayat"
              value={changelogModule}
              onChange={(e) => setChangelogModule(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="ALL">Semua modul</option>
              {changelogModules.map((code) => (
                <option key={code} value={code}>
                  Modul {code}
                </option>
              ))}
            </select>
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={changelogQuery}
                onChange={(e) => setChangelogQuery(e.target.value)}
                placeholder="Cari riwayat…"
                aria-label="Cari riwayat perubahan"
                className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none"
              />
            </label>
          </div>
        </div>
        <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
          {visibleChangelog.map((entry, idx) => (
            <li key={`${entry.date}-${entry.moduleCode}-${idx}`} className="rounded-xl border border-slate-200 p-2.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-bold text-white">{entry.moduleCode}</span>
                <span className="font-semibold text-slate-600">{entry.date}</span>
                <span className="font-semibold text-slate-700">{entry.agent}</span>
                {typeof entry.scoreAfter === 'number' ? (
                  <span className="ml-auto rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 font-bold text-slate-800">
                    skor {entry.scoreAfter}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">{entry.summary}</p>
            </li>
          ))}
          {visibleChangelog.length === 0 ? (
            <li className="text-xs text-slate-600">Tidak ada entri riwayat yang cocok.</li>
          ) : null}
        </ul>
        {filteredChangelog.length > 12 && !showAllChangelog ? (
          <button
            type="button"
            onClick={() => setShowAllChangelog(true)}
            className="mt-2 text-xs font-semibold text-slate-700 underline decoration-dotted hover:text-slate-950"
          >
            Tampilkan semua ({filteredChangelog.length})
          </button>
        ) : null}
      </Card>

      <Card className="border-slate-300">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <BookOpen className="h-4 w-4" aria-hidden="true" /> Pusat Dokumen ({docs.length})
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Semua dokumen modul, audit, arsitektur, dan panduan yang dibundel ke Admin Document Viewer.
            </p>
          </div>
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={docQuery}
              onChange={(e) => setDocQuery(e.target.value)}
              placeholder="Cari dokumen…"
              aria-label="Cari dokumen"
              className="w-52 rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-none"
            />
          </label>
        </div>
        <ul className="mt-3 grid max-h-80 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
          {availableDocs.map((doc) => (
            <li key={doc.path}>
              <button
                type="button"
                onClick={() => onOpenDoc(doc.path, doc.title, doc.category)}
                className="flex w-full items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-slate-500"
              >
                <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-900">{doc.title}</span>
                  <span className="block break-all text-[11px] text-slate-500">
                    {doc.category} · {doc.path}
                    {doc.exists === false ? ' · belum ada' : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {availableDocs.length === 0 ? (
            <li className="text-xs text-slate-600">Tidak ada dokumen yang cocok.</li>
          ) : null}
        </ul>
      </Card>

      <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        Ekspor hanya memuat data readiness & workspace; tidak pernah menyertakan token, kunci API, atau kredensial.
      </p>
    </div>
  );
}
