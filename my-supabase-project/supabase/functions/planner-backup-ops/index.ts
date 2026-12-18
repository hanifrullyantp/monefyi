import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders, handleCorsPreflightRequest } from "../_shared/cors.ts";
import { monitorError } from "../_shared/monitoring.ts";
import {
  BACKUP_TABLE_CATALOG,
  INTERO_ORG_ID,
  isPartialRestoreAllowed,
  isTableLockedExcluded,
  resolveEffectiveBackupScope,
  type BackupTableSpec,
} from "../_shared/agent/backup/catalog.ts";
import {
  assertSnapshotUsableForRestore,
  buildSnapshotBundle,
  buildSnapshotPeriodKey,
  classifyRetentionTier,
  computeExpiryDate,
  DEFAULT_BACKUP_SETTINGS,
  verifySnapshotBundle,
  type BackupSettingsShape,
  type SnapshotBundle,
  type SnapshotMetadata,
  type SnapshotTrigger,
} from "../_shared/agent/backup/snapshotEngine.ts";
import { computeSnapshotDiff } from "../_shared/agent/backup/diffEngine.ts";
import { logAuditEventServer } from "../_shared/agent/backup/auditLogger.ts";
import {
  buildAuditTestReport,
  type AuditEventRow,
  type TestRecordRow,
} from "../_shared/agent/backup/reportBuilder.ts";
import { gzipDecompressToText, sha256Hex } from "../_shared/agent/backup/checksum.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET_ID = "planner-backups-private";
const PAGE_SIZE = 1000;
const ID_CHUNK_SIZE = 150;

async function fetchAllPaged(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as Array<Record<string, unknown>>;
    out.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return out;
}

async function fetchByParentIdsPaged(
  admin: SupabaseClient,
  tableName: string,
  fkCol: string,
  parentIds: string[],
): Promise<Array<Record<string, unknown>>> {
  if (parentIds.length === 0) return [];
  const out: Array<Record<string, unknown>> = [];
  for (let i = 0; i < parentIds.length; i += ID_CHUNK_SIZE) {
    const chunk = parentIds.slice(i, i + ID_CHUNK_SIZE);
    const rows = await fetchAllPaged((from, to) =>
      admin.from(tableName).select("*").in(fkCol, chunk).range(from, to),
    );
    out.push(...rows);
  }
  return out;
}

async function hasValidInteroWrittenApproval(rawApproval: unknown): Promise<boolean> {
  const configured = (Deno.env.get("INTERO_WRITTEN_APPROVAL_SECRET") ?? "").trim();
  const candidate = typeof rawApproval === "string" ? rawApproval.trim() : "";
  if (configured.length < 24 || candidate.length < 24) return false;
  const [aHex, bHex] = await Promise.all([sha256Hex(configured), sha256Hex(candidate)]);
  let diff = aHex.length ^ bHex.length;
  for (let i = 0; i < aHex.length; i++) {
    diff |= aHex.charCodeAt(i) ^ bHex.charCodeAt(i);
  }
  return diff === 0;
}

async function assertRowsBelongToOrg(
  admin: SupabaseClient,
  tableName: string,
  spec: BackupTableSpec,
  orgId: string,
  rows: Array<Record<string, unknown>>,
): Promise<{ ok: boolean; reason?: string; sanitizedRows: Array<Record<string, unknown>> }> {
  const sanitizedRows: Array<Record<string, unknown>> = [];
  const candidateIds: string[] = [];

  for (const r of rows) {
    const copy: Record<string, unknown> = { ...r };
    for (const col of spec.sensitiveColumns) {
      if (copy[col] === "[DIREDAKSI]") delete copy[col];
    }
    if ("org_id" in copy) {
      const rowOrg = String(copy.org_id ?? "").trim();
      if (rowOrg && rowOrg !== orgId) {
        return { ok: false, reason: "Penolakan keamanan: ditemukan baris milik organisasi lain.", sanitizedRows: [] };
      }
      if (rowOrg === INTERO_ORG_ID && orgId !== INTERO_ORG_ID) {
        return { ok: false, reason: "Penolakan keamanan: baris menunjuk ke Intero dari org lain.", sanitizedRows: [] };
      }
      copy.org_id = orgId;
    }
    if (typeof copy.id === "string" && UUID_RE.test(copy.id)) {
      candidateIds.push(copy.id);
    }
    sanitizedRows.push(copy);
  }

  // Pastikan id yang akan di-upsert tidak dimiliki org lain di tabel target
  if (candidateIds.length > 0 && spec.scopeKind === "org_id") {
    for (let i = 0; i < candidateIds.length; i += ID_CHUNK_SIZE) {
      const chunk = candidateIds.slice(i, i + ID_CHUNK_SIZE);
      const { data: existingRows, error } = await admin
        .from(tableName)
        .select("id, org_id")
        .in("id", chunk);
      if (error) return { ok: false, reason: error.message, sanitizedRows: [] };
      for (const ex of existingRows ?? []) {
        if (String((ex as { org_id?: string }).org_id ?? "") !== orgId) {
          return {
            ok: false,
            reason: "Penolakan keamanan: ID target sudah dimiliki organisasi lain.",
            sanitizedRows: [],
          };
        }
      }
    }
  } else if (candidateIds.length > 0 && spec.scopeKind !== "org_id") {
    const parentCol = spec.scopeKind; // project_id / estimation_id / journal_id / investor_id
    const parentTable =
      parentCol === "project_id"
        ? "planner_projects"
        : parentCol === "estimation_id"
          ? "planner_estimations"
          : parentCol === "journal_id"
            ? "planner_journal_entries"
            : "planner_investors";
    const orgParents = await fetchAllPaged((from, to) =>
      admin.from(parentTable).select("id").eq("org_id", orgId).range(from, to),
    );
    const allowedParentIds = new Set(orgParents.map((p) => String(p.id)));
    for (const r of sanitizedRows) {
      const pVal = String(r[parentCol] ?? "");
      if (!pVal || !allowedParentIds.has(pVal)) {
        return {
          ok: false,
          reason: "Penolakan keamanan: relasi induk baris tidak dimiliki organisasi ini.",
          sanitizedRows: [],
        };
      }
    }
  }

  return { ok: true, sanitizedRows };
}

interface ParentIdsCache {
  projectIds: string[];
  journalIds: string[];
  estimationIds: string[];
  investorIds: string[];
}

