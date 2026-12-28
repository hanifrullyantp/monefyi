import React, { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Background, BaseEdge, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, getSmoothStepPath, getViewportForBounds, useReactFlow, useViewportStore, type AriaLabelConfig, type EdgeProps, type NodeProps, type OnNodesChange, type XYPosition } from "@xyflow/react";
import type { PipeChain, PipeStatus } from "../../../../../../packages/dev-os/src/views";
import { edgeHandles, statusLabel, type CanvasEdge, type CanvasNode, type CanvasTarget } from "./pipeCanvasLayout";

const ink: Record<PipeStatus, string> = {
  SIAP: "var(--os-green)", SEBAGIAN: "var(--os-amber)", "BELUM NYAMBUNG": "var(--os-rose)", "BELUM DICEK": "var(--os-muted)",
};
const dash: Record<PipeStatus, string | undefined> = {
  SIAP: undefined, SEBAGIAN: "10 5", "BELUM NYAMBUNG": "11 4 2 4", "BELUM DICEK": "2 5",
};
const aria: Partial<AriaLabelConfig> = {
  "node.a11yDescription.default": "Tekan Enter atau Spasi untuk membuka. Gunakan tombol panah untuk menggeser kotak yang dipilih.",
  "node.a11yDescription.ariaLiveMessage": ({ x, y }) => `Posisi kotak: x ${x}, y ${y}.`,
  "edge.a11yDescription.default": "Tekan Enter atau Spasi untuk memeriksa sambungan.",
  "controls.ariaLabel": "Kontrol kanvas",
  "controls.zoomIn.ariaLabel": "Perbesar",
  "controls.zoomOut.ariaLabel": "Perkecil",
  "controls.fitView.ariaLabel": "Pas ke layar",
  "minimap.ariaLabel": "Peta mini",
};
const overviewMinZoom = .002;
const focusMinZoom = .8;
const viewportPadding = 16;
const handlePositions = [Position.Top, Position.Right, Position.Bottom, Position.Left];

function PipeCard({ data }: NodeProps<CanvasNode>) {
  return <div className="pipe-card" data-status={data.status} data-active={data.active} data-header={data.header}>
    {!data.header && handlePositions.map(position => <React.Fragment key={position}>
      <Handle className="pipe-handle" type="target" position={position} id={position} isConnectable={false} />
      <Handle className="pipe-handle" type="source" position={position} id={position} isConnectable={false} />
    </React.Fragment>)}
    <strong title={data.label}>{data.label}</strong>
    {data.detail && <small className="pipe-card-detail" title={data.detail}>{data.detail}</small>}
    {data.board && <span className="pipe-card-features">{data.board.features.map(feature => <span key={feature}>{feature}</span>)}</span>}
    {!data.header && <span className="pipe-card-status">{data.isolated ? "Tanpa sambungan · " : ""}{statusLabel[data.status]}</span>}
  </div>;
}

const nodeTypes = { pipe: PipeCard };
const mapLabelSize = { width: 66, height: 22 };

function mapPath(points: Parameters<typeof getSmoothStepPath>[0], id: string) {
  if (id === "studio-rab") return getSmoothStepPath({ ...points, offset: 52 });
  if (id === "finance-dashboard") {
    const { sourceX, sourceY, targetX, targetY } = points;
    const laneY = (sourceY + targetY) / 2;
    const labelX = sourceX + (targetX - sourceX) * .3;
    return [`M ${sourceX} ${sourceY} V ${laneY} H ${targetX} V ${targetY}`, labelX, laneY] as const;
  }
  return getSmoothStepPath(points);
}

function MapConnectionEdge(props: EdgeProps<CanvasEdge>) {
  const [path] = mapPath(props, props.id);
  const { connection, title, labelPosition } = props.data!;
  if (!connection) return null;
  const description = `${title}. FE: ${statusLabel[connection.feStatus]} · BE: ${statusLabel[connection.beStatus]}`;
  return <>
    <title>{description}</title>
    <BaseEdge id={props.id} path={path} style={props.style} markerEnd={props.markerEnd} interactionWidth={props.interactionWidth} />
    {labelPosition && <g className="pipe-map-label" aria-hidden="true" transform={`translate(${labelPosition.x} ${labelPosition.y})`}>
      <rect width={mapLabelSize.width} height={mapLabelSize.height} rx={5} />
      <text x={7} y={15}>FE</text><circle cx={26} cy={11} r={3} fill={ink[connection.feStatus]} />
      <text x={35} y={15}>BE</text><circle cx={58} cy={11} r={3} fill={ink[connection.beStatus]} />
    </g>}
  </>;
}

const edgeTypes = { connection: MapConnectionEdge };
const minimapColor = (node: CanvasNode) => ink[node.data.status];
type Positions = Record<string, XYPosition>;

function readPositions(key: string): Positions {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!stored || typeof stored !== "object") return {};
    return Object.fromEntries(Object.entries(stored).filter(([, value]) => Number.isFinite(value?.x) && Number.isFinite(value?.y)));
  } catch {
    return {};
  }
}

