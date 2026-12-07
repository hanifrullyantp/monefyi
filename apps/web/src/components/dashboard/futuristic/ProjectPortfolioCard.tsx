import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  Info,
} from 'lucide-react';
import type { ProjectItem } from '../../../lib/dashboard/futuristicAdapter';
import { cn } from '../../../utils/cn';
import { ProgressBar } from './primitives';

const STATUS_DOT: Record<ProjectItem['status'], string> = {
  aman: '#10b981',
  waspada: '#f7b955',
  kritis: '#ff8181',
};

const MAX_VISIBLE_ROWS = 6;

export function ProjectPortfolioCard({
  projects,
  onSelectProject,
  onViewAllProjects,
}: {
  projects: ProjectItem[];
  onSelectProject: (project: ProjectItem) => void;
  onViewAllProjects: () => void;
}) {
  const [segment, setSegment] = useState<'aktif' | 'tidak_aktif'>('aktif');
  const [hoveredAccuracyId, setHoveredAccuracyId] = useState<string | null>(null);

  const activeProjects = useMemo(
    () => projects.filter((p) => p.isActive),
    [projects],
  );
  const inactiveProjects = useMemo(
    () => projects.filter((p) => !p.isActive),
    [projects],
  );

  const list = segment === 'aktif' ? activeProjects : inactiveProjects;
  const visibleRows = list.slice(0, MAX_VISIBLE_ROWS);

  return (
    <div
      className="panel flex h-full flex-col overflow-hidden"
      data-testid="project-portfolio-card"
    >
      {/* Header + Segmen Aktif / Tidak aktif */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line/70 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-emerald/30 bg-emerald/10 text-emerald">
            <FolderKanban size={15} />
          </span>
          <div className="min-w-0">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              Portofolio Proyek
            </div>
            <h2 className="text-[14px] font-semibold text-bone truncate">
              {activeProjects.length} aktif · {inactiveProjects.length} non-aktif
            </h2>
          </div>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-xl border border-line bg-[var(--seg-bg)] p-1"
          role="tablist"
          aria-label="Filter status proyek"
        >
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'aktif'}
            onClick={() => setSegment('aktif')}
            className={cn(
              'rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
              segment === 'aktif'
                ? 'bg-[var(--seg-active)] text-emerald shadow-xs'
                : 'text-muted hover:text-bone',
            )}
          >
            Aktif ({activeProjects.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={segment === 'tidak_aktif'}
            onClick={() => setSegment('tidak_aktif')}
            className={cn(
              'rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
              segment === 'tidak_aktif'
                ? 'bg-[var(--seg-active)] text-emerald shadow-xs'
                : 'text-muted hover:text-bone',
            )}
          >
            Tidak aktif ({inactiveProjects.length})
          </button>
        </div>
      </div>

      {/* Scrollable project rows capped to parent card height */}
      <div className="thin-scrollbar flex-1 divide-y divide-line/60 overflow-y-auto">
        {visibleRows.length === 0 ? (
          <div className="grid min-h-[200px] place-items-center px-4 py-8 text-center">
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-bone">
                {segment === 'aktif'
                  ? 'Belum ada proyek aktif.'
                  : 'Tidak ada proyek non-aktif.'}
              </p>
              <p className="text-[12px] text-muted">
                {segment === 'aktif'
                  ? 'Buat proyek baru atau aktifkan proyek dari tab Proyek.'
                  : 'Semua proyek saat ini berstatus aktif berjalan.'}
              </p>
            </div>
          </div>
        ) : (
          visibleRows.map((p) => {
            const dotColor = STATUS_DOT[p.status];
            const acc = p.dataAccuracy;
            const accColor =
              acc.pct >= 75 ? '#10b981' : acc.pct >= 50 ? '#f7b955' : '#ff8181';
            const missingText =
              acc.missing.length > 0
                ? `Kurang: ${acc.missing.join(', ')}`
                : 'Semua data lengkap (RAP, Realisasi, Log, Absensi)';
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
                  className="flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: dotColor }}
                    title={`Status jadwal: ${p.status}`}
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
                        {p.code}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <div className="flex min-w-[120px] flex-1 items-center gap-2">
                        <ProgressBar
                          value={p.progress}
                          color={dotColor}
                          height={5}
                          animate={false}
                          className="max-w-[140px]"
                        />
                        <span className="num font-mono text-[11.5px] font-semibold text-bone">
                          {p.progress}%
                        </span>
                      </div>

                      {/* Akurasi data pill + tooltip info */}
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
                          Akurasi data {acc.pct}%
                        </span>
                      </span>
                    </div>

                    {isTooltipShown && acc.missing.length > 0 && (
                      <div className="fade-in flex items-center gap-1.5 rounded-lg border border-amber/30 bg-amber/[0.08] px-2.5 py-1 text-[11px] text-bone">
                        <AlertCircle size={12} className="shrink-0 text-amber" />
                        <span>
                          Kurang:{' '}
                          <strong className="font-semibold">
                            {acc.missing.join(', ')}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              </div>
            );
          })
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
