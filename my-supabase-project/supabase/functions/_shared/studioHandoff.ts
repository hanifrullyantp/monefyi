export const HANDOFF_TTL_MS = 60_000;
export const SESSION_TTL_MS = 30 * 60_000;
export const HANDOFF_INVALID = "HANDOFF_INVALID";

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
  expiresAt: string;
  sessionExpiresAt?: string | null;
};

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
  return row;
}
