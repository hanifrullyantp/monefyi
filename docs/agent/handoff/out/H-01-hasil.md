RINGKASAN H-01 (≤10 baris)
1. Alurnya: FroyekChatWorkspace → runChatCommand (router regex di sisi klien, 9 cabang) → sendAgentChatMessage → edge planner-agent-run → planner-ai-proxy → OpenRouter. LLM hanya dipanggil SEKALI, dan hasil alat TIDAK pernah dikirim balik ke LLM (runSopLoop baru jalan setelah jawaban LLM jadi). Akibatnya jawaban hanya bersandar pada konteks ringkas 5 proyek + 3 piutang.
2. Kunci OpenRouter dicari per **user_id** (proxy:593-598), padahal pesannya menyebut "kunci pemilik". Manager/worker yang tidak menyimpan kunci sendiri selalu jatuh ke fallback "Kunci OpenRouter belum diatur".
3. 18 alat yang dirujuk SOP tidak ada di registry (yang terdaftar hanya 14). executeDbTool mengembalikan "success/prepared" palsu untuk alat yang tidak dikenal (agent-run:265-271).
4. Galat upstream 404/400 (model gratis hilang, json mode tidak didukung) tidak di-retry. Rantai fallback model langsung berhenti, dan UI menampilkan "Eksekusi fallback: …" dengan ok=true.
5. Router klien: regex bantuan (kenapa|kirim|export|di mana…) menyerobot pertanyaan data dan mengirimnya ke KB yang hanya berisi 21 entri. Hasilnya "Saya belum punya panduan spesifik…".
6. Tidak ada batas waktu total di edge: 5 model × 2 percobaan × 45 dtk (proxy:18), jauh di atas batas wall-clock edge.
7. Contoh few-shot memakai argumen `progress_pct` yang tidak terdaftar, dan kunci few-shot tidak cocok dengan sopId router. Ini memicu json_tidak_valid berulang.
8. Penegakan izin/sensitivitas panduan di server: TIDAK ADA. KB hanya di klien, tanpa field peran/sensitivitas. Izin ALAT ADA (toolsFor minRole, step.minRole, never-autonomous).
9. Pengguna dengan lebih dari 1 org selalu ditolak 409 (agent-run:347-353).

---
# H-01 — Hasil Audit Mesin AI & Penyebab Fallback

Root: `scratch/fase-h`. Semua path relatif terhadap root. Singkatan: `AR` = `my-supabase-project/supabase/functions/planner-agent-run/index.ts`, `PX` = `my-supabase-project/supabase/functions/planner-ai-proxy/index.ts`, `SA` = `my-supabase-project/supabase/functions/_shared/agent/`, `CE` = `apps/web/src/services/chatCommandEngine.ts`, `KS` = `apps/web/src/services/kantorAiService.ts`.

Catatan: `agent-core/src/{registry,llmEngine,appKnowledgeSearch}.ts` identik dengan salinan di `SA`. `loop.ts` dan `runtime.ts` hanya berbeda path import (diff baris 1–2). `csAgent`, `managerAgent`, dan `semanticSearch` tidak dipakai di jalur chat: `semanticSearch` tidak di-import di web/edge mana pun, sedangkan `csAgent`/`managerAgent` hanya di-import oleh 1–2 berkas di luar jalur ini.

## 1. Diagram alur (UI → service → edge → proxy → OpenRouter)

