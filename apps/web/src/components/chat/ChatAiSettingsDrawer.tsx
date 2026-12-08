import React from 'react';
import { Loader2, ShieldCheck, Trash2, Wifi, X } from 'lucide-react';
import type { AutoApproveRule } from '../../store/chatWorkspaceStore';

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
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Pengaturan AI"
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col bg-white p-5 shadow-2xl dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Pengaturan AI</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kendali keamanan dan sambungan asisten Froyek
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan AI"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-5 overflow-y-auto">
          {/* Status Koneksi & Tes Koneksi */}
          <section className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi className={`h-4 w-4 ${connectionConnected ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span className="text-xs font-semibold text-slate-900 dark:text-white">Sambungan AI</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  connectionConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {connectionConnected ? 'Terhubung' : 'Mode lokal / belum teruji'}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{connectionSummary}</p>
            <button
              type="button"
              onClick={onTestConnection}
              disabled={testingConnection}
              className="mt-3 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {testingConnection && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{testingConnection ? 'Menguji sambungan…' : 'Tes Koneksi'}</span>
            </button>
          </section>

          {/* Toggle Mode Baca Saja */}
          <section className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <label className="flex cursor-pointer items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  <span>AI hanya menjawab, jangan mengubah data</span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Saat aktif, AI tetap bisa membaca laporan dan memberi penjelasan, tetapi dilarang membuat draf atau mengubah catatan bisnis.
                </p>
              </div>
              <input
                type="checkbox"
                checked={readOnlyAiMode}
                onChange={(e) => onToggleReadOnly(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
          </section>

          {/* Daftar Aturan Selalu Setuju */}
          <section className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Aturan Selalu Setuju</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Hanya berlaku untuk perbaikan ringan non-uang yang bisa dibatalkan. Transaksi uang dan hapus data tetap wajib persetujuan Anda.
            </p>
            {autoApproveRules.length === 0 ? (
              <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                Belum ada aturan otomatis yang aktif.
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {autoApproveRules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-100">{rule.label}</div>
                      <div className="text-[11px] text-slate-500">{rule.actionType}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeRule(rule.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-3 w-3" /> Cabut
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
