import { execFile } from "node:child_process";
import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const execFileAsync = promisify(execFile);

function parseSha(value?: string) {
  return value && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value) && !/^0+$/.test(value) ? value : null;
}

function parseBranch(value?: string) {
  if (!value || value === "HEAD" || value.startsWith("-") || value.endsWith(".") ||
      /[\s\u0000-\u001f\u007f~^:?*\[\\]|\.\.|@\{/.test(value) ||
      value.split("/").some(part => !part || part.startsWith(".") || part.endsWith(".lock"))) return null;
  return value;
}

export async function resolveTelemetryGit(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()) {
  const branch = parseBranch(env.VERCEL_GIT_COMMIT_REF?.trim());
  const sha = parseSha(env.VERCEL_GIT_COMMIT_SHA?.trim());
  if (branch || sha) return { branch, sha, source: "deployment" as const };

  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--show-toplevel", "HEAD", "--symbolic-full-name", "HEAD"], {
      cwd,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        GIT_TERMINAL_PROMPT: "0",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? undefined : "/dev/null",
      },
      timeout: 500,
      maxBuffer: 8 * 1024,
    });
    const [root, commit, ref] = stdout.split(/\r?\n/);
    const localSha = parseSha(commit);
    if (root && localSha) {
      const location = await realpath(cwd);
      if (location === root || location === join(root, "apps", "landing")) {
        // Avoid reporting an unrelated parent checkout if the app runs without its own repository.
        await access(join(root, "packages", "dev-os", "src", "kanban.ts"));
        const localBranch = ref?.startsWith("refs/heads/") ? parseBranch(ref.slice("refs/heads/".length)) : null;
        return { branch: localBranch, sha: localSha, source: "local" as const };
      }
    }
  } catch {
    // Git and the checkout are optional at runtime.
  }
  return { branch: null, sha: null, source: "unavailable" as const };
}

const reportSnapshotSchema = z.object({ schemaVersion: z.literal(1), reports: z.array(z.unknown()) });
const reportEntrySchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().trim().min(1),
  track: z.literal("E"),
  actor: z.string().trim().min(1),
  generatedAt: z.string().datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value))),
  summary: z.string().trim().min(1),
});

export function getTelemetryReport(input: unknown) {
  const snapshot = reportSnapshotSchema.safeParse(input);
  if (!snapshot.success) return null;

  let latest: z.infer<typeof reportEntrySchema> | undefined;
  let count = 0;
  for (const entry of snapshot.data.reports) {
    const result = reportEntrySchema.safeParse(entry);
    if (!result.success) continue;
    count++;
    if (!latest || Date.parse(result.data.generatedAt) > Date.parse(latest.generatedAt)) latest = result.data;
  }
  return latest ? { count, source: "canonical" as const, generatedAt: latest.generatedAt, summary: latest.summary } : null;
}