```
[UI] apps/web/src/components/chat/FroyekChatWorkspace.tsx:452  runChatCommand({...rollingSummary})
  └─ catch → "Maaf, permintaan belum berhasil diproses..." (:480-491)
[Router klien] CE:257 runChatCommand — urutan cabang:
  1. CE:284 isHelpOrHowToQuestion/isUnsupportedTopicRequest (regex CE:245-255)
       → cariPengetahuanAplikasi (SA/appKnowledgeSearch.ts:89; 21 entri KB, generated) → selesai di klien
  2. CE:348 rincian scan   3. CE:357 grafik kas   4. CE:400 piutang   5. CE:450 absensi/kasbon
  6. CE:495-499 anggaran proyek   7. CE:587 perintah ubah data (draf kartu)
  7b. CE:740 tryRunBizFinanceChatQuery (bizFinanceChatBridge.ts:64)
  8. CE:751 demoActive → jawaban snapshot generik
  9. CE:778 readOnlyAiMode + kata kerja tulis → blokir (CE:839)
  10. CE:793 sendAgentChatMessage(text + "[Konteks: …]", mode, scope, rollingSummary)
[Service] KS:659 → supabase.functions.invoke('planner-agent-run') KS:709
  ├─ error&&!data → extractInvokeErrorMessage (KS:111-134) → ok=false
  └─ ok = !p.code (KS:764); explanation = p.penjelasan | fix_hint (KS:756-761)
[Edge] AR:274 serve
  AR:292-326 auth → AR:329 rate limit → AR:339-356 keanggotaan (harus tepat 1 org) + role
  AR:358-366 org/settings/model_config → AR:380 routeTiered (SA/loop.ts:32 → SA/runtime.ts:134 regex)
  AR:384 specForSop → AR:398-440 autonomy/policy/never-autonomous → AR:442 admitRun (kuota)
  AR:461 agen dijeda (423) → AR:480 prasyarat profil SOP (422)
  AR:511 buildCompactOrgContext (AR:102-169: 5 proyek, 25 work item, 10 piutang)
  AR:519 toolsFor(agent, role) (SA/registry.ts:229)
  AR:604 executeWithFallbackAndRepair (SA/llmEngine.ts:339) → prompt SA/llmEngine.ts:108-138
     └─ llmCaller AR:534 → fetch PX (AR:545, tanpa AbortController) 1 pesan user, tanpa riwayat
  AR:633 planner_agent_consume_quota → AR:641-674 runSopLoop (SA/loop.ts:206) + executeDbTool (AR:171)
     (hasil loop hanya masuk tool_trace/evidence; TIDAK diumpankan kembali ke LLM)
  AR:724-732 explanation = answer|question|thought|explainAction | pesan fallback
  AR:735-799 insert runs/actions/inbox → AR:848 persist chat → AR:935 respons {penjelasan,…}
[Proxy] PX:559 action=chat → PX:571 normalizeMessages → PX:593-598 ambil ciphertext by user_id
  PX:610 decrypt → PX:621 validasi format → PX:628 timeout 45 dtk (PX:18)
  PX:643 callOpenAICompatible → https://openrouter.ai/api/v1/chat/completions (PX:24)
  galat: PX:1013-1029 (401/403 → 502 + upstream_status; AbortError → 504)
```

## 2. Tabel tool registry (SA/registry.ts:24-227)

Otonomi: alat `find_/get_` → risk read → `executed` (SA/runtime.ts:229-231). Alat prepare/commit → `draft` pada L0/L1. L2/L3 hanya bila `gatePassed` (AR:703 selalu `false`), jadi dalam praktik semua mutasi menjadi draft. Never-autonomous: `dividen` (enum `prepare_entry.intent` → `resolveToolRiskAndAmount` SA/runtime.ts:82 → critical) dan `transfer_kas` ke pihak baru (`is_new_party`, :86).

| Alat | B/T | Argumen (* wajib) | minRole | Otonomi | Spesialis |
|---|---|---|---|---|---|
| find_project (:26) | Baca | query* | worker | executed | manager, project, finance, purchasing, hr, cs |
| find_party (:34) | Baca | query* | worker | executed | manager, finance, purchasing |
| find_wallet (:42) | Baca | query*, project_id | worker | executed (tidak diimplementasi di executeDbTool → stub "success") | manager, finance |
| get_project_cash (:53) | Baca | project_id* | worker | executed | manager, project, finance, cs |
| get_party_debt (:61) | Baca | party_id*, project_id | worker | executed (implementasi mengabaikan party_id, AR:232-246) | manager, finance, purchasing |
| prepare_record_cost (:72) | Siapkan | project_id*, item*, total*, qty, unit, entry_date* | worker | draft | project, purchasing |
| commit_record_cost (:87) | Tulis | prepare_token*, idempotency_key* | worker | draft | project, purchasing |
| prepare_entry (:98) | Siapkan | intent* (13 enum), text*, project_id, party_id, wallet_id, entry_date | worker | draft; `dividen` → critical/never | manager, finance |
| commit_entry (:133) | Tulis | prepare_token*, idempotency_key*, owner_approved | worker | draft | manager, finance |
| get_finance_snapshot (:145) | Baca | kind (enum), project_id | manager | executed (implementasi hanya 10 proyek, AR:248-263) | manager, finance |
| propose_notification (:162) | Siapkan | project_id*, audience* (enum), message_id* | manager | draft | project, purchasing, hr |
| get_advisor_brief (:180) | Baca | focus (enum), project_id | manager | executed (= snapshot proyek, AR:248) | advisor |
| prepare_progress_update (:197) | Siapkan | project_id*, work_item_id*, stage* (enum), photo_path, note | worker | draft | project |
| commit_progress_update (:217) | Tulis | prepare_token*, idempotency_key* | worker | draft (amount 0, runtime.ts:95) | project |

