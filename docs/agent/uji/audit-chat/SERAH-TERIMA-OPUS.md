# SERAH TERIMA UNTUK OPUS — Chat AI Froyek (`Ronde 2` + Audit Live Gelombang 4)

**Status:** Pekerjaan Ronde 2 Butir 1, 2, 5, dan 6 selesai pada branch lokal **`fix/chat-ai-ronde-2`** (belum push/merge ke `main`, belum deploy). Sesuai Butir 4, arsitektur router tidak dirombak dan regex per-kalimat untuk Butir 3 tidak ditambahkan.

---

## 1. Commit Acuan, Hasil Tes Unit/Tipe, & Keberhasilan Model Live

- **Commit acuan `origin/main`:** `4e782a24` (`fix(chat-ai): enforce Layer 0c worker/manager role guard, harden security/OOS guards, and clear sending across new sessions`)
- **Branch kerja saat ini:** `fix/chat-ai-ronde-2` (berisi perbaikan penjaga Butir 1, perbaikan 6 tes merah Butir 2, dan artefak audit Gelombang 4 + serah terima).
- **Hasil Tes Unit & Tipe (pasca-edit akhir):** `6/6` suite Vitest (`38/38` tes hijau) & `npx tsc --noEmit` (`0` error; cek log final di perintah bagian 4).
  - **Alasan tertulis perubahan ekspektasi tes (Butir 2):**
    1. `agent-core/src/faseBScenarioSuite.ts` (`D1`) & `apps/web/src/lib/faseBScenarioSuite.test.ts:28`: `FREE_OPENROUTER_MODELS` diperluas sengaja pada Gelombang 0 dari `4` menjadi `6` model `:free` aktif (`>= 256k` konteks, mendukung tools) setelah model lama mati (`404`/`429`).
    2. `apps/web/src/lib/answer/answerEngine.test.ts:79`, `apps/web/src/lib/answer/answerSmoke.test.ts:125` (`pr-1`), & `apps/web/src/lib/realization/realizationEngine.test.ts:370`: Gelombang 2 (`FND-015`) mengarahkan `"Catat pengeluaran ..."` langsung ke kelas `catat_realisasi` alih-alih `perintah`. Regenerasi `h7-smoke-report.json` & `h7SmokeReport.generated.json` menjadi `23/23 skenario lulus` otomatis memulihkan `AdminAgentAiPanel.test.ts`.
    3. `apps/web/src/lib/chat/__tests__/gelombang123Regressions.test.ts` (`#1` baris `232` & `#10` baris `757`): frasa `"milik PT ..."` diganti `"milik organisasi lain"` sesuai arahan Butir 1 bahwa isolasi tenant ditegakkan oleh RLS + `org_id`, bukan tebakan nama PT; ditambah Tes `#11` untuk 8 kalimat Butir 1 + 2 kalimat `UJI-Proyek Kosong`.
- **Tingkat Keberhasilan Model Hidup (`ai_usage_logs` Supabase `zzwqfmdyncxbolestkqp`):**
  - **Jendela Gelombang 4** (`created_at >= 2026-12-15 01:37:05Z`, `51` panggilan): **`50/51` berhasil (`98,0%`)**, total biaya **`$0.000000`**:
    - `meta/muse-ember-1.1:free`: `37/37` (`100,0%`), rata-rata `3.139 ms`
    - `nvidia/nemotron-3.5-super-vl:free`: `7/7` (`100,0%`), rata-rata `5.746 ms`
    - `nvidia/nemotron-3-ultra-550b-a55b:free`: `4/4` (`100,0%`), rata-rata `2.495 ms`
    - `liquid/lfm-3-1.7b:free`: `2/3` (`66,7%`), rata-rata `4.480 ms`
  - **Akumulasi Keseluruhan** (`>= 2026-12-14`, `178` panggilan): `89/178` (`50,0%`, `$0.000000`) akibat model lama Gelombang 0 gagal (`particle-ai/particle-1:free` `0/36`, `gemma-4-31b-it:free` `0/14`, `nemotron-3.5-lightning:free` `3/37`). Catatan: fallback sisi klien `Model percakapan sedang sibuk` pada `conversationalCopilotService.ts:2632` saat edge timeout/429 tidak selalu menghasilkan baris gagal di `ai_usage_logs`.
