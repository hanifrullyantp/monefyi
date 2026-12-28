import { buildCommandCenterData, readCommandCenterDocument, searchCommandCenterDocuments } from "@/lib/readiness/commandCenter";
import { devOsJson, devOsOptions, requireDevOsAdmin } from "@/lib/readiness/devOsAuth";

export const runtime = "nodejs";

export function OPTIONS(req: Request) {
  return devOsOptions(req);
}

export async function GET(req: Request) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;

  const { searchParams } = new URL(req.url);
  const path = searchParams.get("doc");
  if (path !== null) {
    const content = readCommandCenterDocument(path);
    if (content === undefined) return devOsJson(req, { ok: false, error: "Dokumen tidak tersedia." }, 404);
    return devOsJson(req, { ok: true, content });
  }

  const queries = searchParams.getAll("q");
  if (queries.length) return devOsJson(req, { ok: true, paths: searchCommandCenterDocuments(queries) });
  return devOsJson(req, { ok: true, data: buildCommandCenterData() });
}
