import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  computePublishIdempotencyKey,
  DAILY_WIB_SLOTS,
  detectOverclaims,
  getJakartaNowParts,
  type AuthMode,
  type DriveSubfolderIds,
  type PlatformKey,
} from "./schema";
import {
  createSignedToken,
  readAccountTokens,
  readVaultPlaintext,
  verifySignedToken,
  writeAccountTokens,
} from "./vaultCrypto";
import {
  fetchDriveMediaResponse,
  moveDriveFileBetweenFolders,
  withDriveCredentialFallback,
} from "./googleDriveClient";

export interface OAuthStartResult {
  authorizeUrl: string;
}

export async function buildOAuthAuthorizeUrl(params: {
  supabase: SupabaseClient;
  platform: PlatformKey;
  origin: string;
  fetchImpl?: typeof fetch;
}): Promise<OAuthStartResult> {
  const { supabase, platform, origin } = params;
  const redirectUri = `${origin.replace(/\/$/, "")}/api/admin/content/oauth/${platform}/callback`;

  if (platform === "youtube") {
    const clientId = await readVaultPlaintext(supabase, "youtube_client_id");
    if (!clientId) {
      throw new Error("YouTube Data API v3 Client ID belum diisi di Server Vault.");
    }
    const state = createSignedToken({ platform, nonce: crypto.randomBytes(8).toString("hex") }, 600);
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.readonly",
        "https://www.googleapis.com/auth/drive.readonly",
      ].join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    });
    return { authorizeUrl: `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}` };
  }

  if (platform === "tiktok") {
    const clientKey = await readVaultPlaintext(supabase, "tiktok_client_key");
    if (!clientKey) {
      throw new Error("TikTok Client Key belum diisi di Server Vault.");
    }
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
    const state = createSignedToken({ platform, codeVerifier }, 600);
    const q = new URLSearchParams({
      client_key: clientKey,
      response_type: "code",
      scope: "user.info.basic,video.upload,video.publish",
      redirect_uri: redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });
    return { authorizeUrl: `https://www.tiktok.com/v2/auth/authorize/?${q.toString()}` };
  }

  // Instagram & Facebook keduanya memakai Meta Graph OAuth v21.0
  const metaAppId = await readVaultPlaintext(supabase, "meta_app_id");
  if (!metaAppId) {
    throw new Error("Meta App ID belum diisi di Server Vault.");
  }
  const state = createSignedToken({ platform, nonce: crypto.randomBytes(8).toString("hex") }, 600);
  const scopes =
    platform === "instagram"
      ? "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement"
      : "pages_show_list,pages_read_engagement,pages_manage_posts";
  const q = new URLSearchParams({
    client_id: metaAppId,
    redirect_uri: redirectUri,
    state,
    scope: scopes,
    response_type: "code",
  });
  return { authorizeUrl: `https://www.facebook.com/v21.0/dialog/oauth?${q.toString()}` };
}

