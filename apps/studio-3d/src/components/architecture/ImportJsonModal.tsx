import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ClipboardPaste,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  FileCode2,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { toast } from '../ui';
import { fileActions } from '../editor/file-actions';
import { buildAiPromptInstructionText, MAX_DESIGN_FILE_BYTES, MCP_EXAMPLE_DESIGNS } from '../../mcp/designSchema';
import { validateDesignPayload } from '../../mcp/designValidator';
import { parseSceneV2 } from '../../kernel/scene';
import { parseStudioDocument, type OpenedInteroDocument } from '../../lib/persistence';
import { detectStudioJsonKind, parseLooseJsonText, type StudioJsonKind } from '../../lib/autoImport';

/** True bila JSON mentah berformat FroyekFurnitureV1/V2 atau membawa array `furniture` eksplisit. */
export function shouldRevealFurnitureForImport(text: string, opened: OpenedInteroDocument | undefined): boolean {
  if (!opened) return false;
  const loose = parseLooseJsonText(text);
  if (detectStudioJsonKind(loose) === 'froyek_furniture') return true;
  if (loose && typeof loose === 'object' && !Array.isArray(loose)) {
    const furn = (loose as { furniture?: unknown }).furniture;
    if (Array.isArray(furn) && furn.length > 0) return true;
  }
  return opened.kind === 'house_scene' && (opened.scene.furniture?.length ?? 0) > 0;
}

const KITCHEN_SET_EXAMPLE = {
  schemaVersion: 'FroyekFurnitureV1',
  projectName: 'Kitchen Set Fluted Glass 3,0 x 2,5 m',
  room: {
    widthM: 3.2,
    depthM: 2.8,
    walls: 'I',
    backsplash: { heightM: 0.6, color: '#D9D4CC' },
  },
  notices: [],
  ext: [],
  units: [
    { id: 'base-sink', kind: 'kitchen_base', label: 'Base Sink Hitam', xM: 0.325, zM: 2.7, lengthM: 0.65, heightM: 0.86, depthM: 0.62, color: '#9A9590', sink: { type: 'sink_base', finish: 'matte_black' } },
    { id: 'base-drawer', kind: 'kitchen_base', label: '3 Laci', xM: 0.975, zM: 2.7, lengthM: 0.5, heightM: 0.86, depthM: 0.62, color: '#9A9590', drawers: 3, drawerRatios: [0.28, 0.36, 0.36] },
    { id: 'base-stove', kind: 'kitchen_base', label: 'Base Kompor', xM: 1.8, zM: 2.7, lengthM: 1.1, heightM: 0.86, depthM: 0.62, color: '#9A9590', drawers: 2 },
    { id: 'shelf-1', kind: 'floating_shelf', label: 'Ambalan Melayang 1', xM: 0.75, zM: 2.86, lengthM: 1.5, heightM: 0.038, depthM: 0.24, yM: 1.45, color: '#7A5843', led: { underCabinet: true } },
    { id: 'shelf-2', kind: 'floating_shelf', label: 'Ambalan Melayang 2', xM: 0.75, zM: 2.86, lengthM: 1.5, heightM: 0.038, depthM: 0.24, yM: 1.98, color: '#7A5843', led: { underCabinet: true } },
    { id: 'wall-glass', kind: 'kitchen_wall', label: 'Kabinet Atas Kaca Fluted', xM: 1.0, zM: 2.66, lengthM: 1.3, heightM: 0.75, depthM: 0.35, yM: 1.5, color: '#7A5843', glassStyle: 'fluted', frameColor: '#1E2022', doors: 2, underModule: 'open_cubby', underModuleHeight: 0.16 },
    { id: 'wall-hood', kind: 'kitchen_wall', label: 'Kabinet Atas Slim Hood', xM: 2.05, zM: 2.66, lengthM: 0.9, heightM: 0.75, depthM: 0.35, yM: 1.5, color: '#7A5843', glassStyle: 'fluted', frameColor: '#1E2022', doors: 2, underModule: 'slim_hood_black', underModuleHeight: 0.16 },
    { id: 'tall-tower', kind: 'kitchen_tall', label: 'Menara Elektronik', xM: 2.775, zM: 2.7, lengthM: 0.75, heightM: 2.5, depthM: 0.62, color: '#7A5843', slot1Style: 'framed_pocket', slot1BottomY: 0.34, slot1PocketW: 0.44 },
  ],
};

export type ImportMode = StudioJsonKind;

