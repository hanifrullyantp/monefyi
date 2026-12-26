import { afterEach, describe, expect, it, vi } from "vitest";
import ledger from "@froyek-readiness";
import snapshot from "@froyek-kanban-snapshot";
import { kanbanColumns, kanbanStatuses, mergeKanbanCards, type KanbanCard } from "../../../../packages/dev-os/src/kanban";
import { createDevOsClient, KanbanConflictError } from "../../../../packages/dev-os/src/client";

afterEach(() => vi.unstubAllGlobals());

describe("Dev OS Kanban", () => {
  const snapshotCards = snapshot.cards as Parameters<typeof mergeKanbanCards>[1];

  it("includes every open ledger item and the snapshot card", () => {
    const cards = mergeKanbanCards(ledger.modules, snapshotCards, []);
    const codes = new Set(cards.map(card => card.cardCode));
    for (const module of ledger.modules) {
      for (const item of module.remainingItems) expect(codes.has(item.id)).toBe(true);
    }
    for (const item of snapshotCards) expect(codes.has(item.cardCode)).toBe(true);
  });

  it("retains all database statuses and gives the persisted row precedence", () => {
    const original = mergeKanbanCards(ledger.modules, snapshotCards, [])[0];
    for (const columnStatus of kanbanStatuses) {
      const persisted: KanbanCard = { ...original, source: "supabase", columnStatus };
      const cards = mergeKanbanCards(ledger.modules, snapshotCards, [persisted]);
      expect(cards.filter(card => card.cardCode === persisted.cardCode)).toEqual([persisted]);
      expect(kanbanColumns.filter(column => column.statuses.includes(columnStatus))).toHaveLength(1);
    }
    expect(kanbanColumns.find(column => column.label === "IN PROGRESS")?.statuses).toEqual(["planned", "in_progress"]);
  });

  function makeClient() {
    const subject = { id: "test-admin", token: "test-session" };
    const verify = vi.fn(async () => subject);
    const fetch = vi.fn<typeof globalThis.fetch>();
    const values = new Map<string, string>();
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    };
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("localStorage", storage);
    const client = createDevOsClient({
      url: "",
      session: async () => subject,
      verify,
      modules: ledger.modules,
      snapshot: snapshotCards,
      reports: { reports: [] },
    });
    return { client, fetch, verify, storage };
  }

  it("persists and reloads local cards under the verified admin's key during an outage", async () => {
    const { client, fetch, verify, storage } = makeClient();
    fetch.mockImplementation(async () => new Response(null, { status: 503 }));
    const original = (await client.loadDeveloperActions()).cards[0];
    const { updatedAt: _timestamp, source: _source, ...input } = original;
    const saved = await client.saveDeveloperAction({ ...input, columnStatus: "planned" });
    expect(saved).toMatchObject({ connection: "local", card: { columnStatus: "planned", source: "local" } });
    expect(storage.setItem).toHaveBeenCalledWith("froyek.dev-os.kanban.v3.test-admin", expect.any(String));
    expect(verify).toHaveBeenCalledOnce();
    const reloaded = await client.loadDeveloperActions();
    expect(reloaded.connection).toBe("local");
    expect(reloaded.cards).toContainEqual(saved.card);
  });

  it("surfaces PATCH conflicts without falling back to local storage", async () => {
    const { client, fetch, verify, storage } = makeClient();
    fetch.mockResolvedValue(Response.json({ ok: false, error: "Kartu telah berubah." }, { status: 409 }));
    await expect(client.saveDeveloperAction({
      cardCode: "07-R2",
      expectedUpdatedAt: "2026-12-26T00:00:00Z",
      columnStatus: "planned",
    })).rejects.toThrow(KanbanConflictError);
    expect(fetch).toHaveBeenCalledWith("/api/admin/dev-kanban", expect.objectContaining({ method: "PATCH" }));
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });
});
