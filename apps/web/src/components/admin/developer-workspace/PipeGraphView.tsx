import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Wrench } from "lucide-react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { appArtboards, type AppArtboard, type AppConnection } from "../../../../../../packages/dev-os/src/pipeGraph";
import { needsPipeRepair } from "../../../../../../packages/dev-os/src/priorityAlerts";
import { getActivePipeNodes, getBrokenPipeChains, getIsolatedPipeNodes, getQuickPipeChains, matchesText, type PipeChain, type PipeEdge, type PipeStatus } from "../../../../../../packages/dev-os/src/views";

type GraphMode = "business" | "technical";
type Mode = GraphMode | "canvas";
const labels = {
  business: ["Masuk / sumber", "Pengolahan", "Hasil antara", "Tujuan / tindak lanjut"],
  technical: ["Route / UI", "Bridge / service", "Database / SQL", "Target / runtime"],
};
const color: Record<PipeEdge["status"], string> = { SIAP: "#10B981", SEBAGIAN: "#F59E0B", "BELUM NYAMBUNG": "#EF4444", "BELUM DICEK": "#94A3B8" };
const nodeKey = (chain: string, id: string) => chain + "/" + id;

export default function PipeGraphView({ graphs, query, selectedId, onSelect, onFix, initialMode = "business", reveal, connections = [], onKanban, onCopy, pending = false }: {
  graphs: Record<GraphMode, PipeChain[]>; query: string; selectedId?: string; onSelect: (chain: PipeChain) => void;
  onFix?: (target: FixTarget) => void;
  initialMode?: Mode;
  reveal?: boolean;
  connections?: readonly AppConnection[];
  onKanban?: (connection?: AppConnection, artboardId?: string) => Promise<boolean>;
  onCopy?: (value: string, label: string) => Promise<void>;
  pending?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const picker = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (reveal && mode !== "canvas") picker.current?.focus(); }, [reveal, mode]);
  const [group, setGroup] = useState("");
  const [gaps, setGaps] = useState(false);
  const [brokenOnly, setBrokenOnly] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const markers = useId();
  const graphMode = mode === "technical" ? "technical" : "business";
  const chains = graphs[graphMode];
  const visible = useMemo(() => (brokenOnly ? getBrokenPipeChains(chains) : chains).filter(chain =>
    (!group || chain.group === group) && (!gaps || chain.status !== "SIAP") &&
    matchesText([query], [chain.id, chain.title, chain.description, chain.status, chain.sourceStatus, ...chain.nodes.map(node => node.label)])), [chains, group, gaps, brokenOnly, query]);
  const selected = chains.find(chain => chain.id === selectedId);
  const shown = useMemo(() => selected ? [selected] : visible.slice(0, 1), [visible, selected]);
  const activeNodes = useMemo(() => getActivePipeNodes(selected), [selected]);
  const quickChains = useMemo(() => getQuickPipeChains(graphMode, chains), [graphMode, chains]);
  const isolatedNodes = useMemo(() => getIsolatedPipeNodes(selected), [selected]);
  const [wires, setWires] = useState<Array<{ chain: string; edge: PipeEdge; path: string }>>([]);

  useEffect(() => {
    const canvas = stage.current;
    const viewport = scroll.current;
    if (!canvas || !viewport) return;
    let frame = 0;
    const elements = new Map(Array.from(canvas.querySelectorAll<HTMLElement>("[data-pipe-node]")).map(el => [el.dataset.pipeNode, el]));
    function measure() {
      if (!canvas) return;
      const base = canvas.getBoundingClientRect();
      setWires(shown.flatMap(chain => chain.edges.flatMap(edge => {
        const from = elements.get(nodeKey(chain.id, edge.from))?.getBoundingClientRect();
        const to = elements.get(nodeKey(chain.id, edge.to))?.getBoundingClientRect();
        if (!from || !to) return [];
        const forward = from.left <= to.left;
        const x1 = (forward ? from.right : from.left) - base.left;
        const x2 = (forward ? to.left : to.right) - base.left;
        const y1 = from.top + from.height / 2 - base.top;
        const y2 = to.top + to.height / 2 - base.top;
        const offset = Math.max(28, Math.abs(x2 - x1) * 0.45) * (forward ? 1 : -1);
        return [{ chain: chain.id, edge, path: `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${x2 - offset} ${y2}, ${x2} ${y2}` }];
      })));
    }
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(canvas);
    for (const element of elements.values()) observer?.observe(element);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [mode, shown]);

  const groups = [...new Set(chains.map(chain => chain.group))];
  const modePicker = <div className="dev-os-segment" aria-label="Mode peta">
    <button type="button" aria-pressed={mode === "canvas"} onClick={() => setMode("canvas")}>🎨 Kanvas Aplikasi (Figma)</button>
    <button type="button" aria-pressed={mode === "business"} onClick={() => { setMode("business"); setGroup(""); }}>Alur Fitur Bisnis</button>
    <button type="button" aria-pressed={mode === "technical"} onClick={() => { setMode("technical"); setGroup(""); }}>Peta Teknis Kode</button>
  </div>;
  if (mode === "canvas") return <PipeCanvas modePicker={modePicker} query={query} connections={connections}
    onFix={onFix} onKanban={onKanban} onCopy={onCopy} pending={pending} />;

  return <section className="dev-os-view" aria-label="Peta Koneksi Pipa">
    <div className="dev-os-viewbar dev-os-toolbar dev-os-pipe-toolbar">
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-primary">
        {modePicker}
      </div>
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-filters">
      <select aria-label="Kelompok pipa" value={group} onChange={event => setGroup(event.target.value)}>
        <option value="">Semua kelompok</option>{groups.map(item => <option key={item}>{item}</option>)}
      </select>
      {quickChains.length > 0 && <div className="dev-os-toolbar dev-os-quick-pipes" role="group" aria-label="Pemilih cepat rantai utama">
        {quickChains.map(chain => <button key={chain.id} type="button" aria-pressed={selected?.id === chain.id}
          onClick={() => onSelect(chain)}>{chain.title}</button>)}
      </div>}
      <button type="button" className="dev-os-pipe-toggle" aria-pressed={brokenOnly} onClick={() => { setBrokenOnly(value => !value); setGroup(""); }}>BELUM NYAMBUNG / PUTUS</button>
      <label className="dev-os-toolbar"><input type="checkbox" checked={gaps} onChange={event => setGaps(event.target.checked)} /> Perlu diperiksa</label>
      </div>
      <div className="dev-os-toolbar dev-os-legend">{Object.entries(color).map(([label, shade]) => <span key={label}><i style={{ backgroundColor: shade }} />{label}</span>)}</div>
    </div>
    {!visible.length && <p className="dev-os-empty" role="status">Tidak ada koneksi yang cocok dengan filter.{selected && " Menampilkan rantai yang dipilih."}</p>}
    {shown.length > 0 && <>
       <div className="dev-os-wire-picker dev-os-pipe-row">
        <label>Rantai koneksi
          <select ref={picker} aria-label="Rantai koneksi" value={selected?.id ?? visible[0]?.id ?? ""} onChange={event => {
            const next = chains.find(chain => chain.id === event.target.value);
            if (next) onSelect(next);
          }}>
            {selected && !visible.includes(selected) && <option value={selected.id}>{selected.title} · Pilihan di luar filter</option>}
            {visible.map(chain => <option key={chain.id} value={chain.id}>{chain.title} · {chain.status}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => { if (shown[0]) onSelect(shown[0]); }}>Periksa rantai</button>
         {onFix && shown.filter(needsPipeRepair).map(item => <button key={item.id} type="button" className="dev-os-fix-trigger"
           title={fixLabel} aria-label={fixLabel} onClick={() => onFix({ selection: { kind: "pipe", item } })}><Wrench size={13} aria-hidden="true" /> Perbaiki</button>)}
      </div>
      <div className="dev-os-graph-scroll" ref={scroll}>
        <div className="dev-os-graph" ref={stage}>
          <svg className="dev-os-wires" aria-hidden="true">
            <defs>{Object.entries(color).map(([status, shade], i) => <marker key={status} id={markers + i} viewBox="0 0 10 10"
              refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={shade} />
            </marker>)}</defs>
            {wires.filter(wire => shown.some(chain => chain.id === wire.chain)).map(({ edge, chain, path }) => {
              const active = selected?.id === chain;
              const marker = "url(#" + markers + Object.keys(color).indexOf(edge.status) + ")";
              return <path key={chain + edge.id} d={path} fill="none" stroke={color[edge.status]} strokeWidth={active ? 3 : 1.6}
                strokeDasharray={edge.status === "SIAP" ? undefined : "5 3"} opacity={active ? 1 : 0.7}
                markerStart={edge.both ? marker : undefined} markerEnd={marker} />;
            })}
          </svg>
          {labels[graphMode].map((label, column) => <section key={label} className="dev-os-graph-column">
            <h3>{label}</h3>
            {shown.flatMap(chain => chain.nodes.filter(node => node.column === column).map(node => {
              const active = selected?.id === chain.id && activeNodes.has(node.id);
              return <button type="button" key={nodeKey(chain.id, node.id)} data-pipe-node={nodeKey(chain.id, node.id)}
                aria-pressed={active} onClick={() => onSelect(chain)}>
                <strong>{node.label}</strong>
                {node.detail && <small>{node.detail}</small>}
              </button>;
            }))}
          </section>)}
        </div>
      </div>
      {(selected ?? visible[0])?.description && <p className="dev-os-graph-note">{(selected ?? visible[0]).description}</p>}
      {selected && isolatedNodes.length > 0 && <p className="dev-os-graph-note">Node terisolasi: {isolatedNodes.map(node => node.label).join(", ")}. Node ini tersedia di indeks, tetapi belum memiliki edge pada rantai yang dipilih.</p>}
    </>}
  </section>;
}

type Lens = "all" | "fe" | "be" | "gaps";
type CanvasTarget = { type: "connection"; item: AppConnection } | { type: "artboard"; item: AppArtboard };

const canvasLinks: Record<string, { path: string; x: number; y: number }> = {
  "estimator-denah": { path: "M581 105 H680", x: 590, y: 112 },
  "denah-studio": { path: "M910 105 H1015", x: 918, y: 112 },
  "studio-rab": { path: "M1142 219 V278 H600 V185 H581", x: 920, y: 246 },
  "rab-project": { path: "M458 241 V330", x: 465, y: 269 },
  "project-finance": { path: "M581 412 H680", x: 590, y: 380 },
  "project-hrd": { path: "M458 495 V642 H515", x: 465, y: 526 },
  "hrd-finance": { path: "M750 642 H798 V495", x: 809, y: 541 },
  "finance-report": { path: "M915 412 H1015", x: 927, y: 380 },
  "report-ai": { path: "M1142 495 V565", x: 1152, y: 511 },
  "dashboard-estimator": { path: "M256 126 H300 V63 H336", x: 172, y: 8 },
  "finance-dashboard": { path: "M680 452 V517 H275 V196 H256", x: 316, y: 521 },
};

function connectionStatus(connection: AppConnection): PipeStatus {
  const statuses = [connection.feStatus, connection.beStatus];
  if (statuses.includes("BELUM NYAMBUNG")) return "BELUM NYAMBUNG";
  if (statuses.includes("SEBAGIAN")) return "SEBAGIAN";
  return statuses.every(status => status === "SIAP") ? "SIAP" : "BELUM DICEK";
}

function PipeCanvas({ modePicker, query, connections, onFix, onKanban, onCopy, pending }: {
  modePicker: ReactNode;
  query: string;
  connections: readonly AppConnection[];
  onFix?: (target: FixTarget) => void;
  onKanban?: (connection?: AppConnection, artboardId?: string) => Promise<boolean>;
  onCopy?: (value: string, label: string) => Promise<void>;
  pending: boolean;
}) {
  const [lens, setLens] = useState<Lens>("all");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dialog, setDialog] = useState<CanvasTarget>();
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | undefined>(undefined);
  const dialogTitle = useId();
  const markerPrefix = useId();
  const markerId = (status: PipeStatus) => `${markerPrefix}-${Object.keys(color).indexOf(status)}`;

  useEffect(() => {
    if (!dialog) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setDialog(undefined); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [dialog]);

  useEffect(() => {
    const element = viewport.current;
    const zoomWithWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(value => Math.max(.55, Math.min(1.5, value - event.deltaY * .001)));
    };
    element?.addEventListener("wheel", zoomWithWheel, { passive: false });
    return () => element?.removeEventListener("wheel", zoomWithWheel);
  }, []);

  const matchedBoards = new Set(appArtboards.filter(board =>
    matchesText([query], [board.id, board.label, board.title, board.route, board.moduleCode, ...board.features]),
  ).map(board => board.id));
  const visibleConnections = connections.filter(connection =>
    (lens !== "gaps" || connectionStatus(connection) !== "SIAP") && (
      matchedBoards.has(connection.from) || matchedBoards.has(connection.to) || matchesText([query], [
        connection.id, connection.title, connection.protocol, connection.evidence, connection.feStatus, connection.beStatus, ...connection.paths,
      ])
    ));
  const connectedBoards = new Set(visibleConnections.flatMap(connection => [connection.from, connection.to]));
  const visibleBoards = appArtboards.filter(board => matchedBoards.has(board.id) || connectedBoards.has(board.id));
  const adjustZoom = (change: number) => setZoom(value => Math.max(.55, Math.min(1.5, value + change)));
  const boardStatus = (id: string, side: "feStatus" | "beStatus") => connections.find(item => item.from === id || item.to === id)?.[side] ?? "BELUM DICEK";
  const connection = dialog?.type === "connection" ? dialog.item : undefined;
  const board = dialog?.type === "artboard" ? dialog.item : undefined;

  function openPrompt(target: FixTarget) {
    setDialog(undefined);
    onFix?.(target);
  }

  async function sendToKanban(item?: AppConnection, artboardId?: string) {
    if (await onKanban?.(item, artboardId)) setDialog(undefined);
  }

  return <section className="dev-os-view dev-os-figma" aria-label="Peta Koneksi Pipa">
    <div className="dev-os-viewbar dev-os-figma-toolbar">
      {modePicker}
      <div className="dev-os-segment" aria-label="Lapisan kanvas">
        <button type="button" aria-pressed={lens === "all"} onClick={() => setLens("all")}>Semua Lapisan</button>
        <button type="button" aria-pressed={lens === "fe"} onClick={() => setLens("fe")}>Fokus Frontend (FE)</button>
        <button type="button" aria-pressed={lens === "be"} onClick={() => setLens("be")}>Fokus Backend & DB (BE)</button>
        <button type="button" aria-pressed={lens === "gaps"} onClick={() => setLens("gaps")}>Hanya Belum Nyambung / Parsial</button>
      </div>
      <div className="dev-os-segment">
        <button type="button" aria-label="Perkecil kanvas" onClick={() => adjustZoom(-.1)}>−</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Perbesar kanvas" onClick={() => adjustZoom(.1)}>+</button>
        <button type="button" onClick={() => {
          if (!viewport.current) return;
          setZoom(Math.min(1, viewport.current.clientWidth / 1360, viewport.current.clientHeight / 780));
          setPan({ x: 0, y: 0 });
        }}>Fit Layar</button>
      </div>
    </div>
    {!visibleBoards.length && <p className="dev-os-empty" role="status">Tidak ada koneksi yang cocok dengan filter.</p>}
    <div className="dev-os-canvas-viewport" ref={viewport} onPointerDown={event => {
      if (event.button !== 0 || (event.target as Element).closest("button, .dev-os-canvas-wire")) return;
      drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={event => {
      if (drag.current) setPan({ x: drag.current.px + event.clientX - drag.current.x, y: drag.current.py + event.clientY - drag.current.y });
    }} onLostPointerCapture={() => { drag.current = undefined; }}>
      <div className="dev-os-canvas-stage" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <svg className="dev-os-canvas-wires" viewBox="0 0 1360 780" aria-label="Konektor antar artboard">
          <defs>{(Object.keys(color) as PipeStatus[]).map(status => <marker key={status} id={markerId(status)}
            viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 10 5 0 10z" fill={color[status]} />
          </marker>)}</defs>
          {visibleConnections.map(item => {
            const route = canvasLinks[item.id];
            if (!route) return null;
            const status = lens === "fe" ? item.feStatus : lens === "be" ? item.beStatus : connectionStatus(item);
            const inspect = () => setDialog({ type: "connection", item });
            return <g key={item.id} className="dev-os-canvas-wire" onPointerEnter={event => event.currentTarget.classList.add("is-hover")}
              onPointerLeave={event => event.currentTarget.classList.remove("is-hover")}>
              <path d={route.path} stroke={color[status]} strokeDasharray={item.id.includes("dashboard") ? "7 6" : undefined}
                markerEnd={`url(#${markerId(status)})`} onClick={inspect} />
              <foreignObject x={route.x} y={route.y} width="85" height="25">
                <button type="button" className="dev-os-connection-pill" onClick={inspect}
                  aria-label={`${item.title}: FE ${item.feStatus}, BE ${item.beStatus}`}>
                  FE <i style={{ color: color[item.feStatus] }}>●</i> | BE <i style={{ color: color[item.beStatus] }}>●</i>
                </button>
              </foreignObject>
            </g>;
          })}
        </svg>
        {visibleBoards.map(item => <button type="button" key={item.id} className="dev-os-artboard"
          style={{ left: item.x, top: item.y, width: item.w, height: item.h }} onClick={() => setDialog({ type: "artboard", item })}>
          <span className="dev-os-artboard-heading"><strong>{item.label}</strong><small>{item.route}</small>
            <span><i style={{ background: color[boardStatus(item.id, "feStatus")] }} />FE <i style={{ background: color[boardStatus(item.id, "beStatus")] }} />BE</span>
          </span>
          <span className={`dev-os-mini-ui dev-os-mini-${item.id}`}><b>[{item.title}]</b>{item.features.map(feature => <span key={feature}>[{feature}]</span>)}</span>
        </button>)}
      </div>
    </div>
    {dialog && <div className="dev-os-contract-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setDialog(undefined);
    }}>
      <section className="dev-os-contract" role="dialog" aria-modal="true" aria-labelledby={dialogTitle}>
        <header><div>
          <h2 id={dialogTitle}>{connection ? "Kontrak Integrasi FE & BE" : "Inspeksi Modul & Port"}</h2>
          <p>{connection ? `${connection.from} ──► ${connection.to} · ${connection.protocol}` : board?.route}</p>
        </div><button type="button" aria-label="Tutup" onClick={() => setDialog(undefined)}>×</button></header>
        {connection && <>
          <div className="dev-os-contract-columns">
            <article><h3>Sisi Frontend (FE) · {connection.feStatus}</h3><p>{connection.evidence}</p>
              <ul>{connection.paths.map(path => <li key={path}><code>{path}</code>
                {onCopy && <button type="button" onClick={() => void onCopy(path, "Path")}>Salin</button>}
              </li>)}</ul><p>Payload/state: bukti terdaftar pada protokol sumber.</p>
            </article>
            <article><h3>Sisi Backend, Database & Tes (BE / RLS) · {connection.beStatus}</h3>
              <p>Endpoint, tabel, dan migrasi ditampilkan hanya jika terdaftar pada indeks sistem.</p>
              <p>Blocker terkait: {connection.blockers.length ? connection.blockers.join(", ") : "tidak terpetakan"}</p>
              <p>Deploy: status tidak dipastikan oleh indeks kode.</p>
            </article>
          </div>
          <footer>
            {onKanban && <button type="button" disabled={pending} onClick={() => void sendToKanban(connection)}>+ Masuk Kanban</button>}
            {onCopy && <>
              <button type="button" onClick={() => void onCopy(`Periksa FE ${connection.title}: ${connection.paths.join(", ") || "Telusuri komponen dan catat bukti koneksi langsung terlebih dahulu."}`, "Prompt Fix FE")}>🔧 Salin Prompt Fix FE</button>
              <button type="button" onClick={() => void onCopy(`Periksa BE/DB ${connection.title}: ${connection.protocol}. Jika belum ada bukti langsung, telusuri layanan, tabel, atau kebijakan terkait sebelum mengubah kode.`, "Prompt Fix BE/DB")}>🔧 Salin Prompt Fix BE/DB</button>
            </>}
            {onFix && <button type="button" onClick={() => openPrompt({ selection: { kind: "pipe", item: {
              id: connection.id, title: connection.title, description: connection.evidence, moduleCode: appArtboards.find(item => item.id === connection.from)?.moduleCode,
              checks: [], codePaths: connection.paths, docPaths: [], group: "Kanvas", status: connectionStatus(connection), nodes: [], edges: [],
            } } })}>🔧 Buka Editor Prompt Full-Stack</button>}
          </footer>
        </>}
        {board && <>
          <div className="dev-os-contract-columns">
            <article><h3>{board.label} · {board.route}</h3><p>Modul {board.moduleCode} · folder dan file sumber mengikuti indeks sistem.</p>
              <ul>{board.features.map(item => <li key={item}>{item}</li>)}</ul><p>Skor 5 layer ditampilkan dari ledger pada modul terkait.</p>
            </article>
            <article><h3>Port Masuk & Keluar</h3>
              {connections.filter(item => item.from === board.id || item.to === board.id).map(item =>
                <button type="button" className="dev-os-port-row" key={item.id} onClick={() => setDialog({ type: "connection", item })}>
                  {item.from} → {item.to} · FE {item.feStatus} / BE {item.beStatus}
                </button>)}
            </article>
          </div>
          <footer>
            {onKanban && <button type="button" disabled={pending} onClick={() => void sendToKanban(undefined, board.id)}>+ Masuk Kanban</button>}
            {onFix && <button type="button" onClick={() => openPrompt({ selection: { kind: "feature", moduleCode: board.moduleCode,
              item: { id: board.moduleCode, name: board.title, level: "L2", moduleCode: board.moduleCode },
            } })}>🔧 Buat Prompt Modul</button>}
          </footer>
        </>}
      </section>
    </div>}
  </section>;
}