function activateWithKeyboard(event: KeyboardEvent<HTMLElement | SVGElement>) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

export default function PipeFlowCanvas({ layout, positionKey, focusChain, onAspectChange, highlight, onSelect, onInspect }: {
  layout: { nodes: CanvasNode[]; edges: CanvasEdge[] };
  positionKey: string;
  focusChain: boolean;
  onAspectChange: (aspect: number) => void;
  highlight?: string;
  onSelect: (chain: PipeChain) => void;
  onInspect: (target: CanvasTarget, opener: Element) => void;
}) {
  const canvasId = useId();
  const [positions, setPositions] = useState<Positions>({});
  const [resetRevision, setResetRevision] = useState(0);
  const [selectedNode, setSelectedNode] = useState<string>();
  const positionsRef = useRef<Positions>({});

  useEffect(() => {
    positionsRef.current = readPositions(positionKey);
    setPositions(positionsRef.current);
  }, [positionKey]);

  const nodes = useMemo(() => layout.nodes.map(node => ({
    ...node, position: positions[node.id] ?? node.position, selected: node.id === selectedNode,
    ariaLabel: `${node.data.label}. ${node.data.detail ? `${node.data.detail}. ` : ""}${statusLabel[node.data.status]}`,
    domAttributes: node.data.header ? undefined : { onKeyDownCapture: activateWithKeyboard, "aria-roledescription": "Kotak" },
    data: { ...node.data, active: Boolean(highlight && node.data.chain?.id === highlight) },
  })), [layout.nodes, positions, highlight, selectedNode]);

  const edges = useMemo(() => {
    const byId = new Map(nodes.map(node => [node.id, node]));
    const directions = new Set(layout.edges.map(edge => JSON.stringify([edge.source, edge.target])));
    const labels = new Set<string>();
    const occupied = nodes.map(node => ({ ...node.position, width: node.width!, height: node.height! }));
    return layout.edges.map(edge => {
      const { status, connection, title, chain, both } = edge.data!;
      const active = Boolean(highlight && highlight === chain?.id);
      const from = byId.get(edge.source)!;
      const to = byId.get(edge.target)!;
      const reverse = edge.source !== edge.target && directions.has(JSON.stringify([edge.target, edge.source]));
      const handles = edge.id === "studio-rab" ? { sourceHandle: "top", targetHandle: "top" }
        : edge.id === "finance-dashboard" ? { sourceHandle: "top", targetHandle: "bottom" }
        : edgeHandles(from, to, from.position, to.position, reverse);
      let labelPosition: XYPosition | undefined;
      if (connection) {
        const source = from.handles!.find(handle => handle.id === handles.sourceHandle)!;
        const target = to.handles!.find(handle => handle.id === handles.targetHandle)!;
        const [, x, y] = mapPath({
          sourceX: from.position.x + source.x, sourceY: from.position.y + source.y, sourcePosition: source.position,
          targetX: to.position.x + target.x, targetY: to.position.y + target.y, targetPosition: target.position,
        }, edge.id);
        // Keep badges close to their bend without covering a card or a previous badge.
        const offsets = [[0, 0], [0, -29], [0, 29], [-44, 0], [44, 0], [0, -58], [0, 58]];
        for (const [dx, dy] of offsets) {
          const box = { x: x + dx - mapLabelSize.width / 2, y: y + dy - mapLabelSize.height / 2, ...mapLabelSize };
          if (occupied.some(rect => box.x < rect.x + rect.width + 4 && box.x + box.width + 4 > rect.x &&
            box.y < rect.y + rect.height + 4 && box.y + box.height + 4 > rect.y)) continue;
          occupied.push(box);
          labelPosition = box;
          break;
        }
      }
      const arrow = { type: MarkerType.ArrowClosed, color: ink[status], width: 14, height: 14 };
      const labelKey = JSON.stringify([edge.source, edge.target, status]);
      const label = connection ? `FE: ${statusLabel[connection.feStatus]} · BE: ${statusLabel[connection.beStatus]}` : statusLabel[status];
      const showLabel = !labels.has(labelKey);
      labels.add(labelKey);
      return {
        ...edge, ...handles, data: { ...edge.data!, labelPosition }, type: connection ? "connection" : "smoothstep", zIndex: active ? 1 : 0,
        style: { stroke: ink[status], strokeDasharray: dash[status], strokeWidth: active ? 3.5 : 2 },
        markerEnd: arrow, markerStart: both ? arrow : undefined,
        label: !connection && focusChain && showLabel ? label : undefined, ariaLabel: `${title}. ${label}`,
        labelStyle: { fill: "var(--os-ink)", fontSize: 12, fontWeight: 600 },
        labelBgStyle: { fill: "var(--os-panel)", fillOpacity: .96 }, labelBgPadding: [5, 3] as [number, number], labelBgBorderRadius: 4,
        domAttributes: { onKeyDownCapture: activateWithKeyboard, "aria-roledescription": "Sambungan" },
      };
    });
  }, [nodes, layout.edges, highlight, focusChain]);

  const onNodesChange: OnNodesChange<CanvasNode> = changes => {
    let updated: Positions | undefined;
    let save = false;
    for (const change of changes) {
      if (change.type === "select") {
        setSelectedNode(current => change.selected ? change.id : current === change.id ? undefined : current);
      }
      if (change.type !== "position" || !change.position) continue;
      updated ??= { ...positionsRef.current };
      updated[change.id] = change.position;
      if (!change.dragging) save = true;
    }
    if (!updated) return;
    positionsRef.current = updated;
    setPositions(updated);
    if (save) {
      try { localStorage.setItem(positionKey, JSON.stringify(updated)); } catch {}
    }
  };

  function reset() {
    positionsRef.current = {};
    setPositions(positionsRef.current);
    setResetRevision(revision => revision + 1);
    try { localStorage.removeItem(positionKey); } catch {}
  }

  return <div className="pipe-flow-stage">
      <ReactFlow id={canvasId} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange} ariaLabelConfig={aria}
        forceColorMode="dark" minZoom={overviewMinZoom} maxZoom={2.5} zoomOnScroll zoomOnPinch panOnDrag zoomOnDoubleClick={false}
        nodesConnectable={false} edgesReconnectable={false} edgesFocusable deleteKeyCode={null} multiSelectionKeyCode={null}
        onNodeClick={(event, node) => {
          if (node.data.chain) onSelect(node.data.chain);
          if (node.data.board) onInspect({ type: "artboard", item: node.data.board }, event.currentTarget);
        }} onEdgeClick={(event, edge) => {
          if (edge.data?.chain) onSelect(edge.data.chain);
          if (edge.data?.connection) onInspect({ type: "connection", item: edge.data.connection }, event.currentTarget);
        }}>
        <Background gap={20} color="var(--os-border-strong)" />
        <CanvasActions layoutNodes={layout.nodes} nodes={nodes} edges={edges} focusChain={focusChain} onAspectChange={onAspectChange}
          reset={reset} resetRevision={resetRevision} canReset={Object.keys(positions).length > 0} />
        {nodes.length > 0 && <MiniMap<CanvasNode> pannable zoomable nodeColor={minimapColor} style={{ width: 105, height: 52 }} />}
      </ReactFlow>
      {!nodes.length && <p className="pipe-flow-empty" role="status">Tidak ada koneksi yang cocok dengan filter.</p>}
  </div>;
}

