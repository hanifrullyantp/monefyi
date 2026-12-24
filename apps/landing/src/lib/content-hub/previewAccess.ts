import type { SupabaseClient } from "@supabase/supabase-js";

export type PreviewFileAccessResult =
  | { ok: true }
  | { ok: false; status: 403; error: string };

export function isDriveFileRegisteredInItems(
  rows: Array<{ drive_file_id?: string | null }> | null | undefined,
  fileId: string,
): boolean {
  const clean = String(fileId || "").trim();
  if (!clean || !Array.isArray(rows)) return false;
  return rows.some((row) => String(row?.drive_file_id || "").trim() === clean);
}

export async function checkAdminPreviewFileAccess(
  supabase: SupabaseClient,
  fileId: string,
): Promise<{ data: PreviewFileAccessResult | null; error: unknown }> {
  const clean = String(fileId || "").trim();
  if (!clean) {
    return {
      data: { ok: false, status: 403, error: "File ID wajib diisi." },
      error: null,
    };
  }

  const { data, error } = await supabase
    .from("admin_content_items")
    .select("id, drive_file_id")
    .eq("drive_file_id", clean)
    .limit(1);

  if (error) {
    return { data: null, error };
  }

  if (!isDriveFileRegisteredInItems(data, clean)) {
    return {
      data: { ok: false, status: 403, error: "File tidak terdaftar pada konten admin." },
      error: null,
    };
  }

  return { data: { ok: true }, error: null };
}
