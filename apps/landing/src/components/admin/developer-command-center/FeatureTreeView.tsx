import { ChevronDown, ChevronRight, Search, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { evidenceLayers, getVisibleFeatureRows, type FeatureNode, type Selection } from "../../../../../../packages/dev-os/src/views";

const layerTitles = {
  frontend: "Tampilan dan alur pengguna",
  backend: "Layanan dan logika server",
  database: "Database, integritas data, dan RLS",
  systemInfra: "Infrastruktur dan bukti deployment",
  testing: "Pengujian dan hasil verifikasi",
};
const scoreLegend = "85–100: hijau; 60–84: kuning; di bawah 60: merah; tanpa skor: abu-abu. Blocker kritis: merah.";
const layerNames = { frontend: "Tampilan", backend: "Layanan", database: "Basis data", systemInfra: "Infrastruktur", testing: "Pengujian" };
const stageNames: Record<string, string> = { plan: "Rencana", local_tested: "Teruji lokal", staging: "Lingkungan uji", mvp_ready: "MVP siap", live: "Tayang" };

export default function FeatureTreeView({ roots, query, selection, onSelect, onFix, revealId }: {
  roots: readonly FeatureNode[];
  query: string;
  selection: Selection | null;
  onSelect: (selection: Selection & { kind: "feature" }) => void;
  onFix?: (target: FixTarget) => void;
  revealId?: string;
}) {
  const allIds = useMemo(() => getVisibleFeatureRows(roots, { queries: [], status: undefined },
    new Set(roots.map(node => node.id))).map(row => row.node.id), [roots]);
  const [expanded, setExpanded] = useState(() => new Set(revealId
    ? getVisibleFeatureRows(roots, { queries: [revealId] }, new Set()).map(row => row.node.id) : allIds));
  const revealed = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (revealId) revealed.current?.focus(); }, [revealId]);
  const [local, setLocal] = useState("");
  const [status, setStatus] = useState<"" | "capped" | "ready">("");
  const filtering = Boolean(query.trim() || local.trim() || status);
  const rows = getVisibleFeatureRows(roots, { queries: [query, local], status: status || undefined }, expanded);
  const toggle = (id: string) => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  return <section className="dev-os-view readiness-features" aria-label="Pohon fitur dan matriks kesiapan">
    <div className="dev-os-viewbar dev-os-toolbar dev-os-view-toolbar">
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-primary">
      <label className="dev-os-search"><Search size={15} />
        <input aria-label="Cari pohon fitur" placeholder="Cari fitur atau file…" value={local} onChange={event => setLocal(event.target.value)} />
      </label>
      </div>
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-filters">
      <select aria-label="Filter bukti fitur" value={status} onChange={event => setStatus(event.target.value as typeof status)}>
        <option value="">Semua status</option><option value="capped">Skor dibatasi</option><option value="ready">MVP siap</option>
      </select>
      </div>
      <div className="dev-os-toolbar-zone dev-os-toolbar-zone-actions">
      <button type="button" disabled={filtering} onClick={() => setExpanded(new Set(allIds))}>Buka cabang utama</button>
      <button type="button" disabled={filtering} onClick={() => setExpanded(new Set())}>Lipat semua</button>
      </div>
    </div>
    <div className="dev-os-scroll">
      <table className="dev-os-matrix dev-os-fixed-matrix">
        <thead><tr><th scope="col" title="Hierarki fitur dari domain (L0) hingga pekerjaan yang dapat diverifikasi (L4)">Struktur fitur / modul</th>
          {evidenceLayers.map(([key]) => <th scope="col" key={key} title={`${layerTitles[key]}. ${scoreLegend}`}>{layerNames[key]}</th>)}
          <th scope="col" title="Status MVP dan batas skor aktif">Status</th><th scope="col" title="Skor setelah batas tahap dan blocker">Skor Jujur</th></tr></thead>
        <tbody>{rows.map(({ node, depth, moduleCode, expanded: open }) => {
          const selected = selection?.kind === "feature" && selection.item.id === node.id;
          const sources = node.evidence?.map(item => `${item.path ?? "Path bukti tidak tersedia"}${item.status ? ` (${item.status})` : ""}`).join("\n");
          return <tr key={node.id} data-selected={selected} data-feature-level={node.level}>
            <td><div className="dev-os-tree-label" style={{ paddingInlineStart: depth * 14 }}>
              {node.children?.length ? <button type="button" aria-label={(open ? "Lipat " : "Buka ") + node.name}
                aria-expanded={open} onClick={() => toggle(node.id)} disabled={filtering}>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button> : <span className="dev-os-tree-spacer" />}
              <button type="button" ref={node.id === revealId ? revealed : undefined} aria-pressed={selected} title={sources || undefined} onClick={() => onSelect({ kind: "feature", item: node, moduleCode })}>
                <span className="dev-os-pill dev-os-mono">{node.level}</span> {node.name}
              </button>
            </div></td>
            {evidenceLayers.map(([key]) => {
              const evidence = node.layerScores?.[key];
              const score = evidence?.score;
              const tone = evidence?.criticalBlocker ? "rose" : score == null ? "muted" : score >= 85 ? "emerald" : score >= 60 ? "amber" : "rose";
              const detail = [layerTitles[key], score == null ? "Skor belum tersedia" : `${score}/100`,
                evidence?.criticalBlocker && "Blocker kritis", evidence?.capReason].filter(Boolean).join(" · ");
              return <td key={key}><span className="readiness-mobile-layer" aria-hidden="true">{layerNames[key]}</span>
                <span className="readiness-layer-score" data-tone={tone} title={detail} aria-label={detail}><span className="dev-os-dot" />{score ?? "—"}</span>
              </td>;
            })}
            <td><span className="dev-os-pill" data-tone={node.capReason ? "amber" : node.mvpReady ? "emerald" : undefined} title={node.capReason ?? undefined}>
              {node.capReason ? "Skor dibatasi" : stageNames[node.mvpStatus ?? node.stage ?? ""] ?? (node.mvpReady ? "MVP siap" : "—")}
            </span></td>
            <td className="dev-os-mono"><span className="readiness-mobile-layer">Skor jujur</span>{node.score == null ? "—" : node.score + "/100"}
                {onFix && node.score != null && node.score < 85 && <button className="dev-os-fix-trigger" type="button" title={fixLabel} aria-label={fixLabel}
                 onClick={() => onFix({ selection: { kind: "feature", item: node, moduleCode } })}><Wrench size={13} aria-hidden="true" /> Perbaiki</button>}
            </td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <p className="dev-os-empty">Tidak ada fitur yang cocok.</p>}
    </div>
  </section>;
}
