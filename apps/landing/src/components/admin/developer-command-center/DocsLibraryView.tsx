import { BookOpen, FileText, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CommandCenterDocument } from "@/lib/readiness/commandCenter";
import { fetchDevData } from "@/lib/readiness/devDataClient";
import { MarkdownBlocks } from "../ReadinessDocViewerModal";

type DocumentSearch = { terms: string };
type SearchResult = { search: DocumentSearch } & ({ paths: Set<string> } | { error: string });

function DocumentContent({ path }: { path: string }) {
  const [content, setContent] = useState<string>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const search = new URLSearchParams({ doc: path });
    fetchDevData<{ content: string }>(request.signal, `?${search}`).then(result => {
      if (!request.signal.aborted) setContent(result.content);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Isi dokumen gagal dimuat.");
    });
    return () => request.abort();
  }, [path, attempt]);

  if (content !== undefined) return <MarkdownBlocks content={content} query="" />;
  if (error) return <div>
    <p role="alert">{error}</p>
    <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Coba lagi</button>
  </div>;
  return <p role="status">Memuat isi dokumen…</p>;
}

export default function DocsLibraryView({ docs, query, selectedPath, onSelect, onCopy }: {
  docs: readonly CommandCenterDocument[]; query: string; selectedPath?: string;
  onSelect: (doc: CommandCenterDocument) => void;
  onCopy: (value: string, label: string) => void;
}) {
  const [local, setLocal] = useState("");
  const [category, setCategory] = useState("");
  const [result, setResult] = useState<SearchResult>();
  const [reading, setReading] = useState(Boolean(selectedPath));
  const reader = useRef<HTMLElement>(null);
  const params = new URLSearchParams();
  for (const term of [query.trim(), local.trim()]) {
    if (term) params.append("q", term);
  }
  const terms = params.toString();
  const search = useMemo<DocumentSearch>(() => ({ terms }), [terms]);
  useEffect(() => {
    if (!search.terms) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { paths } = await fetchDevData<{ paths: string[] }>(request.signal, `?${search.terms}`);
        if (!request.signal.aborted) setResult({ search, paths: new Set(paths) });
      } catch (reason) {
        if (!request.signal.aborted) {
          setResult({ search, error: reason instanceof Error ? reason.message : "Terjadi kesalahan." });
        }
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [search]);
  useEffect(() => {
    if (selectedPath) setReading(true);
  }, [selectedPath]);
  useEffect(() => {
    if (reading && window.matchMedia("(max-width: 700px)").matches) reader.current?.focus();
  }, [reading]);
  const currentResult = result?.search === search ? result : undefined;
  const matchingPaths = currentResult && "paths" in currentResult ? currentResult.paths : undefined;
  const searchError = currentResult && "error" in currentResult ? currentResult.error : undefined;
  const searching = Boolean(terms) && !currentResult;
  const visible = useMemo(() => docs.filter(doc => (!category || doc.category === category) &&
    (!terms || matchingPaths?.has(doc.path))), [docs, category, terms, matchingPaths]);
  const categories = [...new Set(docs.map(doc => doc.category))].sort();
  const selected = docs.find(doc => doc.path === selectedPath);
  return <section className="dev-os-docs" aria-label="Pustaka Dokumen" data-reading={reading && Boolean(selected)}>
    <aside className="dev-os-explorer">
      <h2><BookOpen size={15} /> Penjelajah Dokumen</h2>
      <label className="dev-os-search"><Search size={15} />
        <input aria-label="Cari dokumen" placeholder="Cari judul, lokasi, atau isi…" value={local} onChange={event => setLocal(event.target.value)} />
      </label>
      <select aria-label="Folder dokumen" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Semua folder</option>{categories.map(item => <option key={item}>{item}</option>)}
      </select>
      {searching && <p className="dev-os-empty" role="status">Mencari dokumen…</p>}
      {searchError && <p className="dev-os-empty" role="alert">Pencarian dokumen gagal. {searchError}</p>}
      {!searching && !searchError && !visible.length && <p className="dev-os-empty">Tidak ada dokumen yang cocok.</p>}
      {categories.map(folder => {
        const files = visible.filter(doc => doc.category === folder);
        return files.length > 0 && <details key={folder} open>
          <summary>{folder} <span className="dev-os-mono">{files.length}</span></summary>
          {files.map(doc => <button type="button" key={doc.path} title={doc.path} aria-pressed={doc.path === selectedPath} onClick={() => { onSelect(doc); setReading(true); }}>
            <FileText size={14} /> <span>{doc.title}</span>
          </button>)}
        </details>;
      })}
    </aside>
    <section className="dev-os-reader" aria-label="Isi dokumen" ref={reader} tabIndex={-1}>
      {selected ? <>
        <header className="dev-os-viewbar dev-os-toolbar">
          <button type="button" className="readiness-doc-back" onClick={() => setReading(false)}>← Daftar dokumen</button>
          <code>{selected.path}</code><button type="button" onClick={() => onCopy(selected.path, "Lokasi dokumen")}>Salin lokasi</button>
        </header>
        <article className="dev-os-markdown dark" key={selected.path}>
          <h2>{selected.title}</h2>
          {selected.exists ? <DocumentContent path={selected.path} /> : <p>Isi berkas belum tersedia.</p>}
        </article>
      </> : !searching && !searchError && <p className="dev-os-empty">{visible.length ? "Pilih dokumen dari penjelajah." : "Tidak ada dokumen untuk ditampilkan."}</p>}
    </section>
  </section>;
}
