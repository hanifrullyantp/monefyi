import { useMemo, useState, type ReactNode } from 'react';
import { Check, ClipboardCopy, FileText, Search, X } from 'lucide-react';

export interface BundledDocItem {
  path: string;
  title: string;
  category: string;
  moduleIds: string[];
  exists: boolean;
  lineCount: number;
  sizeBytes: number;
  content: string;
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 font-mono text-[11.5px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-bold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      parts.push(
        <span key={key++} className="font-semibold text-emerald-700 dark:text-emerald-400 underline decoration-dotted">
          {m ? m[1] : token}
        </span>,
      );
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts;
}

export function MarkdownBlocks({ content, query }: { content: string; query: string }) {
  const blocks = useMemo(() => {
    const lines = content.split(/\r?\n/);
    const out: ReactNode[] = [];
    let i = 0;
    let key = 0;
    const q = query.trim().toLowerCase();
    const matchesQuery = (txt: string) => !q || txt.toLowerCase().includes(q);

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        const rawCode = codeLines.join('\n');
        if (matchesQuery(rawCode)) {
          out.push(
            <pre
              key={key++}
              className="rounded-xl bg-slate-900 text-slate-100 p-3.5 text-[11.5px] font-mono overflow-x-auto leading-relaxed"
            >
              {rawCode}
            </pre>,
          );
        }
        continue;
      }

      if (/^#{1,4}\s+/.test(line)) {
        const lvl = line.match(/^(#{1,4})/)?.[1].length ?? 2;
        const txt = line.replace(/^#{1,4}\s+/, '');
        if (matchesQuery(txt)) {
          const cls =
            lvl === 1
              ? 'text-lg font-black text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2 mt-2'
              : lvl === 2
                ? 'text-base font-extrabold text-slate-900 dark:text-white pt-3 border-t border-slate-100 dark:border-slate-800'
                : 'text-sm font-bold text-slate-800 dark:text-slate-100 pt-1.5';
          out.push(
            <div key={key++} className={cls}>
              {renderInline(txt)}
            </div>,
          );
        }
        i++;
        continue;
      }

      if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
        const tableLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          tableLines.push(lines[i].trim());
          i++;
        }
        const parseRow = (r: string) =>
          r
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(tableLines[0]);
        const bodyRows = tableLines.slice(2).map(parseRow);
        const tableText = tableLines.join(' ');
        if (matchesQuery(tableText)) {
          out.push(
            <div key={key++} className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold">
                  <tr>
                    {headers.map((h, hi) => (
                      <th key={hi} className="px-3 py-2 border-b border-slate-200 dark:border-slate-700">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                  {bodyRows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top">
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>,
          );
        }
        continue;
      }

      if (line.trim().startsWith('>')) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        const rawQ = qLines.join(' ');
        if (matchesQuery(rawQ)) {
          out.push(
            <blockquote
              key={key++}
              className="rounded-xl border-l-4 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200"
            >
              {renderInline(rawQ)}
            </blockquote>,
          );
        }
        continue;
      }

      if (/^(\s*[-*]|\s*\d+\.)\s+/.test(line)) {
        const listLines: string[] = [];
        while (i < lines.length && /^(\s*[-*]|\s*\d+\.)\s+/.test(lines[i])) {
          listLines.push(lines[i].replace(/^(\s*[-*]|\s*\d+\.)\s+/, ''));
          i++;
        }
        const filtered = listLines.filter((l) => matchesQuery(l));
        if (filtered.length > 0) {
          out.push(
            <ul key={key++} className="space-y-1.5 pl-4 list-disc text-xs sm:text-[13px] text-slate-700 dark:text-slate-200">
              {filtered.map((item, idx) => (
                <li key={idx} className="leading-relaxed">
                  {renderInline(item)}
                </li>
              ))}
            </ul>,
          );
        }
        continue;
      }

      if (/^---+$/.test(line.trim())) {
        if (!q) out.push(<hr key={key++} className="border-slate-200 dark:border-slate-800 my-2" />);
        i++;
        continue;
      }

      if (line.trim()) {
        if (matchesQuery(line)) {
          out.push(
            <p key={key++} className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
              {renderInline(line)}
            </p>,
          );
        }
      }
      i++;
    }
    return out;
  }, [content, query]);

  return (
    <div className="space-y-3">
      {blocks.length > 0 ? (
        blocks
      ) : (
        <div className="text-xs text-slate-500 py-8 text-center">Tidak ada baris dokumen yang cocok dengan kata kunci "{query}".</div>
      )}
    </div>
  );
}

export default function ReadinessDocViewerModal({
  doc,
  moduleNameLookup,
  onSelectModule,
  onClose,
}: {
  doc: BundledDocItem | null;
  moduleNameLookup: Record<string, string>;
  onSelectModule?: (moduleId: string) => void;
  onClose: () => void;
}) {
  const [docSearch, setDocSearch] = useState('');
  const [copied, setCopied] = useState(false);

  if (!doc) return null;

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs p-3 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                {doc.category}
              </span>
              <h3 className="font-extrabold text-sm sm:text-base truncate">{doc.title}</h3>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <code className="font-mono text-emerald-200">{doc.path}</code>
              <span>· {doc.lineCount} baris</span>
              {doc.moduleIds.map((mid) => {
                if (mid === 'global') return null;
                return (
                  <button
                    key={mid}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectModule?.(mid);
                    }}
                    className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-[10.5px] font-semibold"
                  >
                    Buka Modul {moduleNameLookup[mid] || mid}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Cari di dokumen..."
                className="h-8 pl-8 pr-2.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-white w-44 outline-none focus:border-emerald-400"
              />
            </div>
            <button
              type="button"
              onClick={copyContent}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
              {copied ? 'Disalin' : 'Salin MD'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg bg-slate-800 hover:bg-rose-600 flex items-center justify-center"
              aria-label="Tutup dokumen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 bg-white dark:bg-slate-900">
          <MarkdownBlocks content={doc.content} query={docSearch} />
        </div>
      </div>
    </div>
  );
}
