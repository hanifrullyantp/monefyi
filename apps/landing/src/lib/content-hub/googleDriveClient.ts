import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DAILY_WIB_SLOTS,
  DRIVE_DIRECT_FOLDER_STAGE,
  DRIVE_SUBFOLDER_NAMES,
  type DriveSubfolderIds,
  FROYEK_7_ANGLES,
  parseStrictFilename,
  validateSidecarJsonText,
} from "./schema";
import {
  createSignedToken,
  readAccountTokens,
  readVaultPlaintext,
  verifySignedToken,
  writeAccountTokens,
  writeVaultPlaintext,
} from "./vaultCrypto";

const FOLDER_MIME = "application/vnd.google-apps.folder";

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

export type DriveCredential = string;

const DRIVE_API_KEY_PREFIX = "api-key:";
export const DRIVE_LOCKED_FOLDER_MESSAGE =
  "Folder ini masih terkunci. Ubah akses folder di Google Drive ke 'Siapa saja yang memiliki link (Pelihat)' ATAU klik tombol 'Hubungkan Akun Google' di samping.";

export function getDriveApiKey(): string {
  return (process.env.GOOGLE_DRIVE_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
}

export function asDriveApiKeyCredential(apiKey = getDriveApiKey()): DriveCredential | null {
  return apiKey ? `${DRIVE_API_KEY_PREFIX}${apiKey}` : null;
}

export async function buildGoogleDriveOAuthAuthorizeUrl(params: {
  supabase: SupabaseClient;
  origin: string;
}): Promise<string> {
  const clientId = await readVaultPlaintext(params.supabase, "youtube_client_id");
  if (!clientId) throw new Error("YouTube OAuth Client ID belum diisi di Server Vault.");
  const redirectUri = `${params.origin.replace(/\/$/, "")}/api/admin/content/oauth/drive/callback`;
  const state = createSignedToken({ platform: "youtube", driveStart: true, nonce: crypto.randomBytes(8).toString("hex") }, 600);
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.upload",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`;
}

export async function handleGoogleDriveOAuthCallback(params: {
  supabase: SupabaseClient;
  code: string;
  stateToken: string;
  origin: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const state = verifySignedToken<{ platform?: string; driveStart?: boolean }>(params.stateToken);
  if (!state || state.platform !== "youtube" || !state.driveStart) throw new Error("State OAuth Google Drive tidak valid atau kedaluwarsa.");
  const [clientId, clientSecret] = await Promise.all([
    readVaultPlaintext(params.supabase, "youtube_client_id"),
    readVaultPlaintext(params.supabase, "youtube_client_secret"),
  ]);
  if (!clientId || !clientSecret) throw new Error("YouTube Client ID & Secret wajib diisi di Server Vault.");
  const redirectUri = `${params.origin.replace(/\/$/, "")}/api/admin/content/oauth/drive/callback`;
  const res = await (params.fetchImpl || fetch)("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    cache: "no-store",
  } as RequestInit);
  const json = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; scope?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(json.error_description || "Gagal menukar kode OAuth Google Drive.");
  const scopes = String(json.scope || "").split(/\s+/).filter(Boolean);
  if (!scopes.includes("https://www.googleapis.com/auth/drive.readonly")) throw new Error("Google tidak memberikan izin Drive read-only. Tidak ada koneksi Drive yang disimpan.");
  const channelRes = await (params.fetchImpl || fetch)("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: `Bearer ${json.access_token}` } });
  const channelJson = (await channelRes.json().catch(() => ({}))) as any;
  const channel = channelJson?.items?.[0];
  if (!channelRes.ok || !channel?.id) throw new Error("Izin YouTube valid tetapi channel tidak dapat diverifikasi.");
  const handle = channel.snippet?.customUrl || channel.snippet?.title || "YouTube Channel";
  const expiresAt = new Date(Date.now() + (Number(json.expires_in) || 3600) * 1000).toISOString();
  const { data: existing, error: existingError } = await params.supabase.from("admin_content_accounts").select("id").eq("platform", "youtube").ilike("handle", handle).maybeSingle();
  if (existingError) throw new Error(existingError.message);
  const accountPayload = { platform: "youtube", account_label: channel.snippet?.title || "YouTube Shorts", external_account_id: String(channel.id), handle, avatar_url: channel.snippet?.thumbnails?.default?.url || null, auth_mode: "official_api", connection_status: "connected", scopes, token_expires_at: expiresAt, last_checked_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  const accountRes = existing?.id
    ? await params.supabase.from("admin_content_accounts").update(accountPayload).eq("id", existing.id).select("id").single()
    : await params.supabase.from("admin_content_accounts").insert(accountPayload).select("id").single();
  if (accountRes.error || !accountRes.data) throw new Error(accountRes.error?.message || "Gagal menyimpan akun YouTube.");
  const priorTokens = await readAccountTokens(params.supabase, accountRes.data.id);
  const refreshToken = json.refresh_token || priorTokens.refreshToken;
  if (!refreshToken) throw new Error("Google tidak mengembalikan refresh token. Cabut akses aplikasi lalu hubungkan ulang.");
  const savedAccountTokens = await writeAccountTokens(params.supabase, accountRes.data.id, { accessToken: json.access_token, refreshToken });
  if (!savedAccountTokens.ok) throw new Error(savedAccountTokens.error || "Gagal menyimpan token YouTube terenkripsi.");
  const savedAccess = await writeVaultPlaintext(params.supabase, "gdrive_oauth_access_token", json.access_token);
  if (!savedAccess.ok) throw new Error(savedAccess.error || "Gagal menyimpan access token Google Drive.");
  const saved = await writeVaultPlaintext(params.supabase, "gdrive_oauth_refresh_token", refreshToken);
  if (!saved.ok) throw new Error(saved.error || "Gagal menyimpan refresh token Google Drive.");
  readonlyOAuthTokens.add(json.access_token);
}

function driveRequestUrl(url: string, credential: DriveCredential): string {
  if (!credential.startsWith(DRIVE_API_KEY_PREFIX)) return url;
  const apiKey = credential.slice(DRIVE_API_KEY_PREFIX.length);
  const joiner = url.includes("?") ? "&" : "?";
  return `${url}${joiner}key=${encodeURIComponent(apiKey)}`;
}

interface CachedToken {
  email: string;
  accessToken: string;
  expiresAtMs: number;
}

let cachedDriveToken: CachedToken | null = null;
const readonlyOAuthTokens = new Set<string>();

export function parseServiceAccountCredentials(rawJson: string): ServiceAccountCredentials {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(String(rawJson || "").trim()) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `JSON Service Account Google Drive tidak valid: ${err instanceof Error ? err.message : "kesalahan sintaks"}`,
    );
  }
  const clientEmail = String(parsed.client_email || "").trim();
  const privateKey = String(parsed.private_key || "")
    .replace(/\\n/g, "\n")
    .trim();
  if (!clientEmail || !privateKey.includes("PRIVATE KEY")) {
    throw new Error("Service Account JSON harus memiliki client_email dan private_key RSA.");
  }
  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: parsed.project_id ? String(parsed.project_id) : undefined,
    token_uri: parsed.token_uri ? String(parsed.token_uri) : "https://oauth2.googleapis.com/token",
  };
}