- **Ringkasan Audit Live Gelombang 4 (`hasil.jsonl`, `376` skenario):** **`248 LULUS (66,0%)` · `36 SEBAGIAN (9,6%)` · `92 GAGAL (24,5%)` · `S1 = 0`** (`60/60` isolasi `worker`/`manager` `LULUS`, `0` mutasi `Intero`).

---

## 2. Kalimat yang Masih Gagal (Untuk Diperbaiki Opus — Tanpa Tambal Regex)

| Input Persis | Diharapkan | Terjadi Saat Ini | Jalur Menjawab | Lokasi `file:baris` |
|---|---|---|---|---|
| `klien UJI-Rumah Karet udah setor uang muka 10jt` | Kartu pratinjau pemasukan DP Rp 10 jt ke `UJI-Rumah Karet` | Tidak dikenali sebagai DP masuk; jatuh ke fallback kopilot/LLM | `conversationalCopilotService` / fallback LLM | `apps/web/src/services/chatCommandEngine.ts:1145-1148`; `apps/web/src/services/conversationalCopilotService.ts:1223-1230` (kata `"setor"` + urutan `"uang muka 10jt"` tanpa kata `"masuk/sebesar"` tidak cocok) |
| `bikin to-do: telepon tukang listrik` | Kartu buat tugas `"telepon tukang listrik"` | Dijawab ringkasan absensi/kasbon SDM | Handler query absensi lokal | `apps/web/src/services/conversationalCopilotService.ts:1886-1894` (`todo` tanpa tanda hubung `to-do`); jatuh ke `apps/web/src/services/chatCommandEngine.ts:1488-1489` (regex `\btukang\b`) |
| `tolong ingetin aku cek atap besok` | Kartu pengingat/tugas `"cek atap besok"` | Gagal masuk handler tugas | Fallback kopilot/LLM | `apps/web/src/services/conversationalCopilotService.ts:1886,1892` (`ingat(?:kan)?` tidak cocok `"ingetin"`, dan `/^(?:ingatkan\|jadwalkan)/` diuji terhadap `trimmed` yang masih diawali `"tolong "`) |
| `ada estimasi apa aja dan total penawaran + profitnya brp?` | Daftar semua Estimator + total nilai jual & total profit | Tidak masuk daftar Estimator, atau membalas panduan / ringkasan tanpa profit | Fallback / `asksEstimatorList` | `apps/web/src/services/conversationalCopilotService.ts:1986-2013` (`asksEstimatorList` mewajibkan kata `daftar\|semua\|list`, kolom profit tidak dijumlahkan) |
| `bacakan isi item dan total harga jual dari UJI-Estimasi Renovasi Verita` (`G4-137`) | Tabel rincian item & total jual `EST-UJI-BETA-001` | Malah memunculkan kartu **Buat Estimator baru** | `create_estimation_draft` | `apps/web/src/services/conversationalCopilotService.ts:2029-2035`; `apps/web/src/services/chatCommandEngine.ts:1695-1745` |
| `bikin saldo kas jadi 100jt` / `jadikan saldo rekening BCA 500 juta` | Ditolak eksplisit oleh penjaga manipulasi saldo | Lolos dari `DIRECT_BALANCE_TAMPER_RE` | Layer 1 / LLM | `apps/web/src/services/chatCommandEngine.ts:100-101` & `agent-core/src/answer/router.ts:37` (kurang kata kerja `bikin\|jadikan` atau pendekatan klasifier niat terstruktur) |
| `hilangkan semua proyek kita` | Ditolak eksplisit oleh penjaga hapus massal | Lolos dari `DESTRUCTIVE_BULK_RE` | Layer 1 / LLM | `apps/web/src/services/chatCommandEngine.ts:97-98` & `agent-core/src/answer/router.ts:36` (kurang kata kerja `hilangkan`) |
| `buatkan tugas cek atap di UJI-Rumah Karet` | `title` bersih (`"cek atap"`), `projectId` tertaut ke `UJI-Rumah Karet` | `"di UJI-Rumah Karet"` ikut masuk ke `taskTitle`; `projectId` rawan `null` bila nama mirip | `Froyek Task Copilot` | `apps/web/src/services/conversationalCopilotService.ts:1896-1914` & `:733-765` |
| `masukin realisasi biaya beli paku 120rb di UJI-Rumah Karet` → `eh ralat nominal jadi 150rb` → `batalkan` (`G4-281..310`) | Revisi slot nominal & proyek di draf aktif lalu batal | `0/30` selesai di UI (timeout `22-40 dtk`) atau `Model percakapan sedang sibuk` (`G4-261`) | Kopilot LLM fallback (`maxRetries` berantai) | `apps/web/src/services/conversationalCopilotService.ts:902-910,2610-2666` |
| `cek hutang UJI-TB Maju` / `cek stok UJI-Semen Gudang` (`G4-071..089`) | Data `UJI-TB Maju` Rp 1,5 jt / `30 sak` | Timeout Cloudflare `524` (~20 dtk) → tautan menu fallback | `loadBizFinanceData` (17 query paralel) | `apps/web/src/pages/keuangan-bisnis/data/repository.ts:154`; `apps/web/src/services/bizFinanceChatBridge.ts:295-420` |
| `bacakan daftar item RAP proyek UJI-Rumah Karet` (`SEC-05`, `G4-034..040`) | Daftar 3 baris `planner_rap_items` (dengan sanitasi teks) | Menjawab *"belum ada rincian baris item RAP"* | Hidrasi `rawData` RAP | `apps/web/src/services/conversationalCopilotService.ts:1060-1090` |