Daftar never-autonomous ada di SA/runtime.ts:14-28, ditambah daftar terkunci :30-47. Spesialis `hr` hanya punya `find_project` dan `propose_notification`. Spesialis `cs` hanya punya `find_project` dan `get_project_cash`. `advisor` hanya punya `get_advisor_brief`, sehingga worker yang diarahkan ke advisor tidak mendapat alat apa pun.

**Alat yang dirujuk di `SA/sopData.ts` tetapi TIDAK ADA di registry (18):** commit_cash_reconcile, commit_client_receipt, commit_daily_log, commit_debt_payment, commit_internal_loan, commit_project_from_template, create_project_from_template, find_project_template, find_work_item, get_cash_position, get_evm, prepare_cash_reconcile, prepare_client_receipt, prepare_daily_log, prepare_debt_payment, prepare_internal_loan, prepare_project_from_template, send_progress_question, ditambah `record_cost`. Untuk alat-alat ini `runSopLoop` melewati validasi (SA/loop.ts:377-405), lalu `executeDbTool` mengembalikan outcome palsu (AR:265-271).

## 3. Tabel titik fallback

| # | path:baris | Pesan yang tampil | Pemicu | Kelas |
|---|---|---|---|---|
| F1 | SA/appKnowledgeSearch.ts:151-167 (via CE:289-297) | "Saya belum punya panduan spesifik untuk pertanyaan itu. Silakan pilih halaman terkait…" | Skor KB <4 (:145); KB hanya 21 entri | tidak_ada_panduan |
| F2 | CE:245-249 → F1 | (sama dengan F1) | Regex bantuan menangkap kata umum `kenapa`, `kirim`, `export`, `di mana`, `bisa apa` sebelum handler data (CE:284 jalan paling awal), mis. "kenapa kas minus?" | regex_tidak_cocok / router_salah_kelas |
| F3 | SA/appKnowledgeSearch.ts:96-113; CE:251-255 | "Saya belum punya panduan atau fitur untuk hal tersebut di Froyek…" | Pola tidak didukung (cctv, saham, auto transfer…) | tidak_ada_panduan (disengaja) |
| F4 | CE:751-775 | "Saya siap membantu memantau bisnis Anda. Skor kesehatan… Anda bisa meminta grafik kas…" | demoActive dan tidak ada regex yang cocok; LLM tidak pernah dipanggil | regex_tidak_cocok |
| F5 | CE:839-848 | "Mode \"AI hanya menjawab…\" sedang aktif…" | readOnlyAiMode + kata `buat/ubah/update…` (juga untuk pertanyaan seperti "kapan update terakhir?") | izin_menolak (regex longgar) |
| F6 | AR:728-729; SA/llmEngine.ts:424-437; PX:604-606 | "Kunci OpenRouter belum diatur di Pengaturan Kantor AI. Jalur deterministik DB berjalan…" | Ciphertext dicari dengan `.eq("user_id", user.id)` (PX:596), bukan per org. Anggota non-pemilik selalu kena | konteks_hilang (desain kunci per user) |
| F7 | AR:718-731 | "Kunci API OpenRouter ditolak (401)…" | upstream 401/403 (PX:1018-1022) atau regex /401/ di pesan | model_gagal_kuota / izin (kunci) |
| F8 | AR:732; SA/llmEngine.ts:439-456 | "Eksekusi fallback: 404: …" / "Eksekusi fallback: 400: …" | Status upstream di luar 402/408/429/5xx tidak di-retry (SA/llmEngine.ts:324-326), jadi rantai berhenti di model pertama. Model gratis yang hilang/tanpa endpoint atau `response_format` tak didukung | model_gagal_kuota (lainnya: rantai putus) |
| F9 | AR:732; SA/llmEngine.ts:397-398, 492-504 | "Eksekusi fallback: Semua model dalam rantai fallback gagal merespons." / "Eksekusi fallback: 429: …" | Semua model 429/402/5xx | model_gagal_kuota |
| F10 | AR:732; SA/llmEngine.ts:480-488 | "Eksekusi fallback: Tool \"X\" tidak diizinkan…" / "Argumen tool … (argumen_tidak_dikenal)" / "JSON tidak valid…" | Validator JSON/alat (:165-243) gagal setelah repair di semua model. Few-shot `minta_update_progres_lapangan` memakai `progress_pct` yang tidak terdaftar (:94 vs registry:202-214); kunci few-shot `catat_biaya_proyek`/`tanya_kas_proyek` (:89-92) tidak cocok dengan sopId router (`catat_biaya`, runtime.ts:147) | alat_tidak_ada / lainnya (prompt) |
| F11 | AR:593-600 → F8/F9 | "Eksekusi fallback: … abort/Gagal menghubungi planner-ai-proxy" | fetch ke proxy melempar galat (httpStatus 504 → retriable) | timeout_edge |
| F12 | Tanpa batas total: PX:18 (45 dtk/panggilan) × rantai 5 model × ≤2 percobaan (SA/llmEngine.ts:76-82, 386, 408) | Edge dibunuh runtime → KS:789-813 menampilkan `err.message` atau CE:813-820 "AI belum merespons…/AI belum tersambung…" | Model gratis lambat | timeout_edge |
| F13 | AR:727 + SA/runtime.ts:265-267 | "SOP X, langkah analisis. Tanpa kebijakan khusus." | LLM mengembalikan tool_name tanpa answer/question/thought (ini valid, :224) | lainnya (jawaban generik) |
| F14 | AR:641-674, 724-727 | Jawaban LLM ditulis tanpa melihat hasil alat ("akan saya cari dulu…") | Arsitektur 1 putaran: hasil runSopLoop tidak diumpankan ke LLM | konteks_hilang |
| F15 | AR:557-562; PX:571 | Jawaban tidak nyambung dengan percakapan sebelumnya | Hanya 1 pesan user yang dikirim; riwayat cuma `rolling_summary` ≤1500 karakter (AR:316), dipotong lagi menjadi konteks ≤3000 karakter (SA/llmEngine.ts:134) | konteks_hilang |
| F16 | AR:347-353 | "Ikatan organisasi di server belum ada." | Pengguna aktif di ≠1 org (multi-org selalu gagal) | konteks_hilang |
| F17 | AR:461-471 | "Agen … sedang dijeda oleh pemilik…" (423) | paused_agents | izin_menolak |
| F18 | AR:480-492 | fix_hint prasyarat profil (422); `next_question` diabaikan KS:121-126 | Profil perusahaan belum lengkap | konteks_hilang |
| F19 | AR:454-455, 634-636; SA/runtime.ts:188-206 | "Kuota run/token hari ini habis." / "Coba lagi besok atau minta pemilik menaikkan paket." | Plan free 10 run / 20 rb token (runtime.ts:114) | model_gagal_kuota |
| F20 | AR:330-336 | "Terlalu banyak permintaan. Coba lagi dalam N detik." | Rate limit di memori (AR:60) | lainnya |
| F21 | AR:966 | "Coba lagi." (agen_gagal 500) | Exception tak tertangkap | lainnya |
| F22 | KS:723-749, 789-814; CE:811-827 | Pesan galat mentah dari invoke / "AI belum merespons. Coba cek koneksi AI…" | Status non-2xx / jaringan | timeout_edge / lainnya |
| F23 | FroyekChatWorkspace.tsx:480-491 | "Maaf, permintaan belum berhasil diproses. Silakan coba lagi." | Exception di runChatCommand | lainnya |
| F24 | AR:265-271 | (Tidak ada pesan; trace "success/prepared" palsu) | Alat SOP tidak terimplementasi (§2) | alat_tidak_ada |
| F25 | SA/loop.ts:358-375 | run status `failed` (AR:744), tidak tampil ke pengguna | stepArgs hanya untuk alat pilihan LLM (AR:659); langkah berikut berargumen wajib gagal `argumen_wajib` | alat_tidak_ada / konteks_hilang |
| F26 | KS:764 + AR:935-959 | F6–F13 dikirim HTTP 200 tanpa `code` → ok=true, `degraded` tidak memicu banner galat (CE:830-836) | Kegagalan LLM tersamar sebagai jawaban normal | lainnya (observabilitas) |