async function upsertConnectedAccount(params: {
  supabase: SupabaseClient;
  platform: PlatformKey;
  accountLabel: string;
  externalAccountId: string;
  handle: string;
  avatarUrl?: string | null;
  authMode?: AuthMode;
  scopes?: string[];
  tokenExpiresAt?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  metaJson?: Record<string, unknown>;
}) {
  const { supabase } = params;
  const cleanHandle = params.handle.trim() || params.externalAccountId;

  const { data: existing } = await supabase
    .from("admin_content_accounts")
    .select("id, meta_json")
    .eq("platform", params.platform)
    .ilike("handle", cleanHandle)
    .maybeSingle();

  const mergedMeta = {
    ...(existing?.meta_json && typeof existing.meta_json === "object" ? existing.meta_json : {}),
    ...(params.metaJson || {}),
  };

  let accountId: string;
  if (existing?.id) {
    const { data, error } = await supabase
      .from("admin_content_accounts")
      .update({
        account_label: params.accountLabel,
        external_account_id: params.externalAccountId,
        handle: cleanHandle,
        avatar_url: params.avatarUrl || null,
        auth_mode: params.authMode || "official_api",
        connection_status: "connected",
        scopes: params.scopes || [],
        token_expires_at: params.tokenExpiresAt || null,
        last_checked_at: new Date().toISOString(),
        meta_json: mergedMeta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message || "Gagal memperbarui akun sosial.");
    accountId = data.id;
  } else {
    const { data, error } = await supabase
      .from("admin_content_accounts")
      .insert({
        platform: params.platform,
        account_label: params.accountLabel,
        external_account_id: params.externalAccountId,
        handle: cleanHandle,
        avatar_url: params.avatarUrl || null,
        auth_mode: params.authMode || "official_api",
        connection_status: "connected",
        scopes: params.scopes || [],
        token_expires_at: params.tokenExpiresAt || null,
        last_checked_at: new Date().toISOString(),
        meta_json: mergedMeta,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message || "Gagal menyimpan akun sosial.");
    accountId = data.id;
  }

  if (params.accessToken || params.refreshToken) {
    const res = await writeAccountTokens(supabase, accountId, {
      accessToken: params.accessToken,
      refreshToken: params.refreshToken,
    });
    if (!res.ok) throw new Error(res.error || "Gagal menyimpan token terenkripsi.");
  }

  return accountId;
}

export async function handleOAuthCallback(params: {
  supabase: SupabaseClient;
  platform: PlatformKey;
  code: string;
  stateToken: string;
  origin: string;
  fetchImpl?: typeof fetch;
}): Promise<{ connectedHandles: string[] }> {
  const { supabase, platform, code, stateToken, origin, fetchImpl = fetch } = params;
  const state = verifySignedToken<{ platform?: string; codeVerifier?: string }>(stateToken);
  if (!state || state.platform !== platform) {
    throw new Error("State OAuth tidak valid atau sudah kedaluwarsa.");
  }
  const redirectUri = `${origin.replace(/\/$/, "")}/api/admin/content/oauth/${platform}/callback`;

  if (platform === "youtube") {
    const [clientId, clientSecret] = await Promise.all([
      readVaultPlaintext(supabase, "youtube_client_id"),
      readVaultPlaintext(supabase, "youtube_client_secret"),
    ]);
    if (!clientId || !clientSecret) {
      throw new Error("YouTube Client ID & Secret wajib diisi di Server Vault.");
    }
    const tokenRes = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as any;
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || tokenJson.error || "Gagal tukar kode YouTube.");
    }

    const chRes = await fetchImpl(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
    );
    const chJson = (await chRes.json().catch(() => ({}))) as any;
    const ch = chJson?.items?.[0];
    const handle = ch?.snippet?.customUrl || ch?.snippet?.title || "YouTube Channel";
    const expiresAt = new Date(
      Date.now() + (Number(tokenJson.expires_in) || 3600) * 1000,
    ).toISOString();

    await upsertConnectedAccount({
      supabase,
      platform: "youtube",
      accountLabel: ch?.snippet?.title || "YouTube Shorts",
      externalAccountId: String(ch?.id || "mine"),
      handle,
      avatarUrl: ch?.snippet?.thumbnails?.default?.url || null,
      scopes: String(tokenJson.scope || "").split(" ").filter(Boolean),
      tokenExpiresAt: expiresAt,
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token || null,
    });
    return { connectedHandles: [handle] };
  }

  if (platform === "tiktok") {
    const [clientKey, clientSecret] = await Promise.all([
      readVaultPlaintext(supabase, "tiktok_client_key"),
      readVaultPlaintext(supabase, "tiktok_client_secret"),
    ]);
    if (!clientKey || !clientSecret) {
      throw new Error("TikTok Client Key & Secret wajib diisi di Server Vault.");
    }
    const tokenRes = await fetchImpl("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        ...(state.codeVerifier ? { code_verifier: state.codeVerifier } : {}),
      }).toString(),
    });
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as any;
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(tokenJson.error_description || tokenJson.error || "Gagal tukar kode TikTok.");
    }

    const userRes = await fetchImpl(
      "https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name,username",
      { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
    );
    const userJson = (await userRes.json().catch(() => ({}))) as any;
    const u = userJson?.data?.user || {};
    const handle = u.username ? `@${u.username.replace(/^@/, "")}` : u.display_name || tokenJson.open_id || "TikTok Account";
    const expiresAt = new Date(
      Date.now() + (Number(tokenJson.expires_in) || 86400) * 1000,
    ).toISOString();

    await upsertConnectedAccount({
      supabase,
      platform: "tiktok",
      accountLabel: u.display_name || "TikTok Official",
      externalAccountId: String(u.open_id || tokenJson.open_id || ""),
      handle,
      avatarUrl: u.avatar_url || null,
      scopes: String(tokenJson.scope || "").split(",").filter(Boolean),
      tokenExpiresAt: expiresAt,
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token || null,
    });
    return { connectedHandles: [handle] };
  }

  // Meta Graph (Instagram / Facebook)
  const [appId, appSecret] = await Promise.all([
    readVaultPlaintext(supabase, "meta_app_id"),
    readVaultPlaintext(supabase, "meta_app_secret"),
  ]);
  if (!appId || !appSecret) {
    throw new Error("Meta App ID & App Secret wajib diisi di Server Vault.");
  }

  const shortRes = await fetchImpl(
    `https://graph.facebook.com/v21.0/oauth/access_token?${new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    }).toString()}`,
  );
  const shortJson = (await shortRes.json().catch(() => ({}))) as any;
  if (!shortRes.ok || !shortJson.access_token) {
    throw new Error(shortJson?.error?.message || "Gagal tukar kode Meta OAuth.");
  }

  const longRes = await fetchImpl(
    `https://graph.facebook.com/v21.0/oauth/access_token?${new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: appId,
      client_secret: appSecret,
      fb_exchange_token: shortJson.access_token,
    }).toString()}`,
  );
  const longJson = (await longRes.json().catch(() => ({}))) as any;
  const userLongToken = longJson.access_token || shortJson.access_token;
  const expiresAt = new Date(
    Date.now() + (Number(longJson.expires_in) || 5184000) * 1000,
  ).toISOString();

  const pagesRes = await fetchImpl(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(userLongToken)}`,
  );
  const pagesJson = (await pagesRes.json().catch(() => ({}))) as any;
  const pages = Array.isArray(pagesJson?.data) ? pagesJson.data : [];
  if (pages.length === 0) {
    throw new Error("Tidak ada Facebook Page / Instagram Business yang terhubung pada akun Meta ini.");
  }

  const connectedHandles: string[] = [];
  for (const page of pages) {
    const pageToken = page.access_token || userLongToken;
    await upsertConnectedAccount({
      supabase,
      platform: "facebook",
      accountLabel: page.name || "Facebook Page",
      externalAccountId: String(page.id),
      handle: page.name || String(page.id),
      avatarUrl: page?.picture?.data?.url || null,
      tokenExpiresAt: expiresAt,
      accessToken: pageToken,
      metaJson: { pageId: page.id },
    });
    connectedHandles.push(page.name || String(page.id));

    const ig = page.instagram_business_account;
    if (ig?.id) {
      const igHandle = ig.username ? `@${ig.username.replace(/^@/, "")}` : ig.name || String(ig.id);
      await upsertConnectedAccount({
        supabase,
        platform: "instagram",
        accountLabel: ig.name || igHandle,
        externalAccountId: String(ig.id),
        handle: igHandle,
        avatarUrl: ig.profile_picture_url || null,
        tokenExpiresAt: expiresAt,
        accessToken: pageToken,
        metaJson: { pageId: page.id, igUserId: ig.id },
      });
      connectedHandles.push(igHandle);
    }
  }

  return { connectedHandles };
}

export async function connectManualTokenAccount(params: {
  supabase: SupabaseClient;
  platform: PlatformKey;
  accessToken: string;
  refreshToken?: string;
  externalAccountId?: string;
  handleOverride?: string;
  labelOverride?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accountId: string; handle: string }> {
  const { supabase, platform, accessToken, refreshToken, fetchImpl = fetch } = params;
  const token = accessToken.trim();
  if (!token) throw new Error("Access token tidak boleh kosong.");

  let externalId = params.externalAccountId?.trim() || "";
  let handle = params.handleOverride?.trim() || "";
  let label = params.labelOverride?.trim() || "";
  let avatarUrl: string | null = null;

  if (platform === "youtube") {
    const res = await fetchImpl(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as any;
      const ch = json?.items?.[0];
      if (ch) {
        externalId = externalId || String(ch.id);
        handle = handle || ch.snippet?.customUrl || ch.snippet?.title;
        label = label || ch.snippet?.title;
        avatarUrl = ch.snippet?.thumbnails?.default?.url || null;
      }
    }
  } else if (platform === "tiktok") {
    const res = await fetchImpl(
      "https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name,username",
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as any;
      const u = json?.data?.user;
      if (u) {
        externalId = externalId || String(u.open_id || "");
        handle = handle || (u.username ? `@${u.username}` : u.display_name);
        label = label || u.display_name;
        avatarUrl = u.avatar_url || null;
      }
    }
  } else if (platform === "instagram" || platform === "facebook") {
    const targetNode = externalId || "me";
    const fields = platform === "instagram" ? "id,username,name,profile_picture_url" : "id,name";
    const res = await fetchImpl(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}?fields=${fields}&access_token=${encodeURIComponent(token)}`,
    );
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as any;
      if (json?.id) {
        externalId = externalId || String(json.id);
        handle = handle || (json.username ? `@${json.username}` : json.name);
        label = label || json.name;
        avatarUrl = json.profile_picture_url || null;
      }
    }
  }

  if (!handle) handle = `@froyek_${platform}`;
  if (!label) label = `Akun ${platform.toUpperCase()}`;

  const accountId = await upsertConnectedAccount({
    supabase,
    platform,
    accountLabel: label,
    externalAccountId: externalId || handle,
    handle,
    avatarUrl,
    tokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    accessToken: token,
    refreshToken: refreshToken?.trim() || null,
  });

  return { accountId, handle };
}

