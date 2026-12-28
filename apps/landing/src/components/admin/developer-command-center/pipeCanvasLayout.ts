import { Position, type Edge, type Node, type XYPosition } from "@xyflow/react";
import { appArtboards, type AppArtboard, type AppConnection } from "../../../../../../packages/dev-os/src/pipeGraph";
import { matchesText, type PipeChain, type PipeStatus } from "../../../../../../packages/dev-os/src/views";

export type Mode = "business" | "technical" | "canvas";
export type Lens = "all" | "fe" | "be" | "gaps";
export type CanvasTarget = { type: "connection"; item: AppConnection } | { type: "artboard"; item: AppArtboard };

export const statusLabel: Record<PipeStatus, string> = {
  SIAP: "Siap", SEBAGIAN: "Sebagian", "BELUM NYAMBUNG": "Belum nyambung", "BELUM DICEK": "Belum dicek",
};

type CardData = {
  label: string;
  detail?: string;
  status: PipeStatus;
  chain?: PipeChain;
  board?: AppArtboard;
  header?: boolean;
  isolated?: boolean;
  active?: boolean;
};

export type CanvasNode = Node<CardData, "pipe">;
export type CanvasEdge = Edge<{
  title: string;
  status: PipeStatus;
  chain?: PipeChain;
  connection?: AppConnection;
  labelPosition?: XYPosition;
  both?: boolean;
}>;
type Layout = { nodes: CanvasNode[]; edges: CanvasEdge[] };

const nodeWidth = 240;
const nodeHeight = 104;
const columnStep = 340;
const rowStep = 128;
const graphId = (...parts: string[]) => parts.map(encodeURIComponent).join(":");

function card(width: number, height: number) {
  return {
    width, height, measured: { width, height },
    handles: [
      { position: Position.Top, x: width / 2, y: 0 },
      { position: Position.Right, x: width, y: height / 2 },
      { position: Position.Bottom, x: width / 2, y: height },
      { position: Position.Left, x: 0, y: height / 2 },
    ].flatMap(handle => (["source", "target"] as const).map(type => ({
      ...handle, id: handle.position, type, width: 0, height: 0,
    }))),
  };
}

export function edgeHandles(from: CanvasNode, to: CanvasNode, start: XYPosition, end: XYPosition, reverse: boolean) {
  const x = end.x + (to.width ?? 0) / 2 - start.x - (from.width ?? 0) / 2;
  const y = end.y + (to.height ?? 0) / 2 - start.y - (from.height ?? 0) / 2;
  if (reverse) return x < 0 ? { sourceHandle: "top", targetHandle: "top" } : { sourceHandle: "bottom", targetHandle: "bottom" };
  if (Math.abs(y) > Math.abs(x)) return y < 0 ? { sourceHandle: "top", targetHandle: "bottom" } : { sourceHandle: "bottom", targetHandle: "top" };
  return x < 0 ? { sourceHandle: "left", targetHandle: "right" } : { sourceHandle: "right", targetHandle: "left" };
}

export function layoutPipeChains(chains: readonly PipeChain[], aspect = 1): Layout {
  const tiles = chains.map(layoutChain);
  const gap = 112;
  let bestScale = 0;
  let best: XYPosition[] = [];
  // Try row counts indirectly through the column count; score the packed bounds
  // against the actual viewport, including chains with very different sizes.
  for (let columns = 1; columns <= tiles.length; columns++) {
    const origins: XYPosition[] = [];
    let width = 0;
    let y = 0;
    for (let start = 0; start < tiles.length; start += columns) {
      const row = tiles.slice(start, start + columns);
      let x = 0;
      for (const tile of row) {
        origins.push({ x, y });
        x += tile.width + gap;
      }
      width = Math.max(width, x - gap);
      y += Math.max(...row.map(tile => tile.height)) + gap;
    }
    const scale = Math.min(aspect / width, 1 / (y - gap));
    if (scale > bestScale) {
      bestScale = scale;
      best = origins;
    }
  }
  return {
    nodes: tiles.flatMap(({ nodes }, index) => nodes.map(node => ({
      ...node, position: { x: node.position.x + best[index].x, y: node.position.y + best[index].y },
    }))),
    edges: tiles.flatMap(tile => tile.edges),
  };
}

