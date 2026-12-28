import { useEffect, useMemo, useRef, useState } from "react";
import { appArtboards, type AppConnection } from "../../../../../../packages/dev-os/src/pipeGraph";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { needsPipeRepair } from "../../../../../../packages/dev-os/src/priorityAlerts";
import type { PipeChain, PipeStatus } from "../../../../../../packages/dev-os/src/views";

type Mode = "canvas" | "business" | "technical";
type Lens = "all" | "fe" | "be" | "gaps";
const colors: Record<PipeStatus, string> = { SIAP: "#10B981", SEBAGIAN: "#F59E0B", "BELUM NYAMBUNG": "#EF4444", "BELUM DICEK": "#94A3B8" };

export default function PipeGraphView({ graphs, query, selectedId, onSelect, onFix, initialMode = "business", reveal, connections = [], onKanban }: {
  graphs: Record<"business" | "technical", PipeChain[]>; query: string; selectedId?: string;
  onSelect: (chain: PipeChain) => void; onFix?: (target: FixTarget) => void; initialMode?: "business" | "technical";
  reveal?: boolean; connections?: AppConnection[]; onKanban?: (connection?: AppConnection, artboardId?: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [lens, setLens] = useState<Lens>("all");
  const [group, setGroup] = useState("");
  const [gaps, setGaps] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [dialog, setDialog] = useState<{ type: "connection"; item: AppConnection } | { type: "artboard"; id: string }>();
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | undefined>(undefined);
  const picker = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (reveal) picker.current?.focus(); }, [reveal]);
  useEffect(() => {
    if (!dialog) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setDialog(undefined); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [dialog]);
  const chains = graphs[mode === "technical" ? "technical" : "business"];
  const selected = chains.find(chain => chain.id === selectedId);
  const groups = [...new Set(chains.map(chain => chain.group))];
  const visible = useMemo(() => chains.filter(chain => {
    const text = `${chain.title} ${chain.description} ${chain.nodes.map(node => node.label).join(" ")}`.toLowerCase();
    return (!group || chain.group === group) && (!gaps || chain.status !== "SIAP") && (!query || text.includes(query.toLowerCase()));
  }), [chains, group, gaps, query]);
  const active = selected && visible.some(chain => chain.id === selected.id) ? selected : visible[0];
  const adjustZoom = (next: number) => setZoom(Math.max(.55, Math.min(1.5, next)));
  const boardStatus = (id: string, side: "feStatus" | "beStatus") => connections.find(item => item.from === id || item.to === id)?.[side] ?? "BELUM DICEK";
  const wireStyle = (connection: AppConnection) => lens === "fe" ? colors[connection.feStatus] : lens === "be" ? colors[connection.beStatus] : colors[connection.feStatus === "BELUM NYAMBUNG" || connection.beStatus === "BELUM NYAMBUNG" ? "BELUM NYAMBUNG" : connection.feStatus === "SEBAGIAN" || connection.beStatus === "SEBAGIAN" ? "SEBAGIAN" : connection.feStatus === "SIAP" && connection.beStatus === "SIAP" ? "SIAP" : "BELUM DICEK"];
  const selectedMode = mode as Mode;
  if (mode !== "canvas") return <section className="dev-os-view" aria-label="Peta Koneksi Pipa"><div className="dev-os-viewbar dev-os-toolbar"><div className="dev-os-segment"><button onClick={() => setMode("canvas")}>🎨 Kanvas Aplikasi (Figma)</button><button aria-pressed={mode === "business"} onClick={() => setMode("business")}>⛓️ Rantai Alur</button><button aria-pressed={mode === "technical"} onClick={() => setMode("technical")}>🔬 Indeks Teknis</button></div><select aria-label="Kelompok pipa" value={group} onChange={event => setGroup(event.target.value)}><option value="">Semua kelompok</option>{groups.map(item => <option key={item}>{item}</option>)}</select><label><input type="checkbox" checked={gaps} onChange={event => setGaps(event.target.checked)}/> Perlu diperiksa</label><div className="dev-os-legend">{Object.entries(colors).map(([label, shade]) => <span key={label}><i style={{ backgroundColor: shade }}/>{label}</span>)}</div></div><div className="dev-os-wire-picker"><label>Rantai koneksi<select ref={picker} aria-label="Rantai koneksi" value={active?.id ?? ""} onChange={event => { const item = chains.find(chain => chain.id === event.target.value); if (item) onSelect(item); }}>{visible.map(item => <option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}</select></label>{active && onFix && needsPipeRepair(active) && <button onClick={() => onFix({ selection: { kind: "pipe", item: active } })}>{fixLabel}</button>}</div>{active ? <div className="dev-os-graph-scroll"><div className="dev-os-graph"><svg className="dev-os-wires" aria-hidden="true">{active.edges.map(edge => <path key={edge.id} d={`M 15 30 C 90 30, 140 80, 220 80`} fill="none" stroke={colors[edge.status]} strokeWidth="2" markerEnd="url(#dev-os-arrow)"/>)}</svg>{active.nodes.map(node => <button key={node.id} className="dev-os-pipe-node" onClick={() => onSelect(active)}><strong>{node.label}</strong>{node.detail && <small>{node.detail}</small>}</button>)}</div></div> : <p className="dev-os-empty">Tidak ada koneksi yang cocok dengan filter.</p>}<p className="dev-os-graph-note">{active?.description}</p></section>;
  return <section className="dev-os-view dev-os-figma" aria-label="Peta Koneksi Pipa">
    <div className="dev-os-viewbar dev-os-figma-toolbar">
      <div className="dev-os-segment"><button aria-pressed={selectedMode === "canvas"} onClick={() => setMode("canvas")}>🎨 Kanvas Aplikasi (Figma)</button><button aria-pressed={selectedMode === "business"} onClick={() => setMode("business")}>⛓️ Rantai Alur</button><button aria-pressed={selectedMode === "technical"} onClick={() => setMode("technical")}>🔬 Indeks Teknis</button></div>
      <div className="dev-os-segment"><button aria-pressed={lens === "all"} onClick={() => setLens("all")}>Semua Lapisan</button><button aria-pressed={lens === "fe"} onClick={() => setLens("fe")}>Fokus Frontend (FE)</button><button aria-pressed={lens === "be"} onClick={() => setLens("be")}>Fokus Backend & DB (BE)</button><button aria-pressed={lens === "gaps"} onClick={() => setLens("gaps")}>Hanya Belum Nyambung / Parsial</button></div>
      <div className="dev-os-segment"><button onClick={() => adjustZoom(zoom - .1)}>−</button><span>{Math.round(zoom * 100)}%</span><button onClick={() => adjustZoom(zoom + .1)}>+</button><button onClick={() => { adjustZoom(Math.min(1, (window.innerWidth - 70) / 1360)); setPan({ x: 0, y: 0 }); }}>Fit Layar</button></div>
    </div>
    <div className="dev-os-canvas-viewport" onPointerDown={event => { if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("dev-os-canvas-stage")) { drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y }; event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerMove={event => { if (drag.current) setPan({ x: drag.current.px + event.clientX - drag.current.x, y: drag.current.py + event.clientY - drag.current.y }); }} onPointerUp={() => { drag.current = undefined; }} onWheel={event => { if (event.ctrlKey || event.metaKey) { event.preventDefault(); adjustZoom(zoom - event.deltaY * .001); } }}>
      <div className="dev-os-canvas-stage" style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})` }}>
        <svg className="dev-os-canvas-wires" viewBox="0 0 1360 780" aria-label="Konektor antar artboard">
          <defs>{Object.entries(colors).map(([status, color]) => <marker key={status} id={`arrow-${status.replace(/ /g, "-")}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill={color}/></marker>)}</defs>
          {connections.filter(connection => lens !== "gaps" || connection.feStatus !== "SIAP" || connection.beStatus !== "SIAP").map(connection => {
            const color = wireStyle(connection); const key = `wire-${connection.id}`;
            const routes: Record<string, string> = { "estimator-denah": "M581 105 H680", "denah-studio": "M910 105 H1015", "studio-rab": "M1142 219 V278 H600 V185 H581", "rab-project": "M458 241 V330", "project-finance": "M581 412 H680", "project-hrd": "M458 495 V642 H515", "hrd-finance": "M750 642 H798 V495", "finance-report": "M915 412 H1015", "report-ai": "M1142 495 V565", "dashboard-estimator": "M256 126 H300 V36 H430 V36 H458", "finance-dashboard": "M680 452 H300 V209 H256" };
            const marker = color === colors["BELUM NYAMBUNG"] ? "BELUM-NYAMBUNG" : color === colors["BELUM DICEK"] ? "BELUM-DICEK" : color === colors.SIAP ? "SIAP" : "SEBAGIAN";
            return <g key={key} className="dev-os-canvas-wire" style={{ opacity: lens === "gaps" && connection.feStatus === "SIAP" && connection.beStatus === "SIAP" ? .25 : 1 }} onClick={() => setDialog({ type: "connection", item: connection })} onPointerEnter={event => event.currentTarget.classList.add("is-hover")} onPointerLeave={event => event.currentTarget.classList.remove("is-hover")}><path d={routes[connection.id]} stroke={color} strokeDasharray={connection.id.includes("dashboard") ? "7 6" : undefined} markerEnd={`url(#arrow-${marker})`}/><foreignObject x={connection.id === "estimator-denah" ? 590 : connection.id === "project-finance" ? 590 : connection.id === "finance-report" ? 940 : 880} y={connection.id === "studio-rab" ? 254 : connection.id === "report-ai" ? 515 : connection.id === "estimator-denah" || connection.id === "project-finance" ? 395 : 388} width="130" height="28"><button className="dev-os-connection-pill" onClick={() => setDialog({ type: "connection", item: connection })}>FE <i style={{ color: colors[connection.feStatus] }}>●</i> | BE <i style={{ color: colors[connection.beStatus] }}>●</i></button></foreignObject></g>;
          })}
        </svg>
        {appArtboards.map(board => <button type="button" key={board.id} className="dev-os-artboard" style={{ left: board.x, top: board.y, width: board.w, height: board.h }} onClick={() => setDialog({ type: "artboard", id: board.id })}>
          <header><strong>{board.label}</strong><small>{board.route}</small><span><i style={{ background: colors[boardStatus(board.id, "feStatus")] }}/>FE <i style={{ background: colors[boardStatus(board.id, "beStatus")] }}/>BE</span></header>
          <div className={`dev-os-mini-ui dev-os-mini-${board.id}`}><b>[{board.title}]</b>{board.features.map(feature => <span key={feature}>[{feature}]</span>)}</div>
        </button>)}
      </div>
    </div>
    {dialog && <div className="dev-os-contract-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDialog(undefined); }}><section className="dev-os-contract" role="dialog" aria-modal="true" aria-labelledby="dev-os-contract-title"><header><div><h2 id="dev-os-contract-title">{dialog.type === "connection" ? "Kontrak Integrasi FE & BE" : "Inspeksi Modul & Port"}</h2><p>{dialog.type === "connection" ? `${dialog.item.from} ──► ${dialog.item.to} · ${dialog.item.protocol}` : appArtboards.find(board => board.id === dialog.id)?.route}</p></div><button aria-label="Tutup" onClick={() => setDialog(undefined)}>×</button></header>
      {dialog.type === "connection" ? <><div className="dev-os-contract-columns"><article><h3>Sisi Frontend (FE) · {dialog.item.feStatus}</h3><p>{dialog.item.evidence}</p><ul>{dialog.item.paths.map(path => <li key={path}><code>{path}</code><button onClick={() => navigator.clipboard?.writeText(path)}>Salin</button></li>)}</ul><p>Payload/state: bukti terdaftar pada protokol sumber.</p></article><article><h3>Sisi Backend, Database & Tes (BE / RLS) · {dialog.item.beStatus}</h3><p>Endpoint, tabel, dan migrasi ditampilkan hanya jika terdaftar pada indeks sistem.</p><p>Blocker terkait: {dialog.item.blockers.length ? dialog.item.blockers.join(", ") : "tidak terpetakan"}</p><p>Deploy: status tidak dipastikan oleh indeks kode.</p></article></div><footer><button onClick={() => onKanban?.(dialog.item)}>+ Masuk Kanban</button><button onClick={() => navigator.clipboard?.writeText(`Perbaiki FE ${dialog.item.title}: ${dialog.item.paths.join(", ")}`)}>🔧 Salin Prompt Fix FE</button><button onClick={() => navigator.clipboard?.writeText(`Periksa BE/DB ${dialog.item.title}: ${dialog.item.protocol}`)}>🔧 Salin Prompt Fix BE/DB</button><button onClick={() => onFix?.({ selection: { kind: "pipe", item: { id: dialog.item.id, title: dialog.item.title, description: dialog.item.evidence, moduleCode: appArtboards.find(board => board.id === dialog.item.from)?.moduleCode, checks: [], codePaths: dialog.item.paths, docPaths: [], group: "Kanvas", status: dialog.item.beStatus, nodes: [], edges: [] } } })}>🔧 Buka Editor Prompt Full-Stack</button></footer></> : (() => { const board = appArtboards.find(item => item.id === dialog.id)!; const chains = connections.filter(item => item.from === board.id || item.to === board.id); return <><div className="dev-os-contract-columns"><article><h3>{board.label} · {board.route}</h3><p>Modul {board.moduleCode} · folder dan file sumber mengikuti indeks sistem.</p><ul>{board.features.map(item => <li key={item}>{item}</li>)}</ul><p>Skor 5 layer ditampilkan dari ledger pada modul terkait.</p></article><article><h3>Port Masuk & Keluar</h3>{chains.map(item => <button className="dev-os-port-row" key={item.id} onClick={() => setDialog({ type: "connection", item })}>{item.from} → {item.to} · FE {item.feStatus} / BE {item.beStatus}</button>)}</article></div><footer><button onClick={() => onKanban?.(undefined, board.id)}>+ Masuk Kanban</button><button onClick={() => onFix?.({ selection: { kind: "feature", moduleCode: board.moduleCode, item: { id: board.moduleCode, name: board.title, level: "L2", moduleCode: board.moduleCode } } })}>🔧 Buat Prompt Modul</button></footer></>; })()}
      </section></div>}
  </section>;
}
