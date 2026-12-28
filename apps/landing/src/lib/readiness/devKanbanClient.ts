import { getSupabaseClient } from "@/lib/supabase/client";
import ledger from "@/data/froyek-readiness.generated.json";
import snapshot from "@/data/froyek-kanban-snapshot.generated.json";
import report from "@/data/dev-admin-report.generated.json";
import { createDevOsClient, type DeveloperAgentReport } from "../../../../../packages/dev-os/src/client";
import { kanbanLayers, kanbanPriorities, type KanbanStatus, type AssignedTeam } from "../../../../../packages/dev-os/src/kanban";

const getClient = getSupabaseClient;

async function session() {
  const client = getClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ? { id: data.session.user.id, token: data.session.access_token } : null;
}

const devOs = createDevOsClient({
  url: "",
  session,
  verify: async () => {
    const current = await session();
    const client = getClient();
    if (!current || !client) return null;
    const { data } = await client.rpc("is_super_admin");
    return data === true ? current : null;
  },
  modules: ledger.modules,
  snapshot: snapshot.cards.map(card => ({
    ...card,
    cardCode: card.cardCode ?? ('id' in card ? String(card.id) : ''),
    layer: kanbanLayers.find(layer => layer === card.layer) ?? 'product',
    priority: kanbanPriorities.find(priority => priority === card.priority) ?? 'P2_POLISH',
    columnStatus: card.columnStatus as KanbanStatus,
    assignedTeam: card.assignedTeam as AssignedTeam,
  })),
  reports: report,
});

export const { loadDeveloperActions, loadDeveloperTelemetry, saveDeveloperAction } = devOs;
export type { DeveloperAgentReport };

export async function loadDeveloperAgentReports() {
  return (await loadDeveloperActions()).reports;
}