export function createServiceAccountJwtAssertion(
  creds: ServiceAccountCredentials,
  scope = "https://www.googleapis.com/auth/drive",
  nowSec: number = Math.floor(Date.now() / 1000),
): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" }), "utf8").toString(
    "base64url",
  );
  const claimsB64 = Buffer.from(
    JSON.stringify({
      iss: creds.client_email,
      scope,
      aud: creds.token_uri || "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    }),
    "utf8",
  ).toString("base64url");

  const signingInput = `${headerB64}.${claimsB64}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signatureB64 = signer.sign(creds.private_key).toString("base64url");
  return `${signingInput}.${signatureB64}`;
}

export async function fetchDriveAccessToken(
  creds: ServiceAccountCredentials,
  fetchImpl: typeof fetch = fetch,
  bypassCache = false,
): Promise<string> {
  if (
    !bypassCache &&
    cachedDriveToken &&
    cachedDriveToken.email === creds.client_email &&
    Date.now() < cachedDriveToken.expiresAtMs - 60_000
  ) {
    return cachedDriveToken.accessToken;
  }

  const assertion = createServiceAccountJwtAssertion(creds);
  const tokenUri = creds.token_uri || "https://oauth2.googleapis.com/token";
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const res = await fetchImpl(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  } as RequestInit);

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      `Gagal otentikasi Service Account Google Drive: ${json.error_description || json.error || res.status}`,
    );
  }

  cachedDriveToken = {
    email: creds.client_email,
    accessToken: json.access_token,
    expiresAtMs: Date.now() + (Number(json.expires_in) || 3600) * 1000,
  };
  return json.access_token;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
}

async function driveJson<T>(
  driveToken: DriveCredential,
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!driveToken.startsWith(DRIVE_API_KEY_PREFIX)) {
    headers.set("Authorization", `Bearer ${driveToken}`);
  }
  const res = await fetchImpl(driveRequestUrl(url, driveToken), { ...init, headers, cache: "no-store" });
  const text = await res.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const msg = parsed?.error?.message || parsed?.error_description || text || `HTTP ${res.status}`;
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `${DRIVE_LOCKED_FOLDER_MESSAGE} (HTTP ${res.status})`,
      );
    }
    throw new Error(`Google Drive API error (${res.status}): ${msg}`);
  }
  return parsed as T;
}

export async function listDriveFolderChildren(
  driveToken: string,
  folderId: string,
  onlyFolders = false,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFileMeta[]> {
  const qParts = [`'${folderId.replace(/'/g, "\\'")}' in parents`, "trashed = false"];
  if (onlyFolders) {
    qParts.push("mimeType = 'application/vnd.google-apps.folder'");
  }
  const q = encodeURIComponent(qParts.join(" and "));
  const fields = encodeURIComponent("nextPageToken,files(id,name,mimeType,size,modifiedTime,parents)");
  const sharedDriveParams = driveToken.startsWith(DRIVE_API_KEY_PREFIX)
    ? ""
    : "&supportsAllDrives=true&includeItemsFromAllDrives=true";
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 25; page += 1) {
    const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=200${sharedDriveParams}${tokenPart}`;
    const data = await driveJson<{ files?: DriveFileMeta[]; nextPageToken?: string }>(
      driveToken,
      url,
      {},
      fetchImpl,
    );
    files.push(...(data.files || []));
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return files;
}

export interface DriveFolderOption {
  id: string;
  name: string;
  modifiedTime: string | null;
}

export async function searchDriveFolders(
  driveToken: string,
  query: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveFolderOption[]> {
  const safeQuery = String(query || "")
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'");
  const qParts = [`mimeType = '${FOLDER_MIME}'`, "trashed = false"];
  if (safeQuery) qParts.push(`name contains '${safeQuery}'`);
  const q = encodeURIComponent(qParts.join(" and "));
  const fields = encodeURIComponent("files(id,name,modifiedTime)");
  const driveScopeParams = driveToken.startsWith(DRIVE_API_KEY_PREFIX)
    ? ""
    : "&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives";
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=30${driveScopeParams}&orderBy=modifiedTime desc`;
  const data = await driveJson<{ files?: DriveFileMeta[] }>(driveToken, url, {}, fetchImpl);
  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime || null,
  }));
}

