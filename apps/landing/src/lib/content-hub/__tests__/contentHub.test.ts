import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import {
  autoFixOverclaims,
  computePublishIdempotencyKey,
  DAILY_WIB_SLOTS,
  DRIVE_DIRECT_FOLDER_STAGE,
  FROYEK_7_ANGLES,
  getJakartaNowParts,
  getJakartaTodayStr,
  normalizeDriveFolderId,
  parseStrictFilename,
  validateSidecarJsonText,
} from "../schema";
import {
  checkAdminPreviewFileAccess,
  isDriveFileRegisteredInItems,
} from "../previewAccess";
import {
  claimStudioJobs,
  completeStudioJob,
  incrementRetryCount,
  resolveContentItemStatus,
} from "../workerQueue";
import {
  createSignedToken,
  decryptVaultSecret,
  encryptVaultSecret,
  maskSecretHint,
  verifySignedToken,
} from "../vaultCrypto";
import {
  createServiceAccountJwtAssertion,
  DRIVE_LOCKED_FOLDER_MESSAGE,
  fetchDriveMediaResponse,
  listDriveVideosRecursive,
  parseServiceAccountCredentials,
  resolveDriveCredential,
  searchDriveFolders,
  syncDriveInbox,
} from "../googleDriveClient";
import {
  autoFillWibSchedule,
  autoPlanWibSchedule,
  buildOAuthAuthorizeUrl,
  executePublishJob,
  resolveDriveBinaryBuffer,
  runDueQueueTick,
} from "../socialPlatforms";

const VALID_SIDECAR = {
  schema_version: "froyek.content.v1",
  filename: "selisih_besi_009_0.mp4",
  wave: 2,
  angle: "1. RAB & HPP Anti-Boncos",
  title: "Cek Volume Besi Beton Sebelum Cor Dimulai",
  duration_sec: 34,
  cover_second: 6,
  cover_headline: "CEK VOLUME BESI SEBELUM COR",
  ui_card_metric: "Besi D13 Cocok RAP",
  ui_card_sub: "Selisih Pagu Rp 0",
  preferred_slot_wib: "11:30",
  beats: [
    { sec: 0, text: "Besi Datang Langsung Cor?" },
    { sec: 8, text: "Cocokkan Surat Jalan ke RAP" },
  ],
  captions: {
    tiktok: "Biasakan cek surat jalan besi beton dengan pos RAP proyek. #froyek",
    youtube: "Cara Cek Volume Besi Beton dengan Pos RAP Sebelum Cor #Shorts",
    instagram: "Selisih batang besi bisa menggerus margin proyek. #froyek",
    facebook: "Langkah praktis mencocokkan pengiriman material besi beton di Froyek.",
  },
};

test("validateSidecarJsonText memvalidasi skema froyek.content.v1, fence JSON, dan anti-overclaim", () => {
  const valid = validateSidecarJsonText(`\`\`\`json\n${JSON.stringify(VALID_SIDECAR)}\n\`\`\``);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.filename, "selisih_besi_009_0.mp4");
    assert.equal(valid.warnings.length, 0);
  }

  const badName = validateSidecarJsonText(
    JSON.stringify({ ...VALID_SIDECAR, filename: "video-asal.mp4" }),
  );
  assert.equal(badName.ok, false);

  const ytTooLong = validateSidecarJsonText(
    JSON.stringify({
      ...VALID_SIDECAR,
      captions: { ...VALID_SIDECAR.captions, youtube: "A".repeat(101) },
    }),
  );
  assert.equal(ytTooLong.ok, false);

  const overclaim = validateSidecarJsonText(
    JSON.stringify({
      ...VALID_SIDECAR,
      captions: {
        ...VALID_SIDECAR.captions,
        tiktok: "Pakai cara ini biar kontraktor auto kaya dan 100% otomatis tanpa cek!",
      },
    }),
  );
  assert.equal(overclaim.ok, false);

  const fixed = autoFixOverclaims("Kontraktor auto kaya dan anti rugi selamanya");
  assert.equal(fixed.includes("auto kaya"), false);
  assert.equal(fixed.includes("anti rugi"), false);
});

test("parseStrictFilename membedakan format baku dan non-baku secara deterministik", () => {
  const strict = parseStrictFilename("opname_atap_baja_055_1.mp4");
  assert.equal(strict.validPattern, true);
  assert.equal(strict.wave, 2);
  assert.equal(strict.urutanVideo, 55);
  assert.equal(strict.urutanKlip, 1);

  const loose = parseStrictFilename("Catatan Proyek Baru");
  assert.equal(loose.validPattern, false);
  assert.equal(loose.filename, "catatan_proyek_baru_001_0.mp4");
});

test("vaultCrypto AES-256-GCM enkripsi/dekripsi, deteksi tamper, & signed token", () => {
  const master = "test-master-key-froyek-2026-secret";
  const secret = "sk_live_secret_token_987654321";
  const ct = encryptVaultSecret(secret, master);
  assert.ok(ct.startsWith("v1:"));
  assert.equal(decryptVaultSecret(ct, master), secret);

  const tampered = `${ct.slice(0, -2)}AA`;
  assert.throws(() => decryptVaultSecret(tampered, master));

  assert.equal(maskSecretHint("tiktok_client_secret", secret), "••••4321");
  assert.equal(
    maskSecretHint("gdrive_service_account_json", JSON.stringify({ client_email: "bot@froyek.iam.gserviceaccount.com" })),
    "bot@froyek.iam.gserviceaccount.com",
  );

  const tok = createSignedToken({ fileId: "drv-123", kind: "ig_stream" }, 120, master);
  const verified = verifySignedToken<{ fileId: string }>(tok, master);
  assert.equal(verified?.fileId, "drv-123");
  assert.equal(verifySignedToken(`${tok}x`, master), null);
});

