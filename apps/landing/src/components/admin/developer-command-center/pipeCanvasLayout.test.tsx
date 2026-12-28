import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildCommandCenterData } from "@/lib/readiness/commandCenter";
import { appArtboards, buildPipeGraphs } from "../../../../../../packages/dev-os/src/pipeGraph";
import PipeGraphView from "./PipeGraphView";
import { connectionStatus, layoutAppMap, layoutPipeChains, type CanvasNode } from "./pipeCanvasLayout";

const { index, ledger, workspace } = buildCommandCenterData();
const graphs = buildPipeGraphs({ index, modules: ledger.modules, relations: ledger.relations,
  arrows: workspace.integrationArrows, workflow: workspace.workflowEdges, workflowNodes: workspace.workflowNodes });

function assertNoOverlap(nodes: CanvasNode[]) {
  for (const [i, a] of nodes.entries()) {
    for (const b of nodes.slice(i + 1)) {
      assert.ok(a.position.x + a.width! <= b.position.x || b.position.x + b.width! <= a.position.x ||
        a.position.y + a.height! <= b.position.y || b.position.y + b.height! <= a.position.y, `${a.id} bertumpuk dengan ${b.id}`);
    }
  }
}

for (const mode of ["business", "technical"] as const) {
  test(`Kanvas ${mode} merender setiap simpul dan garis dari seluruh rantai`, () => {
    const layout = layoutPipeChains(graphs[mode]);
    const html = graphs[mode].map(chain => renderToStaticMarkup(
      <PipeGraphView graphs={graphs} query="" initialMode={mode} selectedId={chain.id} onSelect={() => {}} />,
    )).join("");
    assert.equal(new Set(layout.nodes.map(node => node.id)).size, layout.nodes.length);
    assert.equal(new Set(layout.edges.map(edge => edge.id)).size, layout.edges.length);
    assertNoOverlap(layout.nodes);

    for (const chain of graphs[mode]) {
      const nodes = layout.nodes.filter(node => node.data.chain === chain);
      const edges = layout.edges.filter(edge => edge.data?.chain === chain);
      assert.deepEqual(nodes.map(node => node.data.label), chain.nodes.map(node => node.label));
      assert.equal(edges.length, chain.edges.length, chain.id);
      for (const node of nodes) assert.ok(html.includes(`data-testid="rf__node-${node.id}"`), node.id);
      for (const edge of edges) assert.ok(html.includes(`data-testid="rf__edge-${edge.id}"`), edge.id);
    }

    if (mode === "business") {
      const chain = graphs.business.find(item => item.id === "estimasi")!;
      const lastColumn = Math.max(...chain.nodes.map(node => node.column));
      assert.ok(lastColumn >= 6);
      const last = layout.nodes.find(node => node.data.chain === chain && node.data.label === chain.nodes.find(item => item.column === lastColumn)?.label);
      assert.equal(last?.data.label, "Penawaran PDF / WA");
      assert.equal(last?.position.x, Math.max(...layout.nodes.filter(node => node.data.chain === chain).map(node => node.position.x)));
      assert.ok(layout.edges.some(edge => edge.target === last?.id));
    }
  });
}

test("Peta aplikasi memakai posisi sumber, merender semua koneksi, dan menerapkan lensa", () => {
  const { nodes, edges } = layoutAppMap(graphs.connections, "", "all");
  assert.deepEqual(nodes.map(({ id, position }) => ({ id, ...position })), appArtboards.map(({ id, x, y }) => ({ id, x, y })));
  assertNoOverlap(nodes);
  assert.deepEqual(edges.map(edge => edge.id), graphs.connections.map(connection => connection.id));
  const html = renderToStaticMarkup(<PipeGraphView graphs={graphs} query="" initialMode="canvas" connections={graphs.connections} onSelect={() => {}} />);
  for (const edge of edges) assert.ok(html.includes(`data-testid="rf__edge-${edge.id}"`), edge.id);
  for (const lens of ["fe", "be"] as const) {
    const { edges } = layoutAppMap(graphs.connections, "", lens);
    assert.deepEqual(edges.map(edge => edge.data?.status), graphs.connections.map(connection => lens === "fe" ? connection.feStatus : connection.beStatus));
  }
  assert.deepEqual(layoutAppMap(graphs.connections, "", "gaps").edges.map(edge => edge.id),
    graphs.connections.filter(connection => connectionStatus(connection) !== "SIAP").map(connection => connection.id));
});

test("status kotak mengikuti garis terburuk yang terhubung dan kotak tanpa garis belum dicek", () => {
  const chain = {
    id: "status-regression", title: "Rantai status", group: "Tes", status: "SIAP" as const,
    checks: [], codePaths: [], docPaths: [],
    nodes: [
      { id: "ready", label: "Siap", column: 0 },
      { id: "partial", label: "Sebagian", column: 1 },
      { id: "unchecked", label: "Belum dicek", column: 2 },
      { id: "broken", label: "Belum nyambung", column: 3 },
      { id: "isolated", label: "Tanpa garis", column: 4 },
    ],
    edges: [
      { id: "ready", from: "ready", to: "partial", status: "SIAP" as const },
      { id: "partial", from: "partial", to: "unchecked", status: "SEBAGIAN" as const },
      { id: "unchecked", from: "unchecked", to: "broken", status: "BELUM DICEK" as const },
      { id: "broken", from: "ready", to: "broken", status: "BELUM NYAMBUNG" as const },
    ],
  };

  const { nodes } = layoutPipeChains([chain]);
  const statusByLabel = new Map(nodes.map(node => [node.data.label, node.data.status]));
  assert.equal(nodes.find(node => node.data.header)?.data.status, "SIAP");
  assert.equal(statusByLabel.get("Siap"), "BELUM NYAMBUNG");
  assert.equal(statusByLabel.get("Sebagian"), "SEBAGIAN");
  assert.equal(statusByLabel.get("Belum dicek"), "SEBAGIAN");
  assert.equal(statusByLabel.get("Belum nyambung"), "BELUM NYAMBUNG");
  assert.equal(statusByLabel.get("Tanpa garis"), "BELUM DICEK");
});