interface ImportInspection {
  kind: ImportMode;
  valid: boolean;
  errors: { path: string; message: string }[];
  warnings: { path: string; message: string }[];
  score?: number;
  summary?: string;
  opened?: OpenedInteroDocument;
}

const MODE_LABEL: Record<ImportMode, string> = {
  house_scene: 'HouseSceneV1 (Arsitektur)',
  kernel_scene: 'FroyekSceneV2 (Kernel 3D / DSL)',
  froyek_furniture: 'FroyekFurnitureV1/V2 (Interior/Furnitur)',
  project: 'ProjectData .intero (Interior)',
  unknown: 'Belum terdeteksi',
};

const MODE_STYLE: Record<ImportMode, { bg: string; color: string }> = {
  house_scene: { bg: 'rgba(16,185,129,0.14)', color: '#059669' },
  kernel_scene: { bg: 'rgba(245,158,11,0.16)', color: '#b45309' },
  froyek_furniture: { bg: 'rgba(139,92,246,0.16)', color: '#7c3aed' },
  project: { bg: 'rgba(59,130,246,0.16)', color: '#2563eb' },
  unknown: { bg: 'var(--bg-secondary)', color: 'var(--text-tertiary)' },
};

export function inspectImportJson(text: string): ImportInspection | null {
  if (!text.trim()) return null;
  const kind = detectStudioJsonKind(text);
  const loose = parseLooseJsonText(text);
  if (loose === undefined) {
    return { kind, valid: false, errors: [{ path: '$', message: 'Teks bukan JSON yang valid (periksa koma, kutip, atau blok markdown).' }], warnings: [] };
  }
  if (kind === 'house_scene') {
    const res = validateDesignPayload(text);
    const engineeringOmitted = res.compiledScene?.engineeringOmitted;
    return {
      kind,
      valid: res.valid && Boolean(res.compiledScene),
      errors: res.errors.map((e) => ({ path: e.path, message: e.message })),
      warnings: [
        ...res.warnings.map((w) => ({ path: w.path, message: w.message })),
        ...(engineeringOmitted?.structural || engineeringOmitted?.mep
          ? [{ path: 'engineeringOmitted', message: 'Data teknis tidak dikirim karena ukuran payload.' }]
          : []),
      ],
      score: res.scores?.total,
      summary: res.compiledScene ? `${res.compiledScene.rooms.length} ruang · ${res.compiledScene.levels.length} lantai` : undefined,
      opened: res.valid && res.compiledScene ? { kind: 'house_scene', scene: res.compiledScene } : undefined,
    };
  }
  if (kind === 'kernel_scene') {
    const parsedKernel = parseSceneV2(loose);
    if (!parsedKernel.scene) {
      return {
        kind,
        valid: false,
        errors: parsedKernel.errors.map((message) => ({ path: '$', message })),
        warnings: [],
      };
    }
    return {
      kind,
      valid: true,
      errors: [],
      warnings: [],
      summary: `${parsedKernel.scene.nodes.length} node · ${Object.keys(parsedKernel.scene.materials).length} material`,
      opened: { kind: 'kernel_scene', scene: parsedKernel.scene },
    };
  }
  if (kind === 'project' || kind === 'froyek_furniture') {
    const opened = parseStudioDocument(loose, 'import.json');
    if (!opened) {
      return {
        kind,
        valid: false,
        errors: [{ path: '$', message: kind === 'froyek_furniture' ? 'Format FroyekFurniture tidak dapat dikompilasi (periksa schemaVersion, units[], dan ukuran meter).' : 'Format ProjectData/.intero tidak dikenali.' }],
        warnings: [],
      };
    }
    if (opened.kind === 'wizard') {
      return { kind, valid: false, errors: [{ path: '$', message: 'File wizard estimasi tidak didukung lewat Impor JSON.' }], warnings: [] };
    }
    if (opened.kind === 'house_scene') {
      return { kind: 'house_scene', valid: true, errors: [], warnings: [], summary: `${opened.scene.rooms.length} ruang`, opened };
    }
    if (opened.kind === 'kernel_scene') {
      return { kind: 'kernel_scene', valid: true, errors: [], warnings: [], summary: `${opened.scene.nodes.length} node FroyekSceneV2`, opened };
    }
    const data = opened.project;
    const notices = data.notices ?? data.froyekSourceIdeal?.notices ?? [];
    return {
      kind: kind === 'froyek_furniture' ? 'froyek_furniture' : 'project',
      valid: true,
      errors: [],
      warnings: notices.map((n) => ({ path: n.element ?? 'notices', message: n.userMessage })),
      summary: `${data.cabinets.length} komponen · ${data.walls.length} dinding${notices.length ? ` · ${notices.length} catatan mesin` : ''}`,
      opened,
    };
  }
  return {
    kind: 'unknown',
    valid: false,
    errors: [{ path: '$', message: 'Jenis dokumen tidak dikenali. Gunakan HouseSceneV1, FroyekFurnitureV1/V2, atau ProjectData (.intero).' }],
    warnings: [],
  };
}

