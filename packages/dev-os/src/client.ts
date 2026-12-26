import {
  assignedTeams, kanbanLayers, kanbanPriorities, kanbanStatuses, mergeKanbanCards,
  type KanbanCard, type KanbanCreate, type KanbanPatch,
} from "./kanban";

export interface DeveloperAgentReport {
  id: string;
  actorTeam: string;
  agentName: string;
  branchName?: string;
  commitSha?: string;
  honestFindings: string;
  createdAt: string;
  source: "supabase" | "canonical";
}

export interface CanonicalReports {
  reports: Array<{ id: string; actor: string; team?: string | null; summary: string; generatedAt: string }>;
}

interface DevOsSession { id: string; token: string }
interface ClientOptions {
  url: string;
  session: () => Promise<DevOsSession | null>;
  verify: () => Promise<DevOsSession | null>;
  modules: Parameters<typeof mergeKanbanCards>[0];
  snapshot: Parameters<typeof mergeKanbanCards>[1];
  reports: CanonicalReports;
}

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");

function validCreate(value: Partial<KanbanCreate>): value is KanbanCreate {
  return typeof value.cardCode === "string" && typeof value.featureNodeId === "string" &&
    typeof value.moduleCode === "string" && typeof value.title === "string" &&
    typeof value.description === "string" && typeof value.agentExecutionPrompt === "string" &&
    kanbanLayers.includes(value.layer!) && kanbanStatuses.includes(value.columnStatus!) &&
    assignedTeams.includes(value.assignedTeam!) && kanbanPriorities.includes(value.priority!) &&
    strings(value.acceptanceCriteria) && strings(value.targetPaths) && strings(value.docPaths);
}

function fromRow(row: Record<string, unknown>): KanbanCard {
  const card = {
    cardCode: row.card_code,
    featureNodeId: row.feature_node_id,
    moduleCode: row.module_code,
    layer: row.layer,
    title: row.title,
    description: row.description,
    acceptanceCriteria: row.acceptance_criteria,
    targetPaths: row.target_paths,
    docPaths: row.doc_paths,
    columnStatus: row.column_status,
    assignedTeam: row.assigned_team,
    priority: row.priority,
    agentExecutionPrompt: row.agent_execution_prompt,
  } as Partial<KanbanCreate>;
  if (!validCreate(card) || typeof row.updated_at !== "string") throw new Error("Format kartu Supabase tidak dikenali.");
  return { ...card, updatedAt: row.updated_at, source: "supabase", lastAgentSummary: typeof row.last_agent_summary === "string" ? row.last_agent_summary : undefined };
}

export function createDevOsClient(options: ClientOptions) {
  let verified: DevOsSession | null = null;
  const canonicalReports: DeveloperAgentReport[] = options.reports.reports.map(report => ({
    id: report.id,
    actorTeam: report.team ?? "unassigned",
    agentName: report.actor,
    honestFindings: report.summary,
    createdAt: report.generatedAt,
    source: "canonical",
  }));
  const key = (session: DevOsSession) => `froyek.dev-os.kanban.v3.${session.id}`;

  function readLocal(session: DevOsSession): KanbanCard[] {
    const raw = localStorage.getItem(key(session));
    if (!raw) return [];
    let items: unknown;
    try { items = JSON.parse(raw); } catch { throw new Error("Format penyimpanan Kanban lokal tidak dikenali."); }
    if (!Array.isArray(items) || !items.every(card => card && card.source === "local" && typeof card.updatedAt === "string" && validCreate(card))) {
      throw new Error("Format penyimpanan Kanban lokal tidak dikenali.");
    }
    return items as KanbanCard[];
  }

  async function request(session: DevOsSession, method: string, input?: KanbanCreate | KanbanPatch) {
    const response = await fetch(`${options.url}/api/admin/dev-kanban`, {
      method, cache: "no-store",
      headers: { Authorization: `Bearer ${session.token}`, ...(input && { "Content-Type": "application/json" }) },
      ...(input && { body: JSON.stringify(input) }),
    }).catch(() => null);
    if (!response || response.status === 503) return null;
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) {
      if (response.status === 401 || response.status === 403) verified = null;
      throw new Error(body?.error ?? `Kanban HTTP ${response.status}`);
    }
    verified = session;
    return body;
  }

  async function localSession(session: DevOsSession) {
    if (verified?.id === session.id && verified.token === session.token) return verified;
    const current = await options.verify();
    if (!current || current.id !== session.id || current.token !== session.token) {
      throw new Error("Sesi Super Admin belum terverifikasi untuk penyimpanan lokal.");
    }
    verified = current;
    return current;
  }

  async function loadDeveloperActions(): Promise<{ cards: KanbanCard[]; reports: DeveloperAgentReport[]; connection: "supabase" | "local" }> {
    const session = await options.session();
    if (!session) throw new Error("Login Super Admin diperlukan.");
    const body = await request(session, "GET");
    if (!body) {
      return {
        cards: mergeKanbanCards(options.modules, options.snapshot, readLocal(await localSession(session))),
        reports: canonicalReports,
        connection: "local",
      };
    }
    const local = readLocal(session);
    const cards: KanbanCard[] = body.cards.map(fromRow);
    const reports: DeveloperAgentReport[] = (body.reports ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      actorTeam: String(row.actor_team),
      agentName: String(row.agent_name),
      honestFindings: String(row.honest_findings),
      createdAt: String(row.created_at),
      branchName: typeof row.branch_name === "string" ? row.branch_name : undefined,
      commitSha: typeof row.commit_sha === "string" ? row.commit_sha : undefined,
      source: "supabase",
    }));
    return {
      cards: mergeKanbanCards(options.modules, options.snapshot, [...local, ...cards]),
      reports: [...reports, ...canonicalReports],
      connection: "supabase",
    };
  }

  async function saveDeveloperAction(input: KanbanCreate | KanbanPatch): Promise<{ card: KanbanCard; connection: "supabase" | "local" }> {
    const session = await options.session();
    if (!session) throw new Error("Login Super Admin diperlukan.");
    const isPatch = "expectedUpdatedAt" in input;
    const body = await request(session, isPatch ? "PATCH" : "POST", input);
    if (body) return { card: fromRow(body.item), connection: "supabase" };
    const owner = await localSession(session);
    const cards = readLocal(owner);
    const current = cards.find(card => card.cardCode === input.cardCode);
    if (isPatch && current?.updatedAt !== input.expectedUpdatedAt) throw new Error("Kartu lokal berubah atau belum tersedia.");
    if (!isPatch && current) return { card: current, connection: "local" };
    const { expectedUpdatedAt: _expectedUpdatedAt, ...fields } = input as KanbanCreate & { expectedUpdatedAt?: string };
    const card = { ...current, ...fields, source: "local", updatedAt: new Date().toISOString() } as const;
    localStorage.setItem(key(owner), JSON.stringify([...cards.filter(item => item.cardCode !== card.cardCode), card]));
    return { card, connection: "local" };
  }

  return { loadDeveloperActions, saveDeveloperAction };
}
