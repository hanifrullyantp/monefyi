"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  Play,
  QrCode,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { getJakartaTodayStr } from "@/lib/content-hub/jakartaTime";
import {
  PLATFORM_META,
  type AuthMode,
  type ContentAccount,
  type McpWorker,
  type PlatformKey,
  type VaultHintItem,
} from "./types";

interface Props {
  accounts: ContentAccount[];
  workers: McpWorker[];
  vaultHints: Record<string, VaultHintItem>;
  busyKey: string | null;
  onStartOAuth: (platform: PlatformKey) => Promise<void>;
  onConnectManual: (payload: {
    platform: PlatformKey;
    accessToken: string;
    refreshToken?: string;
    externalAccountId?: string;
    handleOverride?: string;
  }) => Promise<unknown>;
  onRefreshAccount: (accountId: string) => Promise<unknown>;
  onChangeAuthMode: (accountId: string, mode: AuthMode) => Promise<unknown>;
  onRequestStudioQr: (platform: PlatformKey, accountId?: string) => Promise<unknown>;
  onDeleteAccount: (accountId: string) => Promise<unknown>;
  onSaveVaultSecrets: (secrets: Record<string, string>) => Promise<unknown>;
  onExecMcpTool: (tool: string, args: Record<string, unknown>) => Promise<unknown>;
  onNotify: (msg: string, tone?: "emerald" | "amber" | "rose") => void;
}

const PLATFORM_PORTAL_LINKS: Record<
  PlatformKey,
  {
    devPortalUrl: string;
    devPortalLabel: string;
    tokenToolUrl: string;
    tokenToolLabel: string;
    callbackPath: string;
  }
> = {
  tiktok: {
    devPortalUrl: "https://developers.tiktok.com/apps/",
    devPortalLabel: "Buka TikTok Developer Portal (Client Key & Secret)",
    tokenToolUrl: "https://developers.tiktok.com/apps/",
    tokenToolLabel: "Ambil Token / Sandbox di TikTok Developer Portal",
    callbackPath: "/api/admin/content/oauth/tiktok/callback",
  },
  youtube: {
    devPortalUrl: "https://console.cloud.google.com/apis/credentials",
    devPortalLabel: "Buka Google Cloud Credentials (OAuth Client ID & Secret)",
    tokenToolUrl: "https://developers.google.com/oauthplayground/",
    tokenToolLabel: "Ambil Access/Refresh Token di Google OAuth Playground",
    callbackPath: "/api/admin/content/oauth/youtube/callback",
  },
  instagram: {
    devPortalUrl: "https://developers.facebook.com/apps/",
    devPortalLabel: "Buka Meta for Developers (App ID & Secret)",
    tokenToolUrl: "https://developers.facebook.com/tools/explorer/",
    tokenToolLabel: "Ambil Token & IG Business ID di Meta Graph Explorer",
    callbackPath: "/api/admin/content/oauth/instagram/callback",
  },
  facebook: {
    devPortalUrl: "https://developers.facebook.com/apps/",
    devPortalLabel: "Buka Meta for Developers (App ID & Secret)",
    tokenToolUrl: "https://developers.facebook.com/tools/explorer/",
    tokenToolLabel: "Ambil Page Access Token di Meta Graph Explorer",
    callbackPath: "/api/admin/content/oauth/facebook/callback",
  },
};

