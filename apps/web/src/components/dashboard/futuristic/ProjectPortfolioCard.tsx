import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  Info,
  Wallet,
} from 'lucide-react';
import type { ProjectItem } from '../../../lib/dashboard/futuristicAdapter';
import { ProgressBar } from './primitives';

const STATUS_DOT: Record<ProjectItem['status'], string> = {
  aman: '#10b981',
  waspada: '#f7b955',
  kritis: '#ff8181',
};

const RISK_ORDER: Record<ProjectItem['status'], number> = {
  kritis: 0,
  waspada: 1,
  aman: 2,
};

function sortActive(list: ProjectItem[]): ProjectItem[] {
  return [...list].sort((a, b) => {
    const rDiff = RISK_ORDER[a.status] - RISK_ORDER[b.status];
    if (rDiff !== 0) return rDiff;
    if (b.progress !== a.progress) return b.progress - a.progress;
    return a.name.localeCompare(b.name, 'id-ID');
  });
}

function sortInactive(list: ProjectItem[]): ProjectItem[] {
  return [...list].sort((a, b) => {
    const stDiff = a.rawStatus.localeCompare(b.rawStatus, 'id-ID');
    if (stDiff !== 0) return stDiff;
    return a.name.localeCompare(b.name, 'id-ID');
  });
}

function inactiveStatusBadge(raw: string): string {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed' || s === 'selesai') return 'Selesai';
  if (s === 'paused' || s === 'on_hold' || s === 'dijeda') return 'Dijeda';
  if (s === 'planning' || s === 'draft') return 'Pra-Proyek';
  if (s === 'cancelled' || s === 'batal') return 'Dibatalkan';
  return raw || 'Non-aktif';
}

