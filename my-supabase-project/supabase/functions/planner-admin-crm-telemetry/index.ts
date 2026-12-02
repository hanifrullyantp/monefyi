// Supabase Edge Function: planner-admin-crm-telemetry
// Mengambil telemetry login auth, organisasi, subscription, jumlah RAB/proyek,
// dan data lynk_orders + orders secara agregat untuk CRM admin.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  errorResponse,
  handleCorsPreflightRequest,
  jsonResponse,
} from "../_shared/cors.ts";

function pickEnv(name: string, fallback = "") {
  return (Deno.env.get(name) ?? fallback).trim();
}

const TELEMETRY_ISOLATE_CACHE_TTL_MS = 45_000;
let cachedTelemetryPayload: {
  expiresAtMs: number;
  data: Record<string, unknown>;
} | null = null;

function pickLatestIso(dates: Array<string | null | undefined>): string | null {
  let latestMs = 0;
  let latestIso: string | null = null;
  for (const raw of dates) {
    if (!raw) continue;
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = String(raw);
    }
  }
  return latestIso;
}

serve(async (req) => {
  const corsResponse = handleCorsPreflightRequest(req);
  if (corsResponse) return corsResponse;

  if (req.method !== "GET" && req.method !== "POST") {
    return errorResponse(req, "Method not allowed", 405);
  }

  try {
    const SUPABASE_URL = pickEnv("SUPABASE_URL");
    const SERVICE_ROLE = pickEnv("SUPABASE_SERVICE_ROLE_KEY");
    const ANON_KEY = pickEnv("SUPABASE_ANON_KEY");
    if (!SUPABASE_URL || !SERVICE_ROLE || !ANON_KEY) {
      return jsonResponse(req, { error: "Missing Supabase env" }, 500);
    }

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: callerAuth, error: authErr } = await userClient.auth.getUser();
    if (authErr || !callerAuth?.user?.id) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const supa = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProf, error: profErr } = await supa
      .from("profiles")
      .select("role")
      .eq("id", callerAuth.user.id)
      .maybeSingle();

    if (profErr || String(callerProf?.role || "").trim().toLowerCase() !== "admin") {
      return jsonResponse(req, { error: "Forbidden (admin only)" }, 403);
    }

    const urlObj = new URL(req.url);
    const forceRefresh = urlObj.searchParams.get("refresh") === "1";
    if (!forceRefresh && cachedTelemetryPayload && cachedTelemetryPayload.expiresAtMs > Date.now()) {
      return jsonResponse(req, cachedTelemetryPayload.data);
    }

    // 1. Ambil seluruh user Auth (paginated) + semua tabel telemetry secara paralel
    const authUsersPromise = (async () => {
      const collected: Array<{
        id: string;
        email?: string | null;
        phone?: string | null;
        created_at?: string | null;
        last_sign_in_at?: string | null;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
        user_metadata?: Record<string, unknown> | null;
      }> = [];
      const perPage = 200;
      for (let page = 1; page <= 20; page++) {
        const { data, error } = await supa.auth.admin.listUsers({ page, perPage });
        if (error) break;
        const rows = data?.users || [];
        collected.push(...rows);
        if (rows.length < perPage) break;
      }
      return collected;
    })();

    const [
      authUsers,
      membersRes,
      orgsRes,
      subsRes,
      estRes,
      projRes,
      lynkRes,
      ordersRes,
    ] = await Promise.all([
      authUsersPromise,
      supa
        .from("planner_org_members")
        .select("user_id, org_id, role, status, last_active_at, accepted_at")
        .limit(5000),
      supa
        .from("planner_organizations")
        .select("id, name, plan_type, owner_id, created_at")
        .limit(5000),
      supa
        .from("planner_org_subscriptions")
        .select("org_id, tier, estimator_variant, status, payment_provider, external_payment_id, amount, expires_at, updated_at")
        .limit(5000),
      supa
        .from("planner_estimations")
        .select("id, org_id, total_selling_price, status, created_at, wa_at, accepted_at")
        .limit(5000),
      supa
        .from("planner_projects")
        .select("id, org_id, status, created_at")
        .limit(5000),
      supa
        .from("lynk_orders")
        .select("id, ref_id, email, name, phone, item_title, amount, product, plan_type, product_line, payment_provider, org_id, user_id, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      supa
        .from("orders")
        .select("id, email, full_name, phone, status, grand_total, product_title, created_at, raw_payload")
        .order("created_at", { ascending: false })
        .limit(2000),
    ]);

    const orgById = new Map<string, any>();
    for (const org of orgsRes.data || []) {
      if (org?.id) orgById.set(String(org.id), org);
    }

    const subByOrgId = new Map<string, any>();
    for (const sub of subsRes.data || []) {
      if (sub?.org_id) subByOrgId.set(String(sub.org_id), sub);
    }

    // Agregasi per org_id untuk member, estimasi, proyek
    const memberCountByOrg = new Map<string, number>();
    const membershipsByUser = new Map<string, any[]>();
    for (const m of membersRes.data || []) {
      if (!m?.org_id || !m?.user_id) continue;
      const orgId = String(m.org_id);
      const userId = String(m.user_id);
      if (String(m.status || "active").toLowerCase() === "active") {
        memberCountByOrg.set(orgId, (memberCountByOrg.get(orgId) || 0) + 1);
      }
      const list = membershipsByUser.get(userId) || [];
      list.push(m);
      membershipsByUser.set(userId, list);
    }

    const estStatsByOrg = new Map<
      string,
      {
        count: number;
        totalEstValue: number;
        sentViaWaCount: number;
        acceptedCount: number;
        lastEstAt: string | null;
      }
    >();
    for (const est of estRes.data || []) {
      if (!est?.org_id) continue;
      const orgId = String(est.org_id);
      const prev = estStatsByOrg.get(orgId) || {
        count: 0,
        totalEstValue: 0,
        sentViaWaCount: 0,
        acceptedCount: 0,
        lastEstAt: null,
      };
      prev.count += 1;
      prev.totalEstValue += Number(est.total_selling_price) || 0;
      if (est.wa_at) prev.sentViaWaCount += 1;
      if (est.accepted_at) prev.acceptedCount += 1;
      prev.lastEstAt = pickLatestIso([prev.lastEstAt, est.created_at]);
      estStatsByOrg.set(orgId, prev);
    }

    const projStatsByOrg = new Map<string, { count: number; lastProjAt: string | null }>();
    for (const prj of projRes.data || []) {
      if (!prj?.org_id) continue;
      const orgId = String(prj.org_id);
      const prev = projStatsByOrg.get(orgId) || { count: 0, lastProjAt: null };
      prev.count += 1;
      prev.lastProjAt = pickLatestIso([prev.lastProjAt, prj.created_at]);
      projStatsByOrg.set(orgId, prev);
    }

    const telemetryByEmail: Record<string, Record<string, unknown>> = {};
    const paidSubscriptionsByEmail: Record<string, Record<string, unknown>> = {};

    let totalNeverLoggedIn = 0;
    let totalZeroEstimations = 0;

    for (const u of authUsers) {
      const email = String(u.email || "").trim().toLowerCase();
      if (!email) continue;

      const userMemberships = membershipsByUser.get(u.id) || [];
      // Pilih membership utama: prioritaskan owner/active yang punya subscription atau estimasi
      const activeMembership =
        userMemberships.find((m) => String(m.role || "") === "owner") ||
        userMemberships[0] ||
        null;

      const ownerOrg = (orgsRes.data || []).find((o: any) => o.owner_id === u.id) || null;
      const primaryOrgId: string | null =
        (activeMembership?.org_id ? String(activeMembership.org_id) : null) ||
        (ownerOrg?.id ? String(ownerOrg.id) : null);

      const org = primaryOrgId ? orgById.get(primaryOrgId) : null;
      const sub = primaryOrgId ? subByOrgId.get(primaryOrgId) : null;
      const estStats = primaryOrgId ? estStatsByOrg.get(primaryOrgId) : null;
      const projStats = primaryOrgId ? projStatsByOrg.get(primaryOrgId) : null;

      const estimationsCount = estStats?.count ?? 0;
      const projectsCount = projStats?.count ?? 0;
      const lastSignInAt = u.last_sign_in_at || null;
      const memberLastActiveAt = pickLatestIso(userMemberships.map((m) => m.last_active_at));
      const lastActiveAt = pickLatestIso([
        lastSignInAt,
        memberLastActiveAt,
        estStats?.lastEstAt,
        projStats?.lastProjAt,
      ]);

      const hasEverLoggedIn = Boolean(
        lastSignInAt || memberLastActiveAt || estimationsCount > 0 || projectsCount > 0,
      );

      if (!hasEverLoggedIn) totalNeverLoggedIn += 1;
      if (estimationsCount === 0 && projectsCount === 0) totalZeroEstimations += 1;

      const emailConfirmed = Boolean(u.email_confirmed_at || u.confirmed_at);

      telemetryByEmail[email] = {
        existsInAuth: true,
        userId: u.id,
        emailConfirmed,
        authCreatedAt: u.created_at || null,
        lastSignInAt,
        hasEverLoggedIn,
        orgId: primaryOrgId,
        orgName: org?.name || null,
        orgPlanType: org?.plan_type || null,
        teamMembersCount: primaryOrgId ? (memberCountByOrg.get(primaryOrgId) || userMemberships.length || 1) : 0,
        subTier: sub?.tier || null,
        subVariant: sub?.estimator_variant || null,
        subProvider: sub?.payment_provider || null,
        subStatus: sub?.status || null,
        subAmount: sub?.amount ?? null,
        subUpdatedAt: sub?.updated_at || null,
        estimationsCount,
        projectsCount,
        sentViaWaCount: estStats?.sentViaWaCount ?? 0,
        acceptedCount: estStats?.acceptedCount ?? 0,
        totalEstValue: estStats?.totalEstValue ?? 0,
        lastActiveAt,
        lastEstAt: estStats?.lastEstAt ?? null,
      };

      const subTierLower = String(sub?.tier || "").toLowerCase();
      const subStatusLower = String(sub?.status || "").toLowerCase();
      if (
        sub &&
        (subTierLower === "estimator" || subTierLower === "pro") &&
        (subStatusLower === "active" || subStatusLower === "paid" || !subStatusLower)
      ) {
        paidSubscriptionsByEmail[email] = {
          orgId: primaryOrgId,
          userId: u.id,
          tier: sub.tier,
          estimatorVariant: sub.estimator_variant || null,
          paymentProvider: sub.payment_provider || null,
          externalPaymentId: sub.external_payment_id || null,
          amount: Number(sub.amount || 0),
          updatedAt: sub.updated_at || null,
        };
      }
    }

    const payload = {
      ok: true,
      telemetryByEmail,
      paidSubscriptionsByEmail,
      lynkOrders: lynkRes.data || [],
      orders: ordersRes.data || [],
      summary: {
        totalAuthUsers: authUsers.length,
        totalOrganizations: (orgsRes.data || []).length,
        totalEstimations: (estRes.data || []).length,
        totalProjects: (projRes.data || []).length,
        totalNeverLoggedIn,
        totalZeroEstimations,
        lynkOrdersCount: (lynkRes.data || []).length,
        ordersCount: (ordersRes.data || []).length,
      },
    };
    cachedTelemetryPayload = {
      expiresAtMs: Date.now() + TELEMETRY_ISOLATE_CACHE_TTL_MS,
      data: payload,
    };

    return jsonResponse(req, payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("planner-admin-crm-telemetry error:", msg);
    return jsonResponse(req, { ok: false, error: msg }, 500);
  }
});

