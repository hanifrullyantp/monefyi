import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DRIVE_SUBFOLDER_NAMES,
  type DriveSubfolderIds,
  parseStrictFilename,
  validateSidecarJsonText,
} from "./schema";

export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
  token_uri?: string;
}

interface CachedToken {
  email: string;
  accessToken: string;
  expiresAtMs: number;
}

let cachedDriveToken: CachedToken | null = null;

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
  driveToken: string,
  url: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", `Bearer ${driveToken}`);
  const res = await fetchImpl(url, { ...init, headers, cache: "no-store" });
  const text = await res.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    const msg = parsed?.error?.message || parsed?.error_description || text || `HTTP ${res.status}`;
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
  const fields = encodeURIComponent("files(id,name,mimeType,size,modifiedTime,parents)");
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const data = await driveJson<{ files?: DriveFileMeta[] }>(driveToken, url, {}, fetchImpl);
  return data.files || [];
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
  driveToken: string,
  fileId: string,
  rangeHeader?: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${driveToken}`,
  };
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  return fetchImpl(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    { headers, cache: "no-store" } as RequestInit,
  );
}

export interface DriveSyncSummary {
  ok: boolean;
  scannedSidecars: number;
  imported: number;
  quarantined: number;
  orphanMp4Count: number;
  warnings: string[];
  subfolders: DriveSubfolderIds;
  syncedAt: string;
}

export async function syncDriveInbox(params: {
  supabase: SupabaseClient;
  driveToken: string;
  rootFolderId: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveSyncSummary> {
  const { supabase, driveToken, rootFolderId, fetchImpl = fetch } = params;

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
    scannedSidecars: sidecars.length,
    imported,
    quarantined,
    orphanMp4Count: orphanMp4s.length,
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

