import assert from "node:assert/strict";
import test from "node:test";
import { createDevOsClient, KanbanConflictError } from "../../../../../packages/dev-os/src/client";
import { buildFixPrompt, promptCard } from "../../../../../packages/dev-os/src/fixPrompt";
import type { KanbanCard } from "../../../../../packages/dev-os/src/kanban";
import { KanbanCreateSchema, KanbanPatchSchema } from "./devKanbanSchema";

const stamp = "2026-12-26T01:00:00.000Z";
const draft = {
  id: "test-fix", title: "Regression de persistensi", moduleCode: "07", layer: "system",
  context: "Bukti uji lokal", evidence: "Sumber terindeks",
  targetPaths: ["apps/landing/src/app/admin/readiness/page.tsx"], docPaths: [],
  acceptanceCriteria: ["Simpan kembali versi yang benar"], team: "team_1", mode: "Code",
  notes: "Periksa konteks admin", priority: "P1_MVP",
} as const;
const promptDraft = { ...draft, targetPaths: [...draft.targetPaths], docPaths: [], acceptanceCriteria: [...draft.acceptanceCriteria] };

test("prompt lengkap valid untuk POST dan PATCH Kanban", () => {
  const input = promptCard(promptDraft, "test-fix");
  assert.equal(input.agentExecutionPrompt, buildFixPrompt(promptDraft));
  assert.match(input.agentExecutionPrompt, /node scripts\/dev-admin-report\.mjs --verify-auto$/);
  assert.ok(KanbanCreateSchema.safeParse(input).success);
  assert.ok(KanbanPatchSchema.safeParse({ cardCode: input.cardCode, expectedUpdatedAt: stamp, agentExecutionPrompt: input.agentExecutionPrompt }).success);
});

test("simpan prompt memerlukan sesi terverifikasi, mendukung draf offline, dan meneruskan 409", async t => {
  const session = { id: "test-admin", token: "test-token" };
  const client = createDevOsClient({ url: "https://example.test", session: async () => session, verify: async () => session,
    modules: [], snapshot: [], reports: { reports: [] } });
  const data = new Map<string, string>();
  let status = 503;
  const requests: Array<{ method?: string; body: Record<string, unknown> }> = [];
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    requests.push({ method: options.method, body: JSON.parse(String(options.body)) });
    return Response.json({ ok: false }, { status });
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  try {
    const base: KanbanCard = { ...promptCard(promptDraft, "test-fix"), source: "supabase", updatedAt: stamp };
    const newer = buildFixPrompt({ ...promptDraft, notes: "Draf offline" });
    const patch = { cardCode: base.cardCode, expectedUpdatedAt: stamp, agentExecutionPrompt: newer };
    const offline = await client.saveDeveloperAction(patch, { base });
    assert.equal(offline.connection, "local");
    assert.equal(offline.card.agentExecutionPrompt, newer);
    assert.equal(offline.card.remoteUpdatedAt, stamp);
    status = 409;
    await assert.rejects(client.saveDeveloperAction({ ...patch, expectedUpdatedAt: offline.card.updatedAt! }, { base: offline.card }), KanbanConflictError);
    assert.deepEqual(requests.map(request => [request.method, request.body.expectedUpdatedAt]), [["PATCH", stamp], ["PATCH", stamp]]);
    assert.equal(JSON.parse([...data.values()][0])[0].agentExecutionPrompt, newer);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