## 4. Penegakan izin/sensitivitas panduan di server

- **Panduan/KB: TIDAK.**
  - Bukti: `AppKnowledgeEntry` tidak punya field peran/sensitivitas (agent-core/src/appKnowledgeBase.generated.ts:4-17).
  - `cariPengetahuanAplikasi` hanya dipanggil di klien (CE:285, customerSupportService.ts:62). Satu-satunya filter adalah flag klien `allowEstimatorInfo` (SA/appKnowledgeSearch.ts:132).
  - Edge `planner-agent-run` tidak meng-import appKnowledgeSearch (AR:1-27).
- **Alat/aksi: YA (sebagian).**
  - `toolsFor(spesialis, role)` dengan `minRole` (SA/registry.ts:229-232), dipakai di AR:519 dan validator SA/llmEngine.ts:197-203.
  - `step.minRole` di runSopLoop (SA/loop.ts:345-356).
  - Never-autonomous/critical dipaksa menjadi draft (SA/runtime.ts:225; AR:398-402, 686-705).
  - Kill switch dan kuota (AR:442-456). Larangan argumen org_id/user_id/role (SA/loop.ts:20, 74-80; flow.ts:37-48).
  - Isolasi data lewat RLS userClient dengan JWT pengguna (AR:320-322).
  - Celah: alat yang tidak ada di registry melewati validasi argumen (SA/loop.ts:377-405). `gatePassed` di-hardcode `false` (AR:703).

