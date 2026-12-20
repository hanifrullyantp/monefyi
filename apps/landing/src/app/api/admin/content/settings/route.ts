import { NextRequest, NextResponse } from "next/server";
import { requireContentAdmin } from "@/lib/content-hub/contentAdminAuth";
import { parseServiceAccountCredentials } from "@/lib/content-hub/googleDriveClient";
import { normalizeDriveFolderId } from "@/lib/content-hub/schema";
import {
  listVaultHintsWithEnv,
  VAULT_SECRET_KEYS,
  writeVaultPlaintext,
  type VaultSecretKey,
} from "@/lib/content-hub/vaultCrypto";
import { runWithSupabaseFallback } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const auth = await requireContentAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => ({}))) as {
    settings?: {
      drive_root_folder_name?: string;
      drive_root_folder_id?: string;
      drive_poll_interval_min?: number;
      queue_paused?: boolean;
      wib_slots?: string[];
    };
    vaultSecrets?: Partial<Record<VaultSecretKey, string>>;
  };

  let extractedServiceAccountEmail: string | null = null;
  if (body.vaultSecrets?.gdrive_service_account_json?.trim()) {
    try {
      const creds = parseServiceAccountCredentials(body.vaultSecrets.gdrive_service_account_json);
      extractedServiceAccountEmail = creds.client_email;
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : "JSON Service Account Google Drive tidak valid.",
        },
        { status: 400 },
      );
    }
  }

  const res = await runWithSupabaseFallback(auth.accessToken, async (sb) => {
    const updatePatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.settings) {
      if (typeof body.settings.drive_root_folder_name === "string") {
        updatePatch.drive_root_folder_name =
          body.settings.drive_root_folder_name.trim() || "Froyek_Content_Hub_2026";
      }
      if (typeof body.settings.drive_root_folder_id === "string") {
        updatePatch.drive_root_folder_id = normalizeDriveFolderId(body.settings.drive_root_folder_id);
      }
      if (typeof body.settings.drive_poll_interval_min === "number") {
        updatePatch.drive_poll_interval_min = Math.max(
          1,
          Math.min(1440, Math.round(body.settings.drive_poll_interval_min)),
        );
      }
      if (typeof body.settings.queue_paused === "boolean") {
        updatePatch.queue_paused = body.settings.queue_paused;
      }
      if (Array.isArray(body.settings.wib_slots) && body.settings.wib_slots.length > 0) {
        updatePatch.wib_slots = body.settings.wib_slots;
      }
    }
    if (extractedServiceAccountEmail) {
      updatePatch.drive_service_account_email = extractedServiceAccountEmail;
    }

    const { data: updatedSettings, error: settingsErr } = await sb
      .from("admin_content_settings")
      .upsert({ id: "default", ...updatePatch }, { onConflict: "id" })
      .select("*")
      .single();

    if (settingsErr) {
      return { data: null, error: settingsErr };
    }

    const savedSecretKeys: string[] = [];
    if (body.vaultSecrets && typeof body.vaultSecrets === "object") {
      for (const k of VAULT_SECRET_KEYS) {
        const val = body.vaultSecrets[k];
        if (typeof val === "string" && val.trim().length > 0) {
          const w = await writeVaultPlaintext(sb, k, val.trim());
          if (!w.ok) {
            return { data: null, error: new Error(w.error || `Gagal simpan vault ${k}`) };
          }
          savedSecretKeys.push(k);
        }
      }
    }

    const vaultHints = await listVaultHintsWithEnv(sb);
    return {
      data: { settings: updatedSettings, vaultHints, savedSecretKeys },
      error: null,
    };
  });

  if (res.error || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error?.message || "Gagal menyimpan pengaturan." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, ...res.data });
}