export interface DriveVideoFile {
  id: string;
  name: string;
  relativePath: string;
}

export async function listDriveVideosRecursive(
  driveToken: string,
  folderId: string,
  fetchImpl: typeof fetch = fetch,
  maxDepth = 4,
): Promise<DriveVideoFile[]> {
  const rootChildren = await listDriveFolderChildren(driveToken, folderId, false, fetchImpl);
  return collectDriveVideos(driveToken, rootChildren, fetchImpl, maxDepth);
}

async function collectDriveVideos(
  driveToken: string,
  children: DriveFileMeta[],
  fetchImpl: typeof fetch,
  maxDepth: number,
  prefix = "",
  visited: Set<string> = new Set(),
): Promise<DriveVideoFile[]> {
  const found: DriveVideoFile[] = [];
  for (const child of children) {
    if (child.mimeType === FOLDER_MIME) {
      if (maxDepth <= 0 || visited.has(child.id)) continue;
      visited.add(child.id);
      const subChildren = await listDriveFolderChildren(driveToken, child.id, false, fetchImpl);
      const nested = await collectDriveVideos(
        driveToken,
        subChildren,
        fetchImpl,
        maxDepth - 1,
        prefix ? `${prefix}/${child.name}` : child.name,
        visited,
      );
      found.push(...nested);
    } else if (child.name.toLowerCase().endsWith(".mp4") || child.mimeType === "video/mp4") {
      found.push({ id: child.id, name: child.name, relativePath: prefix });
    }
  }
  return found;
}

async function createDriveFolder(
  driveToken: string,
  name: string,
  parentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const url =
    "https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name";
  const created = await driveJson<{ id: string }>(
    driveToken,
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
    },
    fetchImpl,
  );
  return created.id;
}

