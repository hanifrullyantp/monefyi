import type { NextRequest } from "next/server";
import ledger from "@/data/froyek-readiness.generated.json";
import report from "@/data/dev-admin-report.generated.json";
import { devOsJson, devOsOptions, requireDevOsAdmin } from "@/lib/readiness/devOsAuth";
import { getTelemetryReport, resolveTelemetryGit } from "@/lib/readiness/devTelemetry";

export const runtime = "nodejs";

export async function OPTIONS(req: NextRequest) { return devOsOptions(req); }

export async function GET(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const { score, rawWeightedScore, capReason, criticalBlockers } = ledger.overall;
  const git = await resolveTelemetryGit();
  const environment = process.env.VERCEL_ENV;
  return devOsJson(req, {
    ok: true,
    readiness: { score, rawWeightedScore, capReason, criticalBlockers, updatedAt: ledger.updatedAt },
    git,
    deployment: environment === "production" || environment === "preview" || environment === "development"
      ? { environment }
      : null,
    report: getTelemetryReport(report),
  });
}