const MCP_TOOLS_CATALOG = [
  {
    name: "content_sync_google_drive",
    desc: "Scan Drive 01_INBOX_RAW -> validasi & pindah ke 02_READY_VALIDATED",
    defaultArgs: "{}",
  },
  {
    name: "content_research_trends",
    desc: "Tarik riset tren Apify (butuh Apify Token di Vault)",
    defaultArgs: '{ "query": "#rabrumah", "platforms": ["tiktok"] }',
  },
  {
    name: "content_modify_and_validate",
    desc: "Audit Safe Zone & anti-overclaim item di database",
    defaultArgs: '{ "code": "selisih_besi_beton_009_0.mp4" }',
  },
  {
    name: "content_schedule_batch",
    desc: "Jadwalkan konten Ready ke 5 slot WIB hari ini",
    defaultArgs: `{ "date": "${getJakartaTodayStr()}" }`,
  },
  {
    name: "content_publish_now",
    desc: "Eksekusi publish job berdasarkan publishId",
    defaultArgs: '{ "publishId": "" }',
  },
  {
    name: "content_sync_analytics",
    desc: "Tarik statistik views, likes, & komentar terbaru",
    defaultArgs: "{}",
  },
];

const VAULT_FIELDS = [
  {
    key: "gdrive_service_account_json",
    label: "Google Drive Service Account JSON",
    isJson: true,
    placeholder: '{"type":"service_account","client_email":...}',
    getUrl: "https://console.cloud.google.com/iam-admin/serviceaccounts",
    getTitle: "Buat Service Account & unduh JSON Key di Google Cloud IAM",
    extraUrl: "https://console.cloud.google.com/apis/library/drive.googleapis.com",
    extraLabel: "Aktifkan Drive API",
  },
  {
    key: "youtube_client_id",
    label: "YouTube OAuth Client ID",
    isJson: false,
    placeholder: "xxx.apps.googleusercontent.com",
    getUrl: "https://console.cloud.google.com/apis/credentials",
    getTitle: "Ambil OAuth 2.0 Client ID di Google Cloud Console",
    extraUrl: "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
    extraLabel: "Aktifkan YouTube API v3",
  },
  {
    key: "youtube_client_secret",
    label: "YouTube OAuth Client Secret",
    isJson: false,
    placeholder: "GOCSPX-...",
    getUrl: "https://console.cloud.google.com/apis/credentials",
    getTitle: "Ambil OAuth 2.0 Client Secret di Google Cloud Console",
  },
  {
    key: "tiktok_client_key",
    label: "TikTok Client Key (v2)",
    isJson: false,
    placeholder: "aw...",
    getUrl: "https://developers.tiktok.com/apps/",
    getTitle: "Ambil Client Key di TikTok for Developers (aktifkan Login Kit & Content Posting API)",
  },
  {
    key: "tiktok_client_secret",
    label: "TikTok Client Secret (v2)",
    isJson: false,
    placeholder: "...",
    getUrl: "https://developers.tiktok.com/apps/",
    getTitle: "Ambil Client Secret di TikTok for Developers",
  },
  {
    key: "meta_app_id",
    label: "Meta Graph App ID (IG & FB)",
    isJson: false,
    placeholder: "154...",
    getUrl: "https://developers.facebook.com/apps/",
    getTitle: "Ambil App ID di Meta for Developers -> App Settings -> Basic",
  },
  {
    key: "meta_app_secret",
    label: "Meta Graph App Secret",
    isJson: false,
    placeholder: "...",
    getUrl: "https://developers.facebook.com/apps/",
    getTitle: "Ambil App Secret di Meta for Developers -> App Settings -> Basic",
  },
  {
    key: "apify_token",
    label: "Apify Research Token (Opsional)",
    isJson: false,
    placeholder: "apify_api_...",
    getUrl: "https://console.apify.com/settings/integrations",
    getTitle: "Ambil Personal API Token di Apify Console -> Settings -> Integrations",
  },
  {
    key: "mcp_worker_token",
    label: "MCP Worker Shared Token (Contabo/Lokal)",
    isJson: false,
    placeholder: "Klik ikon bintang untuk buat token acak otomatis",
    canGenerate: true,
  },
] as const;

