import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCorsPreflightRequest, getCorsHeaders } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";
import { checkRateLimit } from "../_shared/rateLimit.ts";
import { getAnonClient, getServiceClient } from "../_shared/supabase.ts";
import {
  HANDOFF_INVALID,
  HandoffRevisionConflict,
  createHandoff,
  exchangeHandoff,
  loadSession,
  saveContext,
  mapCreateOwnerOrgError,
  assertWebCallerOrigin,
  isAllowedSaveCallerOrigin,
  type HandoffRow,
  type HandoffStore,
} from "../_shared/studioHandoff.ts";

const DEFAULT_STUDIO_ORIGINS = ["https://3d.froyek.com", "https://3d.intero.id"];
const DEFAULT_WEB_ORIGINS = ["https://froyek.com", "https://www.froyek.com", "https://app.froyek.com", "https://estimator.froyek.com", "http://localhost:5173", "http://localhost:3000"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function allowedOrigins(): ReadonlySet<string> {
  const configured = Deno.env.get("STUDIO_HANDOFF_ALLOWED_ORIGINS")?.split(",").map((value) => value.trim()).filter(Boolean);
  return new Set(configured?.length ? configured : DEFAULT_STUDIO_ORIGINS);
}

function allowedWebOrigins(): ReadonlySet<string> {
  const configured = Deno.env.get("STUDIO_HANDOFF_WEB_ORIGINS")?.split(",").map((value) => value.trim()).filter(Boolean);
  return new Set(configured?.length ? configured : DEFAULT_WEB_ORIGINS);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isOrigin(value: unknown, origins: ReadonlySet<string>): value is string {
  return typeof value === "string" && origins.has(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(body: Record<string, unknown>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(body).every((key) => allowed.has(key));
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(req),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Pragma: "no-cache",
    },
  });
}

function invalid(req: Request): Response {
  return json(req, { error: HANDOFF_INVALID }, 400);
}

function mapRow(row: Record<string, unknown>): HandoffRow {
  return {
    id: String(row.id),
    orgId: String(row.org_id),
    userId: String(row.user_id),
    dealId: String(row.deal_id),
    targetOrigin: String(row.target_origin),
    envelope: row.envelope,
    design: row.design,
    expiresAt: String(row.expires_at),
    sessionExpiresAt: row.session_expires_at ? String(row.session_expires_at) : null,
  };
}

function makeStore(userClient: ReturnType<typeof createClient>, serviceClient: ReturnType<typeof createClient>): HandoffStore {
  return {
    async isActiveMember(userId, orgId) {
      const { data, error } = await userClient.from("planner_org_members").select("id").eq("user_id", userId).eq("org_id", orgId).eq("status", "active").maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
    async isDealInOrg(dealId, orgId) {
      const { data, error } = await userClient.from("planner_deal_contexts").select("id").eq("id", dealId).eq("org_id", orgId).maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
    async insertHandoff(input) {
      const { error } = await serviceClient.from("planner_studio_handoffs").insert({
        org_id: input.orgId,
        user_id: input.userId,
        deal_id: input.dealId,
        code_hash: input.codeHash,
        target_origin: input.targetOrigin,
        expires_at: input.expiresAt,
      });
      if (error) throw error;
    },
    async exchangeHandoff(input) {
      const { data, error } = await serviceClient.from("planner_studio_handoffs")
        .update({ used_at: input.now, session_hash: input.sessionHash, session_expires_at: input.sessionExpiresAt })
        .eq("code_hash", input.codeHash)
        .is("used_at", null)
        .gt("expires_at", input.now)
        .eq("target_origin", input.targetOrigin)
        .select("id, org_id, user_id, deal_id, target_origin, expires_at, session_expires_at")
        .maybeSingle();
      if (error) throw error;
      return data ? mapRow(data) : null;
    },
    async getSession(sessionHash) {
      const { data, error } = await serviceClient.from("planner_studio_handoffs")
        .select("id, org_id, user_id, deal_id, target_origin, expires_at, session_expires_at")
        .eq("session_hash", sessionHash)
        .maybeSingle();
      if (error) throw error;
      return data ? mapRow(data) : null;
    },
    async getDealContext(dealId, orgId) {
      const { data, error } = await serviceClient.from("planner_deal_contexts").select("envelope, design, revision").eq("id", dealId).eq("org_id", orgId).maybeSingle();
      if (error) throw error;
      return data ? { envelope: data.envelope, design: data.design, revision: data.revision } : null;
    },
    async saveContext(input) {
      const { data, error } = await serviceClient.from("planner_deal_contexts")
        .update({ envelope: input.envelope, ...(input.design !== undefined ? { design: input.design } : {}), revision: input.expectedRevision + 1 })
        .eq("id", input.dealId).eq("org_id", input.orgId).eq("revision", input.expectedRevision)
        .select("envelope, design, revision").maybeSingle();
      if (error) throw error;
      if (data) return { row: { envelope: data.envelope, design: data.design, revision: data.revision } };
      const { data: current, error: currentError } = await serviceClient.from("planner_deal_contexts").select("revision").eq("id", input.dealId).eq("org_id", input.orgId).maybeSingle();
      if (currentError) throw currentError;
      return { row: null, currentRevision: current?.revision };
    },
  };
}

serve(async (req) => {
  const preflight = handleCorsPreflightRequest(req);
  if (preflight) return preflight;
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    const serviceClient = getServiceClient();
    const body = await req.json().catch(() => null);
    if (!isObject(body) || typeof body.action !== "string") return invalid(req);

    const origins = allowedOrigins();
    const webOrigins = allowedWebOrigins();
    const action = body.action;
    if (action !== "create" && action !== "exchange" && action !== "session" && action !== "save_context") return invalid(req);
    let actorUserId: string | null = null;
    if (action === "create") {
      const userClient = getAnonClient(authHeader ?? "");
      actorUserId = (await requireUser(userClient, authHeader)).id;
    }
    const store = makeStore(serviceClient, serviceClient);
    const clock = { now: () => new Date() };

    if (action === "create") {
      if (!hasOnlyKeys(body, ["action", "orgId", "dealId", "targetOrigin"]) || !isUuid(body.orgId) || !isUuid(body.dealId) || !isOrigin(body.targetOrigin, origins) || !req.headers.get("Origin") || !webOrigins.has(req.headers.get("Origin")!)) return invalid(req);
      await checkRateLimit(serviceClient, actorUserId!, "invitation_create");
      const result = await createHandoff({ actorUserId: actorUserId!, orgId: body.orgId, dealId: body.dealId, targetOrigin: body.targetOrigin, allowedOrigins: origins, store, clock });
      return json(req, result);
    }

    if (action === "exchange") {
      const requestOrigin = req.headers.get("Origin");
      if (!hasOnlyKeys(body, ["action", "code", "targetOrigin"]) || typeof body.code !== "string" || !isOrigin(body.targetOrigin, origins) || requestOrigin !== body.targetOrigin) return invalid(req);
      const result = await exchangeHandoff({ code: body.code, targetOrigin: requestOrigin, allowedOrigins: origins, store, clock });
      return json(req, { session: result.session, envelope: result.row.envelope, design: result.row.design, revision: result.row.revision, orgId: result.row.orgId, dealId: result.row.dealId, sessionExpiresAt: result.row.sessionExpiresAt });
    }

    if (action === "session") {
      const requestOrigin = req.headers.get("Origin");
      if (!hasOnlyKeys(body, ["action", "session", "targetOrigin"]) || typeof body.session !== "string" || !isOrigin(body.targetOrigin, origins) || requestOrigin !== body.targetOrigin) return invalid(req);
      const row = await loadSession({ session: body.session, targetOrigin: requestOrigin, allowedOrigins: origins, store, clock });
      return json(req, { envelope: row.envelope, design: row.design, revision: row.revision, orgId: row.orgId, dealId: row.dealId, sessionExpiresAt: row.sessionExpiresAt });
    }

    if (action === "save_context") {
      const requestOrigin = req.headers.get("Origin");
      if (!hasOnlyKeys(body, ["action", "session", "targetOrigin", "envelope", "design", "expectedRevision"]) || typeof body.session !== "string" || !isOrigin(body.targetOrigin, origins) || !Number.isInteger(body.expectedRevision)) return invalid(req);
      if (!isAllowedSaveCallerOrigin(requestOrigin, body.targetOrigin, origins, webOrigins)) return invalid(req);
      const webCaller = requestOrigin !== null && webOrigins.has(requestOrigin);
      const context = await saveContext({ session: body.session, targetOrigin: body.targetOrigin, allowedOrigins: origins, callerOrigin: webCaller ? requestOrigin! : undefined, allowedWebOrigins: webOrigins, envelope: body.envelope, design: body.design, expectedRevision: body.expectedRevision, store, clock });
      return json(req, { envelope: context.envelope, design: context.design, revision: context.revision });
    }

    return invalid(req);
  } catch (error) {
    const authFailure = mapCreateOwnerOrgError(error);
    if (authFailure.status !== 500) return json(req, { error: authFailure.message }, authFailure.status);
    if (error instanceof Error && (error.message === HANDOFF_INVALID || error.message === "UNAUTHORIZED")) return invalid(req);
    if (error instanceof Error && error.message === "RATE_LIMIT_EXCEEDED") return json(req, { error: "RATE_LIMIT_EXCEEDED" }, 429);
    if (error instanceof HandoffRevisionConflict) return json(req, { error: error.message, currentRevision: error.currentRevision }, 409);
    return json(req, { error: "Handoff unavailable" }, 500);
  }
});
