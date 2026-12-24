import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const VAULT_SECRET_KEYS = [
  "gdrive_service_account_json",
  "gdrive_oauth_client_id",
  "gdrive_oauth_client_secret",
  "gdrive_oauth_refresh_token",
  "gdrive_oauth_access_token",
  "tiktok_client_key",
  "tiktok_client_secret",
  "youtube_client_id",
  "youtube_client_secret",
  "meta_app_id",
  "meta_app_secret",
  "apify_token",
  "mcp_worker_token",
] as const;

export type VaultSecretKey = (typeof VAULT_SECRET_KEYS)[number];

const ENV_FALLBACK_MAP: Record<VaultSecretKey, string[]> = {
  gdrive_service_account_json: ["GOOGLE_SERVICE_ACCOUNT_JSON"],
  gdrive_oauth_client_id: ["GOOGLE_OAUTH_CLIENT_ID"],
  gdrive_oauth_client_secret: ["GOOGLE_OAUTH_CLIENT_SECRET"],
  gdrive_oauth_refresh_token: ["GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN"],
  gdrive_oauth_access_token: [],
  tiktok_client_key: ["TIKTOK_CLIENT_KEY"],
  tiktok_client_secret: ["TIKTOK_CLIENT_SECRET"],
  youtube_client_id: ["YOUTUBE_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_ID"],
  youtube_client_secret: ["YOUTUBE_CLIENT_SECRET", "GOOGLE_OAUTH_CLIENT_SECRET"],
  meta_app_id: ["META_APP_ID"],
  meta_app_secret: ["META_APP_SECRET"],
  apify_token: ["APIFY_TOKEN", "APIFY_API_TOKEN"],
  mcp_worker_token: ["MCP_WORKER_TOKEN", "ENGINE_CRON_SECRET"],
};