test("computePublishIdempotencyKey deterministik & membedakan platform/slot/tanggal", () => {
  const k1 = computePublishIdempotencyKey("2026-12-14", "11:30", "selisih_besi_009_0.mp4", "tiktok");
  const k2 = computePublishIdempotencyKey("2026-12-14", "11:30", "selisih_besi_009_0.mp4", "tiktok");
  const k3 = computePublishIdempotencyKey("2026-12-14", "11:30", "selisih_besi_009_0.mp4", "youtube");
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.equal(k1.length, 32);
});

test("schema hashing memakai SHA-256 Node deterministik", () => {
  assert.equal(
    computePublishIdempotencyKey("2026-12-14", "11:30", "selisih_besi_009_0.mp4", "tiktok"),
    crypto
      .createHash("sha256")
      .update("2026-12-14|11:30|selisih_besi_009_0.mp4|tiktok")
      .digest("hex")
      .slice(0, 32),
  );
});

test("googleDriveClient membuat JWT RS256 valid & syncDriveInbox memisahkan file valid vs karantina", async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const creds = parseServiceAccountCredentials(
    JSON.stringify({
      client_email: "drive-bot@froyek.iam.gserviceaccount.com",
      private_key: privateKey,
    }),
  );

  const jwt = createServiceAccountJwtAssertion(creds);
  const parts = jwt.split(".");
  assert.equal(parts.length, 3);
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  assert.equal(verifier.verify(publicKey, Buffer.from(parts[2], "base64url")), true);

  // Mock Google Drive HTTP calls & Supabase
  const movedCalls: Array<{ id: string; addParents: string }> = [];
  const uploadedErrors: string[] = [];
  const upsertedItems: Array<Record<string, unknown>> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || "GET";

    if (url.includes("/files/root-id?")) {
      return new Response(JSON.stringify({ id: "root-id", name: "Froyek_Content_Hub_2026" }), { status: 200 });
    }
    if (url.includes("application%2Fvnd.google-apps.folder")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "f-inbox", name: "01_INBOX_RAW", mimeType: "application/vnd.google-apps.folder" },
            { id: "f-ready", name: "02_READY_VALIDATED", mimeType: "application/vnd.google-apps.folder" },
            { id: "f-sched", name: "03_SCHEDULED_QUEUE", mimeType: "application/vnd.google-apps.folder" },
            { id: "f-arch", name: "04_PUBLISHED_ARCHIVE", mimeType: "application/vnd.google-apps.folder" },
            { id: "f-fix", name: "05_NEEDS_FIX", mimeType: "application/vnd.google-apps.folder" },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.includes("f-inbox") && url.includes("files?")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "mp4-ok", name: "selisih_besi_009_0.mp4", mimeType: "video/mp4" },
            { id: "json-ok", name: "selisih_besi_009_0.froyek.json", mimeType: "application/json" },
            { id: "json-bad", name: "bohong_010_0.froyek.json", mimeType: "application/json" },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.includes("/files/json-ok?alt=media")) {
      return new Response(JSON.stringify(VALID_SIDECAR), { status: 200 });
    }
    if (url.includes("/files/json-bad?alt=media")) {
      return new Response(
        JSON.stringify({
          ...VALID_SIDECAR,
          filename: "bohong_010_0.mp4",
          captions: { ...VALID_SIDECAR.captions, tiktok: "auto kaya instan" },
        }),
        { status: 200 },
      );
    }
    if (method === "PATCH" && url.includes("addParents=")) {
      const u = new URL(url);
      const id = u.pathname.split("/").pop() || "";
      movedCalls.push({ id, addParents: u.searchParams.get("addParents") || "" });
      return new Response(JSON.stringify({ id }), { status: 200 });
    }
    if (url.includes("/upload/drive/v3/files") && method === "POST") {
      uploadedErrors.push(String(init?.body || ""));
      return new Response(JSON.stringify({ id: "err-txt-1" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  const mockSupabase: any = {
    from(table: string) {
      return {
        upsert(payload: Record<string, unknown>) {
          if (table === "admin_content_items") upsertedItems.push(payload);
          return Promise.resolve({ data: payload, error: null });
        },
        update() {
          return {
            eq() {
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
      };
    },
  };

  const summary = await syncDriveInbox({
    supabase: mockSupabase,
    driveToken: "drv-access-token",
    rootFolderId: "root-id",
    fetchImpl: mockFetch,
  });

  assert.equal(summary.scannedSidecars, 2);
  assert.equal(summary.imported, 1);
  assert.equal(summary.quarantined, 1);
  assert.equal(movedCalls.some((m) => m.id === "mp4-ok" && m.addParents === "f-ready"), true);
  assert.equal(movedCalls.some((m) => m.id === "json-bad" && m.addParents === "f-fix"), true);
  assert.equal(uploadedErrors.length, 1);
  assert.equal(upsertedItems.length, 2);
});

test("socialPlatforms membuat OAuth URL, menjadwalkan 5 slot WIB, & menghormati Kill Switch", async () => {
  process.env.CONTENT_VAULT_SECRET = "test-master-key-oauth-2026";
  const mockSupabase: any = {
    rpc(fn: string, args: { p_secret_key?: string }) {
      if (fn === "admin_content_read_vault_ciphertext") {
        const val =
          args.p_secret_key === "youtube_client_id"
            ? "yt-cid-123"
            : args.p_secret_key === "tiktok_client_key"
            ? "tt-key-456"
            : "meta-id-789";
        return Promise.resolve({
          data: encryptVaultSecret(val, "test-master-key-oauth-2026"),
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
    from(table: string) {
      if (table === "admin_content_settings") {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({
                    data: { id: "default", queue_paused: true },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      }
      if (table === "admin_content_items") {
        return {
          select() {
            return {
              in() {
                return {
                  eq() {
                    return {
                      order() {
                        return {
                          order: async () => ({
                            data: [
                              {
                                id: "item-1",
                                code_slug: "selisih_besi_009_0.mp4",
                                preferred_slot_wib: "11:30",
                              },
                            ],
                            error: null,
                          }),
                        };
                      },
                    };
                  },
                };
              },
            };
          },
          update() {
            return {
              in() {
                return {
                  eq: async () => ({ data: null, error: null }),
                };
              },
            };
          },
        };
      }
      if (table === "admin_content_accounts") {
        return {
          select() {
            return {
              order: async () => ({
                data: [{ id: "acc-1", platform: "tiktok", auth_mode: "official_api", connection_status: "connected" }],
                error: null,
              }),
            };
          },
        };
      }
      if (table === "admin_content_publishes") {
        return {
          select() {
            return {
              in() {
                return {
                  neq: async () => ({ data: [], error: null }),
                };
              },
            };
          },
          upsert(rows: Array<Record<string, unknown>>) {
            return {
              select: async () => ({
                data: rows.map((r, i) => ({ id: `pub-${i}`, content_id: r.content_id })),
                error: null,
              }),
            };
          },
        };
      }
      return {};
    },
  };

  const yt = await buildOAuthAuthorizeUrl({
    supabase: mockSupabase,
    platform: "youtube",
    origin: "https://froyek.com",
  });
  assert.ok(yt.authorizeUrl.includes("accounts.google.com/o/oauth2/v2/auth"));
  assert.ok(yt.authorizeUrl.includes("yt-cid-123"));
  const youtubeScopes = new URL(yt.authorizeUrl).searchParams.get("scope") || "";
  assert.ok(youtubeScopes.includes("https://www.googleapis.com/auth/drive.readonly"));

  const tt = await buildOAuthAuthorizeUrl({
    supabase: mockSupabase,
    platform: "tiktok",
    origin: "https://froyek.com",
  });
  assert.ok(tt.authorizeUrl.includes("open") === false && tt.authorizeUrl.includes("tiktok.com/v2/auth/authorize/"));
  assert.ok(tt.authorizeUrl.includes("code_challenge_method=S256"));

  const sched = await autoFillWibSchedule({
    supabase: mockSupabase,
    dates: ["2026-12-15"],
    platforms: ["tiktok", "youtube"],
  });
  assert.equal(sched.inserted, 10); // 5 slot WIB x 2 platform

  const tickPaused = await runDueQueueTick({
    supabase: mockSupabase,
    origin: "https://froyek.com",
  });
  assert.equal(tickPaused.paused, true);
  assert.equal(tickPaused.processed, 0);
});

test("autoPlanWibSchedule menjadwalkan 150 item berbeda hanya ke slot WIB mendatang", async () => {
  const items = Array.from({ length: 152 }, (_, index) => ({
    id: `item-${index + 1}`,
    code_slug: `video_${String(index + 1).padStart(3, "0")}.mp4`,
    status: "ready",
    audit_no_overclaim_ok: true,
    wave_number: Math.floor(index / 15) + 1,
    sequence_number: index + 1,
    preferred_slot_wib: DAILY_WIB_SLOTS[index % DAILY_WIB_SLOTS.length],
  }));
  const inserted: Array<Record<string, any>> = [];
  const scheduledUpdates: string[] = [];
  const jobs: Array<Record<string, any>> = [
    { content_id: "item-1", platform: "tiktok", status: "queued" },
    { content_id: "item-2", platform: "tiktok", status: "published" },
  ];
  const makeQuery = (table: string, operation: "select" | "update", payload?: Record<string, any>) => {
    const filters: Array<[string, any]> = [];
    const query: any = {
      eq(column: string, value: any) {
        filters.push([column, value]);
        return query;
      },
      in(column: string, values: any[]) {
        query._in = [column, values];
        return query;
      },
      order() { return query; },
      select() { return query; },
      update(patch: Record<string, any>) { Object.assign(payload || {}, patch); return query; },
      upsert(rows: Array<Record<string, any>>) {
        inserted.push(...rows);
        return query;
      },
      then(resolve: (value: any) => unknown) {
        let data: any[] = [];
        if (table === "admin_content_items") data = items;
        if (table === "admin_content_accounts") data = [{ id: "acc-tiktok", platform: "tiktok", auth_mode: "official_api", connection_status: "connected" }];
        if (table === "admin_content_publishes") data = jobs;
        const filtered = data.filter((row) =>
          filters.every(([column, value]) => row[column] === value) &&
          (!query._in || query._in[1].includes(row[query._in[0]])),
        );
        if (operation === "update" && table === "admin_content_items") {
          for (const row of filtered) {
            Object.assign(row, payload);
            scheduledUpdates.push(row.id);
          }
        }
        if (table === "admin_content_publishes" && inserted.length > 0) {
          return Promise.resolve(resolve({ data: inserted.map((row, index) => ({ id: `pub-${index}`, content_id: row.content_id })), error: null }));
        }
        return Promise.resolve(resolve({ data: filtered, error: null }));
      },
    };
    return query;
  };
  const supabase: any = {
    from(table: string) {
      return {
        select() { return makeQuery(table, "select"); },
        update(patch: Record<string, any>) { return makeQuery(table, "update", patch); },
        upsert(rows: Array<Record<string, any>>) { return makeQuery(table, "select").upsert(rows); },
      };
    },
  };

  const result = await autoPlanWibSchedule({
    supabase,
    platforms: ["tiktok"],
    now: new Date("2026-12-24T05:00:00.000Z"),
  });

  assert.equal(result.inserted, 150);
  assert.equal(result.plannedItems, 150);
  assert.equal(new Set(inserted.map((row) => row.content_id)).size, 150);
  assert.equal(new Set(inserted.map((row) => `${row.content_id}|${row.platform}`)).size, 150);
  assert.ok(inserted.every((row) => row.scheduled_date > "2026-12-24" || row.slot_wib > "12:00"));
  assert.equal(inserted.some((row) => row.content_id === "item-1" || row.content_id === "item-2"), false);
  assert.ok(new Set(scheduledUpdates).size >= 150);
});

test("resolveDriveBinaryBuffer memakai resolver shared API key dan mengunduh file publish", async () => {
  const originalApiKey = process.env.GOOGLE_DRIVE_API_KEY;
  process.env.GOOGLE_DRIVE_API_KEY = "AIza-publish-shared-key";
  const urls: string[] = [];
  const supabase: any = { rpc: async () => ({ data: null, error: null }) };
  const fetchImpl: typeof fetch = async (input, init) => {
    urls.push(String(input));
    assert.equal(new Headers(init?.headers).get("Authorization"), null);
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-type": "video/mp4" },
    });
  };
  try {
    const video = await resolveDriveBinaryBuffer({
      supabase,
      driveFileId: "publish-file",
      fetchImpl,
    });
    assert.equal(video.buffer.byteLength, 3);
    assert.equal(video.contentType, "video/mp4");
    assert.ok(urls[0].includes("key=AIza-publish-shared-key"));
    assert.ok(urls[0].includes("publish-file"));
  } finally {
    if (originalApiKey === undefined) delete process.env.GOOGLE_DRIVE_API_KEY;
    else process.env.GOOGLE_DRIVE_API_KEY = originalApiKey;
  }
});

test("normalizeDriveFolderId menerima ID mentah maupun URL folder Google Drive", () => {
  assert.equal(normalizeDriveFolderId("1AbC_dEf-9"), "1AbC_dEf-9");
  assert.equal(
    normalizeDriveFolderId("https://drive.google.com/drive/folders/1AbC_dEf-9?usp=sharing"),
    "1AbC_dEf-9",
  );
  assert.equal(normalizeDriveFolderId("https://drive.google.com/open?id=xyz987"), "xyz987");
  assert.equal(normalizeDriveFolderId("  "), "");
});

test("searchDriveFolders & listDriveVideosRecursive menemukan folder dan video bersarang", async () => {
  const seenUrls: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);
    const q = new URL(url).searchParams.get("q") || "";
    if (q.includes("name contains 'froyek - 150'")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "folder-150", name: "froyek - 150 Video Final V6.4 (@vitoraffy)", modifiedTime: "2026-12-19T10:00:00Z" },
          ],
        }),
        { status: 200 },
      );
    }
    if (q.includes("'folder-150' in parents")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "vid-1", name: "video_001.mp4", mimeType: "video/mp4" },
            { id: "sub-a", name: "Batch A", mimeType: "application/vnd.google-apps.folder" },
          ],
        }),
        { status: 200 },
      );
    }
    if (q.includes("'sub-a' in parents")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "vid-2", name: "video_002.mp4", mimeType: "video/mp4" },
            { id: "txt-1", name: "catatan.txt", mimeType: "text/plain" },
          ],
        }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 200 });
  };

  const folders = await searchDriveFolders("drv-token", "froyek - 150", mockFetch);
  assert.equal(folders.length, 1);
  assert.equal(folders[0].id, "folder-150");
  assert.equal(folders[0].name, "froyek - 150 Video Final V6.4 (@vitoraffy)");

  const videos = await listDriveVideosRecursive("drv-token", "folder-150", mockFetch);
  assert.deepEqual(videos.map((v) => v.id), ["vid-1", "vid-2"]);
  assert.equal(videos[1].relativePath, "Batch A");
  assert.ok(seenUrls.some((u) => u.includes("corpora=allDrives")));
});

