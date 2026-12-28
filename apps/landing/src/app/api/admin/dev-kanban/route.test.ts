import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, PATCH, POST } from "./route";
import { GET as telemetry } from "../dev-telemetry/route";
import { getDevOsAllowedOrigins } from "@/lib/readiness/devOsAuth";
import { KanbanCreateSchema, KanbanPatchSchema } from "@/lib/readiness/devKanbanSchema";
import { buildCommandCenterData } from "@/lib/readiness/commandCenter";
import { mergeKanbanCards } from "../../../../../../../packages/dev-os/src/kanban";
import { cardUpdate } from "../../../../../../../packages/dev-os/src/views";

test("route CORS uses all fixed origins and configured origins without wildcard", async () => {
  const configured = getDevOsAllowedOrigins({ DEV_OS_WEB_ORIGINS: "https://admin.example, *" });
  for (const origin of [
    "https://froyek.com", "https://app.froyek.com", "https://estimator.froyek.com",
    "https://www.froyek.com", "http://localhost:5173", "http://localhost:3000",
  ]) {
    assert.ok(configured.includes(origin));
    const response = await GET(new NextRequest("http://localhost/api/admin/dev-kanban", { headers: { Origin: origin } }));
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
  assert.ok(!configured.includes("*"));
  const previous = process.env.DEV_OS_WEB_ORIGINS;
  process.env.DEV_OS_WEB_ORIGINS = "https://admin.example, *";
  try {
    const configuredResponse = await GET(new NextRequest("http://localhost/api/admin/dev-kanban", {
      headers: { Origin: "https://admin.example" },
    }));
    assert.equal(configuredResponse.headers.get("access-control-allow-origin"), "https://admin.example");
  } finally {
    if (previous === undefined) delete process.env.DEV_OS_WEB_ORIGINS;
    else process.env.DEV_OS_WEB_ORIGINS = previous;
  }
  const rejected = await GET(new NextRequest("http://localhost/api/admin/dev-kanban", {
    headers: { Origin: "https://unexpected.example" },
  }));
  assert.equal(rejected.headers.get("access-control-allow-origin"), null);
});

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

test("every canonical Kanban card can be saved on its first move", () => {
  const { ledger, snapshot } = buildCommandCenterData();
  const cards = mergeKanbanCards(ledger.modules, snapshot, []);
  assert.ok(cards.some(card => card.targetPaths.some(path => path.endsWith("/"))));
  for (const card of cards) {
    const columnStatus = card.columnStatus === "planned" ? "needs_audit" : "planned";
    const payload = KanbanCreateSchema.parse(cardUpdate(card, { columnStatus }));
    assert.equal(payload.cardCode, card.cardCode);
    assert.equal(payload.columnStatus, columnStatus);
    for (const path of card.targetPaths.filter(path => path.endsWith("/"))) {
      assert.ok(payload.targetPaths.includes(path.slice(0, -1)));
    }
  }
});
