import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TopTelemetryBar from "./TopTelemetryBar";

const baseProps = {
  criticalBlockers: 2,
  updatedAt: "2026-12-26T12:29:08.525Z",
  view: "tree" as const,
  onView: () => {}, onQuery: () => {}, searchRef: { current: null },
  connection: "Cuplikan data", collapsed: false, onToggle: () => {},
};

test("visibly renders snapshot timestamp when deployment provenance is empty", () => {
  const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
  assert.match(html, /Cuplikan · 2026-12-26T12:29:08\.525Z/);
  assert.doesNotMatch(html, /Metadata Git belum tersedia/);
});

test("renders a neutral Git tooltip with the branch and abbreviated SHA", () => {
  const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} branch="main" sha="abcdef123456" report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
  assert.match(html, /main abcdef1/);
  assert.match(html, /Metadata Git tersedia/);
  assert.doesNotMatch(html, /Cuplikan ·/);
});