test("shared Drive API key menambahkan key ke listing dan URL media", async () => {
  const seen: string[] = [];
  process.env.GOOGLE_DRIVE_API_KEY = "AIza-test-shared-key";
  const fetchImpl: typeof fetch = async (input, init) => {
    seen.push(String(input));
    assert.equal(new Headers(init?.headers).get("Authorization"), null);
    return new Response(JSON.stringify({ files: [{ id: "shared-folder", name: "Shared", modifiedTime: null }] }), {
      status: 200,
    });
  };
  const supabase: any = {
    rpc: async () => ({ data: null, error: null }),
  };
  const resolved = await resolveDriveCredential({ supabase, fetchImpl });
  assert.equal(resolved.mode, "api_key");
  const folders = await searchDriveFolders(resolved.credential, "Shared", fetchImpl);
  assert.equal(folders[0].id, "shared-folder");
  await fetchDriveMediaResponse(resolved.credential, "video-1", "bytes=0-10", fetchImpl);
  assert.ok(seen[0].includes("key=AIza-test-shared-key"));
  assert.ok(seen[1].includes("alt=media"));
  assert.ok(seen[1].includes("key=AIza-test-shared-key"));
  assert.equal(seen[1].includes("supportsAllDrives=true"), true);
  assert.equal(DRIVE_LOCKED_FOLDER_MESSAGE, "Folder ini masih terkunci. Ubah akses folder di Google Drive ke 'Siapa saja yang memiliki link (Pelihat)' ATAU klik tombol 'Hubungkan Akun Google' di samping.");
  delete process.env.GOOGLE_DRIVE_API_KEY;
});

