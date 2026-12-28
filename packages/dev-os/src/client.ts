import {
  assignedTeams, cardCreate, kanbanLayers, kanbanPriorities, kanbanStatuses, mergeKanbanCards,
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

export function getCanonicalReports(report: CanonicalReports): DeveloperAgentReport[] {
  return report.reports.map(item => ({
    id: item.id, actorTeam: item.team ?? "unassigned", agentName: item.actor,
    honestFindings: item.summary, createdAt: item.generatedAt, source: "canonical",
  }));
}

interface DevOsTelemetry {
  git: { branch: string | null; sha: string | null };
  deployment: { environment: string } | null;
  report: { count: number; source: string; generatedAt: string; summary: string } | null;
}

interface DevOsSession { id: string; token: string }
export class KanbanConflictError extends Error {
  constructor() {
    super("Konflik Kanban (409). Muat ulang papan dan periksa versi terbaru sebelum menyimpan kembali.");
  }
}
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
  const canonicalReports = getCanonicalReports(options.reports);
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
    if (response.status === 409) throw new KanbanConflictError();
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.ok) {
      if (response.status === 401 || response.status === 403) verified = null;
      throw new Error(body?.error ?? `Kanban HTTP ${response.status}`);
    }
    verified = session;
    return { body, created: response.status === 201 };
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
    const result = await request(session, "GET");
    if (!result) {
      return {
        cards: mergeKanbanCards(options.modules, options.snapshot, readLocal(await localSession(session))),
        reports: canonicalReports,
        connection: "local",
      };
    }
    const { body } = result;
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
      cards: mergeKanbanCards(options.modules, options.snapshot, [...cards, ...local.filter(card => {
        const remote = cards.find(item => item.cardCode === card.cardCode);
        return !remote || remote.updatedAt === card.remoteUpdatedAt;
      })]),
      reports: [...reports, ...canonicalReports],
      connection: "supabase",
    };
  }

  async function saveDeveloperAction(input: KanbanCreate | KanbanPatch, repair?: { base?: KanbanCard }): Promise<{ card: KanbanCard; connection: "supabase" | "local"; created?: boolean }> {
    const session = await options.session();
    if (!session) throw new Error("Login Super Admin diperlukan.");
    const isPatch = "expectedUpdatedAt" in input;
    const base = repair?.base;
    if (input.columnStatus && input.columnStatus !== base?.columnStatus &&
        (input.columnStatus === "done_live" || base?.columnStatus === "done_live")) {
      throw new Error("Status Selesai & tayang hanya dapat diubah lewat verifikasi produksi.");
    }
    const { expectedUpdatedAt: _expectedUpdatedAt, ...fields } = input as KanbanCreate & { expectedUpdatedAt?: string };
    const remoteInput = isPatch && base?.source === "local"
      ? base.remoteUpdatedAt
        ? { ...input, expectedUpdatedAt: base.remoteUpdatedAt }
        : cardCreate(base, fields)
      : input;
    const remotePatch = "expectedUpdatedAt" in remoteInput;
    const result = await request(session, remotePatch ? "PATCH" : "POST", remoteInput);
    if (result) {
      if (repair && !remotePatch && !result.created) throw new KanbanConflictError();
      if (base?.source === "local") {
        const stored = readLocal(session);
        localStorage.setItem(key(session), JSON.stringify(stored.filter(item =>
          item.cardCode !== base.cardCode || item.updatedAt !== base.updatedAt)));
      }
      return { card: fromRow(result.body.item), connection: "supabase", ...(!isPatch && { created: result.created }) };
    }
    const owner = await localSession(session);
    const cards = readLocal(owner);
    const stored = cards.find(card => card.cardCode === input.cardCode);
    const current = stored ?? repair?.base;
    if (isPatch && current?.updatedAt !== input.expectedUpdatedAt) throw new KanbanConflictError();
    if (current?.columnStatus === "done_live" && fields.columnStatus && fields.columnStatus !== "done_live") {
      throw new Error("Status Selesai & tayang hanya dapat diubah lewat verifikasi produksi.");
    }
    if (!isPatch && stored) {
      if (repair) throw new KanbanConflictError();
      return { card: stored, connection: "local", created: false };
    }
    const remoteUpdatedAt = current?.source === "supabase" ? current.updatedAt ?? undefined : current?.remoteUpdatedAt;
    const card = { ...current, ...fields, source: "local", updatedAt: new Date().toISOString(), remoteUpdatedAt } as const;
    localStorage.setItem(key(owner), JSON.stringify([...cards.filter(item => item.cardCode !== card.cardCode), card]));
    return { card, connection: "local", ...(!isPatch && { created: true }) };
  }

  async function loadDeveloperTelemetry(): Promise<DevOsTelemetry | null> {
    const session = await options.session();
    if (!session) return null;
    const response = await fetch(`${options.url}/api/admin/dev-telemetry`, {
      cache: "no-store", headers: { Authorization: `Bearer ${session.token}` },
    });
    if (!response.ok) return null;
    const body = await response.json();
    return body?.ok && body.git
      ? { git: body.git, deployment: body.deployment ?? null, report: body.report ?? null }
      : null;
  }

  return { loadDeveloperActions, loadDeveloperTelemetry, saveDeveloperAction };
}
