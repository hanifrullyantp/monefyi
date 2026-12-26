export const HANDOFF_TTL_MS = 60_000;
export const SESSION_TTL_MS = 30 * 60_000;
export const HANDOFF_INVALID = "HANDOFF_INVALID";
export const REVISION_CONFLICT = "REVISION_CONFLICT";

export type AuthErrorResponse = { status: 401 | 403 | 500; message: string };

/** Map auth failures to stable public responses without exposing provider details. */
export function mapCreateOwnerOrgError(error: unknown): AuthErrorResponse {
  const message = error instanceof Error ? error.message : "";
  if (
    message === "UNAUTHORIZED" ||
    message === "INVALID_OPAQUE_CREDENTIAL" ||
    message === "Invalid JWT" ||
    message === "JWT expired"
  ) {
    return { status: 401, message: "Unauthorized" };
  }
  if (message === "EMAIL_NOT_VERIFIED") {
    return { status: 403, message: "Email belum diverifikasi" };
  }
  return { status: 500, message: "Internal server error" };
}

export type HandoffRow = {
  id: string;
  orgId: string;
  userId: string;
  dealId: string;
  targetOrigin: string;
  envelope?: unknown;
  design?: unknown;
  revision?: number;
  expiresAt: string;
  sessionExpiresAt?: string | null;
};

export type DealContext = Pick<HandoffRow, "envelope" | "design" | "revision">;

export type HandoffStore = {
  isActiveMember(userId: string, orgId: string): Promise<boolean>;
  isDealInOrg(dealId: string, orgId: string): Promise<boolean>;
  insertHandoff(input: {
    orgId: string;
    userId: string;
    dealId: string;
    codeHash: string;
    targetOrigin: string;
    expiresAt: string;
  }): Promise<void>;
  exchangeHandoff(input: {
    codeHash: string;
    sessionHash: string;
    targetOrigin: string;
    now: string;
    sessionExpiresAt: string;
  }): Promise<HandoffRow | null>;
  getSession(sessionHash: string): Promise<HandoffRow | null>;
  getDealContext(dealId: string, orgId: string): Promise<DealContext | null>;
  saveContext(input: {
    dealId: string;
    orgId: string;
    targetOrigin: string;
    envelope: unknown;
    design?: unknown;
    expectedRevision: number;
  }): Promise<{ row: Pick<HandoffRow, "envelope" | "design" | "revision"> | null; currentRevision?: number }>;
};

export type Clock = { now(): Date };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_OPAQUE_LENGTH = 512;

function assertUuid(value: string): void {
  if (!UUID_RE.test(value)) throw new Error(HANDOFF_INVALID);
}

