import { supabase } from "../lib/supabase";
import ledger from "@froyek-readiness";
import snapshot from "@froyek-kanban-snapshot";
import report from "@froyek-dev-report";
import { createDevOsClient, type DeveloperAgentReport } from "../../../../packages/dev-os/src/client";
import { kanbanLayers, kanbanPriorities, type KanbanStatus, type AssignedTeam } from "../../../../packages/dev-os/src/kanban";

const getClient = () => supabase;

async function session() {
  const client = getClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ? { id: data.session.user.id, token: data.session.access_token } : null;
}

const devOs = createDevOsClient({
  url: (import.meta.env.VITE_FROYEK_ADMIN_URL || (typeof window !== "undefined" && /(^|\.)froyek\.com$/i.test(window.location.hostname) ? "https://froyek.com" : "")).replace(/\/$/, ""),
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