export function ImportJsonModal() {
  const s = useStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonText, setJsonText] = useState<string>('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [validation, setValidation] = useState<ImportInspection | null>(null);

  const promptText = useMemo(() => buildAiPromptInstructionText(), []);
  const aiPromptFull = useMemo(
    () =>
      `Kamu adalah desainer interior & arsitek 3D. Balas HANYA satu objek JSON valid tanpa markdown, pilih format "FroyekFurnitureV1" (satuan meter, ukuran lengthM/heightM/depthM, units[] berisi kitchen_base, kitchen_wall, kitchen_tall, kitchen_island, floating_shelf, lemari, tv_backdrop, study_desk, shoe_bench, vanity) atau "HouseSceneV1" (rumah) yang bisa langsung diimpor ke Froyek 3D Studio https://3d.froyek.com.\n\n${promptText}`,
    [promptText],
  );
  const detectedKind: ImportMode = validation?.kind ?? detectStudioJsonKind(jsonText);
  const claudeHref = useMemo(() => `claude://claude.ai/new?q=${encodeURIComponent(aiPromptFull.slice(0, 12000))}`, [aiPromptFull]);

  useEffect(() => {
    if (!s.showImportJson) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') useStore.getState().ui({ showImportJson: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [s.showImportJson]);

  if (!s.showImportJson) return null;

  const closeModal = () => {
    s.ui({ showImportJson: false });
  };

  const handleCopyAiInstructions = async () => {
    try {
      await navigator.clipboard.writeText(aiPromptFull);
      setCopiedPrompt(true);
      toast('Instruksi & skema untuk AI berhasil disalin ke clipboard', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 2600);
      return true;
    } catch {
      setShowPromptPreview(true);
      toast('Clipboard dibatasi browser — salin manual dari kotak pratinjau instruksi di bawah', 'info');
      return false;
    }
  };

  const loadExample = (example: unknown, label: string) => {
    const formatted = JSON.stringify(example, null, 2);
    setJsonText(formatted);
    setValidation(inspectImportJson(formatted));
    toast(`Contoh ${label} dimuat ke kotak JSON`, 'info');
  };

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > MAX_DESIGN_FILE_BYTES) {
      toast('Ukuran file JSON melebihi batas 256 KB', 'error');
      return;
    }
    const text = await file.text();
    setJsonText(text);
    const res = inspectImportJson(text);
    setValidation(res);
    toast(
      res?.valid
        ? `File "${file.name}" valid (${MODE_LABEL[res.kind]})`
        : `File "${file.name}" memiliki ${res?.errors.length ?? 1} error validasi`,
      res?.valid ? (res.warnings.length > 0 ? 'warning' : 'success') : 'warning',
    );
  };

  const handlePasteReplace = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        toast('Clipboard kosong', 'warning');
        return;
      }
      setJsonText(clip);
      const res = inspectImportJson(clip);
      setValidation(res);
      toast(
        res?.valid ? `JSON ditempel & valid (${MODE_LABEL[res.kind]})` : `JSON ditempel, ditemukan ${res?.errors.length ?? 1} error`,
        res?.valid ? 'success' : 'warning',
      );
    } catch {
      toast('Browser menolak akses clipboard — tempel manual dengan Ctrl/Cmd+V ke kotak JSON', 'warning');
    }
  };

  const handleClear = () => {
    setJsonText('');
    setValidation(null);
  };

  const handleValidate = (): ImportInspection | null => {
    const res = inspectImportJson(jsonText);
    setValidation(res);
    if (!res) {
      toast('Tempel JSON terlebih dahulu sebelum validasi', 'info');
      return null;
    }
    if (res.valid) {
      toast(`Dokumen valid: ${MODE_LABEL[res.kind]}${res.summary ? ` (${res.summary})` : ''}`, res.warnings.length > 0 ? 'warning' : 'success');
    } else {
      toast(`Ditemukan ${res.errors.length} pelanggaran skema — model 3D di layar tidak berubah`, 'warning');
    }
    return res;
  };

  const handleApplyToStudio = async () => {
    const res = inspectImportJson(jsonText);
    setValidation(res);
    if (!res?.valid || !res.opened) {
      toast('Validasi gagal — model 3D lama di layar tidak berubah. Perbaiki daftar error berikut.', 'error');
      return;
    }
    try {
      s.setImportedSessionLock(true);
      await fileActions.applyOpenedDocument(res.opened, { pushHistory: true });
      useStore.getState().setImportedSessionLock(true);
      s.ui({ showImportJson: false, showHouseWizard: false });
      const st = useStore.getState();
      const revealFurniture = shouldRevealFurnitureForImport(jsonText, res.opened);
      st.ui({ resetViewRequest: st.resetViewRequest + 1, ...(revealFurniture ? { roofMode: 'hidden' as const } : {}) });
      if (res.opened.kind === 'house_scene') {
        toast(`Desain "${res.opened.scene.meta.projectName}" dibangun ke Studio 3D & RAB`, 'success');
      } else if (res.opened.kind === 'kernel_scene') {
        toast(`Adegan "${res.opened.scene.name}" dimuat ke Modeler 3D (${res.opened.scene.nodes.length} node)`, 'success');
      } else if (res.opened.kind === 'project') {
        toast(`"${res.opened.project.projectName}" dibuka di Studio 3D Interior`, 'success');
      }
      if (res.warnings.length > 0) {
        toast(`Catatan mesin: ${res.warnings.map((w) => w.message).join(' · ')}`, 'warning');
      }
    } catch (e) {
      toast((e as Error).message || 'Gagal membuka dokumen ke Studio 3D', 'error');
    }
  };

  const hasErrors = validation !== null && !validation.valid;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'rgba(0,0,0,0.55)' }}
      onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3.5 shrink-0"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <FileCode2 size={16} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14px] font-extrabold leading-tight truncate">Impor JSON — HouseSceneV1 / FroyekFurniture / .intero</h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>
                Tempel JSON dari AI atau Canvas HTML, atau unggah berkas (maks. 256 KB)
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm p-2" onClick={closeModal} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-4">
          {/* Buat via AI */}
          <div
            className="rounded-xl p-3 flex flex-col gap-2"
            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-[12px] font-bold">
                <Sparkles size={14} style={{ color: 'var(--accent)' }} />
                <span>Buat via AI</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className="btn btn-sm btn-secondary flex items-center gap-1.5" onClick={() => void handleCopyAiInstructions()}>
                  {copiedPrompt ? <ClipboardCheck size={13} /> : <Copy size={13} />}
                  <span>{copiedPrompt ? 'Prompt Tersalin' : 'Salin Prompt & Skema'}</span>
                </button>
                <a
                  className="btn btn-sm btn-secondary flex items-center gap-1.5"
                  href={claudeHref}
                  onClick={() => { void handleCopyAiInstructions(); }}
                >
                  <ExternalLink size={13} />
                  <span>Buka Claude</span>
                </a>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary flex items-center gap-1.5"
                  onClick={async () => {
                    await handleCopyAiInstructions();
                    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
                  }}
                >
                  <ExternalLink size={13} />
                  <span>Buka Gemini Web</span>
                </button>
              </div>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              Prompt penuh (skema ringkas + kalimat pembuka) disalin ke clipboard; tombol Claude membuka percakapan baru dengan prompt terpotong aman 12.000 karakter.
            </p>
            {showPromptPreview && (
              <div className="flex flex-col gap-1.5">
                <pre className="text-[11px] p-2.5 rounded-lg overflow-auto max-h-36 whitespace-pre-wrap" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)' }}>
                  {aiPromptFull}
                </pre>
                <button type="button" className="btn btn-sm btn-secondary self-start" onClick={() => setShowPromptPreview(false)}>Tutup pratinjau</button>
              </div>
            )}
          </div>

          {/* Tools row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] font-semibold mr-1" style={{ color: 'var(--text-secondary)' }}>
                Contoh:
              </span>
              <button
                type="button"
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
                style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                onClick={() => loadExample(MCP_EXAMPLE_DESIGNS[0].json, 'Rumah')}
              >
                Contoh Rumah
              </button>
              <button
                type="button"
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
                style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                onClick={() => loadExample(KITCHEN_SET_EXAMPLE, 'Kitchen Set')}
              >
                Contoh Kitchen Set
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.froyek3d.json,application/json"
                className="hidden"
                onChange={(ev) => void handleFileUpload(ev)}
              />
              <button type="button" className="btn btn-sm btn-secondary flex items-center gap-1.5" onClick={() => fileInputRef.current?.click()}>
                <Upload size={13} />
                <span>Unggah File</span>
              </button>
              <button type="button" className="btn btn-sm btn-secondary flex items-center gap-1.5" onClick={() => void handlePasteReplace()}>
                <ClipboardPaste size={13} />
                <span>Tempel &amp; Ganti dari Clipboard</span>
              </button>
              <button type="button" className="btn btn-sm btn-secondary flex items-center gap-1.5" onClick={handleClear}>
                <Eraser size={13} />
                <span>Kosongkan</span>
              </button>
            </div>
          </div>

          {/* Mode badge */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>Mode terdeteksi:</span>
            <span
              data-testid="import-json-mode-badge"
              className="px-2.5 py-1 rounded-full text-[11px] font-bold"
              style={{ background: MODE_STYLE[detectedKind].bg, color: MODE_STYLE[detectedKind].color }}
            >
              {MODE_LABEL[detectedKind]}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="froyek-import-json-textarea" className="text-[11.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Tempel JSON (kosong secara default — pilih contoh hanya bila memang ingin memakainya)
            </label>
            <textarea
              id="froyek-import-json-textarea"
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                if (validation) setValidation(null);
              }}
              placeholder={'Tempel JSON di sini…\n\n• HouseSceneV1 → arsitektur rumah\n• FroyekFurnitureV1 / V2 → kitchen set & furnitur built-in\n• ProjectData (.intero) → interior'}
              rows={11}
              spellCheck={false}
              className="w-full rounded-xl p-3 text-[11.5px] font-mono leading-relaxed resize-y outline-none"
              style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-primary)', minHeight: 200 }}
            />
          </div>

          {/* Validation result */}
          {validation && (
            <div className="flex flex-col gap-2">
              {hasErrors && (
                <div
                  data-testid="import-json-error-banner"
                  className="rounded-xl p-3 flex flex-col gap-1.5"
                  style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)' }}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: '#dc2626' }}>
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>Validasi gagal — model 3D lama di layar tidak berubah. Perbaiki daftar error berikut:</span>
                  </div>
                  <ul className="list-disc pl-5 text-[11.5px] flex flex-col gap-0.5" style={{ color: '#b91c1c' }}>
                    {validation.errors.map((err, i) => (
                      <li key={`${err.path}-${i}`}>
                        <code className="text-[11px] font-semibold">{err.path}</code>: {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {validation.valid && (
                <div
                  className="rounded-xl p-3 flex items-center gap-2 text-[12px] font-semibold"
                  style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.4)', color: '#047857' }}
                >
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span>
                    Valid — {MODE_LABEL[validation.kind]}
                    {validation.summary ? ` · ${validation.summary}` : ''}
                    {validation.score ? ` · Skor ${validation.score}/100` : ''}
                  </span>
                </div>
              )}
              {validation.warnings.length > 0 && (
                <div
                  className="rounded-xl p-3 flex flex-col gap-1.5"
                  style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)' }}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-amber-700 dark:text-amber-300">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>Peringatan &amp; Catatan Mesin ({validation.warnings.length}):</span>
                  </div>
                  <ul className="list-disc pl-5 text-[11.5px] flex flex-col gap-0.5 text-amber-900 dark:text-amber-200">
                    {validation.warnings.map((w, idx) => (
                      <li key={`${w.path}-${idx}`}>
                        <code className="text-[11px] font-semibold">{w.path}</code>: {w.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 shrink-0"
          style={{ borderTop: '1px solid var(--border)', background: 'var(--bg-secondary)' }}
        >
          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            Mendukung koneksi langsung Claude &amp; Gemini melalui endpoint MCP <code>https://3d.froyek.com/mcp</code>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary flex items-center gap-1.5"
              data-testid="import-json-open-mcp-install"
              onClick={() => s.ui({ showMcpInstall: true })}
            >
              <Download size={14} />
              <span>Pasang MCP &amp; Skill</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void handleValidate()}>
              Validasi JSON
            </button>
            <button
              type="button"
              className="btn btn-primary flex items-center gap-1.5"
              data-testid="import-json-apply"
              disabled={jsonText.trim() === ''}
              onClick={() => void handleApplyToStudio()}
            >
              <Play size={14} />
              <span>Bangun &amp; Buka di Studio 3D</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
