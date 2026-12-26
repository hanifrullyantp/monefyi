import type { NextRequest } from "next/server";
import ledger from "@/data/froyek-readiness.generated.json";
import report from "@/data/dev-admin-report.generated.json";
import { devOsJson, devOsOptions, requireDevOsAdmin } from "@/lib/readiness/devOsAuth";

export function resolveTelemetryGit(env: NodeJS.ProcessEnv = process.env) {
  const branch = env.VERCEL_GIT_COMMIT_REF?.trim() || null;
  const sha = env.VERCEL_GIT_COMMIT_SHA?.trim() || null;
  return { branch, sha, source: branch || sha ? "deployment" : "unavailable" as const };
}

export async function OPTIONS(req: NextRequest) { return devOsOptions(req); }

export async function GET(req: NextRequest) {
  const auth = await requireDevOsAdmin(req);
  if (auth.response) return auth.response;
  const { score, rawWeightedScore, capReason, criticalBlockers } = ledger.overall;
  const git = resolveTelemetryGit();
  const reportSnapshot = report.reports[0] ?? null;
  return devOsJson(req, {
    ok: true,
    readiness: { score, rawWeightedScore, capReason, criticalBlockers, updatedAt: ledger.updatedAt },
    git,
    deployment: process.env.VERCEL_ENV ? { environment: process.env.VERCEL_ENV } : null,
    report: reportSnapshot
      ? { count: report.reports.length, source: "canonical", generatedAt: reportSnapshot.generatedAt, summary: reportSnapshot.summary }
      : null,
  });
}
