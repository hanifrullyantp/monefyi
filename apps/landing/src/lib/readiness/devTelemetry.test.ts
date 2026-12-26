import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getTelemetryReport, resolveTelemetryGit } from "./devTelemetry";

test("deployment metadata takes precedence and is never mixed with checkout metadata", async () => {
  const sha = "a".repeat(40);
  assert.deepEqual(await resolveTelemetryGit({ VERCEL_GIT_COMMIT_REF: " release/candidate ", VERCEL_GIT_COMMIT_SHA: sha }), {
    branch: "release/candidate", sha, source: "deployment",
  });
  assert.deepEqual(await resolveTelemetryGit({ VERCEL_GIT_COMMIT_REF: "main\nsecret", VERCEL_GIT_COMMIT_SHA: sha }), {
    branch: null, sha, source: "deployment",
  });
});

test("local fallback pins metadata to the checkout, including detached HEAD and Git absence", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dev-telemetry-"));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  const git = (...args: string[]) => execFileSync("git", args, {
    cwd,
    env: {
      NODE_ENV: process.env.NODE_ENV,
      PATH: process.env.PATH,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: process.platform === "win32" ? undefined : "/dev/null",
    },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const unavailable = { branch: null, sha: null, source: "unavailable" };
  assert.deepEqual(await resolveTelemetryGit({ VERCEL_GIT_COMMIT_SHA: "garbage" }, cwd), unavailable);

  const landing = join(cwd, "apps", "landing");
  const shared = join(cwd, "packages", "dev-os", "src");
  await mkdir(landing, { recursive: true });
  await mkdir(shared, { recursive: true });
  await writeFile(join(shared, "kanban.ts"), "");
  git("init", "-b", "local/dev-telemetry");
  git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "Test checkout");
  const sha = git("rev-parse", "HEAD");
  assert.deepEqual(await resolveTelemetryGit({}, landing), { branch: "local/dev-telemetry", sha, source: "local" });
  assert.deepEqual(await resolveTelemetryGit({}, shared), unavailable);
  git("checkout", "--detach", "HEAD");
  assert.deepEqual(await resolveTelemetryGit({}, cwd), { branch: null, sha, source: "local" });
});

test("only valid canonical snapshot entries count; newest date wins regardless of ID order", () => {
  const entry = { schemaVersion: 1, track: "E", actor: "Agent", id: "first", generatedAt: "2026-12-26T04:30:00Z", summary: "older" };
  const newest = { ...entry, id: "second", generatedAt: "2026-12-26T07:00:00+02:00", summary: "newest" };
  assert.equal(getTelemetryReport({ reports: [entry] }), null);
  assert.equal(getTelemetryReport({ schemaVersion: 1, reports: [{ ...entry, track: "C" }] }), null);
  assert.deepEqual(getTelemetryReport({
    schemaVersion: 1, reports: [entry, { ...entry, generatedAt: "2026-99-99", summary: "bad" }, newest],
  }), { count: 2, source: "canonical", generatedAt: newest.generatedAt, summary: newest.summary });
});