function resolveMasterKeyBytes(overrideMaster?: string): Buffer {
  const raw =
    overrideMaster?.trim() ||
    process.env.CONTENT_VAULT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.ENGINE_CRON_SECRET?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    "";

  if (!raw) {
    throw new Error(
      "Kunci enkripsi server Vault belum dikonfigurasi (CONTENT_VAULT_SECRET / SUPABASE_SERVICE_ROLE_KEY).",
    );
  }
  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function encryptVaultSecret(plaintext: string, overrideMaster?: string): string {
  const clean = String(plaintext || "");
  const key = resolveMasterKeyBytes(overrideMaster);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptVaultSecret(ciphertext: string, overrideMaster?: string): string {
  const raw = String(ciphertext || "").trim();
  if (!raw) return "";
  if (!raw.startsWith("v1:")) {
    throw new Error("Format ciphertext Vault tidak dikenali.");
  }
  const parts = raw.split(":");
  if (parts.length !== 4) {
    throw new Error("Struktur ciphertext Vault korup.");
  }
  const key = resolveMasterKeyBytes(overrideMaster);
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const encrypted = Buffer.from(parts[3], "base64url");

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return plain.toString("utf8");
}

export function maskSecretHint(secretKey: VaultSecretKey | string, plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return "";
  if (secretKey === "gdrive_service_account_json") {
    try {
      const parsed = JSON.parse(trimmed) as { client_email?: string; project_id?: string };
      if (parsed.client_email) return parsed.client_email;
    } catch {
      // fallback to masked tail
    }
  }
  if (trimmed.length <= 6) return "••••••";
  return `••••${trimmed.slice(-4)}`;
}

export function createSignedToken(
  payload: Record<string, unknown>,
  ttlSeconds: number,
  overrideMaster?: string,
): string {
  const key = resolveMasterKeyBytes(overrideMaster);
  const body = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + Math.max(30, ttlSeconds),
  };
  const payloadB64 = Buffer.from(JSON.stringify(body), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", key)
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifySignedToken<T extends Record<string, unknown>>(
  token: string,
  overrideMaster?: string,
): T | null {
  try {
    const raw = String(token || "").trim();
    const dotIdx = raw.indexOf(".");
    if (dotIdx <= 0) return null;
    const payloadB64 = raw.slice(0, dotIdx);
    const sigB64 = raw.slice(dotIdx + 1);
    const key = resolveMasterKeyBytes(overrideMaster);
    const expectedSig = crypto
      .createHmac("sha256", key)
      .update(payloadB64)
      .digest();
    const gotSig = Buffer.from(sigB64, "base64url");
    if (gotSig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(gotSig, expectedSig)) return null;

    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as T & {
      exp?: number;
    };
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function timingSafeSecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function readVaultPlaintext(
  supabase: SupabaseClient,
  secretKey: VaultSecretKey,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("admin_content_read_vault_ciphertext", {
    p_secret_key: secretKey,
  });

  if (!error && typeof data === "string" && data.trim()) {
    try {
      return decryptVaultSecret(data);
    } catch {
      return null;
    }
  }

  for (const envName of ENV_FALLBACK_MAP[secretKey] || []) {
    const val = process.env[envName]?.trim();
    if (val) return val;
  }
  return null;
}

export async function writeVaultPlaintext(
  supabase: SupabaseClient,
  secretKey: VaultSecretKey,
  plaintext: string,
): Promise<{ ok: boolean; hint: string; error?: string }> {
  const clean = plaintext.trim();
  const ciphertext = encryptVaultSecret(clean);
  const hint = maskSecretHint(secretKey, clean);
  const { error } = await supabase.rpc("admin_content_upsert_vault_entry", {
    p_secret_key: secretKey,
    p_ciphertext: ciphertext,
    p_key_hint: hint,
  });
  if (error) {
    return { ok: false, hint: "", error: error.message };
  }
  return { ok: true, hint };
}

export async function listVaultHintsWithEnv(
  supabase: SupabaseClient,
): Promise<Record<VaultSecretKey, { configured: boolean; hint: string; source: "vault" | "env" | "none"; updatedAt: string | null }>> {
  const { data } = await supabase.rpc("admin_content_list_vault_hints");
  const rows = Array.isArray(data)
    ? (data as Array<{ secret_key: string; key_hint: string; updated_at: string }>)
    : [];
  const rowMap = new Map(rows.map((r) => [r.secret_key, r]));

  const out = {} as Record<
    VaultSecretKey,
    { configured: boolean; hint: string; source: "vault" | "env" | "none"; updatedAt: string | null }
  >;

  for (const key of VAULT_SECRET_KEYS) {
    const dbRow = rowMap.get(key);
    if (dbRow) {
      out[key] = {
        configured: true,
        hint: dbRow.key_hint || "Tersimpan",
        source: "vault",
        updatedAt: dbRow.updated_at || null,
      };
      continue;
    }
    const envHit = (ENV_FALLBACK_MAP[key] || []).find((e) => Boolean(process.env[e]?.trim()));
    if (envHit) {
      out[key] = {
        configured: true,
        hint: `ENV (${envHit})`,
        source: "env",
        updatedAt: null,
      };
      continue;
    }
    out[key] = {
      configured: false,
      hint: "",
      source: "none",
      updatedAt: null,
    };
  }

  return out;
}

export async function readAccountTokens(
  supabase: SupabaseClient,
  accountId: string,
): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  sessionStoragePath: string | null;
}> {
  const { data, error } = await supabase.rpc("admin_content_read_account_secret", {
    p_account_id: accountId,
  });
  if (error) {
    return { accessToken: null, refreshToken: null, sessionStoragePath: null };
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return { accessToken: null, refreshToken: null, sessionStoragePath: null };
  }

  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  try {
    if (row.encrypted_access_token) {
      accessToken = decryptVaultSecret(row.encrypted_access_token);
    }
  } catch {
    accessToken = null;
  }
  try {
    if (row.encrypted_refresh_token) {
      refreshToken = decryptVaultSecret(row.encrypted_refresh_token);
    }
  } catch {
    refreshToken = null;
  }

  return {
    accessToken,
    refreshToken,
    sessionStoragePath: row.session_storage_path || null,
  };
}

export async function writeAccountTokens(
  supabase: SupabaseClient,
  accountId: string,
  tokens: {
    accessToken?: string | null;
    refreshToken?: string | null;
    sessionStoragePath?: string | null;
  },
): Promise<{ ok: boolean; error?: string }> {
  const encAccess = tokens.accessToken ? encryptVaultSecret(tokens.accessToken) : null;
  const encRefresh = tokens.refreshToken ? encryptVaultSecret(tokens.refreshToken) : null;
  const { error } = await supabase.rpc("admin_content_upsert_account_secret", {
    p_account_id: accountId,
    p_enc_access: encAccess,
    p_enc_refresh: encRefresh,
    p_session_path: tokens.sessionStoragePath ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