export async function refreshStoredAccountToken(params: {
  supabase: SupabaseClient;
  accountId: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; expiresAt: string | null; message: string }> {
  const { supabase, accountId, fetchImpl = fetch } = params;
  const { data: acc, error } = await supabase
    .from("admin_content_accounts")
    .select("*")
    .eq("id", accountId)
    .single();
  if (error || !acc) {
    throw new Error("Akun tidak ditemukan.");
  }

  const secrets = await readAccountTokens(supabase, accountId);

  if (acc.auth_mode === "studio_session") {
    await supabase
      .from("admin_content_accounts")
      .update({
        last_checked_at: new Date().toISOString(),
        meta_json: {
          ...(acc.meta_json || {}),
          qr_refresh_requested_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId);
    return {
      ok: true,
      expiresAt: acc.token_expires_at || null,
      message: "Permintaan cek ulang sesi Playwright Studio dikirim ke Worker MCP.",
    };
  }

  if (acc.platform === "youtube") {
    if (!secrets.refreshToken) {
      throw new Error("Refresh token YouTube belum tersimpan. Hubungkan ulang via OAuth.");
    }
    const [clientId, clientSecret] = await Promise.all([
      readVaultPlaintext(supabase, "youtube_client_id"),
      readVaultPlaintext(supabase, "youtube_client_secret"),
    ]);
    if (!clientId || !clientSecret) {
      throw new Error("YouTube Client ID & Secret belum tersedia di Vault.");
    }
    const res = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: secrets.refreshToken,
        grant_type: "refresh_token",
      }).toString(),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !json.access_token) {
      await supabase
        .from("admin_content_accounts")
        .update({ connection_status: "needs_reauth", last_checked_at: new Date().toISOString() })
        .eq("id", accountId);
      throw new Error(json.error_description || json.error || "Gagal refresh token YouTube.");
    }
    const expiresAt = new Date(Date.now() + (Number(json.expires_in) || 3600) * 1000).toISOString();
    await writeAccountTokens(supabase, accountId, {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || secrets.refreshToken,
    });
    await supabase
      .from("admin_content_accounts")
      .update({
        connection_status: "connected",
        token_expires_at: expiresAt,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId);
    return { ok: true, expiresAt, message: "Token YouTube berhasil diperbarui." };
  }

  if (acc.platform === "tiktok") {
    if (!secrets.refreshToken) {
      throw new Error("Refresh token TikTok belum tersimpan. Hubungkan ulang via OAuth.");
    }
    const [clientKey, clientSecret] = await Promise.all([
      readVaultPlaintext(supabase, "tiktok_client_key"),
      readVaultPlaintext(supabase, "tiktok_client_secret"),
    ]);
    if (!clientKey || !clientSecret) {
      throw new Error("TikTok Client Key & Secret belum tersedia di Vault.");
    }
    const res = await fetchImpl("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: secrets.refreshToken,
      }).toString(),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok || !json.access_token) {
      await supabase
        .from("admin_content_accounts")
        .update({ connection_status: "needs_reauth", last_checked_at: new Date().toISOString() })
        .eq("id", accountId);
      throw new Error(json.error_description || json.error || "Gagal refresh token TikTok.");
    }
    const expiresAt = new Date(Date.now() + (Number(json.expires_in) || 86400) * 1000).toISOString();
    await writeAccountTokens(supabase, accountId, {
      accessToken: json.access_token,
      refreshToken: json.refresh_token || secrets.refreshToken,
    });
    await supabase
      .from("admin_content_accounts")
      .update({
        connection_status: "connected",
        token_expires_at: expiresAt,
        last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId);
    return { ok: true, expiresAt, message: "Token TikTok berhasil diperbarui." };
  }

  // Meta (IG / FB): validasi & perpanjang jika memungkinkan
  if (!secrets.accessToken) {
    throw new Error("Access token Meta belum tersimpan.");
  }
  const verifyRes = await fetchImpl(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(acc.external_account_id || "me")}?fields=id,name&access_token=${encodeURIComponent(secrets.accessToken)}`,
  );
  if (!verifyRes.ok) {
    await supabase
      .from("admin_content_accounts")
      .update({ connection_status: "needs_reauth", last_checked_at: new Date().toISOString() })
      .eq("id", accountId);
    throw new Error("Token Meta sudah tidak valid. Hubungkan ulang via OAuth.");
  }
  await supabase
    .from("admin_content_accounts")
    .update({
      connection_status: "connected",
      last_checked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", accountId);
  return {
    ok: true,
    expiresAt: acc.token_expires_at || null,
    message: "Token Meta masih aktif dan terverifikasi.",
  };
}

export async function resolveDriveBinaryBuffer(params: {
  supabase: SupabaseClient;
  driveFileId: string;
  fetchImpl?: typeof fetch;
}): Promise<{ buffer: ArrayBuffer; contentType: string }> {
  const mediaRes = await withDriveCredentialFallback({
    supabase: params.supabase,
    fetchImpl: params.fetchImpl,
    run: (credential) => fetchDriveMediaResponse(credential, params.driveFileId, null, params.fetchImpl),
  });
  if (!mediaRes.ok) {
    throw new Error(`Gagal mengunduh video dari Google Drive (HTTP ${mediaRes.status}).`);
  }
  return {
    buffer: await mediaRes.arrayBuffer(),
    contentType: mediaRes.headers.get("content-type") || "video/mp4",
  };
}

interface PublishJobParams {
  supabase: SupabaseClient;
  publishId: string;
  origin: string;
  fetchImpl?: typeof fetch;
}

interface PublishJobCandidate {
  id: string;
  status: string;
  publish_mode: string;
  scheduled_date: string;
  slot_wib: string;
}

async function claimPublishJob(supabase: SupabaseClient, job: PublishJobCandidate) {
  // One conditional UPDATE ... RETURNING. Concurrent callers cannot both get the row.
  const { data, error } = await supabase
    .from("admin_content_publishes")
    .update({ status: "uploading", last_error: null })
    .eq("id", job.id)
    .eq("status", job.status)
    .eq("publish_mode", job.publish_mode)
    .eq("scheduled_date", job.scheduled_date)
    .eq("slot_wib", job.slot_wib)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function executePublishJob(params: PublishJobParams) {
  const { supabase, publishId } = params;

  const { data: job, error: jobErr } = await supabase
    .from("admin_content_publishes")
    .select("*")
    .eq("id", publishId)
    .single();
  if (jobErr || !job) throw new Error("Job antrean tidak ditemukan.");
  if (job.status === "published") {
    return {
      ok: true,
      status: "published",
      externalPostId: job.external_post_id || undefined,
      externalPostUrl: job.external_post_url || undefined,
    };
  }
  if (job.status !== "queued" && job.status !== "failed") {
    return { ok: false, status: job.status, error: "Status job tidak mengizinkan upload baru." };
  }
  const claimed = await claimPublishJob(supabase, job);
  if (!claimed) return { ok: false, status: "skipped", error: "Job telah berubah atau diklaim proses lain." };
  return executeClaimedPublishJob(params, claimed);
}

async function executeClaimedPublishJob(
  { supabase, publishId, origin, fetchImpl = fetch }: PublishJobParams,
  job: Record<string, any>,
): Promise<{ ok: boolean; status: string; externalPostId?: string; externalPostUrl?: string; error?: string }> {
  async function transition(patch: Record<string, unknown>) {
    const { data, error } = await supabase
      .from("admin_content_publishes")
      .update(patch)
      .eq("id", publishId)
      .eq("status", "uploading")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Job tidak lagi berstatus uploading.");
  }

  let item: any;
  let account: any;
  let settings: any;
  let externalPostId = "";
  let externalPostUrl = "";
  try {
    const [itemResult, accountResult, settingsResult] = await Promise.all([
      supabase.from("admin_content_items").select("*").eq("id", job.content_id).single(),
      job.account_id
        ? supabase.from("admin_content_accounts").select("*").eq("id", job.account_id).single()
        : supabase
            .from("admin_content_accounts")
            .select("*")
            .eq("platform", job.platform)
            .eq("connection_status", "connected")
            .limit(1)
            .maybeSingle(),
      supabase
        .from("admin_content_settings")
        .select("drive_subfolders_json")
        .eq("id", "default")
        .maybeSingle(),
    ]);
    item = itemResult.data;
    account = accountResult.data;
    settings = settingsResult.error ? null : settingsResult.data;

    if (!item) throw new Error("Item konten video tidak ditemukan.");

    const captions = (item.platform_variants_json?.captions || {}) as Partial<Record<PlatformKey, string>>;
    const caption = captions[job.platform as PlatformKey] || item.title;
    const overclaims = detectOverclaims(`${item.title} ${caption}`);
    if (overclaims.length > 0) {
      const errText = `Tertahan guardrail anti-overclaim: ${overclaims.map((o) => o.bad).join(", ")}`;
      await transition({ status: "failed", last_error: errText });
      return { ok: false, status: "failed", error: errText };
    }

    if (job.publish_mode === "studio_session" || account?.auth_mode === "studio_session") {
      await transition({
        status: "queued",
        publish_mode: "studio_session",
        last_error: null,
      });
      return {
        ok: true,
        status: "queued",
        error: "Menunggu eksekusi Worker Playwright Studio (mode studio_session).",
      };
    }

    if (!account) throw new Error(`Akun ${job.platform} belum terhubung.`);
    if (!item.drive_file_id) {
      throw new Error("Video .mp4 belum tertaut ke Google Drive (drive_file_id kosong). Jalankan Sync Drive dahulu.");
    }
    await transition({ account_id: account.id });

    let secrets = await readAccountTokens(supabase, account.id);
    if (!secrets.accessToken) {
      throw new Error(`Token akses ${job.platform} kosong. Hubungkan ulang akun.`);
    }

    // Auto-refresh jika token akan kedaluwarsa < 5 menit
    if (
      account.token_expires_at &&
      new Date(account.token_expires_at).getTime() < Date.now() + 5 * 60_000 &&
      secrets.refreshToken
    ) {
      await refreshStoredAccountToken({ supabase, accountId: account.id, fetchImpl });
      secrets = await readAccountTokens(supabase, account.id);
    }

    const accessToken = secrets.accessToken!;

    if (job.platform === "youtube") {
      const { buffer, contentType } = await resolveDriveBinaryBuffer({
        supabase,
        driveFileId: item.drive_file_id,
        fetchImpl,
      });

      const ytTitle = (captions.youtube || item.title).slice(0, 100);
      const initRes = await fetchImpl(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": String(buffer.byteLength),
            "X-Upload-Content-Type": contentType,
          },
          body: JSON.stringify({
            snippet: {
              title: ytTitle,
              description: `${caption}\n\n#Shorts #Froyek`,
              categoryId: "28",
            },
            status: {
              privacyStatus: "public",
              selfDeclaredMadeForKids: false,
            },
          }),
        },
      );
      const uploadLocation = initRes.headers.get("location");
      if (!initRes.ok || !uploadLocation) {
        const errBody = await initRes.text();
        throw new Error(`YouTube init upload gagal (${initRes.status}): ${errBody}`);
      }
      const putRes = await fetchImpl(uploadLocation, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(buffer.byteLength),
        },
        body: buffer,
      });
      const putJson = (await putRes.json().catch(() => ({}))) as any;
      if (!putRes.ok || !putJson.id) {
        throw new Error(`YouTube upload PUT gagal: ${JSON.stringify(putJson)}`);
      }
      externalPostId = String(putJson.id);
      externalPostUrl = `https://www.youtube.com/shorts/${externalPostId}`;
    } else if (job.platform === "tiktok") {
      const { buffer } = await resolveDriveBinaryBuffer({
        supabase,
        driveFileId: item.drive_file_id,
        fetchImpl,
      });
      const totalSize = buffer.byteLength;
      const initPayload = {
        post_info: {
          title: caption.slice(0, 2200),
          privacy_level: "PUBLIC_TO_EVERYONE",
          disable_duet: item.platform_variants_json?.allowDuetStitch === false,
          disable_stitch: item.platform_variants_json?.allowDuetStitch === false,
          disable_comment: false,
        },
        source_info: {
          source: "FILE_UPLOAD",
          video_size: totalSize,
          chunk_size: totalSize,
          total_chunk_count: 1,
        },
      };

      let initRes = await fetchImpl(
        "https://open.tiktokapis.com/v2/post/publish/video/init/",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
          },
          body: JSON.stringify(initPayload),
        },
      );
      let initJson = (await initRes.json().catch(() => ({}))) as any;

      // Fallback otomatis ke inbox draft jika app TikTok belum di-audit untuk public posting
      if (!initRes.ok || (initJson?.error?.code && initJson.error.code !== "ok")) {
        const inboxRes = await fetchImpl(
          "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json; charset=UTF-8",
            },
            body: JSON.stringify({
              source_info: initPayload.source_info,
            }),
          },
        );
        const inboxJson = (await inboxRes.json().catch(() => ({}))) as any;
        if (!inboxRes.ok || !inboxJson?.data?.upload_url) {
          throw new Error(
            initJson?.error?.message || inboxJson?.error?.message || "TikTok init gagal.",
          );
        }
        initRes = inboxRes;
        initJson = inboxJson;
      }

      const uploadUrl = initJson?.data?.upload_url;
      const publishTokenId = initJson?.data?.publish_id;
      if (!uploadUrl) throw new Error("TikTok tidak mengembalikan upload_url.");

      const putRes = await fetchImpl(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(totalSize),
          "Content-Range": `bytes 0-${totalSize - 1}/${totalSize}`,
        },
        body: buffer,
      });
      if (!putRes.ok) {
        throw new Error(`Upload chunk TikTok gagal (HTTP ${putRes.status}).`);
      }
      externalPostId = String(publishTokenId || "");
      externalPostUrl = `https://www.tiktok.com/${account.handle}`;
    } else if (job.platform === "instagram") {
      const igUserId = account.meta_json?.igUserId || account.external_account_id;
      if (!igUserId) throw new Error("Instagram Business User ID tidak ditemukan.");
      const streamToken = createSignedToken({ fileId: item.drive_file_id, kind: "ig_stream" }, 900);
      const videoUrl = `${origin.replace(/\/$/, "")}/api/admin/content/drive/public-stream?token=${encodeURIComponent(streamToken)}`;

      const createRes = await fetchImpl(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(String(igUserId))}/media`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            media_type: "REELS",
            video_url: videoUrl,
            caption: caption.slice(0, 2200),
            share_to_feed: "true",
            access_token: accessToken,
          }).toString(),
        },
      );
      const createJson = (await createRes.json().catch(() => ({}))) as any;
      if (!createRes.ok || !createJson.id) {
        throw new Error(createJson?.error?.message || "Meta IG container creation gagal.");
      }

      const containerId = String(createJson.id);
      let readyToPublish = false;
      for (let attempt = 0; attempt < 15; attempt++) {
        await new Promise((r) => setTimeout(r, 2500));
        const stRes = await fetchImpl(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`,
        );
        const stJson = (await stRes.json().catch(() => ({}))) as any;
        if (stJson?.status_code === "FINISHED") {
          readyToPublish = true;
          break;
        }
        if (stJson?.status_code === "ERROR") {
          throw new Error(`IG Reels processing error: ${stJson?.status || "unknown"}`);
        }
      }
      if (!readyToPublish) {
        throw new Error("IG Reels container timeout saat memproses video.");
      }

      const pubRes = await fetchImpl(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(String(igUserId))}/media_publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            creation_id: containerId,
            access_token: accessToken,
          }).toString(),
        },
      );
      const pubJson = (await pubRes.json().catch(() => ({}))) as any;
      if (!pubRes.ok || !pubJson.id) {
        throw new Error(pubJson?.error?.message || "IG media_publish gagal.");
      }
      externalPostId = String(pubJson.id);

      const linkRes = await fetchImpl(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(externalPostId)}?fields=permalink&access_token=${encodeURIComponent(accessToken)}`,
      );
      const linkJson = (await linkRes.json().catch(() => ({}))) as any;
      externalPostUrl = linkJson?.permalink || `https://www.instagram.com/${account.handle.replace(/^@/, "")}/`;
    } else if (job.platform === "facebook") {
      const pageId = account.meta_json?.pageId || account.external_account_id;
      if (!pageId) throw new Error("Facebook Page ID tidak ditemukan.");
      const { buffer } = await resolveDriveBinaryBuffer({
        supabase,
        driveFileId: item.drive_file_id,
        fetchImpl,
      });

      const startRes = await fetchImpl(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(String(pageId))}/video_reels`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            upload_phase: "start",
            access_token: accessToken,
          }).toString(),
        },
      );
      const startJson = (await startRes.json().catch(() => ({}))) as any;
      if (!startRes.ok || !startJson.video_id) {
        throw new Error(startJson?.error?.message || "FB Reels upload start gagal.");
      }
      const videoId = String(startJson.video_id);
      const uploadUrl = startJson.upload_url || `https://rupload.facebook.com/video-upload/v21.0/${videoId}`;

      const upRes = await fetchImpl(uploadUrl, {
        method: "POST",
        headers: {
          Authorization: `OAuth ${accessToken}`,
          offset: "0",
          file_size: String(buffer.byteLength),
          "Content-Type": "application/octet-stream",
        },
        body: buffer,
      });
      if (!upRes.ok) {
        throw new Error(`FB Reels upload biner gagal (HTTP ${upRes.status}).`);
      }

      const finRes = await fetchImpl(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(String(pageId))}/video_reels`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            upload_phase: "finish",
            video_id: videoId,
            video_state: "PUBLISHED",
            description: caption.slice(0, 2200),
            access_token: accessToken,
          }).toString(),
        },
      );
      const finJson = (await finRes.json().catch(() => ({}))) as any;
      if (!finRes.ok || finJson?.success === false) {
        throw new Error(finJson?.error?.message || "FB Reels finish gagal.");
      }
      externalPostId = videoId;
      externalPostUrl = `https://www.facebook.com/reel/${videoId}`;
    }

    const publishedAt = new Date().toISOString();
    await transition({
        status: "published",
        published_at: publishedAt,
        external_post_id: externalPostId,
        external_post_url: externalPostUrl,
        last_error: null,
      });

    // Perbarui status item konten menjadi published apabila seluruh job item sudah tayang
    const { data: siblingJobs } = await supabase
      .from("admin_content_publishes")
      .select("status")
      .eq("content_id", item.id);
    const allPublished =
      Array.isArray(siblingJobs) &&
      siblingJobs.length > 0 &&
      siblingJobs.every((s) => s.status === "published");
    if (allPublished) {
      await supabase
        .from("admin_content_items")
        .update({
          status: "published",
          drive_folder_stage: "04_PUBLISHED_ARCHIVE",
          updated_at: publishedAt,
        })
        .eq("id", item.id);

      // Pindahkan master .mp4 ke /04_PUBLISHED_ARCHIVE jika folder Drive tersedia
      const sub = (settings?.drive_subfolders_json || {}) as Partial<DriveSubfolderIds>;
      if (sub.archiveId && item.drive_file_id) {
        try {
          await withDriveCredentialFallback({
            supabase,
            fetchImpl,
            run: async (credential) => {
              await moveDriveFileBetweenFolders(
                credential,
                item.drive_file_id,
                sub.archiveId!,
                sub.scheduledId || sub.readyId,
                fetchImpl,
              );
              return true;
            },
          });
        } catch {
          // Non-blocking archival move
        }
      }
    }

    return { ok: true, status: "published", externalPostId, externalPostUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload gagal.";
    await transition({
        status: "failed",
        retry_count: (job.retry_count || 0) + 1,
        last_error: msg,
      });
    return { ok: false, status: "failed", error: msg };
  }
}

