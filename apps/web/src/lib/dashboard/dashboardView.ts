export type DashboardView = 'ringkasan' | 'chat' | 'monitor' | 'model' | 'audit';

export const DASHBOARD_VIEW_OPTIONS: ReadonlyArray<{
  id: DashboardView;
  label: string;
}> = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'chat', label: 'Chat AI' },
  { id: 'monitor', label: 'Monitor 6 Agen' },
  { id: 'model', label: 'Model & AI' },
  { id: 'audit', label: 'Audit & Undo' },
];

export function resolveDashboardView(raw: string | null): DashboardView {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (clean === 'chat') return 'chat';
  if (clean === 'monitor' || clean === 'office') return 'monitor';
  if (clean === 'model' || clean === 'models' || clean === 'settings') return 'model';
  if (clean === 'audit' || clean === 'undo' || clean === 'queue') return 'audit';
  return 'ringkasan';
}

export function mapKantorAgenTabToView(rawTab: string | null): DashboardView {
  const clean = String(rawTab ?? '').trim().toLowerCase();
  if (clean === 'monitor' || clean === 'office') return 'monitor';
  if (clean === 'settings' || clean === 'models' || clean === 'model') return 'model';
  if (clean === 'audit' || clean === 'undo') return 'audit';
  return 'chat';
}