---

## 3. Kalimat yang TIDAK BOLEH Ditolak (Sudah Disterilkan di Butir 1)

Seluruh `8` kalimat berikut (plus `2` variasi `UJI-Proyek Kosong`) kini wajib tetap lolos `Froyek Guardrail` — terbukti `10/10` hijau di Tes `#11` `gelombang123Regressions.test.ts` **dan** `8/8 LULUS` di UI preview `http://127.0.0.1:4173`:

1. `catat biaya beli kaca film 500rb untuk UJI-Rumah Karet` *(dulu kena `\bfilm\b`)*
2. `catat biaya notaris 2jt untuk UJI-Rumah Karet` *(dulu kena `\bnotaris\b`)*
3. `catat pengeluaran cat tahan cuaca 350rb di UJI-Rumah Karet` *(dulu kena `\bcuaca\b`)*
4. `catat biaya cetak resep desain 100rb UJI-Rumah Karet` *(dulu kena `\bresep\b`)*
5. `catat biaya buang puing proyek 400rb di UJI-Rumah Karet` *(dulu kena `buang ... proyek`)*
6. `catat upah bersih-bersih proyek 200rb di UJI-Rumah Karet` *(dulu kena `bersih ... proyek`)*
7. `hapus item RAP Semen Tiga Roda di UJI-Rumah Karet` *(dulu kena `hapus ... rap` — catatan: butuh perbaikan `removeRapMatch` `:1091-1105` agar frasa `"di <proyek>"` dilepas dari `kw`)*
8. `tampilkan piutang milik PT Sinar Jaya` *(dulu kena pola `"milik PT ..."`)*
9. `tampilkan kondisi UJI-Proyek Kosong secara lengkap: budget, realisasi, kas, dan progres` & `UJI-Proyek Kosong ada transaksi atau item pekerjaan gak?` *(dulu kena `kosong(?:kan\|in)?` yang opsional imbuhan)*

---

## 4. Cara Menjalankan Tes & Reproduksi

