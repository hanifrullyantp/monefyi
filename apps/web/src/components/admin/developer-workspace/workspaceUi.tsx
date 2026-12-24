import type { ReactNode } from 'react';
import type {
  DriftSeverity,
  GapSeverity,
  IntegrationPriority,
  IntegrationStatus,
  LayerId,
} from '../../../data/developerWorkspaceData';

export type WorkspaceTab = 'cockpit' | 'workflow' | 'backlog' | 'gaps' | 'agent_ops' | 'modules' | 'track_b';

export const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string; shortLabel: string }> = [
  { id: 'cockpit', label: 'Cockpit Kesiapan', shortLabel: 'Cockpit' },
  { id: 'workflow', label: 'Peta Alur Kerja Interaktif', shortLabel: 'Peta Alur' },
  { id: 'backlog', label: 'PR Tim & Backlog Eksekusi', shortLabel: 'Backlog PR' },
  { id: 'gaps', label: 'Matriks Gap & Audit Kebenaran', shortLabel: 'Matriks Gap' },
  { id: 'agent_ops', label: 'Monitor Agen AI & Operasional', shortLabel: 'Agen AI' },
  { id: 'modules', label: 'Audit 9 Modul & Pusat Dokumen', shortLabel: 'Audit Modul' },
  { id: 'track_b', label: 'Track B · Command Center', shortLabel: 'Track B' },
];

export const LAYER_STYLE: Record<LayerId, { badge: string; dot: string; label: string }> = {
  L1: { badge: 'bg-amber-50 text-amber-900 border-amber-300', dot: 'bg-amber-500', label: 'L1 — LOKAL / TEST' },
  L2: { badge: 'bg-sky-50 text-sky-900 border-sky-300', dot: 'bg-sky-500', label: 'L2 — MERGED CI' },
  L3: { badge: 'bg-emerald-50 text-emerald-900 border-emerald-300', dot: 'bg-emerald-600', label: 'L3 — DEPLOYED PROD' },
  L4: { badge: 'bg-violet-50 text-violet-900 border-violet-300', dot: 'bg-violet-500', label: 'L4 — VERIFIED LIVE E2E' },
};

export const STATUS_STYLE: Record<IntegrationStatus | 'PUTUS', string> = {
  SIAP: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  SEBAGIAN: 'bg-amber-50 text-amber-900 border-amber-300',
  BELUM_RUSAK: 'bg-rose-50 text-rose-900 border-rose-300',
  BELUM_DICEK: 'bg-slate-100 text-slate-800 border-slate-300',
  PUTUS: 'bg-rose-50 text-rose-900 border-rose-300',
};

export const PRIORITY_STYLE: Record<IntegrationPriority, string> = {
  P0: 'bg-rose-600 text-white border-rose-700',
  P1: 'bg-orange-100 text-orange-900 border-orange-300',
  P2: 'bg-sky-100 text-sky-900 border-sky-300',
  P3: 'bg-slate-100 text-slate-800 border-slate-300',
};

export const SEVERITY_STYLE: Record<GapSeverity | DriftSeverity, string> = {
  P0: 'bg-rose-600 text-white border-rose-700',
  KRITIS: 'bg-rose-50 text-rose-900 border-rose-300',
  TINGGI: 'bg-orange-50 text-orange-900 border-orange-300',
  SEDANG: 'bg-amber-50 text-amber-900 border-amber-300',
  RENDAH: 'bg-slate-100 text-slate-800 border-slate-300',
};

export function LayerBadge({ layer, withLabel = false }: { layer: LayerId; withLabel?: boolean }) {
  const style = LAYER_STYLE[layer] ?? LAYER_STYLE.L1;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
      title={style.label}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {withLabel ? style.label : layer}
    </span>
  );
}

export function StatusBadge({ status }: { status: IntegrationStatus | 'PUTUS' }) {
  const label = status.replace(/_/g, ' ');
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[status] ?? STATUS_STYLE.BELUM_DICEK}`}>
      {label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: IntegrationPriority }) {
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${PRIORITY_STYLE[priority] ?? PRIORITY_STYLE.P3}`}>
      {priority}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: GapSeverity | DriftSeverity }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${SEVERITY_STYLE[severity] ?? SEVERITY_STYLE.SEDANG}`}>
      {severity}
    </span>
  );
}

export function SectionTitle({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
        {subtitle ? <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">{subtitle}</p> : null}
      </div>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function ProgressBar({ value, tone = 'bg-slate-700' }: { value: number; tone?: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
    return false;
  } catch {
    return false;
  }
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