function assertOrigin(origin: string, allowedOrigins: ReadonlySet<string>): void {
  if (!allowedOrigins.has(origin)) throw new Error(HANDOFF_INVALID);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function createOpaqueToken(byteLength = 32): Promise<string> {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertOpaque(value: string): void {
  if (!value || value.length > MAX_OPAQUE_LENGTH) throw new Error(HANDOFF_INVALID);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function assertWebCallerOrigin(origin: string, allowedOrigins: ReadonlySet<string>): void {
  assertOrigin(origin, allowedOrigins);
}

/** Allow the web host or the exact Studio origin bound to this session. */
export function isAllowedSaveCallerOrigin(
  callerOrigin: string | null,
  targetOrigin: string,
  allowedStudioOrigins: ReadonlySet<string>,
  allowedWebOrigins: ReadonlySet<string>,
): boolean {
  if (!callerOrigin) return false;
  if (allowedWebOrigins.has(callerOrigin)) return true;
  return allowedStudioOrigins.has(targetOrigin) && callerOrigin === targetOrigin;
}

function validateDealContext(context: DealContext, row: HandoffRow): DealContext {
  if (!Number.isInteger(context.revision) || (context.revision as number) < 1) throw new Error(HANDOFF_INVALID);
  validateEnvelope(context.envelope, row.orgId, row.dealId, context.revision as number);
  if (context.design !== undefined && context.design !== null && !isRecord(context.design)) throw new Error(HANDOFF_INVALID);
  return context;
}

export function validateEnvelope(value: unknown, orgId: string, dealId: string, revision: number): Record<string, unknown> {
  if (!isRecord(value) || !onlyKeys(value, ["schemaVersion", "orgId", "dealId", "sessionId", "estimationId", "projectId", "revision", "customer", "brief", "decisions", "lessons", "rollingSummary"])) throw new Error(HANDOFF_INVALID);
  if (value.schemaVersion !== "DealMemoryEnvelopeV1" || value.orgId !== orgId || value.dealId !== dealId || value.revision !== revision) throw new Error(HANDOFF_INVALID);
  for (const key of ["sessionId", "estimationId", "projectId"]) if (value[key] !== null && !isUuid(value[key])) throw new Error(HANDOFF_INVALID);
  if (!isRecord(value.customer) || !onlyKeys(value.customer, ["displayName"]) || typeof value.customer.displayName !== "string" || value.customer.displayName.length > 120) throw new Error(HANDOFF_INVALID);
  if (!isRecord(value.brief) || !onlyKeys(value.brief, ["roomKind", "dimsMm", "style", "budgetRp"]) || !["kitchen", "wardrobe", "tv", "study", "vanity", "house", "other"].includes(String(value.brief.roomKind))) throw new Error(HANDOFF_INVALID);
  if (value.brief.dimsMm !== undefined && (!isRecord(value.brief.dimsMm) || !onlyKeys(value.brief.dimsMm, ["w", "d", "h"]) || Object.values(value.brief.dimsMm).some((item) => typeof item !== "number" || !Number.isFinite(item) || item <= 0))) throw new Error(HANDOFF_INVALID);
  if (value.brief.style !== undefined && (typeof value.brief.style !== "string" || value.brief.style.length > 60)) throw new Error(HANDOFF_INVALID);
  if (value.brief.budgetRp !== undefined && (typeof value.brief.budgetRp !== "number" || !Number.isInteger(value.brief.budgetRp) || value.brief.budgetRp < 0)) throw new Error(HANDOFF_INVALID);
  if (!Array.isArray(value.decisions) || value.decisions.length > 40 || value.decisions.some((item) => !isRecord(item) || !onlyKeys(item, ["key", "value", "source", "at"]) || typeof item.key !== "string" || item.key.length > 60 || typeof item.value !== "string" || item.value.length > 240 || !["user", "manager_ai", "studio"].includes(String(item.source)) || typeof item.at !== "string" || Number.isNaN(Date.parse(item.at)))) throw new Error(HANDOFF_INVALID);
  if (!Array.isArray(value.lessons) || value.lessons.length > 5 || value.lessons.some((item) => typeof item !== "string" || item.length > 320)) throw new Error(HANDOFF_INVALID);
  if (typeof value.rollingSummary !== "string" || value.rollingSummary.length > 680) throw new Error(HANDOFF_INVALID);
  return value;
}

export class HandoffRevisionConflict extends Error {
  readonly currentRevision?: number;
  constructor(currentRevision?: number) {
    super(REVISION_CONFLICT);
    this.name = REVISION_CONFLICT;
    this.currentRevision = currentRevision;
  }
}

export async function createHandoff(input: {
  actorUserId: string;
  orgId: string;
  dealId: string;
  targetOrigin: string;
  allowedOrigins: ReadonlySet<string>;
  store: HandoffStore;
  clock: Clock;
}): Promise<{ code: string; expiresAt: string }> {
  assertUuid(input.actorUserId);
  assertUuid(input.orgId);
  assertUuid(input.dealId);
  assertOrigin(input.targetOrigin, input.allowedOrigins);
  if (!(await input.store.isActiveMember(input.actorUserId, input.orgId))) throw new Error(HANDOFF_INVALID);
  if (!(await input.store.isDealInOrg(input.dealId, input.orgId))) throw new Error(HANDOFF_INVALID);

  const code = await createOpaqueToken();
  const expiresAt = new Date(input.clock.now().getTime() + HANDOFF_TTL_MS).toISOString();
  await input.store.insertHandoff({
    orgId: input.orgId,
    userId: input.actorUserId,
    dealId: input.dealId,
    codeHash: await sha256Hex(code),
    targetOrigin: input.targetOrigin,
    expiresAt,
  });
  return { code, expiresAt };
}

export async function exchangeHandoff(input: {
  code: string;
  targetOrigin: string;
  allowedOrigins: ReadonlySet<string>;
  store: HandoffStore;
  clock: Clock;
}): Promise<{ session: string; row: HandoffRow }> {
  assertOrigin(input.targetOrigin, input.allowedOrigins);
  assertOpaque(input.code);
  const now = input.clock.now();
  const session = await createOpaqueToken();
  const row = await input.store.exchangeHandoff({
    codeHash: await sha256Hex(input.code),
    sessionHash: await sha256Hex(session),
    targetOrigin: input.targetOrigin,
    now: now.toISOString(),
    sessionExpiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  });
  if (!row || !(await input.store.isActiveMember(row.userId, row.orgId))) {
    throw new Error(HANDOFF_INVALID);
  }
  if (!(await input.store.isDealInOrg(row.dealId, row.orgId))) throw new Error(HANDOFF_INVALID);
  const context = await input.store.getDealContext(row.dealId, row.orgId);
  if (!context) throw new Error(HANDOFF_INVALID);
  Object.assign(row, validateDealContext(context, row));
  return { session, row };
}

export async function loadSession(input: {
  session: string;
  targetOrigin: string;
  allowedOrigins: ReadonlySet<string>;
  store: HandoffStore;
  clock: Clock;
}): Promise<HandoffRow> {
  assertOpaque(input.session);
  assertOrigin(input.targetOrigin, input.allowedOrigins);
  const row = await input.store.getSession(await sha256Hex(input.session));
  const now = input.clock.now().getTime();
  if (!row || row.targetOrigin !== input.targetOrigin || !row.sessionExpiresAt || Date.parse(row.sessionExpiresAt) <= now) {
    throw new Error(HANDOFF_INVALID);
  }
  if (!(await input.store.isActiveMember(row.userId, row.orgId))) throw new Error(HANDOFF_INVALID);
  if (!(await input.store.isDealInOrg(row.dealId, row.orgId))) throw new Error(HANDOFF_INVALID);
  const context = await input.store.getDealContext(row.dealId, row.orgId);
  if (!context) throw new Error(HANDOFF_INVALID);
  Object.assign(row, validateDealContext(context, row));
  return row;
}

export async function saveContext(input: {
  session: string;
  targetOrigin: string;
  allowedOrigins: ReadonlySet<string>;
  callerOrigin?: string;
  allowedWebOrigins?: ReadonlySet<string>;
  envelope: unknown;
  design?: unknown;
  expectedRevision: number;
  store: HandoffStore;
  clock: Clock;
}): Promise<Pick<HandoffRow, "envelope" | "design" | "revision">> {
  if (input.callerOrigin !== undefined && input.allowedWebOrigins) assertWebCallerOrigin(input.callerOrigin, input.allowedWebOrigins);
  const sessionRow = await loadSession(input);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) throw new Error(HANDOFF_INVALID);
  validateEnvelope(input.envelope, sessionRow.orgId, sessionRow.dealId, input.expectedRevision + 1);
  const result = await input.store.saveContext({
    dealId: sessionRow.dealId,
    orgId: sessionRow.orgId,
    targetOrigin: sessionRow.targetOrigin,
    envelope: input.envelope,
    design: input.design,
    expectedRevision: input.expectedRevision,
  });
  if (!result.row) throw new HandoffRevisionConflict(result.currentRevision);
  return result.row;
}
