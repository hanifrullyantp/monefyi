import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { SlidersHorizontal, Wrench } from "lucide-react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import type { AppConnection } from "../../../../../../packages/dev-os/src/pipeGraph";
import { needsPipeRepair } from "../../../../../../packages/dev-os/src/priorityAlerts";
import { getBrokenPipeChains, getIsolatedPipeNodes, matchesText, type PipeChain, type PipeStatus } from "../../../../../../packages/dev-os/src/views";
import PipeContractDialog from "./PipeContractDialog";
import PipeFlowCanvas from "./PipeFlowCanvas";
import { layoutAppMap, layoutPipeChains, statusLabel, type CanvasTarget, type Lens, type Mode } from "./pipeCanvasLayout";

type GraphMode = "business" | "technical";
const modes: Record<Mode, string> = { canvas: "Peta aplikasi", business: "Alur bisnis", technical: "Teknis kode" };
const lenses: Record<Lens, string> = { all: "Semua lapisan", fe: "Fokus FE", be: "Fokus BE", gaps: "Belum nyambung / sebagian" };
const noConnections: readonly AppConnection[] = [];

export default function PipeGraphView({ graphs, query, selectedId, onSelect, onFix, initialMode = "business", reveal, connections = noConnections, onKanban, onCopy, pending = false }: {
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
  const [scope, setScope] = useState<string | null | undefined>(selectedId);
  const [highlight, setHighlight] = useState<string | undefined>(selectedId);
  const [group, setGroup] = useState("");
  const [gaps, setGaps] = useState(false);
  const [brokenOnly, setBrokenOnly] = useState(false);
  const [lens, setLens] = useState<Lens>("all");
  const [dialog, setDialog] = useState<CanvasTarget>();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aspect, setAspect] = useState(1);
  const dialogOpener = useRef<Element>(null);
  const selectedFromCanvas = useRef<string | undefined>(undefined);
  const pickerId = useId();
  const filterId = useId();
  const chainPicker = useRef<HTMLSelectElement>(null);
  const chainList = useRef<HTMLElement>(null);
  const appMode = useRef<HTMLButtonElement>(null);
  const graphMode = mode === "technical" ? "technical" : "business";
  const chains = graphs[graphMode];

  useEffect(() => {
    if (selectedFromCanvas.current !== selectedId) {
      setScope(selectedId);
      setHighlight(selectedId);
    }
    selectedFromCanvas.current = selectedId;
  }, [selectedId]);

  const visible = useMemo(() => (brokenOnly ? getBrokenPipeChains(chains) : chains).filter(chain =>
    (!group || chain.group === group) && (!gaps || chain.status !== "SIAP") &&
    matchesText([query], [chain.id, chain.title, chain.description, chain.status, chain.sourceStatus, ...chain.nodes.flatMap(node => [node.label, node.detail, node.path])]),
  ), [chains, group, gaps, brokenOnly, query]);
  const scoped = scope === null ? undefined : (reveal ? chains : visible).find(chain => chain.id === scope) ?? visible[0];
  const shown = useMemo(() => scoped ? [scoped] : visible, [scoped, visible]);
  const active = shown.find(chain => chain.id === highlight) ?? scoped;
  const choices = scoped && !visible.includes(scoped) ? [scoped, ...visible] : visible;
  const groups = new Map<string, PipeChain[]>();
  for (const chain of choices) {
    const items = groups.get(chain.group) ?? [];
    items.push(chain);
    groups.set(chain.group, items);
  }
  const layoutAspect = scope === null && mode !== "canvas" ? aspect : 1;
  const layout = useMemo(() => mode === "canvas" ? layoutAppMap(connections, query, lens) : layoutPipeChains(shown, layoutAspect), [mode, connections, query, lens, shown, layoutAspect]);
  const layoutKey = JSON.stringify([mode, mode === "canvas" ? null : scoped?.id ?? null]);
  const positionKey = `dev-os:pipe-layout:${mode !== "canvas" && !scoped ? 2 : 1}:${layoutKey}`;
  const isolated = active ? getIsolatedPipeNodes(active) : [];

  useEffect(() => {
    if (reveal) {
      chainList.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
      chainPicker.current?.focus();
    }
  }, [reveal, scoped?.id]);

  function chooseChain(chain?: PipeChain) {
    setScope(chain?.id ?? null);
    setHighlight(chain?.id);
    if (chain) inspectChain(chain);
  }

  function resetFilterSelection() {
    setHighlight(undefined);
  }

  function inspectChain(chain: PipeChain) {
    selectedFromCanvas.current = chain.id;
    setHighlight(chain.id);
    onSelect(chain);
  }

  function changeMode(value: Mode) {
    setMode(value);
    setGroup("");
    setScope(value === "canvas" || value === "technical" && !graphs.technical.some(chain => chain.id === selectedId) ? undefined : selectedId);
    setHighlight(undefined);
    setDialog(undefined);
  }

  return <section className="dev-os-view pipe-canvas" aria-label="Peta koneksi pipa">
    <div className="dev-os-viewbar pipe-canvas-toolbar">
      <div className="dev-os-segment" role="group" aria-label="Mode peta">
        {(Object.keys(modes) as Mode[]).map(value => <button key={value} type="button"
          ref={value === "canvas" ? appMode : undefined} aria-pressed={mode === value} onClick={() => { if (mode !== value) changeMode(value); }}>{modes[value]}</button>)}
      </div>
      <button type="button" className="pipe-filter-toggle" aria-expanded={filtersOpen} aria-controls={filterId}
        onClick={() => setFiltersOpen(open => !open)}><SlidersHorizontal size={14} aria-hidden="true" /> Filter</button>
      <div className="pipe-filter-panel" id={filterId} data-open={filtersOpen}>
      {mode === "canvas" ? <div className="dev-os-segment" role="group" aria-label="Lapisan peta">
        {(Object.keys(lenses) as Lens[]).map(value => <button key={value} type="button"
          aria-pressed={lens === value} onClick={() => setLens(value)}>{lenses[value]}</button>)}
      </div> : <div className="dev-os-toolbar" role="group" aria-label="Filter alur">
        <select aria-label="Kelompok alur" value={group} onChange={event => { setGroup(event.target.value); resetFilterSelection(); }}>
          <option value="">Semua kelompok</option>{[...new Set(chains.map(chain => chain.group))].map(item => <option key={item}>{item}</option>)}
        </select>
        <button type="button" aria-pressed={brokenOnly} onClick={() => { setBrokenOnly(value => !value); setGroup(""); resetFilterSelection(); }}>Belum nyambung</button>
        <label><input type="checkbox" checked={gaps} onChange={event => { setGaps(event.target.checked); resetFilterSelection(); }} /> Perlu diperiksa</label>
      </div>}
      <div className="pipe-canvas-legend" aria-label="Arti pola garis">
        {(Object.keys(statusLabel) as PipeStatus[]).map(status => <span key={status} data-status={status}><i aria-hidden="true" />{statusLabel[status]}</span>)}
      </div>
      </div>
    </div>
    {mode !== "canvas" && <div className="pipe-chain-mobile">
      <label htmlFor={pickerId}>Pilih alur</label>
      <select id={pickerId} ref={chainPicker} value={scoped?.id ?? ""} onChange={event => chooseChain(chains.find(chain => chain.id === event.target.value))}>
        <option value="">Semua alur</option>
        {[...groups].map(([label, items]) => <optgroup key={label} label={label}>
          {items.map(chain => <option key={chain.id} value={chain.id}>{chain.title} · {statusLabel[chain.status]}{!visible.includes(chain) ? " · di luar filter" : ""}</option>)}
        </optgroup>)}
      </select>
    </div>}
    <div className="pipe-canvas-body" data-application={mode === "canvas"}>
      {mode !== "canvas" && <nav ref={chainList} className="pipe-chain-list" aria-label="Daftar alur">
        <button type="button" aria-current={!scoped} onClick={() => chooseChain()}>Semua alur</button>
        {[...groups].map(([label, items]) => <div className="pipe-chain-group" role="group" aria-label={label} key={label}>
          <strong>{label}</strong>
          {items.map(chain => <button key={chain.id} type="button" aria-current={scoped?.id === chain.id} aria-pressed={active?.id === chain.id}
            onClick={() => chooseChain(chain)}>{chain.title}<small data-status={chain.status}>{statusLabel[chain.status]}{!visible.includes(chain) ? " · di luar filter" : ""}</small></button>)}
        </div>)}
      </nav>}
      <PipeFlowCanvas key={layoutKey} layout={layout} positionKey={positionKey} focusChain={mode !== "canvas" && Boolean(scoped)}
        onAspectChange={setAspect} highlight={shown.some(chain => chain.id === highlight) ? highlight : undefined} onSelect={inspectChain} onInspect={(target, opener) => {
        dialogOpener.current = opener;
        setDialog(target);
      }} />
    </div>
    {mode !== "canvas" && active && <div className="pipe-chain-details">
      {active.description && <p>{active.description}</p>}
      {isolated.length > 0 && <p>Belum tersambung pada alur ini: {isolated.map(node => node.label).join(", ")}.</p>}
      <div className="dev-os-toolbar">
        <button type="button" onClick={() => inspectChain(active)}>Periksa rantai</button>
        {onFix && needsPipeRepair(active) && <button type="button" title={fixLabel}
          onClick={() => onFix({ selection: { kind: "pipe", item: active } })}><Wrench size={13} aria-hidden="true" /> Perbaiki</button>}
      </div>
    </div>}
    {dialog && <PipeContractDialog target={dialog} onChange={setDialog} onRestoreFocus={() => {
      const opener = dialogOpener.current;
      if (opener?.isConnected && (opener instanceof HTMLElement || opener instanceof SVGElement)) opener.focus();
      else appMode.current?.focus();
    }} connections={connections} onFix={onFix} onKanban={onKanban} onCopy={onCopy} pending={pending} />}
  </section>;
}