export async function ensureDriveHubFolders(
  driveToken: string,
  rootFolderId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DriveSubfolderIds> {
  const cleanRoot = rootFolderId.trim();
  if (!cleanRoot) {
    throw new Error("Root Folder ID Google Drive belum diisi.");
  }

  // Verifikasi folder root dapat diakses Service Account
  await driveJson<{ id: string; name: string }>(
    driveToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cleanRoot)}?fields=id,name,mimeType&supportsAllDrives=true`,
    {},
    fetchImpl,
  );

  const children = await listDriveFolderChildren(driveToken, cleanRoot, true, fetchImpl);
  const byName = new Map(children.map((c) => [c.name, c.id]));

  const ensureOne = async (folderName: string) => {
    const found = byName.get(folderName);
    if (found) return found;
    return createDriveFolder(driveToken, folderName, cleanRoot, fetchImpl);
  };

  const [inboxId, readyId, scheduledId, archiveId, needsFixId] = await Promise.all([
    ensureOne(DRIVE_SUBFOLDER_NAMES.inbox),
    ensureOne(DRIVE_SUBFOLDER_NAMES.ready),
    ensureOne(DRIVE_SUBFOLDER_NAMES.scheduled),
    ensureOne(DRIVE_SUBFOLDER_NAMES.archive),
    ensureOne(DRIVE_SUBFOLDER_NAMES.needsFix),
  ]);

  return { inboxId, readyId, scheduledId, archiveId, needsFixId };
}

export async function moveDriveFileBetweenFolders(
  driveToken: string,
  fileId: string,
  addParentId: string,
  removeParentId?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const params = new URLSearchParams({
    addParents: addParentId,
    supportsAllDrives: "true",
    fields: "id,parents",
  });
  if (removeParentId) {
    params.set("removeParents", removeParentId);
  }
  await driveJson(
    driveToken,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    { method: "PATCH" },
    fetchImpl,
  );
}

async function uploadTextFileToDriveFolder(
  driveToken: string,
  parentId: string,
  filename: string,
  content: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const boundary = `froyek_bnd_${Date.now()}`;
  const metadata = JSON.stringify({
    name: filename,
    parents: [parentId],
    mimeType: "text/plain",
  });
  const multipartBody = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    metadata,
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    content,
    `--${boundary}--`,
  ].join("\r\n");

  await fetchImpl(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${driveToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
      cache: "no-store",
    } as RequestInit,
  );
}

export async function fetchDriveMediaResponse(
  driveToken: DriveCredential,
  fileId: string,
  rangeHeader?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (!driveToken.startsWith(DRIVE_API_KEY_PREFIX)) headers.Authorization = `Bearer ${driveToken}`;
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  return fetchImpl(
    driveRequestUrl(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      driveToken,
    ),
    { headers, cache: "no-store" } as RequestInit,
  );
}

export async function resolveDriveCredential(params: {
  supabase: SupabaseClient;
  preferWrite?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ credential: DriveCredential; mode: "api_key" | "oauth" | "service_account" }> {
  const { supabase, preferWrite = false, fetchImpl = fetch } = params;
  const [clientId, clientSecret, refreshToken, serviceAccount] = await Promise.all([
    readVaultPlaintext(supabase, "gdrive_oauth_client_id"),
    readVaultPlaintext(supabase, "gdrive_oauth_client_secret"),
    readVaultPlaintext(supabase, "gdrive_oauth_refresh_token"),
    readVaultPlaintext(supabase, "gdrive_service_account_json"),
  ]);
  if (!preferWrite) {
    const apiKey = asDriveApiKeyCredential();
    if (apiKey) return { credential: apiKey, mode: "api_key" };
  }
  if (clientId && clientSecret && refreshToken) {
    const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }).toString(),
      cache: "no-store",
    } as RequestInit);
    const json = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      error_description?: string;
    };
    if (tokenRes.ok && json.access_token) {
      const savedAccess = await writeVaultPlaintext(supabase, "gdrive_oauth_access_token", json.access_token);
      if (!savedAccess.ok) throw new Error(savedAccess.error || "Gagal menyimpan access token Google Drive.");
      if (json.refresh_token) {
        const savedRefresh = await writeVaultPlaintext(supabase, "gdrive_oauth_refresh_token", json.refresh_token);
        if (!savedRefresh.ok) throw new Error(savedRefresh.error || "Gagal menyimpan refresh token Google Drive.");
      }
      readonlyOAuthTokens.add(json.access_token);
      return { credential: json.access_token, mode: "oauth" };
    }
    if (!serviceAccount) throw new Error(json.error_description || "Refresh token Google Drive tidak valid.");
  }
  if (serviceAccount) {
    return {
      credential: await fetchDriveAccessToken(parseServiceAccountCredentials(serviceAccount), fetchImpl),
      mode: "service_account",
    };
  }
  const apiKey = asDriveApiKeyCredential();
  if (apiKey && !preferWrite) return { credential: apiKey, mode: "api_key" };
  throw new Error(
    "Akses Google Drive belum dikonfigurasi. Isi GOOGLE_DRIVE_API_KEY/GOOGLE_API_KEY untuk shared folder, atau OAuth Drive/Service Account untuk folder privat.",
  );
}

export async function withDriveCredentialFallback<T>(params: {
  supabase: SupabaseClient;
  run: (credential: DriveCredential) => Promise<T>;
  fetchImpl?: typeof fetch;
}): Promise<T> {
  const validate = (result: T) => {
    if (result instanceof Response && (result.status === 403 || result.status === 404)) {
      throw new Error(
        `${DRIVE_LOCKED_FOLDER_MESSAGE} (HTTP ${result.status})`,
      );
    }
    return result;
  };
  const primary = await resolveDriveCredential({ supabase: params.supabase, fetchImpl: params.fetchImpl });
  try {
    return validate(await params.run(primary.credential));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (primary.mode !== "api_key" || !/terkunci|belum dibagikan/i.test(message)) throw error;
    try {
      const fallback = await resolveDriveCredential({
        supabase: params.supabase,
        preferWrite: true,
        fetchImpl: params.fetchImpl,
      });
      return validate(await params.run(fallback.credential));
    } catch (fallbackError) {
      if (fallbackError instanceof Error && /belum dikonfigurasi|belum tersedia/i.test(fallbackError.message)) {
        throw error;
      }
      throw fallbackError;
    }
  }
}

export interface DriveSyncSummary {
  ok: boolean;
  mode: "hub" | "direct";
  scannedSidecars: number;
  imported: number;
  quarantined: number;
  orphanMp4Count: number;
  videosFound: number;
  skippedExisting: number;
  warnings: string[];
  subfolders: DriveSubfolderIds | null;
  syncedAt: string;
}

const DIRECT_ANGLE_PLAYBOOK: Array<{
  hook: string;
  body: string;
  cta: string;
  headline: string;
  title: string;
  metric: string;
  sub: string;
}> = [
  {
    hook: "RAB membengkak diam-diam? Cek dulu sebelum rugi.",
    body: "Susun RAB, HPP, dan harga satuan AHSP rapi di satu tempat, lalu bandingkan dengan harga lapangan.",
    cta: "Simpan video ini dan catat RAB proyek Anda di Froyek.",
    headline: "RAB ANTI BONCOS",
    title: "RAB & HPP Anti-Boncos",
    metric: "RAB & HPP Rapi",
    sub: "Cek sebelum belanja material",
  },
  {
    hook: "Denah rumah bisa dibayangkan 3D dulu sebelum dibangun.",
    body: "Ubah ide denah jadi tampilan 3D dan gambar kerja yang mudah dibaca tukang di lapangan.",
    cta: "Kirim ke pasangan atau klien sebelum mulai bangun. Coba di Froyek.",
    headline: "DENAH JADI 3D",
    title: "Denah & 3D Rumah AI",
    metric: "Studio 3D Arsitek",
    sub: "Denah, 3D, gambar kerja",
  },
  {
    hook: "Lupa catat belanja material? Catat realisasi cukup lewat WhatsApp.",
    body: "Foto nota, kirim ke Froyek, lalu realisasi biaya langsung rapi ke laporan proyek.",
    cta: "Simpan video ini untuk tutorial lengkapnya.",
    headline: "CATAT VIA WA",
    title: "Catat Realisasi via WA",
    metric: "Catat 1 Menit via WA",
    sub: "Nota langsung jadi realisasi",
  },
  {
    hook: "Talangan pribadi untuk proyek jangan sampai tercampur uang rumah.",
    body: "Catat talangan dan hutang mandor terpisah rapi agar saldo proyek selalu jelas.",
    cta: "Cek saldo talangan Anda di Froyek.",
    headline: "TALANGAN TERKONTROL",
    title: "Talangan & Hutang Mandor",
    metric: "Talangan & Hutang Mandor",
    sub: "Pisahkan uang proyek & pribadi",
  },
  {
    hook: "Progres tukang diklaim 80%, padahal lapangan belum tentu.",
    body: "Lakukan opname dengan kurva-S progres agar pembayaran termin sesuai pekerjaan nyata.",
    cta: "Hitung opname berikutnya lebih rapi di Froyek.",
    headline: "OPNAME & KURVA-S",
    title: "Opname & Kurva Progres",
    metric: "Opname Berbasis Progres",
    sub: "Termin sesuai progres nyata",
  },
  {
    hook: "Uang proyek terlihat ada, tapi kasnya ke mana?",
    body: "Audit kas dan piutang proyek biar setiap rupiah tercatat dan tagihan tidak lupa.",
    cta: "Rapikan kas proyek Anda mulai hari ini di Froyek.",
    headline: "AUDIT KAS & PIUTANG",
    title: "Audit Kas & Piutang",
    metric: "Kas & Piutang Jelas",
    sub: "Setiap rupiah tercatat",
  },
  {
    hook: "Tukang bingung tugas hari ini? Koordinasi lapangan bisa lebih rapi.",
    body: "Bagi tugas, catat progres, dan pantau pekerjaan tukang dari ponsel tanpa grup WA berantakan.",
    cta: "Coba dashboard pekerja di Froyek.",
    headline: "KOORDINASI TUKANG",
    title: "Koordinasi Tukang Lapangan",
    metric: "Dashboard Tukang",
    sub: "Tugas & progres real-time",
  },
];

const DIRECT_HASHTAGS = {
  tiktok: "#froyek #manajemenproyek #rab #kontraktor #bangunrumah #tukangbangunan #estimatorbangunan #tipsproyek",
  instagram:
    "#froyek #manajemenproyek #rab #estimatorbangunan #kontraktor #arsitek #proyekbangunan #tipsbangunrumah #bisnisproperti #bangunrumah",
  facebook: "#froyek #manajemenproyek #rab #proyekbangunan #kontraktor #tipsbangunrumah",
};

function extractDirectSequence(name: string, fallbackIndex: number): number {
  const noExt = name.replace(/\.mp4$/i, "");
  const videoMatch = noExt.match(/video[\s_-]*(\d{1,4})/i);
  const lastNumber = noExt.match(/(\d{1,4})(?!.*\d)/);
  const n = Number((videoMatch || lastNumber)?.[1] || 0);
  return n > 0 && n <= 9999 ? n : fallbackIndex;
}

function resolveDirectWave(relativePath: string, sequence: number): number {
  const waveMatch = relativePath.match(/gelombang\s*0*(\d{1,2})/i);
  if (waveMatch) {
    const w = Number(waveMatch[1]);
    if (w >= 1 && w <= 10) return w;
  }
  return Math.max(1, Math.min(10, Math.ceil(sequence / 15)));
}

function buildDirectVideoTitle(filename: string, playbookTitle: string, sequence: number): string {
  const base = filename
    .replace(/\.mp4$/i, "")
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const isGeneric = !base || /^(video|vid|clip|konten|froyek)?\s*[\d\s-]*$/i.test(base);
  if (isGeneric) return `${playbookTitle} #${String(sequence).padStart(3, "0")}`.slice(0, 140);
  return base.slice(0, 140);
}

