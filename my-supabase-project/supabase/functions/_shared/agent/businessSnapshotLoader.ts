import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { BusinessAuditSnapshot } from "./businessAuditor.ts";

async function fetchInChunks<T>(
  ids: string[],
  chunkSize: number,
  loader: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  if (ids.length === 0) return [];
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    const rows = await loader(slice);
    out.push(...rows);
  }
  return out;
}

export async function loadOrgBusinessSnapshot(
  client: SupabaseClient,
  orgId: string,
  todayIso?: string,
): Promise<BusinessAuditSnapshot> {
  const [
    projectsRes,
    receivablesRes,
    payablesRes,
    journalsRes,
    accountsRes,
    opexRes,
    partiesRes,
    membersRes,
    attendanceRes,
    payrollRes,
    bonRes,
    prRes,
    poRes,
    receiptRes,
    portalRes,
    ticketRes,
    estimationRes,
    inventoryRes,
  ] = await Promise.all([
    client
      .from("planner_projects")
      .select("id, name, client_name, planned_start, planned_end, actual_start, actual_end, status, progress_pct, total_budget, total_spent, total_received, finance_status, updated_at, deleted_at")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(200),
    client
      .from("planner_receivables")
      .select("id, debtor_name, debtor_project_id, amount, paid_amount, due_date, status, party_id")
      .eq("org_id", orgId)
      .limit(400),
    client
      .from("planner_payables")
      .select("id, creditor_name, creditor_project_id, amount, paid_amount, due_date, status, party_id")
      .eq("org_id", orgId)
      .limit(400),
    client
      .from("planner_journal_entries")
      .select("id, entry_date, description, reference_type, total_amount, source")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false })
      .limit(300),
    client
      .from("planner_finance_accounts")
      .select("id, type, category, name, current_balance, is_active")
      .eq("org_id", orgId)
      .limit(200),
    client
      .from("planner_opex_realizations")
      .select("id, category_id, paid_date, amount, attachment_url, notes")
      .eq("org_id", orgId)
      .order("paid_date", { ascending: false })
      .limit(300),
    client
      .from("planner_parties")
      .select("id, display_name, normalized_name, kind")
      .eq("org_id", orgId)
      .limit(400),
    client
      .from("planner_org_members")
      .select("id, user_id, role, status, position, phone, bank_account, last_active_at, joined_at, removed_at")
      .eq("org_id", orgId)
      .is("removed_at", null)
      .limit(200),
    client
      .from("planner_attendance_records")
      .select("id, user_id, type, recorded_at, project_id, is_offsite, geofence_status")
      .eq("org_id", orgId)
      .order("recorded_at", { ascending: false })
      .limit(500),
    client
      .from("planner_payroll_entries")
      .select("id, user_id, period_month, days_present, base_amount, bonus_amount, deduction_amount, net_amount, status")
      .eq("org_id", orgId)
      .order("period_month", { ascending: false })
      .limit(200),
    client
      .from("planner_bon_requests")
      .select("id, user_id, amount, status, created_at, payroll_entry_id, journal_entry_id")
      .eq("org_id", orgId)
      .limit(200),
    client
      .from("planner_purchase_requisitions")
      .select("id, project_id, pr_number, estimated_total, status, created_at")
      .eq("org_id", orgId)
      .limit(300),
    client
      .from("planner_purchase_orders")
      .select("id, project_id, rap_item_id, vendor_party_id, vendor_name, po_number, total_amount, rap_budget_amount, status, created_at")
      .eq("org_id", orgId)
      .limit(300),
    client
      .from("planner_purchase_receipts")
      .select("id, po_id, received_qty, accepted_qty, delivery_note_ref, photo_path")
      .eq("org_id", orgId)
      .limit(300),
    client
      .from("planner_client_portal_tokens")
      .select("id, project_id, client_name, expires_at, revoked_at, created_at")
      .eq("org_id", orgId)
      .limit(200),
    client
      .from("planner_cs_tickets")
      .select("id, project_id, ticket_number, priority, status, client_name, created_at, updated_at")
      .eq("org_id", orgId)
      .limit(300),
    client
      .from("planner_estimations")
      .select("id, code, title, customer_name, total_selling_price, discount_amount, tax_pct, status, updated_at, deleted_at")
      .eq("org_id", orgId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(200),
    client
      .from("planner_inventory_items")
      .select("id, name, qty, min_stock")
      .eq("org_id", orgId)
      .limit(300),
  ]);

  const projects = Array.isArray(projectsRes.data) ? projectsRes.data : [];
  const projectIds = projects.map((p) => String(p.id));
  const journalEntries = Array.isArray(journalsRes.data) ? journalsRes.data : [];
  const journalIds = journalEntries.map((j) => String(j.id));

  const [workItems, rapItems, costRealizations, dailyLogs, projectIncomes, journalLines] = await Promise.all([
    fetchInChunks(projectIds, 50, async (ids) => {
      const { data } = await client
        .from("planner_work_items")
        .select("id, project_id, name, planned_start, planned_end, weight, progress_pct, status, assigned_member_id, updated_at")
        .in("project_id", ids)
        .limit(800);
      return Array.isArray(data) ? data : [];
    }),
    fetchInChunks(projectIds, 50, async (ids) => {
      const { data } = await client
        .from("planner_rap_items")
        .select("id, project_id, name, quantity, unit_price, is_critical")
        .in("project_id", ids)
        .limit(1000);
      return Array.isArray(data) ? data : [];
    }),
    fetchInChunks(projectIds, 50, async (ids) => {
      const { data } = await client
        .from("planner_cost_realizations")
        .select("id, project_id, rap_item_id, date, description, quantity, unit_price, total_amount, receipt_url, supplier, party_id, status, journal_entry_id, deleted_at")
        .in("project_id", ids)
        .is("deleted_at", null)
        .limit(1000);
      return Array.isArray(data) ? data : [];
    }),
    fetchInChunks(projectIds, 50, async (ids) => {
      const { data } = await client
        .from("planner_daily_logs")
        .select("id, project_id, work_item_id, date, description, progress_increment, photo_urls")
        .in("project_id", ids)
        .limit(500);
      return Array.isArray(data) ? data : [];
    }),
    fetchInChunks(projectIds, 50, async (ids) => {
      const { data } = await client
        .from("planner_project_incomes")
        .select("id, project_id, date, amount, status, deleted_at")
        .in("project_id", ids)
        .is("deleted_at", null)
        .limit(500);
      return Array.isArray(data) ? data : [];
    }),
    fetchInChunks(journalIds, 80, async (ids) => {
      const { data } = await client
        .from("planner_journal_lines")
        .select("id, journal_id, account_id, debit, credit, project_id, party_id, needs_review")
        .in("journal_id", ids)
        .limit(1200);
      return Array.isArray(data) ? data : [];
    }),
  ]);

  return {
    orgId,
    todayIso,
    projects,
    workItems,
    rapItems,
    costRealizations,
    dailyLogs,
    projectIncomes,
    receivables: Array.isArray(receivablesRes.data) ? receivablesRes.data : [],
    payables: Array.isArray(payablesRes.data) ? payablesRes.data : [],
    journalEntries,
    journalLines,
    financeAccounts: Array.isArray(accountsRes.data) ? accountsRes.data : [],
    opexRealizations: Array.isArray(opexRes.data) ? opexRes.data : [],
    parties: Array.isArray(partiesRes.data) ? partiesRes.data : [],
    orgMembers: Array.isArray(membersRes.data) ? membersRes.data : [],
    attendanceRecords: Array.isArray(attendanceRes.data) ? attendanceRes.data : [],
    payrollEntries: Array.isArray(payrollRes.data) ? payrollRes.data : [],
    bonRequests: Array.isArray(bonRes.data) ? bonRes.data : [],
    purchaseRequisitions: Array.isArray(prRes.data) ? prRes.data : [],
    purchaseOrders: Array.isArray(poRes.data) ? poRes.data : [],
    purchaseReceipts: Array.isArray(receiptRes.data) ? receiptRes.data : [],
    clientPortalTokens: Array.isArray(portalRes.data) ? portalRes.data : [],
    csTickets: Array.isArray(ticketRes.data) ? ticketRes.data : [],
    estimations: Array.isArray(estimationRes.data) ? estimationRes.data : [],
    inventoryItems: Array.isArray(inventoryRes.data) ? inventoryRes.data : [],
  };
}
