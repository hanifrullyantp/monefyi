import { requireEngineAuth } from "@/lib/auth/adminGuard";
import { extractBearerToken, getSupabaseServerClient } from "@/lib/supabase/server";
import { readVaultPlaintext, timingSafeSecretEqual } from "./vaultCrypto";

export type ContentAdminAuth =
  | {
      ok: true;
      via: "admin" | "cron" | "worker";
      email?: string;
      accessToken: string | null;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export async function requireContentAdmin(
  req: Request,
  opts: { allowCronOrWorker?: boolean } = {},
): Promise<ContentAdminAuth> {
  const accessToken = extractBearerToken(req);
  const authRes = await requireEngineAuth(req, {
    allowCron: Boolean(opts.allowCronOrWorker),
  });

  if (authRes.ok) {
    return {
      ok: true,
      via: authRes.via,
      email: authRes.email,
      accessToken,
    };
  }

  if (opts.allowCronOrWorker) {
    const workerHeader =
      req.headers.get("x-mcp-worker-token")?.trim() ||
      (accessToken && !accessToken.includes(".") ? accessToken : "");
    if (workerHeader) {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        const storedWorkerToken = await readVaultPlaintext(supabase, "mcp_worker_token");
        if (storedWorkerToken && timingSafeSecretEqual(workerHeader, storedWorkerToken)) {
          return { ok: true, via: "worker", accessToken: null };
        }
      }
    }
  }

  return {
    ok: false,
    status: authRes.status,
    error: authRes.error,
  };
}

