import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { PLATFORM_KEYS, type AuthMode, type PlatformKey } from "@/lib/content-hub/schema";
import {
  connectManualTokenAccount,
  refreshStoredAccountToken,
} from "@/lib/content-hub/socialPlatforms";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "connect_manual" | "refresh_token" | "request_studio_qr";
    platform?: PlatformKey;
    accountId?: string;
    accessToken?: string;
    refreshToken?: string;
    externalAccountId?: string;
    handleOverride?: string;
    labelOverride?: string;
  };

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    try {
      if (body.action === "connect_manual") {
        if (!body.platform || !PLATFORM_KEYS.includes(body.platform)) {
          throw new Error("Platform wajib valid.");
        }
        const out = await connectManualTokenAccount({
          supabase: sb,
          platform: body.platform,
          accessToken: body.accessToken || "",
          refreshToken: body.refreshToken,
          externalAccountId: body.externalAccountId,
          handleOverride: body.handleOverride,
          labelOverride: body.labelOverride,
        });
        return { data: out, error: null };
      }

      if (body.action === "refresh_token") {
        if (!body.accountId) throw new Error("accountId wajib diisi.");
        const out = await refreshStoredAccountToken({
          supabase: sb,
          accountId: body.accountId,
        });
        return { data: out, error: null };
      }

      if (body.action === "request_studio_qr") {
        if (!body.platform || !PLATFORM_KEYS.includes(body.platform)) {
          throw new Error("Platform wajib valid.");
        }
        const { data: existing } = body.accountId
          ? await sb.from("admin_content_accounts").select("*").eq("id", body.accountId).maybeSingle()
          : await sb
              .from("admin_content_accounts")
              .select("*")
              .eq("platform", body.platform)
              .limit(1)
              .maybeSingle();

        const metaPatch = {
          ...(existing?.meta_json || {}),
          qr_requested_at: new Date().toISOString(),
          qr_status: "pending_worker",
        };

        if (existing?.id) {
          const { data: upd, error: uErr } = await sb
            .from("admin_content_accounts")
            .update({
              auth_mode: "studio_session",
              meta_json: metaPatch,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existing.id)
            .select("*")
            .single();
          if (uErr) throw new Error(uErr.message);
          return { data: { account: upd }, error: null };
        }

        const { data: ins, error: iErr } = await sb
          .from("admin_content_accounts")
          .insert({
            platform: body.platform,
            account_label: `Playwright Studio (${body.platform.toUpperCase()})`,
            handle: `@froyek_${body.platform}_studio`,
            auth_mode: "studio_session",
            connection_status: "disconnected",
            meta_json: metaPatch,
          })
          .select("*")
          .single();
        if (iErr) throw new Error(iErr.message);
        return { data: { account: ins }, error: null };
      }

      throw new Error("Aksi akun tidak dikenali.");
    } catch (err) {
      return { data: null, error: err instanceof Error ? err : new Error("Gagal proses akun.") };
    }
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal memperbarui akun." },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, ...res.data });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    accountId?: string;
    authMode?: AuthMode;
    accountLabel?: string;
  };

  if (!body.accountId) {
    return NextResponse.json({ ok: false, error: "accountId wajib diisi." }, { status: 400 });
  }

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.authMode === "official_api" || body.authMode === "studio_session") {
      patch.auth_mode = body.authMode;
    }
    if (typeof body.accountLabel === "string" && body.accountLabel.trim()) {
      patch.account_label = body.accountLabel.trim();
    }
    return sb
      .from("admin_content_accounts")
      .update(patch)
      .eq("id", body.accountId)
      .select("*")
      .single();
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal update mode akun." },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true, account: res.data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const accountId = req.nextUrl.searchParams.get("id")?.trim();
  if (!accountId) {
    return NextResponse.json({ ok: false, error: "id wajib diisi." }, { status: 400 });
  }

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) =>
    sb.from("admin_content_accounts").delete().eq("id", accountId),
  );
  if (res.error) {
    return NextResponse.json({ ok: false, error: res.error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}

