import assert from "node:assert/strict";
import test from "node:test";
import { getModuleHistory, type ReadinessHistoryChangelogEntry } from "./readinessHistory.ts";

test("getModuleHistory menggabungkan changelog modul dan agentHistory, dedup, terbaru di atas", () => {
  const changelog: ReadinessHistoryChangelogEntry[] = [
    {
      date: "2026-12-20",
      moduleCode: "03",
      agent: "Agent A",
      summary: "Perubahan 20",
      scoreAfter: 60,
    },
    {
      date: "2026-12-21",
      moduleCode: "03",
      agent: "Agent B",
      summary: "Perubahan 21",
      scoreAfter: 64,
    },
    {
      date: "2026-12-22",
      moduleCode: "01",
      agent: "Agent Lain",
      summary: "Modul lain",
      scoreAfter: 80,
    },
  ];
  const module = {
    code: "03",
    agentHistory: [
      {
        date: "2026-12-20",
        agent: "Agent A",
        summary: "Perubahan 20",
        scoreAfter: 60,
      },
      {
        date: "2026-12-18",
        agent: "Agent C",
        summary: "Perubahan 18",
        scoreAfter: 50,
      },
    ],
  };

  const history = getModuleHistory(changelog, module);

  assert.deepEqual(
    history.map((entry) => entry.date),
    ["2026-12-21", "2026-12-20", "2026-12-18"],
  );
  assert.equal(history.length, 3);
  assert.equal(history.filter((entry) => entry.summary === "Perubahan 20").length, 1);
  assert.equal(history.some((entry) => entry.summary === "Modul lain"), false);
});

test("getModuleHistory menangani changelog/agentHistory kosong atau tidak terdefinisi", () => {
  assert.deepEqual(getModuleHistory(undefined, { code: "03" }), []);
  assert.deepEqual(getModuleHistory([], { code: "03", agentHistory: [] }), []);
});

test("getModuleHistory mempertahankan scoreAfter hanya bila tersedia", () => {
  const history = getModuleHistory(
    [
      {
        date: "2026-12-20",
        moduleCode: "01",
        agent: "Agent A",
        summary: "Tanpa skor",
      },
    ],
    { code: "01" },
  );

  assert.deepEqual(history, [
    {
      date: "2026-12-20",
      agent: "Agent A",
      summary: "Tanpa skor",
    },
  ]);
  assert.equal("scoreAfter" in history[0], false);
});