async function prefetchParentIdsCache(
  admin: SupabaseClient,
  orgId: string,
): Promise<ParentIdsCache> {
  const [projs, journals, ests, invs] = await Promise.all([
    fetchAllPaged((from, to) =>
      admin.from("planner_projects").select("id").eq("org_id", orgId).range(from, to),
    ),
    fetchAllPaged((from, to) =>
      admin.from("planner_journal_entries").select("id").eq("org_id", orgId).range(from, to),
    ),
    fetchAllPaged((from, to) =>
      admin.from("planner_estimations").select("id").eq("org_id", orgId).range(from, to),
    ),
    fetchAllPaged((from, to) =>
      admin.from("planner_investors").select("id").eq("org_id", orgId).range(from, to),
    ),
  ]);
  return {
    projectIds: projs.map((p) => String(p.id)),
    journalIds: journals.map((j) => String(j.id)),
    estimationIds: ests.map((e) => String(e.id)),
    investorIds: invs.map((v) => String(v.id)),
  };
}

async function loadTableRowsForOrg(
  admin: SupabaseClient,
  orgId: string,
  spec: BackupTableSpec,
  parentCache?: ParentIdsCache,
): Promise<Array<Record<string, unknown>>> {
  if (spec.lockedExcluded) return [];

  if (spec.scopeKind === "self_org") {
    const { data, error } = await admin.from(spec.tableName).select("*").eq("id", orgId);
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<Record<string, unknown>>;
  }

  if (spec.scopeKind === "org_id") {
    return fetchAllPaged((from, to) =>
      admin.from(spec.tableName).select("*").eq("org_id", orgId).range(from, to),
    );
  }

  if (spec.scopeKind === "project_id") {
    const ids = parentCache?.projectIds ?? (await fetchAllPaged((from, to) =>
      admin.from("planner_projects").select("id").eq("org_id", orgId).range(from, to),
    )).map((p) => String(p.id));
    return fetchByParentIdsPaged(admin, spec.tableName, "project_id", ids);
  }

  if (spec.scopeKind === "journal_id") {
    const ids = parentCache?.journalIds ?? (await fetchAllPaged((from, to) =>
      admin.from("planner_journal_entries").select("id").eq("org_id", orgId).range(from, to),
    )).map((j) => String(j.id));
    return fetchByParentIdsPaged(admin, spec.tableName, "journal_id", ids);
  }

  if (spec.scopeKind === "estimation_id") {
    const ids = parentCache?.estimationIds ?? (await fetchAllPaged((from, to) =>
      admin.from("planner_estimations").select("id").eq("org_id", orgId).range(from, to),
    )).map((e) => String(e.id));
    return fetchByParentIdsPaged(admin, spec.tableName, "estimation_id", ids);
  }

  if (spec.scopeKind === "investor_id") {
    const ids = parentCache?.investorIds ?? (await fetchAllPaged((from, to) =>
      admin.from("planner_investors").select("id").eq("org_id", orgId).range(from, to),
    )).map((v) => String(v.id));
    return fetchByParentIdsPaged(admin, spec.tableName, "investor_id", ids);
  }

  return [];
}

async function loadAllTablesForOrg(
  admin: SupabaseClient,
  orgId: string,
  excludedTables: string[],
): Promise<{
  tableData: Record<string, Array<Record<string, unknown>>>;
  sourceRowCounts: Record<string, number>;
}> {
  const scope = resolveEffectiveBackupScope(excludedTables);
  const tableData: Record<string, Array<Record<string, unknown>>> = {};
  const sourceRowCounts: Record<string, number> = {};

  // Prefetch ID induk sekali saja sebelum membaca seluruh tabel anak secara paralel terkendali
  const parentCache = await prefetchParentIdsCache(admin, orgId);
  const CONCURRENCY = 6;
  for (let i = 0; i < scope.length; i += CONCURRENCY) {
    const batch = scope.slice(i, i + CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async (spec) => ({
        tableName: spec.tableName,
        rows: await loadTableRowsForOrg(admin, orgId, spec, parentCache),
      })),
    );
    for (const item of settled) {
      tableData[item.tableName] = item.rows;
      sourceRowCounts[item.tableName] = item.rows.length;
    }
  }
  return { tableData, sourceRowCounts };
}

async function loadSnapshotBundleFromStorageOrFallback(
  admin: SupabaseClient,
  snap: SnapshotMetadata,
): Promise<{ rawBytes?: Uint8Array; bundle?: SnapshotBundle }> {
  if (snap.storage_path) {
    const { data, error } = await admin.storage.from(BUCKET_ID).download(snap.storage_path);
    if (!error && data) {
      const buf = new Uint8Array(await data.arrayBuffer());
      return { rawBytes: buf };
    }
  }
  const { data: fb } = await admin
    .from("backup_snapshot_payloads")
    .select("payload_jsonb, sha256")
    .eq("snapshot_id", snap.id)
    .eq("org_id", snap.org_id)
    .maybeSingle();

  if (fb?.payload_jsonb) {
    const tables = fb.payload_jsonb as Record<string, Array<Record<string, unknown>>>;
    return {
      bundle: {
        manifest: {
          version: "fase-i-v1",
          snapshotId: snap.id,
          orgId: snap.org_id,
          pemicu: snap.pemicu,
          periodeKunci: snap.periode_kunci,
          createdAt: snap.dibuat_at,
          tables: Object.keys(tables),
          rowCounts: snap.jumlah_baris_per_tabel ?? {},
          totalRows: snap.total_baris ?? 0,
          tableChecksums: {},
          payloadChecksum: snap.checksum,
          manifestChecksum: snap.manifest_checksum,
        },
        tables,
      },
    };
  }
  return {};
}