test("Drive OAuth callback menukar kode dan resolver me-refresh lalu menyimpan token terenkripsi", async () => {
  process.env.CONTENT_VAULT_SECRET = "test-drive-oauth-vault-secret";
  const writes: Array<{ key: string; ciphertext: string }> = [];
  const values: Record<string, string> = {
    gdrive_oauth_client_id: "client-id",
    gdrive_oauth_client_secret: "client-secret",
    gdrive_oauth_refresh_token: "refresh-old",
  };
  const supabase: any = {
    rpc: async (fn: string, args: any) => {
      if (fn === "admin_content_read_vault_ciphertext") {
        const value = values[args.p_secret_key];
        return { data: value ? encryptVaultSecret(value) : null, error: null };
      }
      if (fn === "admin_content_upsert_vault_entry") {
        writes.push({ key: args.p_secret_key, ciphertext: args.p_ciphertext });
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
  };
  const fetchImpl: typeof fetch = async (input, init) => {
    assert.equal(String(input), "https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(init?.body));
    assert.equal(body.get("grant_type"), "refresh_token");
    assert.equal(body.get("refresh_token"), "refresh-old");
    return new Response(JSON.stringify({ access_token: "access-refreshed", expires_in: 3600 }), { status: 200 });
  };
  const resolved = await resolveDriveCredential({ supabase, fetchImpl });
  assert.equal(resolved.credential, "access-refreshed");
  assert.equal(resolved.mode, "oauth");
  const accessWrite = writes.find((entry) => entry.key === "gdrive_oauth_access_token");
  assert.ok(accessWrite);
  assert.equal(decryptVaultSecret(accessWrite!.ciphertext), "access-refreshed");
  delete process.env.CONTENT_VAULT_SECRET;
});

test("syncDriveInbox mode direct mengimpor video folder Drive langsung sebagai siap upload", async () => {
  const upserted: Array<Record<string, any>> = [];
  const settingsUpdates: Array<Record<string, any>> = [];
  const requestedUrls: string[] = [];
  const mockSupabase: any = {
    from(table: string) {
      if (table === "admin_content_items") {
        return {
          select() {
            return Promise.resolve({
              data: [{ code_slug: "froyek_150_video_001.mp4", drive_file_id: "vid-old" }],
              error: null,
            });
          },
          upsert(payload: Record<string, any> | Record<string, any>[]) {
            upserted.push(...(Array.isArray(payload) ? payload : [payload]));
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      return {
        update(patch: Record<string, any>) {
          return {
            eq() {
              settingsUpdates.push(patch);
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
      };
    },
  };
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    const q = new URL(url).searchParams.get("q") || "";
    if (q.includes("'folder-150' in parents")) {
      return new Response(
        JSON.stringify({
          files: [
            { id: "vid-old", name: "froyek_150_video_001.mp4", mimeType: "video/mp4" },
            { id: "vid-1", name: "froyek_150_video_002.mp4", mimeType: "video/mp4" },
            { id: "sub-a", name: "Gelombang 02 (Hari 04-06 · Video 016-030)", mimeType: "application/vnd.google-apps.folder" },
          ],
        }),
        { status: 200 },
      );
    }
    if (q.includes("'sub-a' in parents")) {
      return new Response(
        JSON.stringify({
          files: [{ id: "vid-2", name: "froyek_150_video_003.MP4", mimeType: "video/mp4" }],
        }),
        { status: 200 },
      );
    }
    return new Response("{}", { status: 200 });
  };

  const summary = await syncDriveInbox({
    supabase: mockSupabase,
    driveToken: "drv-access-token",
    rootFolderId: "folder-150",
    fetchImpl: mockFetch,
  });

  assert.equal(summary.mode, "direct");
  assert.equal(summary.videosFound, 3);
  assert.equal(summary.imported, 2);
  assert.equal(summary.skippedExisting, 1);
  assert.equal(summary.quarantined, 0);
  assert.equal(summary.subfolders, null);
  assert.equal(upserted.length, 2);
  assert.equal(new Set(upserted.map((i) => i.code_slug)).size, 2);
  for (const item of upserted) {
    assert.equal(item.status, "ready");
    assert.equal(item.drive_folder_stage, DRIVE_DIRECT_FOLDER_STAGE);
    assert.equal(item.validation_errors.length, 0);
    assert.ok(DAILY_WIB_SLOTS.includes(item.preferred_slot_wib));
    const captions = item.platform_variants_json.captions;
    for (const platform of ["tiktok", "youtube", "instagram", "facebook"]) {
      assert.ok(captions[platform].length > 20, `${platform} caption harus terisi lengkap`);
    }
    assert.ok(captions.tiktok.includes("#froyek"));
    assert.ok(captions.instagram.includes("#froyek"));
    assert.ok(captions.youtube.length <= 100);
    assert.ok(item.cover_headline.length <= 48);
    assert.ok(item.beats_json.length >= 2);
  }
  const vid1 = upserted.find((i) => i.drive_file_id === "vid-1")!;
  const vid2 = upserted.find((i) => i.drive_file_id === "vid-2")!;
  assert.equal(vid1.title, "froyek 150 video 002");
  assert.equal(vid1.preferred_slot_wib, DAILY_WIB_SLOTS[1]);
  assert.equal(vid1.angle_label, FROYEK_7_ANGLES[1]);
  assert.equal(vid1.wave_number, 1);
  assert.equal(vid2.preferred_slot_wib, DAILY_WIB_SLOTS[2]);
  assert.equal(vid2.wave_number, 2);
  assert.equal(settingsUpdates.length, 1);
  assert.equal(settingsUpdates[0].drive_last_sync_summary.mode, "direct");
  assert.equal(
    requestedUrls.some((u) => u.includes("addParents") || u.includes("/upload/")),
    false,
  );
});

function createFakeContentDb(initial: {
  jobs: Array<Record<string, any>>;
  items?: Array<Record<string, any>>;
  queuePaused?: boolean;
  settingsExists?: boolean;
  settingsError?: { message: string } | null;
}) {
  const jobs = initial.jobs.map((job) => ({ ...job }));
  const items = (initial.items || []).map((item) => ({ ...item }));
  const settings = { queue_paused: Boolean(initial.queuePaused) };

  function makeBuilder(
    table: string,
    op: "select" | "update",
    payload?: Record<string, any>,
    selectCols?: string,
  ) {
    const filters: Array<{ type: "eq" | "lt" | "lte"; col: string; val: any }> = [];
    let limitN: number | null = null;

    const applyFilters = (rows: Array<Record<string, any>>) =>
      rows.filter((row) =>
        filters.every((f) => {
          if (f.type === "eq") return row[f.col] === f.val;
          if (f.type === "lt") {
            return row[f.col] != null && String(row[f.col]) < String(f.val);
          }
          if (f.type === "lte") {
            return row[f.col] != null && String(row[f.col]) <= String(f.val);
          }
          return true;
        }),
      );

    const resolve = async () => {
      if (table === "admin_content_settings") {
        return {
          data: initial.settingsExists === false ? null : { ...settings },
          error: initial.settingsError || null,
        };
      }

      const source =
        table === "admin_content_publishes"
          ? jobs
          : table === "admin_content_items"
            ? items
            : [];

      if (op === "select") {
        let rows = applyFilters(source).map((row) => ({ ...row }));
        if (table === "admin_content_publishes" && selectCols?.includes("admin_content_items")) {
          rows = rows.map((row) => ({
            ...row,
            admin_content_items: items.find((item) => item.id === row.content_id) || null,
          }));
        }
        if (selectCols === "status") {
          rows = rows.map((row) => ({ status: row.status }));
        }
        if (limitN != null) rows = rows.slice(0, limitN);
        return { data: rows, error: null };
      }

      const matching = applyFilters(source);
      const updatedRows: Array<Record<string, any>> = [];
      for (const row of matching) {
        Object.assign(row, payload);
        const copy = { ...row };
        if (table === "admin_content_publishes" && selectCols?.includes("admin_content_items")) {
          copy.admin_content_items =
            items.find((item) => item.id === row.content_id) || null;
        }
        updatedRows.push(copy);
      }
      return { data: updatedRows, error: null };
    };

    const builder: any = {
      eq(col: string, val: any) {
        filters.push({ type: "eq", col, val });
        return builder;
      },
      lt(col: string, val: any) {
        filters.push({ type: "lt", col, val });
        return builder;
      },
      lte(col: string, val: any) {
        filters.push({ type: "lte", col, val });
        return builder;
      },
      order() {
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      select(cols?: string) {
        selectCols = cols;
        return builder;
      },
      maybeSingle: async () => {
        const res = await resolve();
        const row = Array.isArray(res.data) ? res.data[0] ?? null : res.data;
        return { data: row, error: res.error || null };
      },
      single: async () => {
        const res = await resolve();
        const row = Array.isArray(res.data) ? res.data[0] ?? null : res.data;
        return { data: row, error: res.error || null };
      },
      then(onFulfilled: any, onRejected: any) {
        return resolve().then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  return {
    jobs,
    items,
    from(table: string) {
      return {
        select(cols?: string) {
          return makeBuilder(table, "select", undefined, cols);
        },
        update(patch: Record<string, any>) {
          return makeBuilder(table, "update", patch);
        },
      };
    },
  } as any;
}

test("runDueQueueTick fail-closed saat settings hilang/error dan claim CAS hanya menjalankan job sekali", async () => {
  const now = new Date("2026-12-22T01:00:00.000Z");
  const queuedJob = {
    id: "publish-once",
    content_id: "missing-item",
    account_id: "account-1",
    platform: "youtube",
    publish_mode: "official_api",
    status: "queued",
    scheduled_date: "2026-12-22",
    slot_wib: "07:30",
    retry_count: 0,
  };
  const missingSettings = createFakeContentDb({ jobs: [queuedJob], settingsExists: false });
  const missing = await runDueQueueTick({
    supabase: missingSettings,
    origin: "https://froyek.com",
    now,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.paused, true);
  assert.equal(missing.processed, 0);
  assert.equal(missingSettings.jobs[0].status, "queued");

  const erroredSettings = createFakeContentDb({
    jobs: [queuedJob],
    settingsError: { message: "settings unavailable" },
  });
  const settingsFailure = await runDueQueueTick({
    supabase: erroredSettings,
    origin: "https://froyek.com",
    now,
  });
  assert.equal(settingsFailure.ok, false);
  assert.equal(settingsFailure.paused, true);
  assert.equal(settingsFailure.processed, 0);
  assert.equal(erroredSettings.jobs[0].status, "queued");

  const activeQueue = createFakeContentDb({ jobs: [queuedJob], queuePaused: false });
  const [tickA, tickB] = await Promise.all([
    runDueQueueTick({ supabase: activeQueue, origin: "https://froyek.com", now }),
    runDueQueueTick({ supabase: activeQueue, origin: "https://froyek.com", now }),
  ]);
  assert.equal(tickA.processed + tickB.processed, 1);
  assert.equal(tickA.failed + tickB.failed, 1);
  assert.equal(activeQueue.jobs[0].status, "failed");
  assert.equal(activeQueue.jobs[0].retry_count, 1);
});

test("executePublishJob manual call claims a queued job before processing it", async () => {
  const fake = createFakeContentDb({
    jobs: [
      {
        id: "manual-publish",
        content_id: "missing-item",
        account_id: "account-1",
        platform: "youtube",
        publish_mode: "official_api",
        status: "queued",
        scheduled_date: "2026-12-22",
        slot_wib: "11:30",
        retry_count: 0,
      },
    ],
  });
  const results = await Promise.all([
    executePublishJob({ supabase: fake, publishId: "manual-publish", origin: "https://froyek.com" }),
    executePublishJob({ supabase: fake, publishId: "manual-publish", origin: "https://froyek.com" }),
  ]);
  assert.equal(results.filter((result) => result.status === "failed").length, 1);
  assert.equal(results.filter((result) => result.status === "skipped" || result.status === "uploading").length, 1);
  assert.equal(fake.jobs[0].status, "failed");
  assert.equal(fake.jobs[0].retry_count, 1);
});

test("migrasi antrean menetapkan pause default dan menjaga konfigurasi yang sudah ada", () => {
  const migrationPath = new URL(
    "../../../../../../my-supabase-project/supabase/migrations/20261224140000_admin_content_queue_claim_defaults.sql",
    import.meta.url,
  );
  const sql = readFileSync(migrationPath, "utf8");
  assert.match(sql, /ALTER COLUMN queue_paused SET DEFAULT true/i);
  assert.match(sql, /INSERT INTO public\.admin_content_settings \(id, queue_paused\)\s+VALUES \('default', true\)\s+ON CONFLICT \(id\) DO NOTHING/i);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM public\.admin_content_publishes\)/i);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM public\.admin_content_vault\)/i);
});

test("previewAccess memvalidasi scope fileId terdaftar vs liar (403) dan error DB", async () => {
  const makeSupabase = (rows: Array<Record<string, any>>, error: any = null) =>
    ({
      from(table: string) {
        assert.equal(table, "admin_content_items");
        return {
          select(columns: string) {
            assert.ok(columns.includes("drive_file_id"));
            return {
              eq(column: string, value: string) {
                assert.equal(column, "drive_file_id");
                return {
                  limit(n: number) {
                    assert.equal(n, 1);
                    return Promise.resolve({
                      data: error ? null : rows.filter((r) => r.drive_file_id === value),
                      error,
                    });
                  },
                };
              },
            };
          },
        };
      },
    }) as any;

  const registered = await checkAdminPreviewFileAccess(
    makeSupabase([{ id: "item-1", drive_file_id: "drv-123" }]),
    "drv-123",
  );
  assert.equal(registered.error, null);
  assert.equal(registered.data?.ok, true);

  const liar = await checkAdminPreviewFileAccess(
    makeSupabase([{ id: "item-1", drive_file_id: "drv-123" }]),
    "drv-liar",
  );
  assert.equal(liar.error, null);
  assert.equal(liar.data?.ok, false);
  if (liar.data && !liar.data.ok) {
    assert.equal(liar.data.status, 403);
  }

  const dbError = await checkAdminPreviewFileAccess(
    makeSupabase([], { message: "database error" }),
    "drv-123",
  );
  assert.equal(dbError.data, null);
  assert.ok(dbError.error);

  assert.equal(isDriveFileRegisteredInItems([{ drive_file_id: "drv-123" }], "drv-123"), true);
  assert.equal(isDriveFileRegisteredInItems([{ drive_file_id: "drv-123" }], "drv-liar"), false);
});

test("claimStudioJobs memulihkan job stale dan mengklaim atomik hanya sekali", async () => {
  const now = new Date("2026-12-22T01:00:00.000Z");
  const fake = createFakeContentDb({
    jobs: [
      {
        id: "job-1",
        content_id: "item-1",
        publish_mode: "studio_session",
        status: "queued",
        scheduled_date: "2026-12-22",
        slot_wib: "07:30",
        retry_count: 0,
        updated_at: "2026-12-22T00:00:00.000Z",
      },
    ],
    items: [{ id: "item-1", status: "scheduled" }],
  });

  const [claimA, claimB] = await Promise.all([
    claimStudioJobs(fake, { now }),
    claimStudioJobs(fake, { now }),
  ]);
  const totalClaimed = claimA.jobs.length + claimB.jobs.length;
  assert.equal(totalClaimed, 1);
  assert.equal(claimA.jobs.length === 1 ? claimA.jobs[0].id : claimB.jobs[0].id, "job-1");
  assert.equal(fake.jobs[0].status, "uploading");
  assert.equal(fake.jobs[0].updated_at, now.toISOString());

  const staleFake = createFakeContentDb({
    jobs: [
      {
        id: "job-stale",
        content_id: "item-1",
        publish_mode: "studio_session",
        status: "uploading",
        scheduled_date: "2026-12-22",
        slot_wib: "07:30",
        retry_count: 0,
        updated_at: "2026-12-21T23:00:00.000Z",
      },
    ],
    items: [{ id: "item-1", status: "scheduled" }],
  });
  const staleClaim = await claimStudioJobs(staleFake, { now });
  assert.equal(staleClaim.jobs.length, 1);
  assert.equal(staleClaim.jobs[0].id, "job-stale");
  assert.equal(staleFake.jobs[0].status, "uploading");
});

test("completeStudioJob menaikkan retry_count saat gagal dan sinkronisasi status induk", async () => {
  const now = new Date("2026-12-22T01:00:00.000Z");
  assert.equal(incrementRetryCount(2), 3);
  assert.equal(incrementRetryCount(null), 1);
  assert.equal(resolveContentItemStatus(["published", "published"]), "published");
  assert.equal(resolveContentItemStatus(["published", "failed"]), "partial_failed");
  assert.equal(resolveContentItemStatus(["published", "queued"]), null);

  const failedFake = createFakeContentDb({
    jobs: [
      {
        id: "job-1",
        content_id: "item-1",
        publish_mode: "studio_session",
        status: "uploading",
        scheduled_date: "2026-12-22",
        slot_wib: "07:30",
        retry_count: 2,
        updated_at: "2026-12-22T00:30:00.000Z",
      },
    ],
    items: [{ id: "item-1", status: "scheduled" }],
  });
  const failed = await completeStudioJob(failedFake, {
    publishId: "job-1",
    success: false,
    errorMessage: "Upload gagal",
    now,
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.retry_count, 3);
  assert.equal(failed.itemStatus, "partial_failed");
  assert.equal(failedFake.jobs[0].status, "failed");
  assert.equal(failedFake.jobs[0].retry_count, 3);
  assert.equal(failedFake.jobs[0].last_error, "Upload gagal");
  assert.equal(failedFake.items[0].status, "partial_failed");

  const publishedFake = createFakeContentDb({
    jobs: [
      {
        id: "job-1",
        content_id: "item-1",
        publish_mode: "studio_session",
        status: "uploading",
        scheduled_date: "2026-12-22",
        slot_wib: "07:30",
        retry_count: 0,
        updated_at: "2026-12-22T00:30:00.000Z",
      },
      {
        id: "job-2",
        content_id: "item-1",
        publish_mode: "studio_session",
        status: "published",
        scheduled_date: "2026-12-22",
        slot_wib: "11:30",
        retry_count: 0,
        updated_at: "2026-12-22T00:30:00.000Z",
      },
    ],
    items: [{ id: "item-1", status: "scheduled" }],
  });
  const published = await completeStudioJob(publishedFake, {
    publishId: "job-1",
    success: true,
    externalPostId: "ext-1",
    externalPostUrl: "https://example.com/post/1",
    now,
  });
  assert.equal(published.status, "published");
  assert.equal(published.itemStatus, "published");
  assert.equal(publishedFake.jobs[0].status, "published");
  assert.equal(publishedFake.jobs[0].external_post_id, "ext-1");
  assert.equal(publishedFake.jobs[0].published_at, now.toISOString());
  assert.equal(publishedFake.items[0].status, "published");
});

test("getJakartaTodayStr dan getJakartaNowParts memakai tanggal WIB", () => {
  const utcEvening = new Date("2026-12-21T18:00:00Z");
  assert.equal(getJakartaTodayStr(utcEvening), "2026-12-22");
  assert.equal(getJakartaNowParts(utcEvening).dateStr, "2026-12-22");
  assert.equal(getJakartaNowParts(utcEvening).timeStr, "01:00");
});

test("migrasi admin_content_publishes.updated_at aditif, idempoten, dan berstruktur benar", () => {
  const migrationPath = new URL(
    "../../../../../../my-supabase-project/supabase/migrations/20261222100000_admin_content_publishes_updated_at.sql",
    import.meta.url,
  );
  const sql = readFileSync(migrationPath, "utf8");

  assert.match(
    sql,
    /ALTER TABLE public\.admin_content_publishes\s+ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now\(\);/i,
  );
  assert.match(sql, /UPDATE public\.admin_content_publishes\s+SET updated_at = created_at/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.set_updated_at\(\)/i);
  assert.match(sql, /NEW\.updated_at := now\(\);/i);
  assert.match(
    sql,
    /DROP TRIGGER IF EXISTS trg_admin_content_publishes_set_updated_at ON public\.admin_content_publishes;/i,
  );
  assert.match(
    sql,
    /CREATE TRIGGER trg_admin_content_publishes_set_updated_at\s+BEFORE UPDATE ON public\.admin_content_publishes\s+FOR EACH ROW\s+EXECUTE FUNCTION public\.set_updated_at\(\);/i,
  );
  assert.match(
    sql,
    /CREATE INDEX IF NOT EXISTS idx_admin_content_publishes_status_updated_at\s+ON public\.admin_content_publishes \(status, updated_at\);/i,
  );

  const dropTriggerIdx = sql.search(/DROP TRIGGER IF EXISTS/i);
  const createTriggerIdx = sql.search(/CREATE TRIGGER/i);
  assert.ok(dropTriggerIdx >= 0 && createTriggerIdx > dropTriggerIdx);
  assert.doesNotMatch(sql, /ROW LEVEL SECURITY|CREATE POLICY|ALTER POLICY|DROP POLICY/i);
});