function CanvasActions({ layoutNodes, nodes, edges, focusChain, onAspectChange, reset, resetRevision, canReset }: {
  layoutNodes: CanvasNode[]; nodes: CanvasNode[]; edges: CanvasEdge[]; focusChain: boolean; onAspectChange: (aspect: number) => void;
  reset: () => void; resetRevision: number; canReset: boolean;
}) {
  const { getNodesBounds, setViewport, viewportInitialized } = useReactFlow<CanvasNode, CanvasEdge>();
  const width = useViewportStore(store => store.width);
  const height = useViewportStore(store => store.height);
  const currentLayout = useRef({ nodes, edges });
  useEffect(() => { currentLayout.current = { nodes, edges }; }, [nodes, edges]);

  useEffect(() => {
    if (width && height) onAspectChange(width / height);
  }, [width, height, onAspectChange]);

  const fit = React.useCallback((items: CanvasNode[], connections: CanvasEdge[]) => {
    if (!viewportInitialized || !width || !height || !items.length) return;
    const bounds = getNodesBounds(items);
    for (const edge of connections) {
      const label = edge.data?.labelPosition;
      if (!label) continue;
      const right = Math.max(bounds.x + bounds.width, label.x + mapLabelSize.width);
      const bottom = Math.max(bounds.y + bounds.height, label.y + mapLabelSize.height);
      bounds.x = Math.min(bounds.x, label.x);
      bounds.y = Math.min(bounds.y, label.y);
      bounds.width = right - bounds.x;
      bounds.height = bottom - bounds.y;
    }
    const view = getViewportForBounds(bounds, width, height, focusChain ? focusMinZoom : overviewMinZoom, 1, `${viewportPadding}px`);
    if (bounds.width * view.zoom > width - viewportPadding * 2) view.x = viewportPadding - bounds.x * view.zoom;
    if (bounds.height * view.zoom > height - viewportPadding * 2) view.y = viewportPadding - bounds.y * view.zoom;
    void setViewport(view);
  }, [focusChain, getNodesBounds, height, setViewport, viewportInitialized, width]);

  useEffect(() => { fit(currentLayout.current.nodes, currentLayout.current.edges); }, [fit, layoutNodes, resetRevision]);

  return <div className="pipe-flow-actions" aria-label="Tata letak kanvas" role="group">
    <Controls orientation="horizontal" showInteractive={false} showFitView={false} />
    <button type="button" disabled={!layoutNodes.length} onClick={() => fit(nodes, edges)}>Pas ke layar</button>
    <button type="button" disabled={!canReset} onClick={reset}>Atur ulang tata letak</button>
  </div>;
}
