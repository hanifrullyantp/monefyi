import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TopTelemetryBar from "./TopTelemetryBar";

const baseProps = {
  overall: { score: 52, rawWeightedScore: 81, capReason: "critical blockers", criticalBlockers: 2 },
  updatedAt: "2026-12-26T12:29:08.525Z",
  view: "tree" as const,
  onView: () => {}, onQuery: () => {}, searchRef: { current: null }, docsCount: 1,
  connection: "canonical", collapsed: false, onToggle: () => {}, onBlockers: () => {},
};

test("visibly renders snapshot timestamp when deployment provenance is empty", () => {
  const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
  assert.match(html, /snapshot · 2026-12-26T12:29:08\.525Z/);
  assert.doesNotMatch(html, /Metadata Git belum tersedia/);
});

test("renders a neutral Git tooltip with the branch and abbreviated SHA", () => {
  const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} branch="main" sha="abcdef123456" report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
  assert.match(html, /main abcdef1/);
  assert.match(html, /title="Metadata Git tersedia"/);
  assert.doesNotMatch(html, /snapshot ·/);
});
