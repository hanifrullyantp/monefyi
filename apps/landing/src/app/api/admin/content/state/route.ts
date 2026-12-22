import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { createSignedToken, listVaultHintsWithEnv } from "@/lib/content-hub/vaultCrypto";
import { FROYEK_7_ANGLES, type PlatformKey } from "@/lib/content-hub/schema";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const stateRes = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const [
      settingsRes,
      accountsRes,
      workersRes,
      itemsRes,
      publishesRes,
      researchRes,
      analyticsRes,
      vaultHints,
    ] = await Promise.all([
      sb.from("admin_content_settings").select("*").eq("id", "default").maybeSingle(),
      sb.from("admin_content_accounts").select("*").order("created_at", { ascending: true }),
      sb.from("admin_content_mcp_workers").select("*").order("last_heartbeat_at", { ascending: false }),
      sb
        .from("admin_content_items")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(250),
      sb
        .from("admin_content_publishes")
        .select("*")
        .order("scheduled_date", { ascending: false })
        .order("slot_wib", { ascending: false })
        .limit(400),
      sb
        .from("admin_content_research")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(120),
      sb
        .from("admin_content_analytics")
        .select("*")
        .order("captured_at", { ascending: false })
        .limit(500),
      listVaultHintsWithEnv(sb),
    ]);

    const firstErr =
      settingsRes.error ||
      accountsRes.error ||
      workersRes.error ||
      itemsRes.error ||
      publishesRes.error ||
      researchRes.error ||
      analyticsRes.error;

    return {
      data: {
        settingsRes: settingsRes.data,
        accounts: accountsRes.data || [],
        workers: workersRes.data || [],
        items: itemsRes.data || [],
        publishes: publishesRes.data || [],
        research: researchRes.data || [],
        analytics: analyticsRes.data || [],
        vaultHints,
      },
      error: firstErr,
    };
  });

  if (stateRes.error || !stateRes.data) {
    return NextResponse.json(
      { ok: false, error: stateRes.error?.message || "Gagal memuat data Content Hub." },
      { status: 500 },
    );
  }

  const { settingsRes, accounts, workers, items, publishes, research, analytics, vaultHints } =
    stateRes.data;

  // Token 30 menit untuk preview <video src> streaming dari Google Drive
  let streamToken = "";
  try {
    streamToken = createSignedToken({ kind: "admin_video_preview", email: auth.email || "admin" }, 1800);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error ? err.message : "Gagal membuat token preview video.",
      },
      { status: 500 },
    );
  }

  // Ambil snapshot analytics terbaru per publish_id
  const latestByPublish = new Map<string, any>();
  for (const row of analytics) {
    if (!latestByPublish.has(row.publish_id)) {
      latestByPublish.set(row.publish_id, row);
    }
  }

  const itemById = new Map<string, any>(items.map((i: any) => [i.id, i]));
  const publishById = new Map<string, any>(publishes.map((p: any) => [p.id, p]));

  let totalViews = 0;
  let totalInteractions = 0;
  let totalClicks = 0;
  let retentionWeightedSum = 0;
  let retentionCount = 0;

  const dailyMap = new Map<
    string,
    { date: string; tiktok: number; youtube: number; instagram: number; facebook: number }
  >();
  const angleMap = new Map<
    string,
    { angle: string; posts: number; views: number; interactions: number; retSum: number; retN: number; clicks: number }
  >();
  for (const angle of FROYEK_7_ANGLES) {
    angleMap.set(angle, { angle, posts: 0, views: 0, interactions: 0, retSum: 0, retN: 0, clicks: 0 });
  }

  for (const pub of publishes) {
    if (pub.status !== "published") continue;
    const item = itemById.get(pub.content_id);
    const stat = latestByPublish.get(pub.id);
    const views = Number(stat?.views || 0);
    const likes = Number(stat?.likes || 0);
    const comments = Number(stat?.comments || 0);
    const shares = Number(stat?.shares || 0);
    const saves = Number(stat?.saves || 0);
    const clicks = Number(stat?.profile_clicks || 0);
    const ret = Number(stat?.avg_retention_pct || 0);
    const interactions = likes + comments + shares + saves;

    totalViews += views;
    totalInteractions += interactions;
    totalClicks += clicks;
    if (ret > 0) {
      retentionWeightedSum += ret;
      retentionCount += 1;
    }

    const d = String(pub.scheduled_date || "").slice(0, 10);
    if (d) {
      const bucket = dailyMap.get(d) || {
        date: d,
        tiktok: 0,
        youtube: 0,
        instagram: 0,
        facebook: 0,
      };
      const plat = pub.platform as PlatformKey;
      if (plat in bucket) bucket[plat] += views;
      dailyMap.set(d, bucket);
    }

    const angKey = String(item?.angle_label || FROYEK_7_ANGLES[0]);
    const angRow = angleMap.get(angKey) || {
      angle: angKey,
      posts: 0,
      views: 0,
      interactions: 0,
      retSum: 0,
      retN: 0,
      clicks: 0,
    };
    angRow.posts += 1;
    angRow.views += views;
    angRow.interactions += interactions;
    angRow.clicks += clicks;
    if (ret > 0) {
      angRow.retSum += ret;
      angRow.retN += 1;
    }
    angleMap.set(angKey, angRow);
  }

  const dailySeries = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  const angleStats = Array.from(angleMap.values()).map((a) => ({
    angle: a.angle,
    posts: a.posts,
    views: a.views,
    avgRetentionPct: a.retN > 0 ? Number((a.retSum / a.retN).toFixed(1)) : 0,
    engagementRatePct: a.views > 0 ? Number(((a.interactions / a.views) * 100).toFixed(2)) : 0,
    clicks: a.clicks,
  }));

  const publishedTotal = publishes.filter((p: any) => p.status === "published").length;

  return NextResponse.json({
    ok: true,
    streamToken,
    settings: settingsRes || {
      id: "default",
      drive_root_folder_name: "Froyek_Content_Hub_2026",
      drive_root_folder_id: "",
      drive_subfolders_json: {},
      drive_service_account_email: "",
      drive_poll_interval_min: 5,
      drive_last_synced_at: null,
      drive_last_sync_summary: {},
      queue_paused: false,
      wib_slots: ["07:30", "11:30", "15:30", "18:30", "20:30"],
    },
    vaultHints,
    workers,
    accounts,
    items,
    publishes: publishes.map((p: any) => {
      const it = itemById.get(p.content_id);
      return {
        ...p,
        videoCode: it?.code_slug || "",
        videoTitle: it?.title || "",
        wave: it?.wave_number || 1,
        driveFileId: it?.drive_file_id || null,
      };
    }),
    research,
    analyticsSummary: {
      publishedTotal,
      totalViews,
      totalInteractions,
      totalClicks,
      avgRetentionPct:
        retentionCount > 0 ? Number((retentionWeightedSum / retentionCount).toFixed(1)) : 0,
      engagementRatePct:
        totalViews > 0 ? Number(((totalInteractions / totalViews) * 100).toFixed(2)) : 0,
      dailySeries,
      angleStats,
      syncedSnapshots: publishById.size > 0 ? latestByPublish.size : 0,
    },
  });
}
