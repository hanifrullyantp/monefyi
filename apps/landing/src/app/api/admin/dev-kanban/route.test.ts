import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, PATCH, POST } from "./route";
import { GET as telemetry } from "../dev-telemetry/route";
import { KanbanCreateSchema, KanbanPatchSchema } from "@/lib/readiness/devKanbanSchema";

test("every handler rejects missing bearer before returning any Dev OS data", async () => {
  const cases = [
    [GET, "GET"], [POST, "POST"], [PATCH, "PATCH"], [telemetry, "GET"],
  ] as const;
  for (const [handler, method] of cases) {
    const response = await handler(new NextRequest("http://localhost/api/admin/dev-kanban", { method }));
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("PATCH requires a timestamp and an allowlisted change", () => {
  const base = { cardCode: "07-R2", expectedUpdatedAt: "2026-12-26T00:00:00+00:00" };
  assert.equal(KanbanPatchSchema.safeParse(base).success, false);
  assert.equal(KanbanPatchSchema.safeParse({ ...base, columnStatus: "planned" }).success, true);
  assert.equal(KanbanPatchSchema.safeParse({ ...base, columnStatus: "Inbox" }).success, false);
  assert.equal(KanbanPatchSchema.safeParse({ ...base, columnStatus: "planned", org_id: "tenant" }).success, false);
  assert.equal(KanbanPatchSchema.safeParse({ ...base, targetPaths: ["src/../private"] }).success, false);
  assert.equal(KanbanCreateSchema.safeParse(base).success, false);
});