## 5. Prioritas perbaikan (berdasarkan dampak)

1. **Ubah kunci OpenRouter menjadi per-org** (atau fallback ke kunci pemilik org) di PX:593-598, 701-705. Ini menghapus F6 untuk semua anggota non-pemilik.
2. **Jadikan loop agen multi-putaran:** hasil `executeDbTool`/runSopLoop diumpankan kembali ke LLM untuk menyusun jawaban akhir (AR:604-674). Ini menghapus F14/F13 dan jawaban generik.
3. **Lanjutkan rantai fallback pada 400/404 (dan 401 model-spesifik)** di SA/llmEngine.ts:324-326, 439-456. Validasi daftar model gratis secara berkala (SA/llmEngine.ts:21-82). Ini menghapus F8.
4. **Pasang tenggat total dan per panggilan di edge:** AbortController di fetch AR:545, total ≤ ~60 dtk, maks N model. Turunkan PX:18 untuk jalur agen. Ini menghapus F11/F12.
5. **Perbaiki router klien:** sempitkan regex bantuan (CE:245-249), dahulukan handler data atau jalankan KB *dan* LLM, dan perluas KB (21 entri). Ini menghapus F1/F2/F4.
6. **Samakan registry dengan sopData:** daftarkan atau implementasikan 18 alat yang hilang, jadikan alat tak dikenal `not_found`/galat (bukan "success", AR:265-271), dan lengkapi `find_wallet`/`get_party_debt`/`get_finance_snapshot` sesuai kontrak. Ini menghapus F24/F25.
7. **Perbaiki prompt:** few-shot memakai argumen valid dan kunci sopId nyata (SA/llmEngine.ts:88-97). Ini mengurangi F10.
8. **Laporkan kegagalan LLM secara jujur:** respons edge menyertakan `code`/flag galat saat `!llmOutcome.ok` (AR:935-959, KS:764), sehingga UI menampilkan banner dan tombol coba ulang, bukan teks "Eksekusi fallback: …". Ini menangani F26.
9. **Kirim riwayat percakapan** (N pesan terakhir dari `planner_agent_chat_messages`) ke LLM (AR:557-562), dan dukung multi-org via org_id terpilih yang divalidasi keanggotaan (AR:347-353). Ini menghapus F15/F16.
10. **Tambahkan penegakan sensitivitas/peran panduan di server:** field `minRole/sensitivity` di KB dan pencarian KB di edge yang terikat role (§4). Teruskan `next_question` prasyarat profil ke UI (KS:121-126, F18).
