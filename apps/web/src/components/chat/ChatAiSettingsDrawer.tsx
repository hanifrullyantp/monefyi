import React, { useState } from 'react';
import { Check, Copy, FileJson, Loader2, ShieldCheck, Trash2, Wifi, X } from 'lucide-react';
import type { WorkspaceJsonTwinV1 } from '@agent-core/workspaceJson';
import type { AutoApproveRule } from '../../store/chatWorkspaceStore';
import { useWorkspaceJsonTwinStore } from '../../store/workspaceJsonTwinStore';

interface ChatAiSettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  readOnlyAiMode: boolean;
  onToggleReadOnly: (next: boolean) => void;
  autoApproveRules: AutoApproveRule[];
  onRevokeRule: (ruleId: string) => void;
  connectionConnected: boolean;
  connectionSummary: string;
  testingConnection: boolean;
  onTestConnection: () => void;
  isOwner?: boolean;
  workspaceTwin?: WorkspaceJsonTwinV1 | null;
}

export const ChatAiSettingsDrawer: React.FC<ChatAiSettingsDrawerProps> = ({
  open,
  onClose,
  readOnlyAiMode,
  onToggleReadOnly,
  autoApproveRules,
  onRevokeRule,
  connectionConnected,
  connectionSummary,
  testingConnection,
  onTestConnection,
  isOwner,
  workspaceTwin: workspaceTwinProp,
}) => {
  const hookTwin = useWorkspaceJsonTwinStore((s) => s.twin);
  const workspaceTwin =
    workspaceTwinProp !== undefined
      ? workspaceTwinProp
      : (hookTwin ?? useWorkspaceJsonTwinStore.getState().twin);
  const [showJsonTree, setShowJsonTree] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  if (!open) return null;

  const canInspectWorkspaceJson =
    Boolean(workspaceTwin) && (isOwner ?? workspaceTwin?.meta.viewerRole === 'owner');

  const handleCopyJson = () => {
    if (!workspaceTwin || typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(JSON.stringify(workspaceTwin, null, 2)).then(() => {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    });
  };

  return (
    <div
      role="dialog"
      aria-label="Pengaturan AI"
      style={{ colorScheme: 'light' }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col bg-white p-5 text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Pengaturan AI</h2>
            <p className="text-xs text-slate-600">
              Kendali keamanan dan sambungan asisten Froyek
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan AI"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-5 overflow-y-auto">
          {/* Status Koneksi & Tes Koneksi */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi className={`h-4 w-4 ${connectionConnected ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span className="text-xs font-semibold text-slate-900">Sambungan AI</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  connectionConnected
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border border-amber-200'
                }`}
              >
                {connectionConnected ? 'Terhubung' : 'Mode lokal / belum teruji'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-700">{connectionSummary}</p>
            <button
              type="button"
              onClick={onTestConnection}
              disabled={testingConnection}
              className="mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-60"
            >
              {testingConnection && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{testingConnection ? 'Menguji sambungan…' : 'Tes Koneksi'}</span>
            </button>
          </section>

          {/* Toggle Mode Baca Saja */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span>AI hanya menjawab, jangan mengubah data</span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  Saat aktif, AI tetap bisa membaca laporan dan memberi penjelasan, tetapi dilarang membuat draf atau mengubah catatan bisnis.
                </p>
              </div>
              <input
                type="checkbox"
                checked={readOnlyAiMode}
                onChange={(e) => onToggleReadOnly(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>
          </section>

          {/* Daftar Aturan Selalu Setuju */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="text-xs font-semibold text-slate-900">Aturan Selalu Setuju</h3>
            <p className="mt-1 text-xs text-slate-600">
              Hanya berlaku untuk perbaikan ringan non-uang yang bisa dibatalkan. Transaksi uang dan hapus data tetap wajib persetujuan Anda.
            </p>
            {autoApproveRules.length === 0 ? (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600">
                Belum ada aturan otomatis yang aktif.
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {autoApproveRules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{rule.label}</div>
                      <div className="text-[11px] text-slate-600">{rule.actionType}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeRule(rule.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" /> Cabut
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Inspektor Workspace JSON Hidup (Khusus Owner, Baca-Saja) */}
          {canInspectWorkspaceJson && workspaceTwin && (
            <section className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <FileJson className="h-4 w-4 text-emerald-700" />
                  <span>Workspace JSON Hidup (Baca-Saja)</span>
                </div>
                <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700">
                  {workspaceTwin.meta.rev}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Peta alamat baca &amp; tulis yang dilihat AI secara langsung, dijaga 8-Gate Anti-Corruption Firewall.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-700">
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                  {Object.keys(workspaceTwin.projects).length} proyek
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                  {Object.keys(workspaceTwin.estimations).length} estimator
                </span>
                <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">
                  {Object.keys(workspaceTwin.todos).length} tugas
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowJsonTree((prev) => !prev)}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                >
                  {showJsonTree ? 'Sembunyikan JSON' : 'Lihat Pohon JSON'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copiedJson ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-600" />
                      <span>Salin JSON</span>
                    </>
                  )}
                </button>
              </div>
              {showJsonTree && (
                <pre
                  aria-label="Pohon Workspace JSON Baca-Saja"
                  className="mt-3 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10px] leading-relaxed text-slate-800"
                >
                  {JSON.stringify(workspaceTwin, null, 2)}
                </pre>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