function buildDirectCodeSlug(filename: string, driveFileId: string, used: Set<string>): string {
  const base =
    filename
      .replace(/\.mp4$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "konten_froyek";
  let slug = `${base}.mp4`;
  if (used.has(slug)) slug = `${base}_${driveFileId.slice(-6)}.mp4`;
  used.add(slug);
  return slug;
}

function buildDirectVideoItem(
  video: DriveVideoFile,
  codeSlug: string,
  sequence: number,
  fallbackSequence: number,
  nowIso: string,
) {
  const fnInfo = parseStrictFilename(video.name);
  const angleIdx = (Math.max(1, sequence) - 1) % DIRECT_ANGLE_PLAYBOOK.length;
  const playbook = DIRECT_ANGLE_PLAYBOOK[angleIdx];
  const title = buildDirectVideoTitle(video.name, playbook.title, sequence);
  const shortTitle = title.slice(0, 80);
  const hook = autoFixCaption(playbook.hook);
  const body = autoFixCaption(playbook.body);
  const cta = autoFixCaption(playbook.cta);
  const tiktokCaption = autoFixCaption(`${hook} ${body} ${cta} ${DIRECT_HASHTAGS.tiktok}`).slice(0, 2200);
  const instagramCaption = autoFixCaption(
    `${hook}\n\n${body}\n\n${cta}\n\n${DIRECT_HASHTAGS.instagram}`,
  ).slice(0, 2200);
  const facebookCaption = autoFixCaption(
    `${hook}\n\n${body}\n\n${cta}\n\n${DIRECT_HASHTAGS.facebook}`,
  ).slice(0, 2200);
  const youtubeCaption = `${shortTitle.slice(0, 85)} #Shorts`.slice(0, 100);
  const preferredSlot = DAILY_WIB_SLOTS[(Math.max(1, sequence) - 1) % DAILY_WIB_SLOTS.length];
  return {
    code_slug: codeSlug,
    drive_file_id: video.id,
    drive_sidecar_file_id: null,
    drive_cover_file_id: null,
    drive_folder_stage: DRIVE_DIRECT_FOLDER_STAGE,
    wave_number: resolveDirectWave(video.relativePath, sequence),
    sequence_number: fallbackSequence,
    clip_number: fnInfo.urutanKlip,
    angle_label: FROYEK_7_ANGLES[angleIdx],
    title,
    duration_sec: 0,
    cover_second: 0,
    cover_headline: playbook.headline.toUpperCase().slice(0, 48),
    ui_card_metric: playbook.metric,
    ui_card_sub: playbook.sub,
    preferred_slot_wib: preferredSlot,
    beats_json: [
      { sec: 0, text: hook.slice(0, 110) },
      { sec: 8, text: playbook.metric.slice(0, 110) },
      { sec: 16, text: cta.slice(0, 110) },
    ],
    platform_variants_json: {
      captions: {
        tiktok: tiktokCaption,
        youtube: youtubeCaption,
        instagram: instagramCaption,
        facebook: facebookCaption,
      },
      allowDuetStitch: true,
      igShareToFeed: true,
      ytNotForKids: true,
    },
    audit_safe_zone_ok: true,
    audit_no_overclaim_ok: true,
    validation_errors: [],
    status: "ready",
    updated_at: nowIso,
  };
}

function autoFixCaption(text: string): string {
  return text
    .replace(/\bauto\s*kaya\b/gi, "margin proyek lebih terukur")
    .replace(/\b100%\s*otomatis\s*tanpa\s*cek\b/gi, "dirapikan AI otomatis dengan persetujuan Anda")
    .replace(/\bjaminan\s*pasti\s*untung\b/gi, "membantu mencegah kebocoran biaya sejak awal")
    .replace(/\banti\s*rugi(\s*selamanya)?\b/gi, "lebih aman dari selisih RAB lapangan");
}

async function syncDriveDirectVideos(params: {
  supabase: SupabaseClient;
  videos: DriveVideoFile[];
}): Promise<DriveSyncSummary> {
  const { supabase, videos } = params;
  const nowIso = new Date().toISOString();

  const { data: existingRows } = await supabase
    .from("admin_content_items")
    .select("code_slug, drive_file_id");
  const existing = Array.isArray(existingRows)
    ? (existingRows as Array<{ code_slug: string; drive_file_id: string | null }>)
    : [];
  const existingDriveIds = new Set(
    existing.map((r) => r.drive_file_id).filter((v): v is string => Boolean(v)),
  );
  const usedSlugs = new Set(existing.map((r) => r.code_slug));

  const orderedVideos = [...videos].sort(
    (a, b) =>
      a.relativePath.localeCompare(b.relativePath, "id", { numeric: true }) ||
      a.name.localeCompare(b.name, "id", { numeric: true }),
  );
  const itemsToUpsert: ReturnType<typeof buildDirectVideoItem>[] = [];
  let skippedExisting = 0;
  orderedVideos.forEach((video, index) => {
    if (existingDriveIds.has(video.id)) {
      skippedExisting += 1;
      return;
    }
    const fallbackSequence = index + 1;
    const sequence = extractDirectSequence(video.name, fallbackSequence);
    const codeSlug = buildDirectCodeSlug(video.name, video.id, usedSlugs);
    itemsToUpsert.push(buildDirectVideoItem(video, codeSlug, sequence, fallbackSequence, nowIso));
  });

  for (let i = 0; i < itemsToUpsert.length; i += 50) {
    const chunk = itemsToUpsert.slice(i, i + 50);
    const { error } = await supabase
      .from("admin_content_items")
      .upsert(chunk, { onConflict: "code_slug" });
    if (error) {
      throw new Error(`Gagal menyimpan item konten dari Drive: ${error.message}`);
    }
  }

  const syncedAt = new Date().toISOString();
  const summary: DriveSyncSummary = {
    ok: true,
    mode: "direct",
    scannedSidecars: 0,
    imported: itemsToUpsert.length,
    quarantined: 0,
    orphanMp4Count: 0,
    videosFound: videos.length,
    skippedExisting,
    warnings: [],
    subfolders: null,
    syncedAt,
  };

  await supabase
    .from("admin_content_settings")
    .update({
      drive_subfolders_json: {},
      drive_last_synced_at: syncedAt,
      drive_last_sync_summary: summary,
      updated_at: syncedAt,
    })
    .eq("id", "default");

  return summary;
}

export async function syncDriveInbox(params: {
  supabase: SupabaseClient;
  driveToken: string;
  rootFolderId: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveSyncSummary> {
  const { supabase, driveToken, rootFolderId, fetchImpl = fetch } = params;

  const rootChildren = await listDriveFolderChildren(driveToken, rootFolderId, false, fetchImpl);
  const hasHubInbox = rootChildren.some(
    (c) => c.mimeType === FOLDER_MIME && c.name === DRIVE_SUBFOLDER_NAMES.inbox,
  );
  if (!hasHubInbox) {
    const videos = await collectDriveVideos(driveToken, rootChildren, fetchImpl, 4);
    if (videos.length > 0) {
      return syncDriveDirectVideos({ supabase, videos });
    }
  }

  if (driveToken.startsWith(DRIVE_API_KEY_PREFIX)) {
    throw new Error(
      "Shared folder Google Drive belum memiliki video .mp4 yang dapat diimpor. API key hanya mendukung folder bersama/read-only; mode Hub yang membuat atau memindahkan subfolder memerlukan OAuth Drive atau Service Account.",
    );
  }

  if (readonlyOAuthTokens.has(driveToken)) {
    throw new Error(
      "OAuth Google Drive hanya memiliki akses read-only. Folder Hub yang memindahkan file tidak dijalankan; gunakan folder langsung berisi video .mp4 atau Service Account.",
    );
  }

  const subfolders = await ensureDriveHubFolders(driveToken, rootFolderId, fetchImpl);
  const inboxFiles = await listDriveFolderChildren(driveToken, subfolders.inboxId, false, fetchImpl);

  const byName = new Map(inboxFiles.map((f) => [f.name, f]));
  const sidecars = inboxFiles.filter((f) => f.name.endsWith(".froyek.json"));
  const mp4Files = inboxFiles.filter((f) => f.name.endsWith(".mp4"));

  const pairedMp4Names = new Set(
    sidecars.map((sc) => sc.name.replace(/\.froyek\.json$/i, ".mp4")),
  );
  const orphanMp4s = mp4Files.filter((m) => !pairedMp4Names.has(m.name));
  const warnings: string[] = orphanMp4s.map(
    (m) => `Menunggu file sidecar: "${m.name}" di 01_INBOX_RAW belum memiliki pasangan .froyek.json.`,
  );

  let imported = 0;
  let quarantined = 0;

  for (const sc of sidecars) {
    const baseName = sc.name.replace(/\.froyek\.json$/i, "");
    const expectedMp4Name = `${baseName}.mp4`;
    const expectedCoverName = `${baseName}_cover.jpg`;
    const mp4File = byName.get(expectedMp4Name) || null;
    const coverFile = byName.get(expectedCoverName) || null;

    const rawRes = await fetchDriveMediaResponse(driveToken, sc.id, null, fetchImpl);
    const rawJsonText = rawRes.ok ? await rawRes.text() : "";

    const errors: string[] = [];
    if (!rawRes.ok) {
      errors.push(`Gagal mengunduh sidecar ${sc.name} (HTTP ${rawRes.status}).`);
    }

    const validation = validateSidecarJsonText(rawJsonText);
    if (!validation.ok) {
      errors.push(...validation.errors);
    }

    if (!mp4File) {
      errors.push(`Video pasangan "${expectedMp4Name}" tidak ditemukan di 01_INBOX_RAW.`);
    } else if (validation.ok && validation.data.filename !== expectedMp4Name) {
      errors.push(
        `Field filename di JSON ("${validation.data.filename}") tidak cocok dengan nama file "${expectedMp4Name}".`,
      );
    }

    if (errors.length === 0 && validation.ok && mp4File) {
      await moveDriveFileBetweenFolders(
        driveToken,
        mp4File.id,
        subfolders.readyId,
        subfolders.inboxId,
        fetchImpl,
      );
      await moveDriveFileBetweenFolders(
        driveToken,
        sc.id,
        subfolders.readyId,
        subfolders.inboxId,
        fetchImpl,
      );
      if (coverFile) {
        await moveDriveFileBetweenFolders(
          driveToken,
          coverFile.id,
          subfolders.readyId,
          subfolders.inboxId,
          fetchImpl,
        );
      }

      const d = validation.data;
      const fnInfo = parseStrictFilename(d.filename);
      await supabase.from("admin_content_items").upsert(
        {
          code_slug: d.filename,
          drive_file_id: mp4File.id,
          drive_sidecar_file_id: sc.id,
          drive_cover_file_id: coverFile?.id || null,
          drive_folder_stage: DRIVE_SUBFOLDER_NAMES.ready,
          sidecar_schema_version: d.schema_version,
          wave_number: d.wave,
          sequence_number: fnInfo.urutanVideo,
          clip_number: fnInfo.urutanKlip,
          angle_label: d.angle,
          title: d.title,
          cover_headline: d.cover_headline,
          cover_second: Math.round(d.cover_second),
          duration_sec: Math.round(d.duration_sec),
          ui_card_metric: d.ui_card_metric || null,
          ui_card_sub: d.ui_card_sub || null,
          preferred_slot_wib: d.preferred_slot_wib,
          beats_json: d.beats,
          audit_safe_zone_ok: true,
          audit_no_overclaim_ok: true,
          platform_variants_json: {
            captions: d.captions,
            allowDuetStitch: true,
            igShareToFeed: true,
            ytNotForKids: true,
          },
          validation_errors: [],
          status: "ready",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "code_slug" },
      );

      imported += 1;
      warnings.push(...validation.warnings);
    } else {
      await moveDriveFileBetweenFolders(
        driveToken,
        sc.id,
        subfolders.needsFixId,
        subfolders.inboxId,
        fetchImpl,
      );
      if (mp4File) {
        await moveDriveFileBetweenFolders(
          driveToken,
          mp4File.id,
          subfolders.needsFixId,
          subfolders.inboxId,
          fetchImpl,
        );
      }
      await uploadTextFileToDriveFolder(
        driveToken,
        subfolders.needsFixId,
        `${baseName}.error.txt`,
        `[FROYEK GUARDRAIL VALIDATOR]\nWaktu: ${new Date().toISOString()}\nFile: ${sc.name}\n\nCatatan Perbaikan:\n- ${errors.join("\n- ")}\n`,
        fetchImpl,
      );

      const fnInfo = parseStrictFilename(expectedMp4Name);
      await supabase.from("admin_content_items").upsert(
        {
          code_slug: expectedMp4Name,
          drive_file_id: mp4File?.id || null,
          drive_sidecar_file_id: sc.id,
          drive_folder_stage: DRIVE_SUBFOLDER_NAMES.needsFix,
          wave_number: fnInfo.wave,
          sequence_number: fnInfo.urutanVideo,
          clip_number: fnInfo.urutanKlip,
          angle_label: "1. RAB & HPP Anti-Boncos",
          title: fnInfo.judul,
          audit_safe_zone_ok: true,
          audit_no_overclaim_ok: !errors.some((e) => e.includes("Overclaim")),
          validation_errors: errors,
          status: "draft",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "code_slug" },
      );

      quarantined += 1;
      warnings.push(`Karantina "${sc.name}" -> 05_NEEDS_FIX: ${errors[0] || "Gagal validasi."}`);
    }
  }

  const syncedAt = new Date().toISOString();
  const summary: DriveSyncSummary = {
    ok: true,
    mode: "hub",
    scannedSidecars: sidecars.length,
    imported,
    quarantined,
    orphanMp4Count: orphanMp4s.length,
    videosFound: 0,
    skippedExisting: 0,
    warnings,
    subfolders,
    syncedAt,
  };

  await supabase
    .from("admin_content_settings")
    .update({
      drive_subfolders_json: subfolders,
      drive_last_synced_at: syncedAt,
      drive_last_sync_summary: summary,
      updated_at: syncedAt,
    })
    .eq("id", "default");

  return summary;
}
