import { useEffect, useState } from 'react';
import { Bot, Check, Copy, Download, HelpCircle, Package, Puzzle, Sparkles, X } from 'lucide-react';
import { useStore } from '../../store';
import { toast } from '../ui';

interface DownloadEntry {
  id: string;
  label: string;
  filename: string;
  url: string;
  sizeBytes: number;
  sha256: string;
  install: string;
}

interface DownloadsManifest {
  generatedAt: string;
  studioUrl: string;
  files: DownloadEntry[];
}

const FALLBACK: DownloadsManifest = {
  generatedAt: '',
  studioUrl: 'https://3d.froyek.com',
  files: [
    {
      id: 'claude-mcpb',
      label: 'Claude Desktop (.mcpb)',
      filename: 'froyek-3d-claude-desktop.mcpb',
      url: '/downloads/froyek-3d-claude-desktop.mcpb',
      sizeBytes: 0,
      sha256: '',
      install: 'Klik dua kali file .mcpb untuk memasang di Claude Desktop.',
    },
    {
      id: 'gemini-extension',
      label: 'Gemini CLI (ekstensi)',
      filename: 'froyek-3d-gemini-extension.zip',
      url: '/downloads/froyek-3d-gemini-extension.zip',
      sizeBytes: 0,
      sha256: '',
      install: 'Ekstrak, lalu jalankan: gemini extensions link ./froyek-3d',
    },
    {
      id: 'skill',
      label: 'Skill Froyek 3D (preview 2D/3D)',
      filename: 'froyek-3d-skill.zip',
      url: '/downloads/froyek-3d-skill.zip',
      sizeBytes: 0,
      sha256: '',
      install: 'Ekstrak folder froyek-3d-design ke ~/.claude/skills/ (atau folder skill agen Anda).',
    },
    {
      id: 'stdio',
      label: 'MCP stdio manual (Node 20+)',
      filename: 'froyek-mcp-stdio.mjs',
      url: '/downloads/froyek-mcp-stdio.mjs',
      sizeBytes: 0,
      sha256: '',
      install: 'node froyek-mcp-stdio.mjs — daftarkan sebagai MCP server stdio di klien mana pun.',
    },
  ],
};

function formatSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const FILE_ICONS: Record<string, typeof Package> = {
  'claude-mcpb': Sparkles,
  'gemini-extension': Bot,
  skill: Puzzle,
  stdio: Package,
};

/** Modal "Pasang di AI (MCP & Skill)": unduhan Claude Desktop, Gemini CLI, skill, dan server stdio. */
export function McpInstallModal() {
  const s = useStore();
  const [manifest, setManifest] = useState<DownloadsManifest>(FALLBACK);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!s.showMcpInstall) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') useStore.getState().ui({ showMcpInstall: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s.showMcpInstall]);

  useEffect(() => {
    if (!s.showMcpInstall || loaded) return;
    let alive = true;
    fetch('/downloads/manifest.json', { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<DownloadsManifest>) : null))
      .then((data) => {
        if (alive && data && Array.isArray(data.files) && data.files.length > 0) setManifest(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [s.showMcpInstall, loaded]);

  if (!s.showMcpInstall) return null;

  const close = () => s.ui({ showMcpInstall: false });

  const copyInstall = async (entry: DownloadEntry) => {
    try {
      await navigator.clipboard.writeText(entry.install);
      setCopied(entry.id);
      window.setTimeout(() => setCopied(null), 2200);
      toast('Langkah instalasi disalin', 'success');
    } catch {
      toast('Clipboard dibatasi browser — salin manual teks instalasi', 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'rgba(0,0,0,0.55)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}
        data-testid="mcp-install-modal"
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}>
              <PlugIcon />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14px] font-extrabold leading-tight">Pasang Froyek 3D di AI Anda</h2>
              <p className="text-[11px] sm:truncate" style={{ color: 'var(--text-tertiary)' }}>
                MCP untuk Claude &amp; Gemini, plus skill dengan pratinjau denah/kabinet 2D + 3D
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm p-2" onClick={close} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-3">
          <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Unduh, pasang, lalu minta AI Anda: <i>“Buat kitchen set 3 meter, tampilkan pratinjau, lalu buka di 3d.froyek.com”</i>. Hasil generate
            dibuka satu klik lewat tautan <code>?import=auto</code> — tanpa salin-tempel JSON.
          </p>

          {manifest.files.map((entry) => {
            const Icon = FILE_ICONS[entry.id] ?? Package;
            return (
              <div
                key={entry.id}
                className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl px-3.5 py-3"
                style={{ border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}
                data-testid={`mcp-download-${entry.id}`}
              >
                <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: 'var(--brand-primary-soft)', color: 'var(--brand-primary)' }}>
                  <Icon size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-bold flex items-center gap-2 flex-wrap">
                    {entry.label}
                    {entry.sizeBytes > 0 && (
                      <span className="text-[10.5px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                        {formatSize(entry.sizeBytes)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                    {entry.install}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {entry.install && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm p-2"
                      title="Salin langkah instalasi"
                      onClick={() => void copyInstall(entry)}
                    >
                      {copied === entry.id ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                  <a
                    className="btn btn-primary btn-sm flex items-center gap-1.5"
                    href={entry.url}
                    download={entry.filename}
                    data-testid={`mcp-download-link-${entry.id}`}
                  >
                    <Download size={13} />
                    <span>Unduh</span>
                  </a>
                </div>
              </div>
            );
          })}

          <div className="rounded-xl px-3.5 py-3 flex gap-2.5" style={{ border: '1px dashed var(--border)', background: 'var(--bg-secondary)' }}>
            <HelpCircle size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--text-tertiary)' }} />
            <div className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <b>Remote MCP (tanpa unduh):</b> hubungkan klien Anda ke <code>https://3d.froyek.com/mcp</code> (OAuth 2.1) — panduan lengkap di{' '}
              <a href="https://3d.froyek.com/docs/MCP.md" target="_blank" rel="noopener" style={{ textDecoration: 'underline' }}>
                docs/MCP.md
              </a>
              . Skill pratinjau berjalan offline: sketsa 2D kabinet/denah dan 3D dirender di browser, lalu tombol <b>“Buka di 3d.froyek.com”</b>{' '}
              membawa JSON lewat tautan otomatis.
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 shrink-0" style={{ borderTop: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {manifest.generatedAt ? `Paket dibangun ${new Date(manifest.generatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Paket bawaan — jalankan npm run build:downloads untuk manifest terbaru'}
          </span>
          <button type="button" className="btn btn-secondary" onClick={close}>
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}

function PlugIcon() {
  return <Puzzle size={16} />;
}