function generateRandomWorkerToken(): string {
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(24);
    window.crypto.getRandomValues(bytes);
    return `froyek_mcp_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
  }
  return `froyek_mcp_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function AccountsVaultPanel({
  accounts,
  workers,
  vaultHints,
  busyKey,
  onStartOAuth,
  onConnectManual,
  onRefreshAccount,
  onChangeAuthMode,
  onRequestStudioQr,
  onDeleteAccount,
  onSaveVaultSecrets,
  onExecMcpTool,
  onNotify,
}: Props) {
  const [vaultInputs, setVaultInputs] = useState<Record<string, string>>({});
  const [manualModalPlat, setManualModalPlat] = useState<PlatformKey | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [manualRefresh, setManualRefresh] = useState("");
  const [manualExtId, setManualExtId] = useState("");
  const [manualHandle, setManualHandle] = useState("");

  const [qrModalAcc, setQrModalAcc] = useState<ContentAccount | null>(null);
  const [selectedTool, setSelectedTool] = useState(MCP_TOOLS_CATALOG[0].name);
  const [toolArgsJson, setToolArgsJson] = useState(MCP_TOOLS_CATALOG[0].defaultArgs);
  const [mcpOutput, setMcpOutput] = useState<string>("Pilih tool lalu klik Jalankan di Server.");

  const accountByPlatform = (plat: PlatformKey) =>
    accounts.find((a) => a.platform === plat) || null;

  const getCallbackUrl = (plat: PlatformKey) => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://froyek.com";
    return `${origin}${PLATFORM_PORTAL_LINKS[plat].callbackPath}`;
  };

  const handleSaveVault = async () => {
    const nonEmpty: Record<string, string> = {};
    for (const [k, v] of Object.entries(vaultInputs)) {
      if (v.trim()) nonEmpty[k] = v.trim();
    }
    if (Object.keys(nonEmpty).length === 0) {
      onNotify("Isi minimal 1 field kredensial baru sebelum menyimpan.", "amber");
      return;
    }
    await onSaveVaultSecrets(nonEmpty);
    setVaultInputs({});
  };

  const handleRunMcp = async () => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(toolArgsJson || "{}") as Record<string, unknown>;
    } catch {
      onNotify("Format JSON argumen tool tidak valid.", "rose");
      return;
    }
    const res = await onExecMcpTool(selectedTool, parsedArgs);
    if (res) {
      setMcpOutput(JSON.stringify(res, null, 2));
    }
  };

  const cardCls =
    "bg-white dark:bg-slate-900 border border-[#E5EAE8] dark:border-slate-800 text-[#0F172A] dark:text-slate-100";
  const subCls =
    "bg-[#F4F7F5] dark:bg-slate-800/70 border border-[#E5EAE8] dark:border-slate-700 text-[#0F172A] dark:text-slate-200";
  const mutedCls = "text-[#5B6B7A] dark:text-slate-400";

  return (
    <div className="space-y-5">
      {/* 4 Kartu Platform */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {(["tiktok", "youtube", "instagram", "facebook"] as const).map((plat) => {
          const acc = accountByPlatform(plat);
          const meta = PLATFORM_META[plat];
          const portal = PLATFORM_PORTAL_LINKS[plat];
          const isConnected = acc?.connection_status === "connected";

          return (
            <div key={plat} className={`rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3.5 ${cardCls}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${meta.badgeCls}`}>
                    {meta.short}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">
                      {acc ? acc.handle : "Belum Terhubung"}
                    </div>
                    <div className={`text-[11px] flex items-center gap-1 ${mutedCls}`}>
                      <span>{meta.name}</span>
                      <a
                        href={portal.devPortalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={portal.devPortalLabel}
                        aria-label={portal.devPortalLabel}
                        className="inline-flex items-center justify-center p-0.5 rounded hover:bg-emerald-500/15 text-[#059669] transition"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                    isConnected
                      ? "bg-emerald-500/10 text-[#059669] border-emerald-500/30"
                      : "bg-slate-500/10 text-slate-500 border-slate-400/30"
                  }`}
                >
                  {acc ? acc.connection_status : "disconnected"}
                </span>
              </div>

              {acc ? (
                <div className={`p-2.5 rounded-xl space-y-2 text-xs ${subCls}`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] ${mutedCls}`}>Mode Upload</span>
                    <select
                      value={acc.auth_mode}
                      onChange={(e) => void onChangeAuthMode(acc.id, e.target.value as AuthMode)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${cardCls}`}
                    >
                      <option value="official_api">Official API</option>
                      <option value="studio_session">Playwright Studio</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={mutedCls}>Kadaluarsa:</span>
                    <span className="font-semibold">
                      {acc.token_expires_at
                        ? new Date(acc.token_expires_at).toLocaleDateString("id-ID")
                        : "Belum diatur"}
                    </span>
                  </div>
                </div>
              ) : (
                <div className={`p-2.5 rounded-xl flex items-center justify-between gap-2 text-[11px] ${subCls}`}>
                  <a
                    href={portal.devPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={portal.devPortalLabel}
                    className="inline-flex items-center gap-1 font-semibold text-[#059669] hover:underline truncate"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span className="truncate">Ambil ID &amp; Secret</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      const cb = getCallbackUrl(plat);
                      void navigator.clipboard?.writeText(cb);
                      onNotify(`Redirect URI ${meta.name} disalin: ${cb}`);
                    }}
                    title={`Salin Redirect URI OAuth (${getCallbackUrl(plat)})`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-semibold shrink-0 cursor-pointer ${cardCls}`}
                  >
                    <Copy className="w-2.5 h-2.5 text-[#059669]" />
                    Callback
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void onStartOAuth(plat)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-[#059669] text-white cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-3 h-3" />
                  {acc ? "Re-OAuth" : "Hubungkan OAuth"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setManualModalPlat(plat);
                    setManualToken("");
                    setManualRefresh("");
                    setManualExtId("");
                    setManualHandle("");
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${subCls}`}
                >
                  <KeyRound className="w-3 h-3 text-[#059669]" />
                  Token
                </button>

                <a
                  href={portal.tokenToolUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={portal.tokenToolLabel}
                  aria-label={portal.tokenToolLabel}
                  className={`p-1.5 rounded-xl inline-flex items-center justify-center hover:border-[#059669] transition ${subCls}`}
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#059669]" />
                </a>

                {acc && (
                  <>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void onRefreshAccount(acc.id)}
                      className={`p-1.5 rounded-xl cursor-pointer ${subCls}`}
                      title="Refresh Token"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#059669]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrModalAcc(acc)}
                      className={`p-1.5 rounded-xl cursor-pointer ${subCls}`}
                      title="QR Playwright Studio"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#059669]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Putuskan akun ${acc.handle}?`)) void onDeleteAccount(acc.id);
                      }}
                      className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Putuskan akun"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Server Vault Enkripsi AES-256-GCM */}
        <div className={`lg:col-span-6 rounded-2xl p-5 shadow-xs space-y-3 ${cardCls}`}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#059669]" />
                Server Vault Terenkripsi (AES-256-GCM)
              </h3>
              <p className={`text-[11px] mt-0.5 ${mutedCls}`}>
                Klik ikon <ExternalLink className="w-3 h-3 inline text-[#059669]" /> di tiap baris untuk langsung membuka portal tempat mengambil ID/Secret.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
            {VAULT_FIELDS.map((f) => {
              const hint = vaultHints[f.key];
              return (
                <div key={f.key} className={`p-3 rounded-xl space-y-1.5 ${subCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <label className="text-[11px] font-bold truncate">{f.label}</label>
                      {"getUrl" in f && f.getUrl && (
                        <a
                          href={f.getUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={f.getTitle}
                          aria-label={f.getTitle}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-[#059669] text-[10px] font-semibold shrink-0 transition"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Ambil</span>
                        </a>
                      )}
                      {"extraUrl" in f && f.extraUrl && (
                        <a
                          href={f.extraUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={f.extraLabel}
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 hover:underline ${cardCls}`}
                        >
                          <ExternalLink className="w-2.5 h-2.5 text-[#059669]" />
                          <span>{f.extraLabel}</span>
                        </a>
                      )}
                      {"canGenerate" in f && f.canGenerate && (
                        <button
                          type="button"
                          onClick={() => {
                            const tok = generateRandomWorkerToken();
                            setVaultInputs((p) => ({ ...p, [f.key]: tok }));
                            void navigator.clipboard?.writeText(tok);
                            onNotify("Token Worker baru dibuat & disalin ke clipboard. Klik Simpan ke Server Vault.");
                          }}
                          title="Buat & salin token acak aman otomatis"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-[#059669] text-[10px] font-semibold shrink-0 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Generate</span>
                        </button>
                      )}
                    </div>

                    {hint?.configured ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#059669] shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        {hint.hint}
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-600 font-semibold shrink-0">Belum diisi</span>
                    )}
                  </div>

                  {f.isJson ? (
                    <details>
                      <summary className="cursor-pointer text-[11px] font-semibold text-[#059669]">Buka field JSON Service Account</summary>
                      <div className="space-y-1.5 mt-2">
                        <textarea
                          rows={3}
                          value={vaultInputs[f.key] || ""}
                          onChange={(e) =>
                            setVaultInputs((p) => ({ ...p, [f.key]: e.target.value }))
                          }
                          placeholder={hint?.configured ? "Tempel JSON baru untuk mengganti..." : f.placeholder}
                          aria-label="JSON Google Drive Service Account"
                          className={`w-full px-3 py-2 rounded-xl text-[11px] font-mono ${cardCls}`}
                        />
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#059669] cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Pilih File .json Service Account</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const txt = await file.text();
                              setVaultInputs((p) => ({ ...p, [f.key]: txt }));
                            }}
                          />
                        </label>
                      </div>
                    </details>
                  ) : (
                    <input
                      type={f.key === "mcp_worker_token" ? "text" : "password"}
                      value={vaultInputs[f.key] || ""}
                      onChange={(e) =>
                        setVaultInputs((p) => ({ ...p, [f.key]: e.target.value }))
                      }
                      placeholder={
                        hint?.configured ? `Tersimpan (${hint.hint}) — isi jika ingin ganti` : f.placeholder
                      }
                      className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${cardCls}`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleSaveVault()}
            className="w-full py-2.5 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {busyKey === "save_settings" ? "Mengenkripsi & Menyimpan..." : "Simpan ke Server Vault"}
          </button>
        </div>

        {/* Konsol MCP & Worker */}
        <div className={`lg:col-span-6 rounded-2xl p-5 shadow-xs space-y-4 ${cardCls}`}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#059669]" />
                Konsol Tool Deterministik &amp; Worker MCP
              </h3>
              <p className={`text-[11px] ${mutedCls}`}>
                Worker aktif: {workers.length} · Jalankan tool langsung terhadap DB &amp; Google Drive
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const cmd = "cd mcp/froyek-content-mcp && MCP_WORKER_TOKEN=<TOKEN> npm run worker";
                void navigator.clipboard?.writeText(cmd);
                onNotify("Perintah worker daemon disalin ke clipboard.");
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
            >
              <Copy className="w-3.5 h-3.5" />
              Salin Perintah Worker
            </button>
          </div>

          <select
            value={selectedTool}
            onChange={(e) => {
              const name = e.target.value;
              setSelectedTool(name);
              const found = MCP_TOOLS_CATALOG.find((t) => t.name === name);
              if (found) setToolArgsJson(found.defaultArgs);
            }}
            className={`w-full px-3 py-2 rounded-xl text-xs font-mono font-semibold ${subCls}`}
          >
            {MCP_TOOLS_CATALOG.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name} — {t.desc}
              </option>
            ))}
          </select>

          <div className="flex gap-2 items-start">
            <textarea
              rows={2}
              value={toolArgsJson}
              onChange={(e) => setToolArgsJson(e.target.value)}
              className={`flex-1 p-2.5 rounded-xl font-mono text-xs ${subCls}`}
            />
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleRunMcp()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#059669] text-white cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {busyKey === "mcp_exec" ? "Proses..." : "Jalankan"}
            </button>
          </div>

          <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-400 font-mono text-[11px] max-h-60 overflow-auto border border-slate-800">
            {mcpOutput}
          </pre>

          {workers.length > 0 && (
            <div className="space-y-1.5">
              <div className={`text-xs font-bold ${mutedCls}`}>Heartbeat Worker MCP</div>
              {workers.map((w) => (
                <div key={w.id} className={`p-2.5 rounded-xl flex items-center justify-between text-xs ${subCls}`}>
                  <div>
                    <div className="font-bold">{w.worker_name}</div>
                    <div className={`text-[10.5px] ${mutedCls}`}>{w.host_label} · v{w.version}</div>
                  </div>
                  <span className="text-[11px] font-mono text-[#059669]">
                    {new Date(w.last_heartbeat_at).toLocaleTimeString("id-ID")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal Input Token Manual */}
      {manualModalPlat && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-3 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Hubungkan Token {PLATFORM_META[manualModalPlat].name}
              </h3>
              <button
                type="button"
                onClick={() => setManualModalPlat(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`p-3 rounded-xl flex items-center justify-between gap-2 text-xs ${subCls}`}>
              <a
                href={PLATFORM_PORTAL_LINKS[manualModalPlat].tokenToolUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#059669] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>{PLATFORM_PORTAL_LINKS[manualModalPlat].tokenToolLabel}</span>
              </a>
            </div>

            <input
              type="password"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Access Token (wajib)"
              className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
            />
            <input
              type="password"
              value={manualRefresh}
              onChange={(e) => setManualRefresh(e.target.value)}
              placeholder="Refresh Token (opsional)"
              className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
            />
            <input
              value={manualExtId}
              onChange={(e) => setManualExtId(e.target.value)}
              placeholder="Page ID / IG Business User ID (opsional untuk Meta)"
              className={`w-full px-3 py-2 rounded-xl text-xs font-mono ${subCls}`}
            />
            <input
              value={manualHandle}
              onChange={(e) => setManualHandle(e.target.value)}
              placeholder="Handle akun (opsional, otomatis dicek ke API)"
              className={`w-full px-3 py-2 rounded-xl text-xs ${subCls}`}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualModalPlat(null)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${subCls}`}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!manualToken.trim() || busyKey !== null}
                onClick={async () => {
                  await onConnectManual({
                    platform: manualModalPlat,
                    accessToken: manualToken,
                    refreshToken: manualRefresh || undefined,
                    externalAccountId: manualExtId || undefined,
                    handleOverride: manualHandle || undefined,
                  });
                  setManualModalPlat(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                Verifikasi &amp; Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal QR Playwright Studio */}
      {qrModalAcc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Playwright Studio — {qrModalAcc.handle}</h3>
              <button
                type="button"
                onClick={() => setQrModalAcc(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${subCls}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {qrModalAcc.meta_json?.qr_data_url ? (
              <img
                src={qrModalAcc.meta_json.qr_data_url}
                alt="QR Login Studio"
                className="w-full rounded-xl border border-[#E5EAE8]"
              />
            ) : (
              <div className={`p-4 rounded-xl space-y-2 text-xs ${subCls}`}>
                <p className="font-semibold">Belum ada tangkapan layar QR dari Worker MCP.</p>
                <p className={mutedCls}>
                  Jalankan tool <code className="font-mono">content_studio_login_qr</code> di MCP Worker
                  (lokal atau VPS Contabo) dengan <code className="font-mono">accountId: &quot;{qrModalAcc.id}&quot;</code>.
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onRequestStudioQr(qrModalAcc.platform, qrModalAcc.id);
                  setQrModalAcc(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
              >
                Tandai Menunggu Scan Worker
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
