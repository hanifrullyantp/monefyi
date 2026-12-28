export const kanbanStatuses = ['mvp_target', 'planned', 'in_progress', 'needs_audit', 'human_gate', 'done_live'] as const;
export const assignedTeams = ['team_1', 'team_2', 'ai_agent', 'owner', 'unassigned'] as const;
export const kanbanLayers = ['frontend', 'backend', 'database', 'system', 'ai', 'product'] as const;
export const kanbanPriorities = ['P0_BLOCKER', 'P1_MVP', 'P2_POLISH', 'P3_LATER'] as const;

export type KanbanStatus = typeof kanbanStatuses[number];
export type AssignedTeam = typeof assignedTeams[number];

export interface KanbanCreate {
  cardCode: string;
  featureNodeId: string;
  moduleCode: string;
  layer: typeof kanbanLayers[number];
  title: string;
  description: string;
  acceptanceCriteria: string[];
  targetPaths: string[];
  docPaths: string[];
  columnStatus: KanbanStatus;
  assignedTeam: AssignedTeam;
  priority: typeof kanbanPriorities[number];
  agentExecutionPrompt: string;
}

export type KanbanChanges = Partial<Omit<KanbanCreate, 'cardCode' | 'featureNodeId' | 'moduleCode'>>;

export type KanbanPatch = KanbanChanges & {
  cardCode: string;
  expectedUpdatedAt: string;
};

export interface KanbanCard extends KanbanCreate {
  updatedAt: string | null;
  source: 'ledger' | 'snapshot' | 'supabase' | 'local';
  remoteUpdatedAt?: string;
  lastAgentSummary?: string;
}

type SnapshotCard = Partial<KanbanCreate> & Pick<KanbanCreate, 'title' | 'cardCode' | 'columnStatus' | 'assignedTeam'> & {
  updatedAt?: string;
  lastAgentSummary?: string;
  sourceItemId?: string;
};

interface LedgerModule {
  code: string;
  docPath: string;
  remainingItems: Array<{
    id: string;
    title: string;
    severity: string;
    impact?: string;
    evidence?: string;
    nextAction?: string;
    acceptanceCriteria?: string | string[];
  }>;
}

export function mergeKanbanCards(modules: readonly LedgerModule[], snapshot: readonly SnapshotCard[], persisted: readonly KanbanCard[]): KanbanCard[] {
  const merged = new Map<string, KanbanCard>();
  const sourceCodes = new Map(snapshot.filter(card => card.sourceItemId).map(card => [card.sourceItemId, card.cardCode]));
  for (const module of modules) {
    for (const item of module.remainingItems) {
      const cardCode = sourceCodes.get(item.id) ?? item.id;
      const criteria = item.acceptanceCriteria ?? item.nextAction;
      merged.set(cardCode, {
        cardCode,
        featureNodeId: item.id,
        moduleCode: module.code,
        layer: 'product',
        title: item.title,
        description: item.impact ?? item.evidence ?? '',
        acceptanceCriteria: typeof criteria === 'string' ? [criteria] : criteria ?? [],
        targetPaths: [],
        docPaths: [module.docPath],
        columnStatus: 'mvp_target',
        assignedTeam: 'unassigned',
        priority: item.severity === 'KRITIS' ? 'P0_BLOCKER' : item.severity === 'TINGGI' ? 'P1_MVP' : 'P2_POLISH',
        agentExecutionPrompt: '',
        updatedAt: null,
        source: 'ledger',
      });
    }
  }
  for (const card of snapshot) {
    const previous = merged.get(card.cardCode);
    merged.set(card.cardCode, {
      featureNodeId: card.cardCode,
      moduleCode: '',
      layer: 'product',
      description: '',
      acceptanceCriteria: [],
      targetPaths: [],
      docPaths: [],
      priority: 'P2_POLISH',
      agentExecutionPrompt: '',
      ...previous,
      ...card,
      updatedAt: card.updatedAt ?? null,
      source: 'snapshot',
    });
  }
  for (const card of persisted) merged.set(card.cardCode, card);
  return [...merged.values()];
}

export const kanbanColumns: Array<{ label: string; statuses: KanbanStatus[] }> = [
  { label: 'MVP TARGET', statuses: ['mvp_target'] },
  { label: 'IN PROGRESS', statuses: ['planned', 'in_progress'] },
  { label: 'NEEDS AUDIT', statuses: ['needs_audit'] },
  { label: 'HUMAN GATE', statuses: ['human_gate'] },
  { label: 'DONE LIVE', statuses: ['done_live'] },
];
export function isWritablePath(path: string): boolean {
  return path.length <= 500 && /^[\w.@()[\] /-]+$/.test(path) &&
    path.split("/").every(segment => segment && segment === segment.trim() && segment !== "." && segment !== "..");
}

export function cardCreate(card: KanbanCard, changes: KanbanChanges): KanbanCreate {
  const { cardCode, featureNodeId, layer, title, description, acceptanceCriteria, targetPaths, docPaths,
    columnStatus, assignedTeam, priority, agentExecutionPrompt } = card;
  // Canonical directory references sometimes carry a trailing slash.
  const normalizeDirectories = (paths: string[]) => paths.map(path => path.replace(/(.)\/$/, "$1"));
  return { cardCode, featureNodeId, moduleCode: card.moduleCode || "custom", layer, title, description,
    acceptanceCriteria, targetPaths: normalizeDirectories(targetPaths), docPaths: normalizeDirectories(docPaths),
    columnStatus, assignedTeam, priority, agentExecutionPrompt, ...changes };
}