export async function autoFillWibSchedule(params: {
  supabase: SupabaseClient;
  dates: string[];
  platforms: PlatformKey[];
  slots?: readonly string[];
}): Promise<{ inserted: number; skippedConflicts: number }> {
  const { supabase, dates, platforms, slots = DAILY_WIB_SLOTS } = params;
  const cleanDates = dates.map((d) => d.trim()).filter(Boolean);
  if (cleanDates.length === 0 || platforms.length === 0) {
    return { inserted: 0, skippedConflicts: 0 };
  }

  const [{ data: readyItems }, { data: accounts }, { data: existingJobs }] = await Promise.all([
    supabase
      .from("admin_content_items")
      .select("*")
      .in("status", ["ready", "scheduled"])
      .eq("audit_no_overclaim_ok", true)
      .order("wave_number", { ascending: true })
      .order("sequence_number", { ascending: true }),
    supabase
      .from("admin_content_accounts")
      .select("id, platform, auth_mode, connection_status")
      .order("created_at", { ascending: true }),
    supabase
      .from("admin_content_publishes")
      .select("scheduled_date, slot_wib, platform")
      .in("scheduled_date", cleanDates)
      .neq("status", "cancelled"),
  ]);

  const pool = readyItems || [];
  if (pool.length === 0) {
    throw new Error("Belum ada video berstatus Ready & lulus anti-overclaim untuk dijadwalkan.");
  }

  const occupied = new Set(
    (existingJobs || []).map((j) => `${j.scheduled_date}|${j.slot_wib}|${j.platform}`),
  );
  const accByPlatform = new Map<string, any>();
  for (const a of accounts || []) {
    if (!accByPlatform.has(a.platform) || a.connection_status === "connected") {
      accByPlatform.set(a.platform, a);
    }
  }

  const rowsToInsert: Array<Record<string, unknown>> = [];
  let cursor = 0;
  let skippedConflicts = 0;

  for (const dateStr of cleanDates) {
    for (const slotWib of slots) {
      // Pilih item yang punya preferred_slot_wib cocok jika ada, fallback round-robin
      const preferredCandidate = pool.find(
        (it, idx) => idx >= cursor % pool.length && it.preferred_slot_wib === slotWib,
      );
      const picked = preferredCandidate || pool[cursor % pool.length];
      cursor += 1;

      for (const platform of platforms) {
        const slotKey = `${dateStr}|${slotWib}|${platform}`;
        if (occupied.has(slotKey)) {
          skippedConflicts += 1;
          continue;
        }
        occupied.add(slotKey);
        const acc = accByPlatform.get(platform);
        const idempotencyKey = computePublishIdempotencyKey(
          dateStr,
          slotWib,
          picked.code_slug,
          platform,
        );
        rowsToInsert.push({
          content_id: picked.id,
          account_id: acc?.id || null,
          platform,
          publish_mode: acc?.auth_mode === "studio_session" ? "studio_session" : "official_api",
          scheduled_date: dateStr,
          slot_wib: slotWib,
          status: "queued",
          idempotency_key: idempotencyKey,
        });
      }
    }
  }

  if (rowsToInsert.length === 0) {
    return { inserted: 0, skippedConflicts };
  }

  const { data: insertedRows, error } = await supabase
    .from("admin_content_publishes")
    .upsert(rowsToInsert, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("id, content_id");
  if (error) throw new Error(error.message);

  const scheduledItemIds = Array.from(new Set((insertedRows || []).map((r) => r.content_id)));
  if (scheduledItemIds.length > 0) {
    await supabase
      .from("admin_content_items")
      .update({ status: "scheduled", updated_at: new Date().toISOString() })
      .in("id", scheduledItemIds)
      .eq("status", "ready");
  }

  return { inserted: insertedRows?.length || 0, skippedConflicts };
}

export async function autoPlanWibSchedule(params: {
  supabase: SupabaseClient;
  platforms?: PlatformKey[];
  slots?: readonly string[];
  now?: Date;
  horizonDays?: number;
}): Promise<{ inserted: number; plannedItems: number; skippedExisting: number; platforms: PlatformKey[] }> {
  const {
    supabase,
    platforms: requestedPlatforms,
    slots = DAILY_WIB_SLOTS,
    now = new Date(),
    horizonDays = 90,
  } = params;
  const { dateStr: today, timeStr: currentTime } = getJakartaNowParts(now);
  const cleanSlots = slots.map((slot) => String(slot).trim()).filter(Boolean).sort();
  const horizon = Math.max(1, Math.min(365, Math.trunc(horizonDays)));

  const [{ data: readyItems }, { data: accounts }, { data: existingJobs }] = await Promise.all([
    supabase
      .from("admin_content_items")
      .select("*")
      .in("status", ["ready", "scheduled"])
      .eq("audit_no_overclaim_ok", true)
      .order("wave_number", { ascending: true })
      .order("sequence_number", { ascending: true }),
    supabase
      .from("admin_content_accounts")
      .select("id, platform, auth_mode, connection_status")
      .eq("connection_status", "connected")
      .order("created_at", { ascending: true }),
    supabase
      .from("admin_content_publishes")
      .select("content_id, platform, status")
      .in("status", ["queued", "uploading", "published"]),
  ]);

  const accountByPlatform = new Map<PlatformKey, any>();
  for (const account of accounts || []) {
    const platform = account.platform as PlatformKey;
    if (!accountByPlatform.has(platform)) accountByPlatform.set(platform, account);
  }
  const platforms = (requestedPlatforms?.length ? requestedPlatforms : [...accountByPlatform.keys()]).filter(
    (platform): platform is PlatformKey => accountByPlatform.has(platform),
  );
  if (platforms.length === 0 || !readyItems?.length || cleanSlots.length === 0) {
    return { inserted: 0, plannedItems: 0, skippedExisting: 0, platforms };
  }

  const existingPairs = new Set(
    (existingJobs || []).map((job) => `${job.content_id}|${job.platform}`),
  );
  const availableItems = (readyItems || []).filter((item) =>
    platforms.some((platform) => !existingPairs.has(`${item.id}|${platform}`)),
  );
  const skippedExisting = (readyItems || []).reduce(
    (count, item) => count + (platforms.every((platform) => existingPairs.has(`${item.id}|${platform}`)) ? 1 : 0),
    0,
  );
  if (availableItems.length === 0) {
    return { inserted: 0, plannedItems: 0, skippedExisting, platforms };
  }

  const slotsToPlan: Array<{ date: string; slot: string }> = [];
  const cursor = new Date(`${today}T00:00:00Z`);
  for (let day = 0; day < horizon && slotsToPlan.length < availableItems.length; day += 1) {
    const date = cursor.toISOString().slice(0, 10);
    for (const slot of cleanSlots) {
      if (date === today && slot <= currentTime) continue;
      slotsToPlan.push({ date, slot });
      if (slotsToPlan.length >= availableItems.length) break;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const plannedItems: any[] = [];
  const remaining = [...availableItems];
  for (const slot of slotsToPlan) {
    const preferredIndex = remaining.findIndex((item) => item.preferred_slot_wib === slot.slot);
    const item = remaining.splice(preferredIndex >= 0 ? preferredIndex : 0, 1)[0];
    if (item) plannedItems.push({ item, slot });
  }

  const rowsToInsert: Array<Record<string, unknown>> = [];
  for (const { item, slot } of plannedItems) {
    for (const platform of platforms) {
      if (existingPairs.has(`${item.id}|${platform}`)) continue;
      rowsToInsert.push({
        content_id: item.id,
        account_id: accountByPlatform.get(platform)?.id || null,
        platform,
        publish_mode: accountByPlatform.get(platform)?.auth_mode === "studio_session" ? "studio_session" : "official_api",
        scheduled_date: slot.date,
        slot_wib: slot.slot,
        status: "queued",
        idempotency_key: computePublishIdempotencyKey(slot.date, slot.slot, item.code_slug, platform),
      });
      existingPairs.add(`${item.id}|${platform}`);
    }
  }

  if (rowsToInsert.length === 0) {
    return { inserted: 0, plannedItems: 0, skippedExisting, platforms };
  }
  const { data: insertedRows, error } = await supabase
    .from("admin_content_publishes")
    .upsert(rowsToInsert, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("id, content_id");
  if (error) throw new Error(error.message);

  const scheduledItemIds = Array.from(new Set((insertedRows || []).map((row) => row.content_id)));
  if (scheduledItemIds.length > 0) {
    await supabase
      .from("admin_content_items")
      .update({ status: "scheduled", updated_at: new Date().toISOString() })
      .in("id", scheduledItemIds)
      .eq("status", "ready");
  }
  return {
    inserted: insertedRows?.length || 0,
    plannedItems: scheduledItemIds.length,
    skippedExisting,
    platforms,
  };
}

export async function runDueQueueTick(params: {
  supabase: SupabaseClient;
  origin: string;
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<{
  ok: boolean;
  paused: boolean;
  processed: number;
  succeeded: number;
  failed: number;
  results: Array<{ publishId: string; status: string; error?: string }>;
}> {
  const { supabase, origin, now = new Date(), fetchImpl = fetch } = params;

  let settingsResult;
  try {
    settingsResult = await supabase
      .from("admin_content_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
  } catch {
    return { ok: false, paused: true, processed: 0, succeeded: 0, failed: 0, results: [] };
  }
  const { data: settings, error: settingsError } = settingsResult;

  if (settingsError || !settings || settings.queue_paused !== false) {
    return {
      ok: !settingsError && Boolean(settings),
      paused: true,
      processed: 0,
      succeeded: 0,
      failed: 0,
      results: [],
    };
  }

  const { dateStr, timeStr } = getJakartaNowParts(now);
  let candidateResult;
  try {
    candidateResult = await supabase
      .from("admin_content_publishes")
      .select("id, scheduled_date, slot_wib, publish_mode, status")
      .eq("status", "queued")
      .eq("publish_mode", "official_api")
      .lte("scheduled_date", dateStr)
      .order("scheduled_date", { ascending: true })
      .order("slot_wib", { ascending: true })
      .limit(10);
  } catch {
    return { ok: false, paused: false, processed: 0, succeeded: 0, failed: 0, results: [] };
  }
  if (candidateResult.error || !Array.isArray(candidateResult.data)) {
    return { ok: false, paused: false, processed: 0, succeeded: 0, failed: 0, results: [] };
  }

  const dueJobs = candidateResult.data.filter(
    (j) => j.scheduled_date < dateStr || j.slot_wib <= timeStr,
  );

  let succeeded = 0;
  let failed = 0;
  const results: Array<{ publishId: string; status: string; error?: string }> = [];

  for (const j of dueJobs) {
    const claimed = await claimPublishJob(supabase, j);
    if (!claimed) continue;
    const res = await executeClaimedPublishJob({ supabase, publishId: j.id, origin, fetchImpl }, claimed);
    if (res.ok) succeeded += 1;
    else failed += 1;
    results.push({ publishId: j.id, status: res.status, error: res.error });
  }

  return {
    ok: true,
    paused: false,
    processed: results.length,
    succeeded,
    failed,
    results,
  };
}

export async function syncPublishedAnalytics(params: {
  supabase: SupabaseClient;
  fetchImpl?: typeof fetch;
}): Promise<{ syncedPosts: number; skipped: number }> {
  const { supabase, fetchImpl = fetch } = params;

  const { data: publishedRows } = await supabase
    .from("admin_content_publishes")
    .select("id, platform, account_id, external_post_id")
    .eq("status", "published")
    .not("external_post_id", "is", null)
    .order("published_at", { ascending: false })
    .limit(40);

  let syncedPosts = 0;
  let skipped = 0;

  for (const row of publishedRows || []) {
    if (!row.account_id || !row.external_post_id) {
      skipped += 1;
      continue;
    }
    const secrets = await readAccountTokens(supabase, row.account_id);
    if (!secrets.accessToken) {
      skipped += 1;
      continue;
    }

    try {
      if (row.platform === "youtube") {
        const res = await fetchImpl(
          `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(row.external_post_id)}`,
          { headers: { Authorization: `Bearer ${secrets.accessToken}` } },
        );
        const json = (await res.json().catch(() => ({}))) as any;
        const st = json?.items?.[0]?.statistics;
        if (st) {
          await supabase.from("admin_content_analytics").insert({
            publish_id: row.id,
            platform: "youtube",
            views: Number(st.viewCount) || 0,
            likes: Number(st.likeCount) || 0,
            comments: Number(st.commentCount) || 0,
          });
          syncedPosts += 1;
          continue;
        }
      } else if (row.platform === "instagram") {
        const res = await fetchImpl(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(row.external_post_id)}?fields=like_count,comments_count&access_token=${encodeURIComponent(secrets.accessToken)}`,
        );
        const json = (await res.json().catch(() => ({}))) as any;
        if (json?.id) {
          await supabase.from("admin_content_analytics").insert({
            publish_id: row.id,
            platform: "instagram",
            likes: Number(json.like_count) || 0,
            comments: Number(json.comments_count) || 0,
          });
          syncedPosts += 1;
          continue;
        }
      }
      skipped += 1;
    } catch {
      skipped += 1;
    }
  }

  return { syncedPosts, skipped };
}

export async function fetchApifyTrends(params: {
  supabase: SupabaseClient;
  query: string;
  platform: PlatformKey;
  angleCategory: string;
  fetchImpl?: typeof fetch;
}): Promise<{ inserted: number; items: Array<Record<string, unknown>> }> {
  const { supabase, query, platform, angleCategory, fetchImpl = fetch } = params;
  const apifyToken = await readVaultPlaintext(supabase, "apify_token");
  if (!apifyToken) {
    throw new Error("Apify Research Token belum diisi di Server Vault.");
  }

  const actorId =
    platform === "tiktok"
      ? "clockworks~free-tiktok-scraper"
      : platform === "instagram"
      ? "apify~instagram-hashtag-scraper"
      : "streamers~youtube-shorts-scraper";

  const cleanTag = query.replace(/^#/, "").trim() || "rabrumah";
  const res = await fetchImpl(
    `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hashtags: [cleanTag],
        searchQueries: [query],
        resultsPerPage: 5,
        maxResults: 5,
      }),
    },
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Apify API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const rawItems = (await res.json().catch(() => [])) as any[];
  const rows = (Array.isArray(rawItems) ? rawItems : []).slice(0, 5).map((it) => {
    const text = String(it.text || it.title || it.caption || query).slice(0, 180);
    return {
      platform,
      query_or_source: `Apify: ${query}`,
      angle_category: angleCategory,
      hook_text: text,
      format_pattern: "Scraped Real-Time Trend",
      reference_url: it.webVideoUrl || it.url || null,
      metrics_json: {
        views: Number(it.playCount || it.viewCount || it.views || 0),
        likes: Number(it.diggCount || it.likesCount || it.likes || 0),
        comments: Number(it.commentCount || it.commentsCount || 0),
      },
      hashtags: Array.isArray(it.hashtags)
        ? it.hashtags.slice(0, 6).map((h: any) => `#${String(h.name || h).replace(/^#/, "")}`)
        : [`#${cleanTag}`],
      status: "saved",
    };
  });

  if (rows.length === 0) return { inserted: 0, items: [] };
  const { data, error } = await supabase.from("admin_content_research").insert(rows).select("*");
  if (error) throw new Error(error.message);
  return { inserted: data?.length || 0, items: data || [] };
}
