import { ClipboardCopy, FileText, PanelRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fixLabel, teamLabels, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { assignedTeams, type AssignedTeam, type KanbanCard } from "../../../../../../packages/dev-os/src/kanban";
import { describeSelection, type LedgerModule, type Selection } from "../../../../../../packages/dev-os/src/views";
import type { CommandCenterDocument } from "@/lib/readiness/commandCenter";

interface Props {
  selection: Selection | null;
  collapsed: boolean;
  onToggle: () => void;
  onAssign: (team: AssignedTeam) => void;
  onSendToKanban: () => void;
  modules: readonly LedgerModule[];
  documents: readonly CommandCenterDocument[];
  paths: ReadonlySet<string>;
  team: AssignedTeam;
  pending: boolean;
  onDoc: (doc: CommandCenterDocument) => void;
  onCopy: (value: string, label: string) => void;
  onCriteria: (card: KanbanCard, values: string[]) => void;
  onFix?: (target: FixTarget) => void;
}

function CardDraft({ card, pending, onSave }: {
  card: KanbanCard; pending: boolean; onSave: (card: KanbanCard, values: string[]) => void;
}) {
  const [draft, setDraft] = useState(card.acceptanceCriteria.join("\n"));
  return <form className="dev-os-draft" onSubmit={event => {
    event.preventDefault();
    onSave(card, draft.split("\n").map(item => item.trim()).filter(Boolean));
  }}>
    <label>Kriteria penerimaan<textarea rows={4} value={draft} onChange={event => setDraft(event.target.value)} /></label>
    <button type="submit" disabled={pending || draft === card.acceptanceCriteria.join("\n")}>Simpan kriteria</button>
  </form>;
}

export default function InspectorDrawer(props: Props) {
  const { selection, collapsed, onToggle, onAssign, onSendToKanban, modules, documents, paths } = props;
  const [mobile, setMobile] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const element = dialog.current;
    if (!mobile || collapsed || !element) return;
    element.showModal();
    return () => element.close();
  }, [mobile, collapsed]);
  const details = selection && describeSelection(selection, modules);
  if (collapsed) return <aside id="dev-os-inspector" hidden />;
  const docs = documents.filter(doc => details?.docPaths.includes(doc.path));
  const files = [...new Set(details?.codePaths ?? [])].filter(path => paths.has(path));
  const content = <>
    <header className="dev-os-inspector-head">
      <div className="dev-os-toolbar"><PanelRight size={15} /><strong>Panel detail</strong>
        <button type="button" autoFocus={mobile} onClick={onToggle} aria-label="Tutup panel detail"><X size={16} /></button>
      </div>
      {details && <><small className="dev-os-mono">{details.id}</small><h2>{details.title}</h2></>}
    </header>
    <div className="dev-os-inspector-body">
      <section className="dev-os-business">
        <h3>Dampak bagi bisnis</h3>
        <p>{details?.description || "Pilih fitur, rantai, kartu, atau dokumen untuk melihat bukti dan batas penggunaannya."}</p>
        <details><summary>Arti skor, titik, dan garis</summary>
          <p>Skor jujur menunjukkan kesiapan saat ini. Skor dibatasi jika masih ada hambatan atau tahap verifikasi yang belum dilewati.</p>
          <p>Lima lapisan yang dinilai: tampilan, layanan, basis data dan aksesnya, infrastruktur, serta pengujian.</p>
          <p>Hijau = sambungan tercatat siap, kuning = sebagian, merah = putus atau belum tersambung, abu-abu = belum dicek.</p>
        </details>
      </section>
      <section>
        <h3>Daftar periksa bukti kesiapan</h3>
        {selection?.kind === "feature" && selection.item.score != null && <p className="dev-os-mono">
          {selection.item.score}/100{selection.item.rawScore != null && " (Sebelum pembatas: " + selection.item.rawScore + ")"}
        </p>}
        {details?.checks.length ? <ul className="dev-os-checks">{details.checks.map(check => <li key={check.id}>
          <span className="dev-os-pill" data-tone={check.pass ? "emerald" : "rose"}>{check.pass ? "Lulus" : "Belum lulus"}</span>
          <span><strong>{check.id}</strong> · {check.title}{check.detail && <small>{check.detail}</small>}
            {!check.pass && selection && props.onFix && <button className="dev-os-fix-trigger" type="button"
              onClick={() => props.onFix?.({ selection, check })}>{fixLabel}</button>}
          </span>
        </li>)}</ul> : <p>Belum ada bukti untuk pilihan ini.</p>}
      </section>
      <section className="dev-os-attachments">
        <h3>Dokumen &amp; Kode Terkait</h3>
        {docs.map(doc => <button type="button" key={doc.path} onClick={() => props.onDoc(doc)}><FileText size={14}/>{doc.title}</button>)}
        {files.map(path => <button type="button" key={path} onClick={() => props.onCopy(path, "Lokasi kode")} title="Salin lokasi kode">
          <ClipboardCopy size={14}/><code>{path}</code>
        </button>)}
        {!docs.length && !files.length && <p>Belum ada lampiran terindeks.</p>}
        {selection?.kind === "card" && <>
          {selection.item.agentExecutionPrompt && <button type="button" onClick={() => props.onCopy(selection.item.agentExecutionPrompt, "Prompt agen")}>Salin prompt</button>}
          <CardDraft key={selection.item.cardCode + (selection.item.updatedAt ?? "")} card={selection.item} pending={props.pending} onSave={props.onCriteria} />
        </>}
      </section>
    </div>
    <footer className="dev-os-inspector-footer">
      <label>Penanggung jawab
        <select value={props.team} disabled={props.pending || !details || selection?.kind === "doc"} onChange={event => onAssign(event.target.value as AssignedTeam)}>
          {assignedTeams.map(team => <option key={team} value={team}>{teamLabels[team]}</option>)}
        </select>
      </label>
      {details && selection?.kind !== "card" && selection?.kind !== "doc" && <button type="button" className="dev-os-primary"
        onClick={onSendToKanban} disabled={props.pending}>Jadikan tugas</button>}
    </footer>
  </>;
  if (mobile) return <dialog ref={dialog} className="dev-os-inspector readiness-sheet" id="dev-os-inspector" aria-label="Panel detail"
    onCancel={event => { event.preventDefault(); onToggle(); }}>{content}</dialog>;
  return <aside className="dev-os-inspector" id="dev-os-inspector" aria-label="Panel detail">{content}</aside>;
}
