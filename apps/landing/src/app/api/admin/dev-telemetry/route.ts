import type { NextRequest } from "next/server";
import ledger from "@/data/froyek-readiness.generated.json";
import report from "@/data/dev-admin-report.generated.json";
import { devOsJson, devOsOptions, requireDevOsAdmin } from "@/lib/readiness/devOsAuth";

export async function OPTIONS(req: NextRequest) { return devOsOptions(req); }

export async function GET(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const { score, rawWeightedScore, capReason, criticalBlockers } = ledger.overall;
  return devOsJson(req, {
    ok: true,
    readiness: { score, rawWeightedScore, capReason, criticalBlockers, updatedAt: ledger.updatedAt },
    git: { branch: process.env.VERCEL_GIT_COMMIT_REF ?? null, sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null },
    deployment: process.env.VERCEL_ENV ? { environment: process.env.VERCEL_ENV } : null,
    report: report.reports.length ? { count: report.reports.length, source: "canonical" } : null,
  });
}
