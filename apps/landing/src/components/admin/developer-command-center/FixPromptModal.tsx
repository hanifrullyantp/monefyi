import { useEffect, useRef, useState } from "react";
import { assignedTeams, isWritablePath, kanbanLayers } from "../../../../../../packages/dev-os/src/kanban";
import { buildFixPrompt, cleanLines, commandsForDraft, fixModes, teamLabels, type FixPromptDraft } from "../../../../../../packages/dev-os/src/fixPrompt";
import { taskLayerLabels } from "./labels";

function Attachments({ label, options, value, onChange }: {
  label: string;
  options: ReadonlySet<string>;
  value: string[];
  onChange: (paths: string[]) => void;
}) {
  const [candidates, setCandidates] = useState(value);
  const [path, setPath] = useState("");
  const valid = isWritablePath(path.trim()) && options.has(path.trim());
  return <fieldset>
    <legend>{label}</legend>
    <div className="dev-os-fix-paths">{candidates.map(item => <label key={item}>
      <input type="checkbox" checked={value.includes(item)} disabled={!value.includes(item) && value.length >= 48}
        onChange={event => onChange(event.target.checked ? [...value, item] : value.filter(path => path !== item))} />
      <code>{item}</code>
    </label>)}</div>
    <label>Lokasi berkas dalam indeks<input value={path} onChange={event => setPath(event.target.value)} /></label>
    <button type="button" disabled={!valid || value.includes(path.trim()) || value.length >= 48} onClick={() => {
      const item = path.trim();
      setCandidates(previous => [...new Set([...previous, item])]);
      onChange([...value, item]);
      setPath("");
    }}>Tambahkan berkas</button>
    {path && !valid && <small>Gunakan lokasi lengkap yang ada di indeks.</small>}
  </fieldset>;
}

export default function FixPromptModal({ initial, repoPaths, docsPaths, onClose, onSave }: {
  initial: FixPromptDraft;
  repoPaths: ReadonlySet<string>;
  docsPaths: ReadonlySet<string>;
  onClose: () => void;
  onSave: (draft: FixPromptDraft) => Promise<string>;
}) {
  const [fields, setFields] = useState(initial);
  const [criteria, setCriteria] = useState(initial.acceptanceCriteria.join("\n"));
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    titleField.current?.focus();
    return () => element?.close();
  }, []);
  const draft = { ...fields, title: fields.title.trim(), acceptanceCriteria: cleanLines(criteria) };
  const prompt = buildFixPrompt(draft);
  const invalid = !draft.title || draft.acceptanceCriteria.length > 48 ||
    draft.acceptanceCriteria.some(item => item.length > 2000) || prompt.length > 32000;

  async function act(value: string, label: string, save: boolean) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice("");
    // Invoke the clipboard while the click still has user activation.
    const clipboard = (async () => {
      try {
        await navigator.clipboard.writeText(value);
        return label + " disalin.";
      } catch {
        return label + " gagal disalin.";
      }
    })();
    try {
      let storage = "";
      if (save) {
        try { storage = await onSave(draft); }
        catch (error) { storage = error instanceof Error ? error.message : "Prompt gagal disimpan."; }
      }
      setNotice([storage, await clipboard].filter(Boolean).join(" "));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <dialog ref={dialog} className="dev-os-dialog dev-os-fix-dialog" aria-label="Buat Prompt Perbaikan"
    onCancel={event => { event.preventDefault(); if (!busy.current) onClose(); }}>
    <header className="dev-os-toolbar"><h2>Buat Prompt Perbaikan</h2>
      <button type="button" aria-label="Tutup prompt" onClick={onClose} disabled={pending}>Tutup</button>
    </header>
    <p><code>{draft.id}</code> · Modul {draft.moduleCode}</p>
    <div className="dev-os-fix-grid">
      <fieldset disabled={pending}>
        <legend>Target dan bukti</legend>
        <label>Judul<input ref={titleField} value={fields.title} maxLength={300} onChange={event => setFields({ ...fields, title: event.target.value })} /></label>
        <label>Lapisan<select value={fields.layer} onChange={event => setFields({ ...fields, layer: event.target.value as FixPromptDraft["layer"] })}>
          {kanbanLayers.map(layer => <option key={layer} value={layer}>{taskLayerLabels[layer]}</option>)}
        </select></label>
        <Attachments label="File terkait" options={repoPaths} value={fields.targetPaths} onChange={targetPaths => setFields({ ...fields, targetPaths })} />
        <Attachments label="Dokumen terkait" options={docsPaths} value={fields.docPaths} onChange={docPaths => setFields({ ...fields, docPaths })} />
        <label>Kriteria penerimaan<textarea rows={5} value={criteria} onChange={event => setCriteria(event.target.value)} /></label>
        <label>Mode IDE<select value={fields.mode} onChange={event => setFields({ ...fields, mode: event.target.value as FixPromptDraft["mode"] })}>
          {fixModes.map(mode => <option key={mode}>{mode}</option>)}
        </select></label>
        <label>Penanggung jawab<select value={fields.team} onChange={event => setFields({ ...fields, team: event.target.value as FixPromptDraft["team"] })}>
          {assignedTeams.map(team => <option key={team} value={team}>{teamLabels[team]}</option>)}
        </select></label>
        <label>Catatan pemilik<textarea rows={3} value={fields.notes} onChange={event => setFields({ ...fields, notes: event.target.value })} /></label>
      </fieldset>
      <label>Pratinjau instruksi<textarea className="dev-os-fix-preview" readOnly value={prompt} /></label>
    </div>
    {invalid && <p role="status">Isi judul dan batasi prompt hingga 32.000 karakter, dengan maksimal 48 kriteria sepanjang 2.000 karakter per baris.</p>}
    <p role="status" aria-live="polite">{pending ? "Memproses tindakan…" : notice}</p>
    <footer className="dev-os-toolbar">
      <button type="button" disabled={pending} onClick={() => void act(prompt, "Prompt", false)}>📋 Salin Prompt untuk IDE</button>
      <button type="button" className="dev-os-primary" disabled={pending || invalid} onClick={() => void act(prompt, "Prompt", true)}>Simpan sebagai tugas dan salin</button>
      <button type="button" disabled={pending} onClick={() => void act(commandsForDraft(draft), "Perintah CLI", false)}>⚡ Salin Perintah CLI</button>
    </footer>
  </dialog>;
}
