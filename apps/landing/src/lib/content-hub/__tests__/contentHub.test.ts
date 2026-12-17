import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  autoFixOverclaims,
  computePublishIdempotencyKey,
  parseStrictFilename,
  validateSidecarJsonText,
} from "../schema";
import {
  createSignedToken,
  decryptVaultSecret,
  encryptVaultSecret,
  maskSecretHint,
  verifySignedToken,
} from "../vaultCrypto";
import {
  createServiceAccountJwtAssertion,
  parseServiceAccountCredentials,
  syncDriveInbox,
} from "../googleDriveClient";
import {
  autoFillWibSchedule,
  buildOAuthAuthorizeUrl,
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
