import { ChevronLeft, ChevronRight, ClipboardCopy, FileText, PanelRight } from "lucide-react";
import { useState } from "react";
import { fixLabel, type FixTarget } from "../../../../../../packages/dev-os/src/fixPrompt";
import { assignedTeams, type AssignedTeam, type KanbanCard } from "../../../../../../packages/dev-os/src/kanban";
import { describeSelection, type DocumentItem, type LedgerModule, type Selection } from "../../../../../../packages/dev-os/src/views";

interface Props {
  selection: Selection | null;
  collapsed: boolean;
  onToggle: () => void;
  onAssign: (team: AssignedTeam) => void;
  onSendToKanban: () => void;
  modules: readonly LedgerModule[];
  documents: readonly DocumentItem[];
  paths: ReadonlySet<string>;
  team: AssignedTeam;
  pending: boolean;
  onDoc: (doc: DocumentItem) => void;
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
    <label>Acceptance criteria kartu<textarea rows={4} value={draft} onChange={event => setDraft(event.target.value)} /></label>
    <button type="submit" disabled={pending || draft === card.acceptanceCriteria.join("\n")}>Simpan kriteria</button>
  </form>;
}

export default function InspectorDrawer(props: Props) {
  const { selection, collapsed, onToggle, onAssign, onSendToKanban, modules, documents, paths } = props;
  const details = selection && describeSelection(selection, modules);
  if (collapsed) return <aside className="dev-os-rail" id="dev-os-inspector"><button type="button" onClick={onToggle} aria-label="Buka inspector"><ChevronLeft size={16}/></button></aside>;
  const docs = documents.filter(doc => details?.docPaths.includes(doc.path));
  const files = [...new Set(details?.codePaths ?? [])].filter(path => paths.has(path));
  return <aside className="dev-os-inspector" id="dev-os-inspector" aria-label="Inspector">
    <header className="dev-os-inspector-head">
      <div className="dev-os-toolbar"><PanelRight size={15} /><strong>Inspector</strong>
        <button type="button" onClick={onToggle} aria-label="Tutup inspector"><ChevronRight size={16} /></button>
      </div>
      {details && <><small className="dev-os-mono">{details.id}</small><h2>{details.title}</h2></>}
    </header>
    <div className="dev-os-inspector-body">
      <section className="dev-os-business">
        <h3>Artinya Bagi Bisnis</h3>
        <p>{details?.description || "Pilih fitur, rantai, kartu, atau dokumen untuk melihat bukti dan batas penggunaannya."}</p>
        <details><summary>Arti skor, titik, dan garis</summary>
          <p>Skor jujur menunjukkan kesiapan saat ini. Raw adalah nilai sebelum pembatas. Cap aktif menahan skor saat masih ada hambatan atau tahap verifikasi yang belum dilewati.</p>
          <p>FE = yang terlihat di layar, BE = proses server, DB/RLS = data dan siapa yang boleh mengakses, DEPLOY = versi tayang, TEST = hasil tes.</p>
          <p>Hijau = sambungan tercatat siap, kuning = sebagian, merah = putus atau belum tersambung, abu-abu = belum dicek.</p>
        </details>
      </section>
      <section>
        <h3>Checklist Bukti Kesiapan</h3>
        {selection?.kind === "feature" && selection.item.score != null && <p className="dev-os-mono">
          {selection.item.score}/100{selection.item.rawScore != null && " (Raw " + selection.item.rawScore + (selection.item.capReason ? " · Cap Aktif" : "") + ")"}
        </p>}
        {details?.checks.length ? <ul className="dev-os-checks">{details.checks.map(check => <li key={check.id}>
          <span className="dev-os-pill" data-tone={check.pass ? "emerald" : "rose"}>{check.pass ? "Pass" : "Fail"}</span>
          <span><strong>{check.id}</strong> · {check.title}{check.detail && <small>{check.detail}</small>}
            {!check.pass && selection && props.onFix && <button className="dev-os-fix-trigger" type="button"
              onClick={() => props.onFix?.({ selection, check })}>{fixLabel}</button>}
          </span>
        </li>)}</ul> : <p>Belum ada bukti untuk pilihan ini.</p>}
      </section>
      <section className="dev-os-attachments">
        <h3>Dokumen &amp; Kode Terkait</h3>
        {docs.map(doc => <button type="button" key={doc.path} onClick={() => props.onDoc(doc)}><FileText size={14}/>{doc.title}</button>)}
        {files.map(path => <button type="button" key={path} onClick={() => props.onCopy(path, "Path kode")} title="Salin path kode">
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
          {assignedTeams.map(team => <option key={team}>{team}</option>)}
        </select>
      </label>
      {details && selection?.kind !== "card" && selection?.kind !== "doc" && <button type="button" className="dev-os-primary"
        onClick={onSendToKanban} disabled={props.pending}>Kirim ke Kanban</button>}
    </footer>
  </aside>;
}
