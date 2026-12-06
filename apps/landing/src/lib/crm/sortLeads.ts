import type { Lead } from "@/lib/types/leads";

export type CrmSortKey =
  | "date"
  | "contact"
  | "package"
  | "usage"
  | "status"
  | "amount"
  | "emailStatus";

export type CrmSortDirection = "asc" | "desc";

export interface CrmSortState {
  key: CrmSortKey;
  dir: CrmSortDirection;
}

export const DEFAULT_CRM_SORT: CrmSortState = {
  key: "date",
  dir: "desc",
};

export function toggleCrmSort(
  current: CrmSortState,
  clickedKey: CrmSortKey,
): CrmSortState {
  if (current.key === clickedKey) {
    return {
      key: clickedKey,
      dir: current.dir === "desc" ? "asc" : "desc",
    };
  }
  return {
    key: clickedKey,
    dir: "desc",
  };
}

function parseTimestamp(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function resolveUsageScore(lead: Lead): number {
  const tel = lead.userTelemetry;
  if (tel) {
    const loginBonus = tel.hasEverLoggedIn ? 100000 : tel.existsInAuth ? 10000 : 0;
    const activityScore = (tel.estimationsCount || 0) * 100 + (tel.projectsCount || 0) * 10;
    const recencyTie = parseTimestamp(tel.lastActiveAt) / 1e13;
    return loginBonus + activityScore + recencyTie;
  }
  const usedEst = lead.estimatorActivity?.usedEstimations ?? 0;
  return usedEst * 100;
}

function resolvePackageLabel(lead: Lead): string {
  const tier = (lead.planTier || "").toLowerCase();
  const project = (lead.projectType || "").toLowerCase();
  const bump = lead.bumpTaken ? "1" : "0";
  return `${tier}|${project}|${bump}`;
}

function resolveEmailScore(lead: Lead): number {
  const emails = lead.emails || [];
  if (emails.length > 0) {
    const latestMs = Math.max(...emails.map((e) => parseTimestamp(e.sentAt)));
    return emails.length * 1e13 + latestMs;
  }
  return 0;
}

function resolveAmount(lead: Lead): number {
  if (lead.planTier === "free" || lead.amount === 0) return 0;
  return Number(lead.amount || 0);
}

function compareValues(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  return String(a).localeCompare(String(b), "id-ID", {
    numeric: true,
    sensitivity: "base",
  });
}

function resolveLeadRecency(lead: Lead): number {
  const paidMs = parseTimestamp((lead as Lead & { paidAt?: string | null }).paidAt);
  const createdMs = parseTimestamp(lead.createdAt);
  return Math.max(paidMs, createdMs) || parseTimestamp(lead.updatedAt);
}

function getSortValue(lead: Lead, key: CrmSortKey): number | string {
  switch (key) {
    case "date":
      return resolveLeadRecency(lead);
    case "contact":
      return (lead.name || lead.email || lead.phone || "").trim();
    case "package":
      return resolvePackageLabel(lead);
    case "usage":
      return resolveUsageScore(lead);
    case "status":
      return (lead.status || "").trim();
    case "amount":
      return resolveAmount(lead);
    case "emailStatus":
      return resolveEmailScore(lead);
  }
}

export function sortCrmLeads(leads: Lead[], sort: CrmSortState): Lead[] {
  const factor = sort.dir === "asc" ? 1 : -1;
  return [...leads].sort((a, b) => {
    const primary = compareValues(getSortValue(a, sort.key), getSortValue(b, sort.key));
    if (primary !== 0) return primary * factor;

    // Tie-breaker: latest paidAt/createdAt first
    const dateDiff = resolveLeadRecency(b) - resolveLeadRecency(a);
    if (dateDiff !== 0) return dateDiff;

    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

