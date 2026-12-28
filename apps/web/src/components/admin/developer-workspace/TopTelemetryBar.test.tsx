import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import TopTelemetryBar from "./TopTelemetryBar";

const baseProps = {
  overall: { score: 52, rawWeightedScore: 81, capReason: "critical blockers", criticalBlockers: 2 },
  updatedAt: "2026-12-26T12:29:08.525Z",
  view: "tree" as const,
  query: "", onView: () => {}, onQuery: () => {}, searchRef: { current: null }, docsCount: 1,
  connection: "canonical", collapsed: false, onToggle: () => {}, onBlockers: () => {},
};

describe("TopTelemetryBar", () => {
  it("visibly renders snapshot timestamp when deployment provenance is empty", () => {
    const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
    expect(html).toContain("snapshot · 2026-12-26T12:29:08.525Z");
    expect(html).not.toContain("Metadata Git belum tersedia");
  });

  it("renders a neutral Git tooltip with the branch and abbreviated SHA", () => {
    const html = renderToStaticMarkup(<TopTelemetryBar {...baseProps} branch="main" sha="abcdef123456" report={{ generatedAt: "2026-12-26T12:29:08.525Z", summary: "latest report" }} />);
    expect(html).toContain("main abcdef1");
    expect(html).toContain('title="Metadata Git tersedia · canonical · Bukti deploy API belum tersedia · 2026-12-26"');
    expect(html).not.toContain("snapshot ·");
  });
});