async function verifySnapshotHybrid(
  admin: SupabaseClient,
  snap: SnapshotMetadata,
  loaded: { rawBytes?: Uint8Array; bundle?: SnapshotBundle },
): Promise<{
  ok: boolean;
  status: "siap" | "rusak";
  reason?: string;
  bundle: SnapshotBundle | null;
}> {
  if (!loaded.rawBytes && !loaded.bundle) {
    return { ok: false, status: "rusak", reason: "Berkas snapshot hilang.", bundle: null };
  }

  // Jalur 1: Berkas terkompresi .json.gz di Storage -> verifikasi kanonik JS SHA-256 + manifest
  if (loaded.rawBytes) {
    return verifySnapshotBundle({
      rawBytesOrBundle: loaded.rawBytes,
      expectedChecksum: snap.checksum,
      expectedManifestChecksum: snap.manifest_checksum,
      expectedRowCounts: snap.jumlah_baris_per_tabel ?? {},
    });
  }

  // Jalur 2: Fallback bundle JSONB -> coba verifikasi kanonik JS terlebih dahulu bila berasal dari createAndVerifySnapshot;
  // bila snapshot berasal dari cron PostgreSQL (`terjadwal`), verifikasi via RPC Postgres.
  if (loaded.bundle) {
    const { data: rpcRes, error: rpcErr } =
      !snap.storage_path && snap.pemicu === "terjadwal"
        ? await admin.rpc("planner_verify_pg_snapshot_checksum", { p_snapshot_id: snap.id })
        : { data: null, error: null };
    if (rpcRes !== null || rpcErr) {
      const parsed = (rpcRes ?? {}) as { ok?: boolean; reason?: string };
      if (rpcErr || !parsed.ok) {
        return {
          ok: false,
          status: "rusak",
          reason: rpcErr?.message || parsed.reason || "Verifikasi checksum snapshot terjadwal gagal.",
          bundle: loaded.bundle,
        };
      }
      return { ok: true, status: "siap", bundle: loaded.bundle };
    }
    const tables = loaded.bundle.tables;
    const actualChecksum = await sha256Hex(
      await import("../_shared/agent/backup/checksum.ts").then((m) => m.canonicalJsonStringify(tables)),
    );
    if (actualChecksum !== snap.checksum) {
      return {
        ok: false,
        status: "rusak",
        reason: "Checksum isi snapshot tidak cocok.",
        bundle: loaded.bundle,
      };
    }
    const expectedCounts = snap.jumlah_baris_per_tabel ?? {};
    for (const [tbl, cnt] of Object.entries(expectedCounts)) {
      const rows = tables[tbl];
      if (!Array.isArray(rows) || rows.length !== cnt) {
        return {
          ok: false,
          status: "rusak",
          reason: `Jumlah baris ${tbl} tidak cocok.`,
          bundle: loaded.bundle,
        };
      }
    }
    return { ok: true, status: "siap", bundle: loaded.bundle };
  }

  return { ok: false, status: "rusak", reason: "Berkas snapshot hilang.", bundle: null };
}

async function createAndVerifySnapshot(params: {
  admin: SupabaseClient;
  orgId: string;
  userId: string;
  pemicu: SnapshotTrigger;
  excludedTables: string[];
  settings: BackupSettingsShape;
  explicitNonce?: string;
}): Promise<{ snapshot: SnapshotMetadata; deduplicated: boolean }> {
  const { admin, orgId, userId, pemicu, excludedTables, settings, explicitNonce } = params;
  const now = new Date();
  const tz = settings.schedule_timezone || "Asia/Pontianak";
  const periodeKunci = buildSnapshotPeriodKey(pemicu, now, tz, explicitNonce);

  if (pemicu === "terjadwal") {
    const { data: existing } = await admin
      .from("backup_snapshots")
      .select("*")
      .eq("org_id", orgId)
      .eq("pemicu", pemicu)
      .eq("periode_kunci", periodeKunci)
      .maybeSingle();
    if (existing) {
      return { snapshot: existing as SnapshotMetadata, deduplicated: true };
    }
  }

  const tier = classifyRetentionTier(now, tz);
  const expiry = computeExpiryDate(tier, settings, now);
  const snapshotId = crypto.randomUUID();

  const { tableData, sourceRowCounts } = await loadAllTablesForOrg(admin, orgId, excludedTables);
  const built = await buildSnapshotBundle({
    snapshotId,
    orgId,
    pemicu,
    periodeKunci,
    createdAt: now.toISOString(),
    tableData,
    sourceRowCounts,
  });

  const ext = built.compressed ? "json.gz" : "json";
  const storagePath = `${orgId}/${snapshotId}.${ext}`;
  const { error: upErr } = await admin.storage
    .from(BUCKET_ID)
    .upload(storagePath, built.compressedBytes, {
      contentType: built.compressed ? "application/gzip" : "application/json",
      upsert: false,
    });

  // Verifikasi ulang berkas hasil unggahan (unduh kembali + hitung ulang SHA-256 & jumlah baris)
  let verifiedOk = built.rowCountsMatchSource;
  let verifyReason: string | null = built.rowCountsMatchSource
    ? null
    : "Jumlah baris ekspor tidak cocok dengan sumber.";

  if (!upErr) {
    const { data: downloaded, error: dlErr } = await admin.storage.from(BUCKET_ID).download(storagePath);
    if (dlErr || !downloaded) {
      verifiedOk = false;
      verifyReason = dlErr?.message || "Gagal mengunduh ulang snapshot untuk verifikasi.";
    } else {
      const dlBytes = new Uint8Array(await downloaded.arrayBuffer());
      const vRes = await verifySnapshotBundle({
        rawBytesOrBundle: dlBytes,
        expectedChecksum: built.bundle.manifest.payloadChecksum,
        expectedManifestChecksum: built.bundle.manifest.manifestChecksum,
        expectedRowCounts: sourceRowCounts,
      });
      verifiedOk = vRes.ok;
      verifyReason = vRes.reason ?? null;
    }
  } else {
    // Fallback jika bucket belum siap: simpan di tabel server-only & verifikasi ulang
    const vRes = await verifySnapshotBundle({
      rawBytesOrBundle: built.compressedBytes,
      expectedChecksum: built.bundle.manifest.payloadChecksum,
      expectedManifestChecksum: built.bundle.manifest.manifestChecksum,
      expectedRowCounts: sourceRowCounts,
    });
    verifiedOk = vRes.ok;
    verifyReason = vRes.reason ?? null;
  }

  const status = verifiedOk ? "siap" : "rusak";

  const { data: inserted, error: insErr } = await admin
    .from("backup_snapshots")
    .insert({
      id: snapshotId,
      org_id: orgId,
      cakupan: built.bundle.manifest.tables,
      dibuat_at: now.toISOString(),
      pemicu,
      periode_kunci: periodeKunci,
      tier_retensi: tier,
      status,
      checksum: built.bundle.manifest.payloadChecksum,
      manifest_checksum: built.bundle.manifest.manifestChecksum,
      jumlah_baris_per_tabel: built.bundle.manifest.rowCounts,
      total_baris: built.bundle.manifest.totalRows,
      ukuran_bytes: built.compressedBytes.byteLength,
      storage_path: upErr ? null : storagePath,
      verified_at: verifiedOk ? new Date().toISOString() : null,
      verification_error: verifyReason,
      kedaluwarsa_at: expiry.toISOString(),
      created_by: userId,
    })
    .select("*")
    .single();

  if (insErr) {
    throw new Error(insErr.message);
  }

  await admin
    .from("backup_snapshot_payloads")
    .insert({
      snapshot_id: snapshotId,
      org_id: orgId,
      payload_jsonb: built.bundle.tables,
      sha256: built.bundle.manifest.payloadChecksum,
    })
    .select("snapshot_id")
    .maybeSingle();

  if (status === "rusak") {
    await admin.from("planner_notifications").insert({
      org_id: orgId,
      user_id: userId,
      type: "system",
      title: "Verifikasi snapshot gagal",
      message: `Snapshot ${snapshotId.slice(0, 8)} berstatus rusak (${verifyReason || "checksum tidak cocok"}) dan tidak dapat dipakai untuk pemulihan.`,
      is_read: false,
    });
  }

  await logAuditEventServer(admin, {
    orgId,
    aktor: "pengguna",
    aktorId: userId,
    aksi: "backup.snapshot_created",
    entitas: "backup_snapshots",
    entitasId: snapshotId,
    nilaiSesudah: {
      pemicu,
      tier_retensi: tier,
      status,
      total_baris: built.bundle.manifest.totalRows,
      checksum: built.bundle.manifest.payloadChecksum,
    },
    sumber: "ui",
    hasil: status === "siap" ? "berhasil" : "gagal",
    catatan: verifyReason || "Snapshot dibuat & checksum terverifikasi",
  });

  return { snapshot: inserted as SnapshotMetadata, deduplicated: false };
}

