import { timingSafeSecretEqual } from "./vaultCrypto";

export function isContentTickCronRequest(
  req: { headers: { get(name: string): string | null } },
  env: Record<string, string | undefined> = process.env,
): boolean {
  const authorization = req.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) return false;

  const presented = authorization.slice("Bearer ".length).trim();
  if (!presented) return false;

  const acceptedSecrets = [env.CONTENT_CRON_SECRET, env.CRON_SECRET]
    .map((secret) => secret?.trim())
    .filter((secret): secret is string => Boolean(secret));

  return acceptedSecrets.some((secret) => timingSafeSecretEqual(presented, secret));
}
