#!/usr/bin/env bash
# setup-opencode-aicheap.sh
# Satu perintah: masukkan AICHEAP_API_KEY -> validasi -> simpan aman -> merge konfigurasi OpenCode.
# Pemakaian:
#   bash scripts/setup-opencode-aicheap.sh
# Opsional:
#   AICHEAP_OPUS_MODEL=claude-opus-5-5 bash scripts/setup-opencode-aicheap.sh
#   (jika AICHEAP_API_KEY sudah ada di environment dan stdin bukan TTY, key diambil dari env)
set -euo pipefail

BASE_URL="https://api.aicheap.ai/v1"
CONFIG_FILE="${HOME}/.config/opencode/opencode.json"
SECRET_DIR="${HOME}/.secrets"
SECRET_FILE="${SECRET_DIR}/aicheap.key"

usage() {
  echo "Pemakaian: bash scripts/setup-opencode-aicheap.sh"
  echo "  Script akan meminta AICHEAP_API_KEY (input tersembunyi), memvalidasi ke ${BASE_URL}/models,"
  echo "  menyimpan key ke ${SECRET_FILE} (chmod 600), lalu mengatur:"
  echo "  - orchestrator/plan/build -> aicheap/<opus>"
  echo "  - small_model & scout     -> ambarouter/deepseek-v4.1-flash"
  echo "  - worker                  -> ambarouter/gpt-6.2-sol"
  echo "  - reviewer                -> tetap (ambarouter/glm-5.4)"
  echo "  Override model opus: AICHEAP_OPUS_MODEL=claude-opus-5-5 bash scripts/setup-opencode-aicheap.sh"
}

if [ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ]; then usage; exit 0; fi

KEY="${AICHEAP_API_KEY:-}"
if [ -t 0 ]; then
  printf "Masukkan AICHEAP_API_KEY (sk-...): "
  read -rsp "" INPUT_KEY
  printf "\n"
  if [ -n "$INPUT_KEY" ]; then KEY="$INPUT_KEY"; fi
fi
if [ -z "${KEY:-}" ]; then
  echo "ERROR: AICHEAP_API_KEY kosong. Jalankan ulang dan masukkan key." >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
  echo "ERROR: butuh 'curl' dan 'node' di PATH." >&2
  exit 1
fi

TMP_BODY="$(mktemp "${TMPDIR:-/tmp}/aicheap-models.XXXXXX.json")"
trap 'rm -f "$TMP_BODY"' EXIT
HTTP_CODE="$(curl -sS -m 25 -o "$TMP_BODY" -w "%{http_code}" -H "Authorization: Bearer ${KEY}" "${BASE_URL}/models" || true)"
if [ "$HTTP_CODE" != "200" ]; then
  echo "ERROR: validasi key gagal (HTTP ${HTTP_CODE}) di ${BASE_URL}/models." >&2
  head -c 300 "$TMP_BODY" >&2 || true
  echo >&2
  exit 1
fi

OPUS_MODEL="$(AICHEAP_OPUS_MODEL="${AICHEAP_OPUS_MODEL:-}" node -e '
const fs = require("fs");
const body = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
const arr = body.data || body.models || body;
const ids = (Array.isArray(arr) ? arr : []).map((m) => m.id || m.name || m).filter(Boolean);
const opus = ids.filter((id) => /opus/i.test(id)).sort();
const wanted = process.env.AICHEAP_OPUS_MODEL;
let pick = wanted && opus.includes(wanted) ? wanted : (opus.includes("claude-opus-5-6") ? "claude-opus-5-6" : opus[opus.length - 1]);
if (!pick) { console.error("ERROR: tidak ada model opus di katalog aicheap: " + ids.join(", ")); process.exit(2); }
if (wanted && !opus.includes(wanted)) console.error("WARN: " + wanted + " tidak ada di katalog; memakai " + pick);
console.log(pick);
' "$TMP_BODY")"

umask 077
mkdir -p "${SECRET_DIR}"
printf '%s' "${KEY}" > "${SECRET_FILE}"
chmod 600 "${SECRET_FILE}"

mkdir -p "$(dirname "${CONFIG_FILE}")"
OPUS_MODEL_FINAL="${OPUS_MODEL}" node -e '
const fs = require("fs");
const file = process.argv[1];
const opus = process.env.OPUS_MODEL_FINAL;
let cfg = {};
if (fs.existsSync(file)) cfg = JSON.parse(fs.readFileSync(file, "utf8"));

cfg.$schema = cfg.$schema || "https://opencode.ai/config.json";
cfg.providers = cfg.providers || {};

// === Provider aicheap (merge aman; provider lain tidak dihapus) ===
const prevAicheap = cfg.providers.aicheap || {};
const prevModels = prevAicheap.models || {};
prevModels[opus] = { ...(prevModels[opus] || {}), limit: { ...((prevModels[opus] || {}).limit || {}), context: 120000 } };
cfg.providers.aicheap = {
  ...prevAicheap,
  name: prevAicheap.name || "AiCheap",
  env: Array.from(new Set([...(prevAicheap.env || []), "AICHEAP_API_KEY"])),
  package: prevAicheap.package || "@opencode/ai/providers/openai-compatible",
  settings: {
    ...(prevAicheap.settings || {}),
    baseURL: "https://api.aicheap.ai/v1",
    apiKey: "{file:~/.secrets/aicheap.key}",
  },
  discovery: prevAicheap.discovery || { format: "openai" },
  models: prevModels,
};

// === Formasi model ===
cfg.model = `aicheap/${opus}`;
cfg.small_model = "ambarouter/deepseek-v4.1-flash";
cfg.compaction = { ...(cfg.compaction || {}), auto: true, prune: true, buffer: (cfg.compaction && cfg.compaction.buffer) || "20%" };

cfg.agents = cfg.agents || {};
const setModel = (id, model, extra = {}) => {
  cfg.agents[id] = { ...(cfg.agents[id] || {}), ...extra, model };
};
setModel("orchestrator", `aicheap/${opus}`, { mode: "primary" });
setModel("plan", `aicheap/${opus}`);
setModel("build", `aicheap/${opus}`);
setModel("scout", "ambarouter/deepseek-v4.1-flash", { mode: "subagent" });
setModel("worker", "ambarouter/gpt-6.2-sol", { mode: "subagent" });
if (!cfg.agents.reviewer) {
  cfg.agents.reviewer = {
    description: "Read-only code reviewer for correctness, regressions, security, and missing validation.",
    mode: "subagent",
    model: "ambarouter/glm-5.4",
    permissions: [{ action: "edit", resource: "*", effect: "deny" }],
  };
}

fs.writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
console.log("CONFIG_UPDATED " + file);
console.log("model=" + cfg.model);
console.log("small_model=" + cfg.small_model);
console.log("orchestrator=" + cfg.agents.orchestrator.model + " scout=" + cfg.agents.scout.model + " worker=" + cfg.agents.worker.model + " reviewer=" + (cfg.agents.reviewer && cfg.agents.reviewer.model || "inherits"));
' "${CONFIG_FILE}"

echo "SECRET_SAVED ${SECRET_FILE} (chmod 600)"
if [ -x "${HOME}/.opencode/bin/opencode" ]; then
  "${HOME}/.opencode/bin/opencode" debug config >/dev/null && echo "OPENCODE_CONFIG_OK"
fi
echo "SELESAI: aicheap/${OPUS_MODEL} sebagai orchestrator/plan/build; ambarouter/gpt-6.2-sol sebagai worker; scout & small_model ambarouter/deepseek-v4.1-flash."