export function ProjectPortfolioCard({
  projects,
  onSelectProject,
  onViewAllProjects,
  onSelectSummary,
}: {
  projects: ProjectItem[];
  onSelectProject: (project: ProjectItem) => void;
  onViewAllProjects: () => void;
  onSelectSummary?: () => void;
}) {
  const [hoveredAccuracyId, setHoveredAccuracyId] = useState<string | null>(null);

  const activeProjects = useMemo(
    () => sortActive(projects.filter((p) => p.isActive)),
    [projects],
  );
  const inactiveProjects = useMemo(
    () => sortInactive(projects.filter((p) => !p.isActive)),
    [projects],
  );

  const renderProjectRow = (p: ProjectItem) => {
    const dotColor = STATUS_DOT[p.status];
    const acc = p.dataAccuracy;
    const accColor =
      acc.pct >= 75 ? '#10b981' : acc.pct >= 50 ? '#f7b955' : '#ff8181';
    const missingText =
      acc.missing.length > 0
        ? `Belum lengkap: ${acc.missing.join(', ')} (klik untuk lengkapi)`
        : 'Semua data lengkap (Anggaran RAP, Biaya keluar, Catatan harian, Absensi)';
    const isTooltipShown = hoveredAccuracyId === p.id;

    return (
      <div
        key={p.id}
        className="relative transition-colors hover:bg-[var(--lift)]"
      >
        <button
          type="button"
          onClick={() => onSelectProject(p)}
          data-testid={`project-row-${p.id}`}
          className="flex w-full items-start gap-3 px-4 py-3 text-left sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald"
        >
          <span
            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: p.isActive ? dotColor : '#94a3b8' }}
            title={
              p.isActive
                ? `Status jadwal: ${p.status}`
                : `Status: ${inactiveStatusBadge(p.rawStatus)}`
            }
          />

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className="truncate text-[13px] font-semibold text-bone"
                title={p.name}
              >
                {p.name}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted">
                {p.isActive ? p.code : `${p.code} · ${inactiveStatusBadge(p.rawStatus)}`}
              </span>
            </div>

            {/* Baris 1: Progres + Kelengkapan data */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="flex min-w-[115px] flex-1 items-center gap-2">
                <ProgressBar
                  value={p.progress}
                  color={p.isActive ? dotColor : '#94a3b8'}
                  height={5}
                  animate={false}
                  className="max-w-[140px]"
                />
                <span className="num font-mono text-[11.5px] font-semibold text-bone">
                  {p.progress}%
                </span>
              </div>

              <span
                onMouseEnter={() => setHoveredAccuracyId(p.id)}
                onMouseLeave={() =>
                  setHoveredAccuracyId((curr) => (curr === p.id ? null : curr))
                }
                onFocus={() => setHoveredAccuracyId(p.id)}
                onBlur={() =>
                  setHoveredAccuracyId((curr) => (curr === p.id ? null : curr))
                }
                title={missingText}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium"
                style={{
                  color: accColor,
                  borderColor: `color-mix(in srgb, ${accColor} 32%, transparent)`,
                  background: `color-mix(in srgb, ${accColor} 10%, transparent)`,
                }}
              >
                {acc.pct >= 100 ? (
                  <CheckCircle2 size={11} />
                ) : (
                  <Info size={11} />
                )}
                <span className="num whitespace-nowrap">
                  Kelengkapan {acc.pct}%
                </span>
              </span>
            </div>

            {/* Baris 2: Keuangan (Biaya keluar / Anggaran) */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11.5px] text-mist">
              <span className="inline-flex items-center gap-1 text-muted">
                <Wallet size={11} className="shrink-0 text-sky" />
                <span>Biaya keluar</span>
                <strong className="num whitespace-nowrap font-semibold text-bone tabular-nums">
                  {p.spent}
                </strong>
                <span className="text-muted">dari anggaran</span>
                <span className="num whitespace-nowrap tabular-nums">{p.budget}</span>
              </span>
              <span className="font-mono text-[11px] text-muted">{p.milestone}</span>
            </div>

            {isTooltipShown && acc.missing.length > 0 && (
              <div className="fade-in flex items-center justify-between gap-2 rounded-lg border border-amber/30 bg-amber/[0.08] px-2.5 py-1 text-[11px] text-bone">
                <span className="flex items-center gap-1.5 min-w-0">
                  <AlertCircle size={12} className="shrink-0 text-amber" />
                  <span className="truncate">
                    Kurang: <strong className="font-semibold">{acc.missing.join(', ')}</strong>
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-emerald">Lengkapi →</span>
              </div>
            )}
          </div>
        </button>
      </div>
    );
  };

  return (
    <div
      className="panel flex h-full flex-col overflow-hidden"
      data-testid="project-portfolio-card"
    >
      {/* Header tanpa tab: judul "Proyek" (klik untuk ringkasan portofolio) */}
      <button
        type="button"
        onClick={onSelectSummary ?? onViewAllProjects}
        className="flex w-full items-center justify-between gap-2.5 border-b border-line/70 px-4 py-3 text-left transition-colors hover:bg-[var(--lift)]/60 sm:px-5"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald/30 bg-emerald/10 text-emerald">
            <FolderKanban size={15} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-bone truncate">
              Proyek
            </h2>
            <div className="font-mono text-[11px] text-muted">
              {activeProjects.length} aktif · {inactiveProjects.length} tidak aktif
            </div>
          </div>
        </div>
        <span className="rounded-full border border-line bg-[var(--lift)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-mist tabular-nums">
          Total {projects.length}
        </span>
      </button>

      {/* Scrollable seluruh proyek dikelompokkan berdasarkan status aktif */}
      <div className="thin-scrollbar flex-1 overflow-y-auto">
        {projects.length === 0 ? (
          <div className="grid min-h-[200px] place-items-center px-4 py-8 text-center">
            <div className="space-y-2.5">
              <p className="text-[13px] font-medium text-bone">
                Belum ada proyek tercatat.
              </p>
              <p className="text-[12px] text-muted">
                Buat proyek baru atau ambil dari hitungan penawaran untuk mulai memantau progres &amp; keuangan.
              </p>
              <button
                type="button"
                onClick={onViewAllProjects}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald/35 bg-emerald/10 px-3 py-1.5 text-[12px] font-semibold text-emerald hover:bg-emerald/20"
              >
                <span>Buka Halaman Proyek</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        ) : (
          <div>
            {activeProjects.length > 0 && (
              <section aria-label="Proyek Aktif">
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line/60 bg-[var(--color-panel-2)] px-4 py-1.5 sm:px-5">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald">
                    Aktif ({activeProjects.length})
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    Progres · Keuangan · Kelengkapan data
                  </span>
                </div>
                <div className="divide-y divide-line/60">
                  {activeProjects.map(renderProjectRow)}
                </div>
              </section>
            )}

            {inactiveProjects.length > 0 && (
              <section aria-label="Proyek Tidak Aktif">
                <div className="sticky top-0 z-10 flex items-center justify-between border-y border-line/60 bg-[var(--color-panel-2)] px-4 py-1.5 sm:px-5">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    Tidak Aktif ({inactiveProjects.length})
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    Arsip / Pra-proyek / Selesai
                  </span>
                </div>
                <div className="divide-y divide-line/60 opacity-90">
                  {inactiveProjects.map(renderProjectRow)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Sticky Footer: Lihat semua proyek */}
      <div className="shrink-0 border-t border-line/70 bg-[var(--wash)]/60 px-4 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={onViewAllProjects}
          data-testid="view-all-projects-btn"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-[var(--lift)] px-3 py-2 text-[12px] font-semibold text-bone transition-colors hover:border-emerald/45 hover:text-emerald"
        >
          <span>Lihat semua proyek ({projects.length})</span>
          <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
}