function layoutChain(chain: PipeChain) {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
    nodes.push({
      id: graphId("judul", chain.id), type: "pipe", position: { x: 0, y: 0 }, width: 340, height: 48, measured: { width: 340, height: 48 },
      draggable: false, selectable: false, focusable: false, data: { label: chain.title, status: chain.status, header: true },
    });
    const rows = new Map<number, number>();
    const positions = new Map<string, CanvasNode>();
    const connected = new Set(chain.edges.flatMap(edge => [edge.from, edge.to]));
    const nodeStatuses = new Map<string, PipeStatus>();
    const statusSeverity: Record<PipeStatus, number> = {
      SIAP: 0, "BELUM DICEK": 1, SEBAGIAN: 2, "BELUM NYAMBUNG": 3,
    };
    for (const item of chain.nodes) {
      const row = rows.get(item.column) ?? 0;
      rows.set(item.column, row + 1);
      const node: CanvasNode = {
        id: graphId("kotak", chain.id, item.id), type: "pipe", ...card(nodeWidth, nodeHeight),
        position: { x: item.column * columnStep, y: 56 + row * rowStep },
        data: { label: item.label, detail: item.detail, status: "BELUM DICEK", chain, isolated: !connected.has(item.id) },
      };
      nodes.push(node);
      positions.set(item.id, node);
    }
    chain.edges.forEach((edge, index) => {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (from && to) edges.push({
        id: graphId("garis", chain.id, edge.id, String(index)), source: from.id, target: to.id,
        data: { status: edge.status, chain, both: edge.both, title: `${from.data.label} → ${to.data.label}` },
      });
      if (from && to) {
        for (const node of [from, to]) {
          const current = nodeStatuses.get(node.id) ?? "SIAP";
          if (statusSeverity[edge.status] > statusSeverity[current]) nodeStatuses.set(node.id, edge.status);
          else if (!nodeStatuses.has(node.id)) nodeStatuses.set(node.id, current);
        }
      }
    });
    for (const node of nodes) {
      if (!node.data.header) node.data.status = nodeStatuses.get(node.id) ?? "BELUM DICEK";
    }
  return {
    nodes, edges,
    width: Math.max(...nodes.map(node => node.position.x + node.width!)),
    height: Math.max(...nodes.map(node => node.position.y + node.height!)),
  };
}

export function connectionStatus(connection: AppConnection): PipeStatus {
  const statuses = [connection.feStatus, connection.beStatus];
  if (statuses.includes("BELUM NYAMBUNG")) return "BELUM NYAMBUNG";
  if (statuses.includes("SEBAGIAN")) return "SEBAGIAN";
  return statuses.every(status => status === "SIAP") ? "SIAP" : "BELUM DICEK";
}

export function layoutAppMap(connections: readonly AppConnection[], query: string, lens: Lens): Layout {
  const matched = new Set(appArtboards.filter(board =>
    matchesText([query], [board.id, board.label, board.title, board.route, board.moduleCode, ...board.features]),
  ).map(board => board.id));
  const visible = connections.filter(connection =>
    (lens !== "gaps" || connectionStatus(connection) !== "SIAP") && (
      matched.has(connection.from) || matched.has(connection.to) || matchesText([query], [
        connection.id, connection.title, connection.protocol, connection.evidence, connection.feStatus, connection.beStatus, ...connection.paths,
      ])
    ));
  const connected = new Set(visible.flatMap(connection => [connection.from, connection.to]));
  const nodes: CanvasNode[] = appArtboards.filter(board => matched.has(board.id) || connected.has(board.id)).map(board => {
    const port = connections.find(item => item.from === board.id || item.to === board.id);
    return {
      id: board.id, type: "pipe", position: { x: board.x, y: board.y }, ...card(board.w, board.h),
      data: {
        label: board.label, detail: board.route, board,
        status: port ? lens === "fe" ? port.feStatus : lens === "be" ? port.beStatus : connectionStatus(port) : "BELUM DICEK",
      },
    };
  });
  const positions = new Map(nodes.map(node => [node.id, node]));
  const edges = visible.flatMap(connection => {
    const from = positions.get(connection.from);
    const to = positions.get(connection.to);
    return from && to ? [{ id: connection.id, source: from.id, target: to.id, data: {
      title: connection.title, connection, status: lens === "fe" ? connection.feStatus : lens === "be" ? connection.beStatus : connectionStatus(connection),
    } }] : [];
  });
  return { nodes, edges };
}
