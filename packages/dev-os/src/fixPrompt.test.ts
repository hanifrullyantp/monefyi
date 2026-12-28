import assert from "node:assert/strict";
import test from "node:test";
import { buildMasterMvpOrchestratorPrompt } from "./fixPrompt";

const modules = [
  { code: "02", remainingItems: [] },
  { code: "04", remainingItems: [] },
];
const nodes = [
  { id: "studio", label: "Studio 3D", column: 0 },
  { id: "kitchen", label: "Kitchen Set", column: 1 },
  { id: "quote", label: "Penawaran", column: 2 },
];
const edges = [
  { id: "studio-kitchen", from: "studio", to: "kitchen", status: "BELUM DICEK" as const, moduleCode: "02" },
  { id: "kitchen-quote", from: "kitchen", to: "quote", status: "BELUM NYAMBUNG" as const, moduleCode: "04", moduleCodes: ["02", "04"] },
];

test("filter modul mencakup edge yang dimiliki modul tersebut", () => {
  const prompt = buildMasterMvpOrchestratorPrompt({
    scope: "module", moduleCode: "02", modules, nodes, edges, cards: [],
  });
  assert.match(prompt, /Studio 3D → Kitchen Set/);
  assert.match(prompt, /Kitchen Set → Penawaran/);
});

test("broken pipeline menyertakan edge yang belum diperiksa", () => {
  const prompt = buildMasterMvpOrchestratorPrompt({
    scope: "broken_pipeline", modules, nodes, edges, cards: [],
  });
  assert.match(prompt, /Studio 3D → Kitchen Set \[BELUM DICEK\]/);
});
