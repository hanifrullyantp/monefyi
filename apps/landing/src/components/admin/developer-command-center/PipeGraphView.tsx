import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Wrench } from "lucide-react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { needsPipeRepair } from "../../../../../../packages/dev-os/src/priorityAlerts";
import { getActivePipeNodes, getIsolatedPipeNodes, getQuickPipeChains, matchesText, type PipeChain, type PipeEdge } from "../../../../../../packages/dev-os/src/views";

type Mode = "business" | "technical";
const labels = {
  business: ["Masuk / sumber", "Pengolahan", "Hasil antara", "Tujuan / tindak lanjut"],
  technical: ["Route / UI", "Bridge / service", "Database / SQL", "Target / runtime"],
};
const color: Record<PipeEdge["status"], string> = { SIAP: "#10B981", SEBAGIAN: "#F59E0B", "BELUM NYAMBUNG": "#EF4444", "BELUM DICEK": "#94A3B8" };
const nodeKey = (chain: string, id: string) => chain + "/" + id;

export default function PipeGraphView({ graphs, query, selectedId, onSelect, onFix, initialMode = "business", reveal }: {
  graphs: Record<Mode, PipeChain[]>; query: string; selectedId?: string; onSelect: (chain: PipeChain) => void;
  onFix?: (target: FixTarget) => void;
  initialMode?: Mode;
  reveal?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const picker = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (reveal) picker.current?.focus(); }, [reveal]);
  const [group, setGroup] = useState("");
  const [gaps, setGaps] = useState(false);
  const [brokenOnly, setBrokenOnly] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const markers = useId();
  const chains = graphs[mode];
  const visible = useMemo(() => chains.filter(chain => (!group || chain.group === group) && (!gaps || chain.status !== "SIAP") &&
    (!brokenOnly || (chain.status === "BELUM NYAMBUNG" || chain.status === "SEBAGIAN" || chain.sourceStatus === "PUTUS")) &&
    matchesText([query], [chain.id, chain.title, chain.description, chain.status, chain.sourceStatus, ...chain.nodes.map(node => node.label)])), [chains, group, gaps, brokenOnly, query]);
  const selected = chains.find(chain => chain.id === selectedId);
  const shown = useMemo(() => selected ? [selected] : visible.slice(0, 1), [visible, selected]);
  const activeNodes = useMemo(() => getActivePipeNodes(selected), [selected]);
  const quickChains = useMemo(() => getQuickPipeChains(mode, chains), [mode, chains]);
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
  }, [shown]);

  const groups = [...new Set(chains.map(chain => chain.group))];
  return <section className="dev-os-view" aria-label="Peta Koneksi Pipa">
    <div className="dev-os-viewbar dev-os-toolbar dev-os-pipe-toolbar">
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-primary">
      <div className="dev-os-segment" aria-label="Mode peta">
        <button type="button" aria-pressed={mode === "business"} onClick={() => {setMode("business"); setGroup("");}}>Alur Fitur Bisnis</button>
        <button type="button" aria-pressed={mode === "technical"} onClick={() => {setMode("technical"); setGroup("");}}>Peta Teknis Kode</button>
      </div>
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
          {labels[mode].map((label, column) => <section key={label} className="dev-os-graph-column">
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
