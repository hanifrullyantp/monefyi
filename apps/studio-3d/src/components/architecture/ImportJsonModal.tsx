import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCode2,
  Play,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../../store';
import { buildAiPromptInstructionText, MCP_EXAMPLE_DESIGNS } from '../../mcp/designSchema';
import { validateDesignPayload, type ValidateDesignOutput } from '../../mcp/designValidator';
import { toast, useEscapeToClose } from '../ui';

export function ImportJsonModal() {
  const s = useStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [jsonText, setJsonText] = useState<string>(() => JSON.stringify(MCP_EXAMPLE_DESIGNS[0].json, null, 2));
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [validation, setValidation] = useState<ValidateDesignOutput | null>(null);

  const promptText = useMemo(() => buildAiPromptInstructionText(), []);

  useEscapeToClose(s.showImportJson, () => useStore.getState().ui({ showImportJson: false }));

  if (!s.showImportJson) return null;

  const closeModal = () => {
    s.ui({ showImportJson: false });
  };

  const handleCopyAiInstructions = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      toast('Instruksi & skema untuk AI berhasil disalin ke clipboard', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 2600);
    } catch {
      setShowPromptPreview(true);
      toast('Clipboard dibatasi browser — salin manual dari kotak pratinjau instruksi di bawah', 'info');
    }
  };

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > 256 * 1024) {
      toast('Ukuran file JSON melebihi batas 256 KB', 'error');
      return;
    }
    const text = await file.text();
    setJsonText(text);
    const res = validateDesignPayload(text);
    setValidation(res);
    toast(
      res.valid
        ? res.warnings.length > 0
          ? `File "${file.name}" valid (Skor ${res.scores?.total ?? '-'}/100) dengan ${res.warnings.length} peringatan`
          : `File "${file.name}" valid (Skor ${res.scores?.total ?? '-'}/100)`
        : `File "${file.name}" memiliki ${res.errors.length} error validasi`,
      res.valid ? (res.warnings.length > 0 ? 'warning' : 'success') : 'warning',
    );
  };

  const handleValidate = (): ValidateDesignOutput => {
    const res = validateDesignPayload(jsonText);
    setValidation(res);
    if (res.valid) {
      if (res.warnings.length > 0) {
        toast(
          `Desain valid (Skor ${res.scores?.total ?? 0}/100) — Perhatian: ${res.warnings.map((w) => w.message).join(' · ')}`,
          'warning',
        );
      } else {
        toast(`Desain valid! Skor arsitektur ${res.scores?.total ?? 0}/100`, 'success');
      }
    } else {
      toast(`Ditemukan ${res.errors.length} pelanggaran arsitektur/skema`, 'warning');
    }
    return res;
  };

  const handleApplyToStudio = () => {
    const res = validateDesignPayload(jsonText);
    setValidation(res);
    if (!res.valid || !res.compiledScene) {
      toast('Perbaiki error validasi JSON terlebih dahulu sebelum membangun 3D', 'error');
      return;
    }
    s.setDesignDomain('architecture');
    s.loadHouseScene(res.compiledScene, { pushHistory: true, resetCamera: true });
    s.ui({ showImportJson: false, showHouseWizard: false });
    toast(`Desain "${res.compiledScene.meta.projectName}" dibangun ke Studio 3D & RAB`, 'success');
    if (res.warnings.length > 0) {
      toast(`Peringatan regulasi/desain: ${res.warnings.map((w) => w.message).join(' · ')}`, 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-sm">
      <div
        className="w-full max-w-4xl max-h-[93dvh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-panel)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 sm:px-5 py-3.5 shrink-0"
          style={{ borderBottom: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl flex items-center justify-center bg-emerald-500/15 text-emerald-600 shrink-0">
              <FileCode2 size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[14px] sm:text-[15px] font-bold truncate">
                Impor JSON Desain AI (Cadangan Tanpa Konektor MCP)
              </h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>
                Salin instruksi ke Claude / Gemini / ChatGPT → tempel atau unggah JSON → validasi → bangun 3D &amp; RAB otomatis
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Tutup Impor JSON"
            className="btn btn-icon-sm btn-ghost"
            onClick={closeModal}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          {/* Langkah 1: Salin Instruksi untuk AI */}
          <div
            className="rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                <Sparkles size={14} className="text-emerald-500 shrink-0" />
                <span>Langkah 1 — Minta AI Menyusun JSON Desain Rumah</span>
              </div>
              <p className="text-[11.5px] mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Tombol ini menyalin skema <code>HouseSceneV1</code>, aturan KDB/GSB/sirkulasi, enum valid, dan contoh JSON ke clipboard Anda.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                className="btn btn-sm btn-ghost text-[11.5px]"
                onClick={() => setShowPromptPreview((v) => !v)}
              >
                {showPromptPreview ? 'Sembunyikan' : 'Lihat Teks'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary flex items-center gap-1.5"
                onClick={() => void handleCopyAiInstructions()}
              >
                {copiedPrompt ? <ClipboardCheck size={14} /> : <Copy size={14} />}
                <span>{copiedPrompt ? 'Instruksi Tersalin!' : 'Salin instruksi untuk AI'}</span>
              </button>
            </div>
          </div>

          {showPromptPreview && (
            <textarea
              readOnly
              value={promptText}
              rows={7}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-xl p-3 font-mono text-[11px] leading-relaxed"
              style={{ background: 'var(--bg-main)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            />
          )}

          {/* Langkah 2: Unggah / Pilih Contoh / Tempel JSON */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] font-semibold mr-1" style={{ color: 'var(--text-secondary)' }}>
                Contoh Siap Uji:
              </span>
              {MCP_EXAMPLE_DESIGNS.map((ex, idx) => (
                <button
                  key={ex.id}
                  type="button"
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors"
                  style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
                  onClick={() => {
                    const formatted = JSON.stringify(ex.json, null, 2);
                    setJsonText(formatted);
                    setValidation(validateDesignPayload(formatted));
                  }}
                >
                  Contoh {idx + 1}: {ex.id.replace(/^tipe-/, 'Tipe ')}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.froyek3d.json,application/json"
                className="hidden"
                onChange={(ev) => void handleFileUpload(ev)}
              />
              <button
                type="button"
                className="btn btn-sm btn-secondary flex items-center gap-1.5"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} />
                <span>Unggah File JSON</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="froyek-import-json-textarea" className="text-[11.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Langkah 2 — Tempel JSON <code>HouseSceneV1</code> dari AI (Maks. 256 KB, hanya data JSON deklaratif)
            </label>
            <textarea
              id="froyek-import-json-textarea"
              value={jsonText}
              onChange={(e) => {
                setJsonText(e.target.value);
                if (validation) setValidation(null);
              }}
              rows={12}
              spellCheck={false}
              placeholder='{"schemaVersion": "HouseSceneV1", "site": { ... }, "rooms": [ ... ]}'
              className="w-full rounded-xl p-3 font-mono text-[11.5px] leading-relaxed"
              style={{ background: 'var(--bg-main)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
            />
          </div>

          {/* Hasil Validasi */}
          {validation && (
            <div
              className="rounded-xl p-3.5 flex flex-col gap-2"
              style={{
                background: validation.valid ? 'rgba(16, 185, 129, 0.09)' : 'rgba(239, 68, 68, 0.09)',
                border: `1px solid ${validation.valid ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
              }}
            >
              {validation.valid && validation.scores && validation.summary ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-[13px]">
                      <CheckCircle2 size={16} />
                      <span>
                        Validasi Lulus — {validation.summary.projectName} ({validation.summary.floors} Lantai · {validation.summary.roomCount} Ruang)
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold bg-emerald-600 text-white">
                      Skor Arsitektur {validation.scores.total}/100
                    </span>
                  </div>
                  <div className="text-[11.5px] flex flex-wrap gap-x-4 gap-y-1" style={{ color: 'var(--text-secondary)' }}>
                    <span>Luas Bangunan: <b>{validation.summary.buildingAreaM2.toFixed(1)} m²</b></span>
                    {validation.summary.carportM2 > 0 && (
                      <span>Carport: <b>{validation.summary.carportM2.toFixed(1)} m²</b></span>
                    )}
                    <span>KDB Terpakai: <b>{validation.summary.kdbPct}%</b></span>
                    <span>Sirkulasi &amp; Privasi: <b>{validation.scores.sirkulasiPrivasi}</b></span>
                    <span>Cahaya &amp; Ventilasi: <b>{validation.scores.cahayaVentilasi}</b></span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-bold text-[13px]">
                    <AlertTriangle size={16} />
                    <span>Validasi Gagal ({validation.errors.length} error — salin pesan ini ke AI agar diperbaiki otomatis):</span>
                  </div>
                  <ul className="list-disc pl-5 text-[11.5px] flex flex-col gap-1" style={{ color: 'var(--text-primary)' }}>
                    {validation.errors.map((err, i) => (
                      <li key={`${err.code}-${i}`}>
                        <code className="text-[11px] font-bold">{err.path}</code> [{err.code}]: {err.message}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {validation.warnings.length > 0 && (
                <div
                  role="alert"
                  data-testid="design-validation-warnings"
                  className="rounded-lg p-2.5 mt-1 flex flex-col gap-1"
                  style={{
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid rgba(245, 158, 11, 0.45)',
                  }}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-amber-700 dark:text-amber-300">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>Peringatan Regulasi &amp; Arsitektur ({validation.warnings.length}):</span>
                  </div>
                  <ul className="list-disc pl-5 text-[11.5px] flex flex-col gap-0.5 text-amber-900 dark:text-amber-200">
                    {validation.warnings.map((w, idx) => (
                      <li key={`${w.code}-${idx}`}>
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
            <button type="button" className="btn btn-secondary" onClick={handleValidate}>
              Validasi JSON
            </button>
            <button
              type="button"
              className="btn btn-primary flex items-center gap-1.5"
              onClick={handleApplyToStudio}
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