serve(async (req) => {
  const cors = handleCorsPreflightRequest(req);
  if (cors) return cors;
  const CORS = getCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...CORS, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") {
    return json({ error: "Metode harus POST." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Masuk terlebih dahulu." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData?.user) return json({ error: "Sesi tidak sah." }, 401);
    const userId = String(authData.user.id);

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action ?? "").trim();
    const orgId = String(body.org_id ?? "").trim();

    if (!UUID_RE.test(orgId)) {
      return json({ error: "Identitas organisasi tidak valid." }, 400);
    }

    // Cek otorisasi server: wajib Super Admin atau Owner aktif org ini
    const [{ data: isSuper }, { data: memberRow }] = await Promise.all([
      userClient.rpc("is_super_admin"),
      admin
        .from("planner_org_members")
        .select("role, status")
        .eq("org_id", orgId)
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle(),
    ]);
    const isOwner = memberRow?.role === "owner";
    if (!isSuper && !isOwner) {
      return json({ error: "Hanya pemilik organisasi atau super admin yang dapat mengakses menu ini." }, 403);
    }

    // Pastikan pengaturan default tersedia saat dibaca
    const { data: cfgRow } = await admin
      .from("backup_settings")
      .select("*")
      .eq("org_id", orgId)
      .maybeSingle();
    const settings: BackupSettingsShape = {
      org_id: orgId,
      ...DEFAULT_BACKUP_SETTINGS,
      ...(cfgRow ?? {}),
    };

    if (action === "status") {
      const [{ data: snaps }, { data: auditRows }, { data: testRows }, { data: reportRows }, { data: copyRows }] =
        await Promise.all([
          admin.from("backup_snapshots").select("*").eq("org_id", orgId).order("dibuat_at", { ascending: false }).limit(60),
          admin.from("audit_events").select("*").eq("org_id", orgId).order("waktu", { ascending: false }).limit(80),
          admin.from("uji_catatan").select("*").eq("org_id", orgId).order("waktu", { ascending: false }).limit(50),
          admin.from("audit_reports").select("*").eq("org_id", orgId).order("dibuat_at", { ascending: false }).limit(20),
          admin.from("backup_restore_copies").select("*").eq("source_org_id", orgId).order("created_at", { ascending: false }).limit(20),
        ]);

      const readySnaps = ((snaps ?? []) as SnapshotMetadata[]).filter((s) => s.status === "siap");
      const lastBackupAt = readySnaps[0]?.dibuat_at ?? null;
      const windowStart = readySnaps.length > 0 ? readySnaps[readySnaps.length - 1].dibuat_at : null;
      const windowEnd = lastBackupAt;

      const tableStats: Record<string, number> = {};
      for (const spec of BACKUP_TABLE_CATALOG) {
        if (spec.lockedExcluded) {
          tableStats[spec.tableName] = 0;
        } else {
          const rows = await loadTableRowsForOrg(admin, orgId, spec);
          tableStats[spec.tableName] = rows.length;
        }
      }

      return json({
        recoverySource: "snapshot_logis",
        pitrAvailable: false,
        pitrMessage: "Pemulihan titik waktu tidak tersedia di paket ini. Backup memakai snapshot terjadwal.",
        windowStart,
        windowEnd,
        lastBackupAt,
        settings,
        snapshots: snaps ?? [],
        auditEvents: auditRows ?? [],
        testRecords: testRows ?? [],
        reports: reportRows ?? [],
        restoreCopies: copyRows ?? [],
        tableStats,
      });
    }

    if (action === "update_settings") {
      const rawDaily = Number(body.retention_daily_days ?? settings.retention_daily_days);
      const rawWeekly = Number(body.retention_weekly_weeks ?? settings.retention_weekly_weeks);
      const rawMonthly = Number(body.retention_monthly_months ?? settings.retention_monthly_months);
      if (rawDaily < 7) {
        return json({ error: "Retensi harian minimal 7 hari agar tetap aman." }, 400);
      }

      const requestedExcluded = Array.isArray(body.excluded_tables)
        ? body.excluded_tables.map((v) => String(v)).filter((t) => !isTableLockedExcluded(t))
        : settings.excluded_tables;

      const nextPayload = {
        org_id: orgId,
        scheduled_enabled: Boolean(body.scheduled_enabled ?? settings.scheduled_enabled),
        schedule_frequency: body.schedule_frequency === "weekly" ? "weekly" : "daily",
        schedule_hour: Math.max(0, Math.min(23, Math.trunc(Number(body.schedule_hour ?? settings.schedule_hour)))),
        schedule_timezone: String(body.schedule_timezone || "Asia/Pontianak"),
        retention_daily_days: Math.max(7, Math.min(365, Math.trunc(rawDaily))),
        retention_weekly_weeks: Math.max(2, Math.min(104, Math.trunc(rawWeekly))),
        retention_monthly_months: Math.max(3, Math.min(60, Math.trunc(rawMonthly))),
        excluded_tables: requestedExcluded,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      };

      const { data: saved, error: saveErr } = await admin
        .from("backup_settings")
        .upsert(nextPayload, { onConflict: "org_id" })
        .select("*")
        .single();

      if (saveErr) return json({ error: saveErr.message }, 500);

      await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "backup_settings.updated",
        entitas: "backup_settings",
        entitasId: orgId,
        nilaiSebelum: settings as unknown as Record<string, unknown>,
        nilaiSesudah: saved as Record<string, unknown>,
        sumber: "ui",
        catatan: "Perubahan pengaturan backup & cakupan",
      });

      return json({ ok: true, settings: saved });
    }

    if (action === "create_snapshot") {
      const pemicu = (["terjadwal", "manual", "sebelum_perubahan_besar", "sebelum_pemulihan"].includes(
        String(body.pemicu ?? "manual"),
      )
        ? String(body.pemicu ?? "manual")
        : "manual") as SnapshotTrigger;
      const res = await createAndVerifySnapshot({
        admin,
        orgId,
        userId,
        pemicu,
        excludedTables: settings.excluded_tables,
        settings,
        explicitNonce: typeof body.periode_kunci === "string" ? body.periode_kunci : undefined,
      });
      return json({ ok: true, ...res });
    }

    if (action === "verify_snapshot") {
      const snapshotId = String(body.snapshot_id ?? "");
      const { data: snap } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("id", snapshotId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!snap) return json({ error: "Snapshot tidak ditemukan." }, 404);

      const loaded = await loadSnapshotBundleFromStorageOrFallback(admin, snap as SnapshotMetadata);
      const vRes = await verifySnapshotHybrid(admin, snap as SnapshotMetadata, loaded);
      if (!vRes.ok && !loaded.rawBytes && !loaded.bundle) {
        await admin
          .from("backup_snapshots")
          .update({ status: "rusak", verification_error: "Berkas snapshot hilang." })
          .eq("id", snapshotId);
        return json({ ok: false, status: "rusak", reason: "Berkas snapshot hilang." });
      }

      await admin
        .from("backup_snapshots")
        .update({
          status: vRes.status,
          verified_at: vRes.ok ? new Date().toISOString() : snap.verified_at,
          verification_error: vRes.reason ?? null,
        })
        .eq("id", snapshotId);

      if (!vRes.ok) {
        await admin.from("planner_notifications").insert({
          org_id: orgId,
          user_id: userId,
          type: "system",
          title: "Snapshot rusak terdeteksi",
          message: `Snapshot ${snapshotId.slice(0, 8)} tidak lolos verifikasi: ${vRes.reason}`,
          is_read: false,
        });
      }

      await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "backup.snapshot_verified",
        entitas: "backup_snapshots",
        entitasId: snapshotId,
        nilaiSesudah: { status: vRes.status, reason: vRes.reason ?? null },
        sumber: "ui",
        hasil: vRes.ok ? "berhasil" : "gagal",
      });

      return json({ ok: vRes.ok, status: vRes.status, reason: vRes.reason });
    }

    if (action === "open_snapshot") {
      const snapshotId = String(body.snapshot_id ?? "");
      const { data: snap } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("id", snapshotId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!snap) return json({ error: "Snapshot tidak ditemukan." }, 404);
      assertSnapshotUsableForRestore(snap as SnapshotMetadata);

      const loaded = await loadSnapshotBundleFromStorageOrFallback(admin, snap as SnapshotMetadata);
      if (!loaded.rawBytes && !loaded.bundle) {
        return json({ error: "Isi snapshot tidak tersedia." }, 404);
      }

      const vRes = await verifySnapshotHybrid(admin, snap as SnapshotMetadata, loaded);
      if (!vRes.ok || !vRes.bundle) {
        await admin
          .from("backup_snapshots")
          .update({ status: "rusak", verification_error: vRes.reason ?? "Checksum gagal saat dibuka" })
          .eq("id", snapshotId);
        return json({ error: vRes.reason || "Snapshot rusak dan tidak bisa dibuka." }, 422);
      }
      const bundle = vRes.bundle;

      const { tableData: liveTables } = await loadAllTablesForOrg(admin, orgId, settings.excluded_tables);
      const diff = computeSnapshotDiff({
        snapshotTables: bundle.tables,
        liveTables,
        snapshotTimestampLabel: new Date(snap.dibuat_at).toLocaleString("id-ID", { timeZone: "Asia/Pontianak" }),
      });

      return json({
        ok: true,
        snapshot: snap,
        tables: bundle.tables,
        diff,
      });
    }

    if (action === "restore_to_copy") {
      const snapshotId = String(body.snapshot_id ?? "");
      const { data: snap } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("id", snapshotId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!snap) return json({ error: "Snapshot tidak ditemukan." }, 404);
      assertSnapshotUsableForRestore(snap as SnapshotMetadata);

      const loaded = await loadSnapshotBundleFromStorageOrFallback(admin, snap as SnapshotMetadata);
      const vRes = await verifySnapshotHybrid(admin, snap as SnapshotMetadata, loaded);
      if (!vRes.ok || !vRes.bundle) {
        return json({ error: vRes.reason || "Snapshot rusak dan tidak bisa dipakai untuk pemulihan." }, 422);
      }

      const srcOrg = (vRes.bundle.tables.planner_organizations?.[0] ?? {}) as Record<string, unknown>;
      const copyOrgId = crypto.randomUUID();
      const copyName = `[Salinan ${new Date(snap.dibuat_at).toLocaleDateString("id-ID")}] ${String(srcOrg.name || "Organisasi")}`;

      const { error: orgErr } = await admin.from("planner_organizations").insert({
        id: copyOrgId,
        name: copyName,
        slug: `salinan-${copyOrgId.slice(0, 8)}`,
        owner_id: userId,
        plan_type: String(srcOrg.plan_type || "free"),
        timezone: String(srcOrg.timezone || "Asia/Jakarta"),
        industry: srcOrg.industry ?? null,
        onboarding_completed: true,
      });
      if (orgErr) return json({ error: orgErr.message }, 500);

      await admin.from("planner_org_members").insert({
        org_id: copyOrgId,
        user_id: userId,
        role: "owner",
        status: "active",
      });

      // Remap UUID primer agar salinan terisolasi penuh dari org asal tanpa menabrak PK
      const idMap = new Map<string, string>();
      idMap.set(orgId, copyOrgId);
      const mapId = (oldId: unknown): string | undefined => {
        if (typeof oldId !== "string" || !UUID_RE.test(oldId)) return undefined;
        if (!idMap.has(oldId)) idMap.set(oldId, crypto.randomUUID());
        return idMap.get(oldId);
      };

      const copyRowCounts: Record<string, number> = { planner_organizations: 1 };
      const copyErrors: string[] = [];
      const orderSpecs = resolveEffectiveBackupScope(settings.excluded_tables).filter(
        (s) => s.tableName !== "planner_organizations" && s.tableName !== "planner_org_members",
      );

      for (const spec of orderSpecs) {
        const rows = vRes.bundle.tables[spec.tableName] ?? [];
        if (rows.length === 0) {
          copyRowCounts[spec.tableName] = 0;
          continue;
        }
        const remapped = rows.map((row) => {
          const next: Record<string, unknown> = { ...row };
          if (typeof next.id === "string" && UUID_RE.test(next.id)) next.id = mapId(next.id);
          if ("org_id" in next) next.org_id = copyOrgId;
          for (const fkCol of [
            "project_id",
            "from_project_id",
            "to_project_id",
            "journal_id",
            "journal_entry_id",
            "estimation_id",
            "converted_project_id",
            "source_estimation_id",
            "rap_item_id",
            "account_id",
            "source_account_id",
            "party_id",
            "member_id",
            "category_id",
            "parent_id",
            "work_item_id",
            "plan_id",
            "parent_plan_id",
            "session_id",
            "parent_session_id",
            "investor_id",
            "reversible_action_id",
            "reference_id",
          ]) {
            if (typeof next[fkCol] === "string" && UUID_RE.test(String(next[fkCol]))) {
              next[fkCol] = mapId(next[fkCol]);
            }
          }
          for (const arrCol of ["depends_on", "dependencies", "rap_item_ids"]) {
            if (Array.isArray(next[arrCol])) {
              next[arrCol] = (next[arrCol] as unknown[]).map((item) =>
                typeof item === "string" && UUID_RE.test(item) ? mapId(item) : item,
              );
            }
          }
          if ("prepare_token" in next) next.prepare_token = null;
          if ("idempotency_key" in next && next.idempotency_key) {
            next.idempotency_key = `${String(next.idempotency_key)}:copy:${copyOrgId.slice(0, 6)}`;
          }
          return next;
        });

        const { error: copyInsErr } = await admin.from(spec.tableName).insert(remapped);
        if (!copyInsErr) {
          copyRowCounts[spec.tableName] = remapped.length;
        } else {
          copyRowCounts[spec.tableName] = 0;
          copyErrors.push(`${spec.displayLabel}: ${copyInsErr.message}`);
        }
      }

      const copyStatus = copyErrors.length > 0 ? "gagal" : "siap";
      const { data: copyRec } = await admin
        .from("backup_restore_copies")
        .insert({
          source_org_id: orgId,
          snapshot_id: snapshotId,
          copy_org_id: copyOrgId,
          copy_name: copyName,
          mode: "salinan_penuh",
          status: copyStatus,
          row_counts: copyRowCounts,
          checksum: snap.checksum,
          created_by: userId,
        })
        .select("*")
        .single();

      if (copyErrors.length > 0) {
        return json(
          {
            error: `Sebagian data salinan gagal ditulis: ${copyErrors.slice(0, 3).join("; ")}`,
            copy: copyRec,
            copyErrors,
          },
          500,
        );
      }

      await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "restore.copy_created",
        entitas: "backup_restore_copies",
        entitasId: String(copyRec?.id || copyOrgId),
        nilaiSesudah: { copy_org_id: copyOrgId, copy_name: copyName, snapshot_id: snapshotId, row_counts: copyRowCounts },
        sumber: "ui",
        catatan: "Pemulihan ke organisasi salinan terpisah selesai tanpa mengubah data asli",
      });

      return json({ ok: true, copy: copyRec, copyOrgId, copyName, rowCounts: copyRowCounts });
    }

    if (action === "preview_partial_restore" || action === "apply_partial_restore") {
      const snapshotId = String(body.snapshot_id ?? "");
      const tableName = String(body.table_name ?? "").trim();
      const entityId = typeof body.entity_id === "string" ? body.entity_id.trim() : "";

      if (isTableLockedExcluded(tableName) || !isPartialRestoreAllowed(tableName)) {
        return json({ error: "Bagian ini dikunci atau bersifat tetap sehingga tidak dapat dipulihkan sebagian." }, 403);
      }
      const spec = BACKUP_TABLE_CATALOG.find((s) => s.tableName === tableName && !s.lockedExcluded);
      if (!spec) {
        return json({ error: "Bagian tidak masuk cakupan pemulihan sebagian." }, 400);
      }

      const { data: snap } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("id", snapshotId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!snap) return json({ error: "Snapshot tidak ditemukan." }, 404);
      assertSnapshotUsableForRestore(snap as SnapshotMetadata);

      const loaded = await loadSnapshotBundleFromStorageOrFallback(admin, snap as SnapshotMetadata);
      const vRes = await verifySnapshotHybrid(admin, snap as SnapshotMetadata, loaded);
      if (!vRes.ok || !vRes.bundle) {
        return json({ error: vRes.reason || "Snapshot rusak." }, 422);
      }

      let snapRows = vRes.bundle.tables[tableName] ?? [];
      let liveRows = await loadTableRowsForOrg(admin, orgId, spec);
      if (entityId) {
        snapRows = snapRows.filter((r) => String(r.id ?? "") === entityId);
        liveRows = liveRows.filter((r) => String(r.id ?? "") === entityId);
      }

      const diff = computeSnapshotDiff({
        snapshotTables: { [tableName]: snapRows },
        liveTables: { [tableName]: liveRows },
        snapshotTimestampLabel: new Date(snap.dibuat_at).toLocaleString("id-ID", { timeZone: "Asia/Pontianak" }),
      });

      if (action === "preview_partial_restore") {
        return json({ ok: true, tableName, entityId: entityId || null, snapshotCount: snapRows.length, liveCount: liveRows.length, diff });
      }

      // Wajib konfirmasi dua langkah (ketik ulang kode bagian) & proteksi ketat Intero
      if (String(body.confirm_table_name ?? "").trim() !== tableName) {
        return json({ error: "Konfirmasi kode bagian tidak cocok." }, 400);
      }
      if (orgId === INTERO_ORG_ID) {
        if (!isOwner || !(await hasValidInteroWrittenApproval(body.owner_written_approval))) {
          return json(
            {
              error:
                "Pemulihan sebagian pada data nyata Intero memerlukan pemilik aktif serta persetujuan tertulis pemilik yang diaktifkan di server.",
            },
            403,
          );
        }
      }

      // Validasi seluruh baris milik org ini sebelum menulis apa pun
      const ownershipCheck = await assertRowsBelongToOrg(admin, tableName, spec, orgId, snapRows);
      if (!ownershipCheck.ok) {
        return json({ error: ownershipCheck.reason }, 403);
      }

      // 1. Snapshot pengaman otomatis sebelum menulis
      const preRestore = await createAndVerifySnapshot({
        admin,
        orgId,
        userId,
        pemicu: "sebelum_pemulihan",
        excludedTables: settings.excluded_tables,
        settings,
      });

      // 2. Upsert baris dari snapshot TERLEBIH DAHULU (tanpa DELETE/DROP produksi & tanpa reversible row yatim bila gagal)
      if (ownershipCheck.sanitizedRows.length > 0) {
        const { error: upErr } = await admin
          .from(tableName)
          .upsert(ownershipCheck.sanitizedRows, { onConflict: "id" });
        if (upErr) return json({ error: upErr.message }, 500);
      }

      // 3. Simpan referensi ke preRestore.snapshot.id (authoritative server payload, bukan array client/RLS insert)
      const { data: revRow, error: revInsErr } = await admin
        .from("planner_reversible_actions")
        .insert({
          org_id: orgId,
          actor_id: userId,
          action_type: "partial_restore",
          entity_type: tableName,
          entity_id: entityId || snapshotId,
          before_state: {
            pre_restore_snapshot_id: preRestore.snapshot.id,
            table_name: tableName,
            entity_id: entityId || null,
            row_count: liveRows.length,
          },
          after_state: { count: ownershipCheck.sanitizedRows.length },
          status: "active",
          expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        })
        .select("id")
        .single();
      if (revInsErr) return json({ error: revInsErr.message }, 500);

      await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "restore.partial_applied",
        entitas: tableName,
        entitasId: entityId || snapshotId,
        nilaiSebelum: { count: liveRows.length },
        nilaiSesudah: { count: ownershipCheck.sanitizedRows.length, pre_restore_snapshot_id: preRestore.snapshot.id },
        sumber: "ui",
        catatan: `Pemulihan sebagian ${spec.displayLabel} (dapat di-Undo)`,
      });

      return json({
        ok: true,
        preRestoreSnapshotId: preRestore.snapshot.id,
        reversibleActionId: revRow?.id ?? null,
        restoredCount: ownershipCheck.sanitizedRows.length,
      });
    }

    if (action === "undo_partial_restore") {
      const reversibleId = String(body.reversible_action_id ?? "");
      if (!UUID_RE.test(reversibleId)) {
        return json({ error: "Identitas aksi pemulihan tidak valid." }, 400);
      }
      if (orgId === INTERO_ORG_ID) {
        if (!isOwner || !(await hasValidInteroWrittenApproval(body.owner_written_approval))) {
          return json(
            {
              error:
                "Pembatalan pemulihan pada data nyata Intero memerlukan pemilik aktif dan persetujuan tertulis pemilik di server.",
            },
            403,
          );
        }
      }

      const { data: rev } = await admin
        .from("planner_reversible_actions")
        .select("*")
        .eq("id", reversibleId)
        .eq("org_id", orgId)
        .eq("action_type", "partial_restore")
        .eq("status", "active")
        .maybeSingle();
      if (!rev) return json({ error: "Aksi pemulihan yang bisa dibatalkan tidak ditemukan." }, 404);

      const tableName = String(rev.entity_type);
      if (isTableLockedExcluded(tableName) || !isPartialRestoreAllowed(tableName)) {
        return json({ error: "Penolakan keamanan: tabel tidak diizinkan untuk Undo pemulihan." }, 403);
      }
      const spec = BACKUP_TABLE_CATALOG.find((s) => s.tableName === tableName && !s.lockedExcluded);
      if (!spec) {
        return json({ error: "Penolakan keamanan: tabel tidak terdaftar." }, 403);
      }

      // Wajib muat beforeRows otoritatif dari snapshot pengaman pre-restore milik org yang sama (bukan payload bebas client!)
      const beforeMeta = (rev.before_state ?? {}) as Record<string, unknown>;
      const preSnapId = String(beforeMeta.pre_restore_snapshot_id ?? "");
      if (!UUID_RE.test(preSnapId)) {
        return json({ error: "Penolakan keamanan: referensi snapshot pengaman tidak valid." }, 403);
      }

      const { data: preSnap } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("id", preSnapId)
        .eq("org_id", orgId)
        .eq("pemicu", "sebelum_pemulihan")
        .maybeSingle();
      if (!preSnap) {
        return json({ error: "Snapshot pengaman sebelum pemulihan tidak ditemukan." }, 404);
      }

      const loadedPre = await loadSnapshotBundleFromStorageOrFallback(admin, preSnap as SnapshotMetadata);
      const vPre = await verifySnapshotHybrid(admin, preSnap as SnapshotMetadata, loadedPre);
      if (!vPre.ok || !vPre.bundle) {
        return json({ error: vPre.reason || "Snapshot pengaman rusak sehingga Undo dibatalkan." }, 422);
      }

      let beforeRows = vPre.bundle.tables[tableName] ?? [];
      const undoEntityId = typeof beforeMeta.entity_id === "string" ? beforeMeta.entity_id : "";
      if (undoEntityId) {
        beforeRows = beforeRows.filter((r) => String(r.id ?? "") === undoEntityId);
      }

      const ownershipCheck = await assertRowsBelongToOrg(admin, tableName, spec, orgId, beforeRows);
      if (!ownershipCheck.ok) {
        return json({ error: ownershipCheck.reason }, 403);
      }

      if (ownershipCheck.sanitizedRows.length > 0) {
        const { error: undoUpErr } = await admin
          .from(tableName)
          .upsert(ownershipCheck.sanitizedRows, { onConflict: "id" });
        if (undoUpErr) return json({ error: undoUpErr.message }, 500);
      }

      await admin
        .from("planner_reversible_actions")
        .update({ status: "undone", undone_at: new Date().toISOString(), undone_by: userId })
        .eq("id", reversibleId)
        .eq("org_id", orgId);

      await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "restore.partial_undone",
        entitas: tableName,
        entitasId: String(rev.entity_id),
        nilaiSesudah: { restored_before_count: ownershipCheck.sanitizedRows.length },
        sumber: "ui",
        hasil: "dibatalkan",
        catatan: `Pemulihan sebagian ${spec.displayLabel} dibatalkan (Undo)`,
      });

      return json({ ok: true, restoredBeforeCount: ownershipCheck.sanitizedRows.length });
    }

    if (action === "run_retention") {
      const nowIso = new Date().toISOString();
      const { data: expired } = await admin
        .from("backup_snapshots")
        .select("*")
        .eq("org_id", orgId)
        .eq("status", "siap")
        .lt("kedaluwarsa_at", nowIso);

      let count = 0;
      for (const row of (expired ?? []) as SnapshotMetadata[]) {
        await admin.from("backup_snapshots").update({ status: "kedaluwarsa" }).eq("id", row.id);
        if (row.storage_path) {
          await admin.storage.from(BUCKET_ID).remove([row.storage_path]);
        }
        await admin.from("backup_snapshot_payloads").delete().eq("snapshot_id", row.id);
        await logAuditEventServer(admin, {
          orgId,
          aktor: "sistem",
          aktorId: userId,
          aksi: "backup.retention_expired",
          entitas: "backup_snapshots",
          entitasId: row.id,
          nilaiSebelum: { status: row.status, tier_retensi: row.tier_retensi },
          nilaiSesudah: { status: "kedaluwarsa" },
          sumber: "job",
          catatan: "Pembersihan retensi snapshot kedaluwarsa",
        });
        count++;
      }
      return json({ ok: true, expiredCount: count });
    }

    if (action === "create_audit_correction") {
      const refId = String(body.merujuk_ke ?? "").trim();
      const catatan = String(body.catatan ?? "").trim();
      if (!UUID_RE.test(refId) || !catatan) {
        return json({ error: "ID entri rujukan dan catatan koreksi wajib diisi." }, 400);
      }
      const { data: refRow } = await admin
        .from("audit_events")
        .select("id")
        .eq("id", refId)
        .eq("org_id", orgId)
        .maybeSingle();
      if (!refRow) {
        return json({ error: "Entri jejak yang dirujuk tidak ditemukan pada organisasi ini." }, 404);
      }
      const res = await logAuditEventServer(admin, {
        orgId,
        aktor: "pengguna",
        aktorId: userId,
        aksi: "audit.correction",
        entitas: String(body.entitas || "audit_events"),
        entitasId: refId,
        nilaiSesudah: typeof body.nilai_sesudah === "object" && body.nilai_sesudah ? (body.nilai_sesudah as Record<string, unknown>) : null,
        sumber: "ui",
        catatan,
        merujukKe: refId,
      });
      return json({ ok: res.ok, id: res.id });
    }

    if (action === "generate_report") {
      const fase = String(body.fase || "Fase I");
      const version = String(body.versi || `v1.${Date.now()}`);
      const rangeStart = String(body.rentang_mulai || new Date(Date.now() - 30 * 86_400_000).toISOString());
      const rangeEnd = String(body.rentang_selesai || new Date().toISOString());

      const [{ data: orgRow }, testRows, auditRows, snapRows] = await Promise.all([
        admin.from("planner_organizations").select("name").eq("id", orgId).maybeSingle(),
        fetchAllPaged((from, to) =>
          admin.from("uji_catatan").select("*").eq("org_id", orgId).gte("waktu", rangeStart).lte("waktu", rangeEnd).order("waktu", { ascending: false }).range(from, to),
        ),
        fetchAllPaged((from, to) =>
          admin.from("audit_events").select("*").eq("org_id", orgId).gte("waktu", rangeStart).lte("waktu", rangeEnd).order("waktu", { ascending: false }).range(from, to),
        ),
        fetchAllPaged((from, to) =>
          admin.from("backup_snapshots").select("*").eq("org_id", orgId).gte("dibuat_at", rangeStart).lte("dibuat_at", rangeEnd).order("dibuat_at", { ascending: false }).range(from, to),
        ),
      ]);

      const built = buildAuditTestReport({
        orgName: String(orgRow?.name || "Organisasi"),
        orgId,
        fase,
        version,
        rangeStart,
        rangeEnd,
        testRecords: testRows as unknown as TestRecordRow[],
        auditEvents: auditRows as unknown as AuditEventRow[],
        snapshots: snapRows as unknown as SnapshotMetadata[],
        openRisks: Array.isArray(body.open_risks) ? body.open_risks.map(String) : [],
      });

      const { data: saved, error: repErr } = await admin
        .from("audit_reports")
        .insert({
          org_id: orgId,
          fase,
          versi: version,
          rentang_mulai: rangeStart,
          rentang_selesai: rangeEnd,
          ringkasan_sumber: built.sourceSummary,
          ringkasan_angka: built.numbers,
          dokumen_markdown: built.markdown,
          dibuat_oleh: userId,
        })
        .select("*")
        .single();

      if (repErr) return json({ error: repErr.message }, 500);
      return json({ ok: true, report: saved });
    }

    return json({ error: `Aksi tidak dikenal: ${action}` }, 400);
  } catch (err) {
    monitorError(err, { message: "planner-backup-ops error" });
    return json({ error: err instanceof Error ? err.message : "Terjadi gangguan pada layanan cadangan." }, 500);
  }
});
