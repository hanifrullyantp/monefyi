import { BookOpen, FileText, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { filterDocuments, type DocumentItem } from "../../../../../../packages/dev-os/src/views";
import { MarkdownBlocks } from "../ReadinessDocViewerModal";

export default function DocsLibraryView({ docs, query, selectedPath, onSelect, onCopy }: {
  docs: readonly DocumentItem[]; query: string; selectedPath?: string;
  onSelect: (doc: DocumentItem) => void;
  onCopy: (value: string, label: string) => void;
}) {
  const [local, setLocal] = useState("");
  const [category, setCategory] = useState("");
  const visible = useMemo(() => filterDocuments(docs, [query, local], category), [docs, query, local, category]);
  const categories = [...new Set(docs.map(doc => doc.category))].sort();
  const selected = visible.find(doc => doc.path === selectedPath);
  return <section className="dev-os-docs" aria-label="Pustaka Dokumen">
    <aside className="dev-os-explorer">
      <h2><BookOpen size={15} /> Penjelajah Dokumen</h2>
      <label className="dev-os-search"><Search size={15} />
        <input aria-label="Cari isi dokumen" placeholder="Cari isi .md…" value={local} onChange={event => setLocal(event.target.value)} />
      </label>
      <select aria-label="Folder dokumen" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Semua folder</option>{categories.map(item => <option key={item}>{item}</option>)}
      </select>
      {!visible.length && <p className="dev-os-empty">Tidak ada dokumen yang cocok.</p>}
      {categories.map(folder => {
        const files = visible.filter(doc => doc.category === folder);
        return files.length > 0 && <details key={folder} open>
          <summary>{folder} <span className="dev-os-mono">{files.length}</span></summary>
          {files.map(doc => <button type="button" key={doc.path} title={doc.path} aria-pressed={doc.path === selectedPath} onClick={() => onSelect(doc)}>
            <FileText size={14} /> <span>{doc.title}</span>
          </button>)}
        </details>;
      })}
    </aside>
    <section className="dev-os-reader" aria-label="Pembaca Markdown">
      {selected ? <>
        <header className="dev-os-viewbar dev-os-toolbar">
          <code>{selected.path}</code><button type="button" onClick={() => onCopy(selected.path, "Path dokumen")}>Salin path</button>
        </header>
        <article className="dev-os-markdown dark" key={selected.path}>
          <h2>{selected.title}</h2>
          {selected.exists ? <MarkdownBlocks content={selected.content} query="" /> : <p>Isi berkas belum tersedia di bundle.</p>}
        </article>
      </> : <p className="dev-os-empty">{visible.length ? "Pilih dokumen dari penjelajah." : "Tidak ada dokumen untuk ditampilkan."}</p>}
    </section>
  </section>;
}
