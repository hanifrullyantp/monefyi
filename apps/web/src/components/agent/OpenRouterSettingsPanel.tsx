import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  PlugZap,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  AVAILABLE_FREE_MODELS,
  isSuspiciousOpenRouterHint,
  type OpenRouterConnectionTestResult,
  type OpenRouterStatus,
  type OrgModelConfig,
} from '../../services/kantorAiService';

export interface OpenRouterSettingsPanelProps {
  openRouterStatus: OpenRouterStatus;
  modelConfig: OrgModelConfig;
  canEdit: boolean;
  demoActive: boolean;
  savingKey: boolean;
  savingConfig: boolean;
  testingConnection?: boolean;
  connectionTestResult?: OpenRouterConnectionTestResult | null;
  onSaveKey: (apiKey: string) => Promise<boolean>;
  onDeleteKey: () => Promise<void>;
  onSaveConfig: (next: OrgModelConfig) => Promise<void>;
  onTestConnection?: (opts?: { model?: string; apiKey?: string }) => Promise<unknown>;
}

export default function OpenRouterSettingsPanel({
  openRouterStatus,
  modelConfig,
  canEdit,
  demoActive,
  savingKey,
  savingConfig,
  testingConnection = false,
  connectionTestResult = null,
  onSaveKey,
  onDeleteKey,
  onSaveConfig,
  onTestConnection,
}: OpenRouterSettingsPanelProps) {
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [draftConfig, setDraftConfig] = useState<OrgModelConfig>(() => ({
    ...modelConfig,
    fallbackModels: [...modelConfig.fallbackModels],
  }));

  useEffect(() => {
    setDraftConfig({
      ...modelConfig,
      fallbackModels: [...modelConfig.fallbackModels],
    });
  }, [modelConfig]);

  const isSharedPlatformKey =
    openRouterStatus.configured &&
    (openRouterStatus.keySource === 'platform_super_admin' || openRouterStatus.keySource === 'platform_env') &&
    !openRouterStatus.isSuperAdmin;

  const suspiciousStoredHint =
    openRouterStatus.configured &&
    !isSharedPlatformKey &&
    isSuspiciousOpenRouterHint(openRouterStatus.hint);

  async function handleSaveKeySubmit(e: FormEvent) {
    e.preventDefault();
    setLocalValidationError(null);
    const cleaned = apiKeyInput.trim();
    if (!cleaned || savingKey) return;
    if (!cleaned.startsWith('sk-or-') || cleaned.length < 24) {
      setLocalValidationError(
        'Format kunci OpenRouter tidak valid. Pastikan diawali sk-or-v1-... (±73 karakter) dan bukan isi otomatis browser.',
      );
      return;
    }
    const ok = await onSaveKey(cleaned);
    if (ok) {
      setApiKeyInput('');
      setShowKey(false);
    }
  }

  function moveFallback(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draftConfig.fallbackModels.length) return;
    const copy = [...draftConfig.fallbackModels];
    const [picked] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, picked);
    setDraftConfig((prev) => ({
      ...prev,
      primaryModel: copy[0] ?? prev.primaryModel,
      fallbackModels: copy,
    }));
  }

  const visionModels = AVAILABLE_FREE_MODELS.filter((m) => m.supportsVision);

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Kartu Kiri: Kunci OpenRouter Terenkripsi */}
      <div className="lg:col-span-5 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base font-black text-[#0F172A] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              {openRouterStatus.isSuperAdmin
                ? 'Kunci OpenRouter Pusat (Super Admin)'
                : isSharedPlatformKey
                  ? 'Koneksi OpenRouter Pusat'
                  : 'Kunci API OpenRouter Pemilik'}
            </h2>
            <p className="text-xs text-[#5B6B7A]">
              {openRouterStatus.isSuperAdmin
                ? 'Kunci ini dipakai terpusat oleh seluruh pengguna dan organisasi Froyek (terenkripsi di server via planner-ai-proxy).'
                : isSharedPlatformKey
                  ? 'Aktif lewat akun OpenRouter pusat (Super Admin) — semua pengguna langsung terhubung ke model gratis tanpa perlu memasukkan kunci sendiri.'
                  : 'Disimpan terenkripsi di server (planner_user_ai_secrets) lewat planner-ai-proxy. Tidak pernah disimpan di browser atau log.'}
            </p>
          </div>
          <span
            className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
              openRouterStatus.configured
                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                : 'bg-amber-100 text-amber-900 border-amber-200'
            }`}
          >
            {openRouterStatus.configured ? 'Tersambung' : 'Belum Diatur'}
          </span>
        </div>

        <div className="rounded-xl bg-[#F8FAF9] border border-[#E5EAE8] p-3 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#5B6B7A]">Status kunci server:</span>
            {openRouterStatus.configured ? (
              <span className="font-mono font-bold text-emerald-800 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {isSharedPlatformKey
                  ? 'Aktif lewat Akun OpenRouter Pusat (Super Admin)'
                  : openRouterStatus.hint || 'sk-or-... (tersimpan)'}
              </span>
            ) : (
              <span className="font-mono font-bold text-amber-800">
                MENUNGGU_KUNCI_OPENROUTER
              </span>
            )}
          </div>
          {openRouterStatus.error && (
            <div className="text-[11px] text-rose-700">{openRouterStatus.error}</div>
          )}
        </div>

        {suspiciousStoredHint && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">
                Kunci tersimpan terdeteksi tidak standar (<code className="font-mono">{openRouterStatus.hint}</code>)
              </div>
              <p className="text-[11px] leading-relaxed">
                Kemungkinan kunci terpotong atau terisi otomatis oleh pengelola sandi browser saat disimpan. Klik{' '}
                <strong>Hapus Kunci</strong>, tempel ulang API Key penuh dari <code className="font-mono">openrouter.ai/keys</code>{' '}
                (diawali <code className="font-mono">sk-or-v1-...</code>), klik <strong>Simpan Kunci</strong>, lalu uji dengan{' '}
                <strong>Tes Koneksi</strong>.
              </p>
            </div>
          </div>
        )}

        {isSharedPlatformKey && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              Semua pengguna otomatis memakai kunci OpenRouter pusat dari Super Admin. Anda tidak perlu mengisi API key sendiri.
            </span>
            {onTestConnection && (
              <button
                type="button"
                disabled={demoActive || testingConnection}
                onClick={() =>
                  void onTestConnection({
                    model: draftConfig.primaryModel,
                  })
                }
                className="h-9 px-3.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <PlugZap className={`w-3.5 h-3.5 ${testingConnection ? 'animate-pulse' : ''}`} />
                {testingConnection ? 'Menguji Koneksi...' : 'Tes Koneksi'}
              </button>
            )}
          </div>
        )}

        {!isSharedPlatformKey && (
        <form onSubmit={handleSaveKeySubmit} autoComplete="off" className="space-y-2.5">
          <label className="block text-xs font-bold text-[#0F172A]">
            {openRouterStatus.configured ? 'Perbarui Kunci OpenRouter' : 'Masukkan Kunci OpenRouter'}
            <div className="mt-1 relative flex items-center">
              <input
                type={showKey ? 'text' : 'password'}
                name="openrouter_api_key_manual"
                autoComplete="new-password"
                spellCheck={false}
                data-1p-ignore="true"
                data-lpignore="true"
                value={apiKeyInput}
                onChange={(e) => {
                  setLocalValidationError(null);
                  setApiKeyInput(e.target.value);
                }}
                disabled={!canEdit || demoActive || savingKey}
                placeholder="sk-or-v1-..."
                className="w-full h-10 rounded-xl border border-[#E5EAE8] pl-3 pr-10 text-xs font-mono text-[#0F172A] outline-none focus:border-emerald-600 disabled:bg-slate-50"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Sembunyikan kunci' : 'Lihat kunci'}
                className="absolute right-2 p-1.5 rounded-lg text-[#5B6B7A] hover:text-[#0F172A] hover:bg-slate-100"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </label>
          {localValidationError && (
            <div className="text-[11px] text-rose-700 font-semibold">{localValidationError}</div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={!canEdit || demoActive || savingKey || apiKeyInput.trim().length < 10}
              className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <Save className="w-3.5 h-3.5" />
              {savingKey ? 'Menyimpan...' : 'Simpan Kunci'}
            </button>
            {onTestConnection && (
              <button
                type="button"
                disabled={
                  demoActive ||
                  testingConnection ||
                  (!openRouterStatus.configured && apiKeyInput.trim().length < 10)
                }
                onClick={() =>
                  void onTestConnection({
                    model: draftConfig.primaryModel,
                    apiKey: apiKeyInput.trim() || undefined,
                  })
                }
                className="h-9 px-3.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <PlugZap className={`w-3.5 h-3.5 ${testingConnection ? 'animate-pulse' : ''}`} />
                {testingConnection ? 'Menguji Koneksi...' : 'Tes Koneksi'}
              </button>
            )}
            {openRouterStatus.configured && (
              <button
                type="button"
                disabled={!canEdit || demoActive || savingKey}
                onClick={() => void onDeleteKey()}
                className="h-9 px-3 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Kunci
              </button>
            )}
          </div>
        </form>
        )}

        {connectionTestResult && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
              connectionTestResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : connectionTestResult.keyValid
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                {connectionTestResult.ok
                  ? 'Hasil Tes Koneksi: Tersambung'
                  : connectionTestResult.keyValid
                    ? 'Hasil Tes Koneksi: Kunci Valid, Model Bermasalah'
                    : 'Hasil Tes Koneksi: Gagal Autentikasi / Format'}
              </span>
              <span className="font-mono text-[10px]">
                {connectionTestResult.latencyMs} ms
                {connectionTestResult.upstreamStatus ? ` · HTTP ${connectionTestResult.upstreamStatus}` : ''}
              </span>
            </div>
            <div className="font-mono text-[11px] flex flex-wrap gap-x-3 gap-y-1">
              <span>model: {connectionTestResult.model}</span>
              {connectionTestResult.hint && <span>hint: {connectionTestResult.hint}</span>}
              {connectionTestResult.keyLabel && <span>label: {connectionTestResult.keyLabel}</span>}
              {connectionTestResult.usage && (
                <span>
                  tok: {connectionTestResult.usage.promptTokens}+{connectionTestResult.usage.completionTokens}
                </span>
              )}
            </div>
            {connectionTestResult.ok && connectionTestResult.replyPreview && (
              <div className="text-[11px]">
                Balasan model: <code className="font-mono">{connectionTestResult.replyPreview}</code>
              </div>
            )}
            {connectionTestResult.error && (
              <div className="text-[11px] font-medium">{connectionTestResult.error}</div>
            )}
          </div>
        )}

        {!canEdit && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-[#5B6B7A] flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            Hanya owner atau admin organisasi aktif yang dapat mengubah kunci &amp; rantai model.
          </div>
        )}
      </div>

      {/* Kartu Kanan: Konfigurasi Rantai Model Gratis OpenRouter */}
      <div className="lg:col-span-7 rounded-2xl border border-[#E5EAE8] bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-[#0F172A]">
              Prioritas &amp; Fallback 5 Model Gratis OpenRouter
            </h2>
            <p className="text-xs text-[#5B6B7A]">
              Dipakai otomatis oleh <code className="font-mono">planner-agent-run</code> saat terjadi HTTP 429/402/5xx atau auto-repair JSON gagal.
            </p>
          </div>
          {draftConfig.updatedAt && (
            <span className="text-[10px] font-mono text-[#5B6B7A]">
              Disimpan: {new Date(draftConfig.updatedAt).toLocaleDateString('id-ID')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-xs font-bold text-[#0F172A]">
            Model Utama
            <select
              value={draftConfig.primaryModel}
              onChange={(e) => {
                const chosen = e.target.value;
                setDraftConfig((prev) => ({
                  ...prev,
                  primaryModel: chosen,
                  fallbackModels: [chosen, ...prev.fallbackModels.filter((m) => m !== chosen)],
                }));
              }}
              disabled={!canEdit || demoActive}
              className="mt-1 w-full h-10 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 text-xs font-mono text-[#0F172A]"
            >
              {AVAILABLE_FREE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-bold text-[#0F172A]">
            Model Vision (Foto Nota / Lapangan)
            <select
              value={draftConfig.visionModel}
              onChange={(e) => setDraftConfig((prev) => ({ ...prev, visionModel: e.target.value }))}
              disabled={!canEdit || demoActive}
              className="mt-1 w-full h-10 rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 text-xs font-mono text-[#0F172A]"
            >
              {visionModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-bold text-[#0F172A]">
            Temperatur Tool-Call (0.0 – 0.5)
            <input
              type="number"
              min={0}
              max={0.5}
              step={0.05}
              value={draftConfig.temperature}
              onChange={(e) => setDraftConfig((prev) => ({ ...prev, temperature: Number(e.target.value) }))}
              disabled={!canEdit || demoActive}
              className="mt-1 w-full h-10 rounded-xl border border-[#E5EAE8] px-3 text-xs font-mono text-[#0F172A]"
            />
          </label>

          <label className="block text-xs font-bold text-[#0F172A]">
            Maks Auto-Repair JSON / Model
            <input
              type="number"
              min={0}
              max={2}
              step={1}
              value={draftConfig.maxRetries}
              onChange={(e) => setDraftConfig((prev) => ({ ...prev, maxRetries: Number(e.target.value) }))}
              disabled={!canEdit || demoActive}
              className="mt-1 w-full h-10 rounded-xl border border-[#E5EAE8] px-3 text-xs font-mono text-[#0F172A]"
            />
          </label>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-[#0F172A]">Urutan Rantai Fallback Model</div>
          <div className="space-y-1.5">
            {draftConfig.fallbackModels.map((modelId, idx) => {
              const spec = AVAILABLE_FREE_MODELS.find((m) => m.id === modelId);
              return (
                <div
                  key={modelId}
                  className="rounded-xl border border-[#E5EAE8] bg-[#F8FAF9] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-[#0F172A] truncate">
                      #{idx + 1} · {modelId}
                    </div>
                    {spec && (
                      <div className="text-[10px] text-[#5B6B7A]">
                        Konteks {spec.contextLength.toLocaleString('id-ID')} · Tools:{spec.supportsTools ? 'Ya' : 'Tidak'} · Structured:{spec.supportsStructuredOutputs ? 'Ya' : 'JSON Prompt'} · Vision:{spec.supportsVision ? 'Ya' : 'Tidak'}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canEdit || demoActive || idx === 0}
                      onClick={() => moveFallback(idx, -1)}
                      aria-label={`Naikkan prioritas ${modelId}`}
                      className="p-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit || demoActive || idx === draftConfig.fallbackModels.length - 1}
                      onClick={() => moveFallback(idx, 1)}
                      aria-label={`Turunkan prioritas ${modelId}`}
                      className="p-1.5 rounded-lg border border-[#E5EAE8] bg-white hover:bg-slate-100 disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!canEdit || demoActive || savingConfig}
            onClick={() => void onSaveConfig(draftConfig)}
            className="h-9 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            {savingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi Model'}
          </button>
        </div>
      </div>
    </section>
  );
}