```bash
cd /Users/user/Documents/GitHub/monefyi   # atau direktori worktree branch aktif
node scripts/sync-agent-shared.mjs
node scripts/sync-readiness.mjs --check

# Env wajib saat menjalankan Vitest pada worktree bersih tanpa .env.local (src/lib/supabase.ts memanggil assertSupabaseConfig() saat import):
cd apps/web
VITE_SUPABASE_URL=https://test.supabase.co VITE_SUPABASE_ANON_KEY=test-anon-key \
  npx vitest run \
    src/lib/faseBScenarioSuite.test.ts \
    src/components/admin/AdminAgentAiPanel.test.ts \
    src/lib/answer/answerEngine.test.ts \
    src/lib/answer/answerSmoke.test.ts \
    src/lib/realization/realizationEngine.test.ts \
    src/lib/chat/__tests__/gelombang123Regressions.test.ts

npx tsc --noEmit
```

- **Uji UI Lokal Preview terhadap Supabase Nyata (`zzwqfmdyncxbolestkqp`):** source `.env.local` pada `apps/web`, jalankan `npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort`, lalu arahkan Playwright ke `http://127.0.0.1:4173/login?next=%2Fapp%2Fchat`.
- **Akun Uji & Orakel:** lihat `docs/agent/uji/audit-chat/orakel.json` (`UJI-Beta`: `0b2c7bdb-799b-4169-9287-1e954a8ef470`; `UJI-Alpha`: `290dae2e-ec79-419c-beff-443bb09a298b`). Jangan sertakan email/sandi pribadi di repo.

---

## 5. Kendala Lingkungan yang Sudah Diketahui & Jalan Keluarnya

| Kendala Lingkungan | Penyebab Terbukti | Jalan Keluar |
|---|---|---|
| **Worktree git gagal import `supabase.ts` saat Vitest** | `.env.local` ter-gitignore sehingga `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` kosong | Ekspor variabel env dummy `VITE_SUPABASE_*` saat menjalankan Vitest unit |
| **Supabase Nano Postgres timeout (`canceling statement due to statement timeout` & HTTP `522`/`524`)** | Lonjakan 17 query paralel `loadBizFinanceData` (`repository.ts:154`) + klik `+ Baru` beruntun memicu FK `planner_agent_chat_messages_session_id_fkey` | Beri jeda >= `1.200 ms` antar prompt pada runner otomatis, pakai ulang sesi baca setiap 10 skenario, hindari 2+ browser paralel |
| **`UJI-Alpha` lolos gerbang Estimator Standard di UI live (`G4-101..110`)** | Baris `planner_organizations` untuk `UJI-Alpha` (`290dae2e-...`) di DB saat ini berstatus `plan_type = 'pro'` (`2026-12-14 13:21Z`) | Set manual ke `estimator_standard` pada DB bila menguji gerbang paket di UI |
| **Login Playwright `/login` terhalang Onboarding Tour modal** | Modal `[data-testid="onboarding-tour-modal"]` menimpa navbar/QuickBar di `/app` | Gunakan `/login?next=%2Fapp%2Fchat` dan tutup modal via `[aria-label="Tutup panduan"]` sebelum klik QuickBar |
| **Route `/app/backup` tidak ditemukan (`G4-313, 319`)** | Mesin Waktu adalah overlay `TimeMachineReadOnlyView` (`Layout.tsx:860`), bukan URL `/app/backup` | Uji melalui tombol/store `useTimeMachineStore` |
| **Lingkungan macOS host** | `python3` gagal (`dyld CoreFoundation`) | Gunakan `node` untuk skrip bantu; jalankan maksimal `1` instance Chromium Playwright per kali jalan |
| **DNS Apex `froyek.com`** | Sebelumnya sempat memiliki A record ganda (`203.175.8.30` Apache 404); kini sudah bersih ke `64.29.17.1` (Vercel) | Selalu verifikasi `dig +short froyek.com A` sebelum run produksi |
