# H-01 — Audit mesin AI & penyebab fallback (K1/K3, read-only)

**Tujuan:** Petakan jalur jawaban AI saat ini dari UI chat sampai model, dan klasifikasikan setiap titik yang menghasilkan fallback/"tidak tahu"/jawaban generik.

**Root repo:** `/Users/user/.gemini/antigravity/brain/cc2ac04b-2412-4f6c-b942-392d9142b5b0/scratch/fase-h`

**Input (baca per rentang, jangan dump berkas penuh):**
- `my-supabase-project/supabase/functions/planner-agent-run/index.ts`
- `my-supabase-project/supabase/functions/planner-ai-proxy/index.ts`
- `my-supabase-project/supabase/functions/_shared/agent/` (cari `routeTiered`, `runSopLoop`, `validateToolArgs`, `llmEngine`, `registry`)
- `agent-core/src/{registry,loop,runtime,llmEngine,appKnowledgeSearch,semanticSearch,csAgent,managerAgent,flow}.ts`
- `apps/web/src/services/{chatCommandEngine,kantorAiService,customerSupportService}.ts`
- `apps/web/src/components/chat/FroyekChatWorkspace.tsx`

**Batasan:** read-only; jangan cetak secret; jangan menebak — kutip `path:baris`.

**Definisi selesai (dapat dicek):** tulis `docs/agent/handoff/out/H-01-hasil.md` berisi:
1. Diagram alur (teks) UI → service → edge → proxy → OpenRouter, dengan path:baris.
2. Tabel tool registry: nama alat, baca/tulis, argumen ringkas, tingkat otonomi/never-autonomous, peran.
3. Tabel titik fallback: path:baris, string pesan yang tampil, pemicu, kelas penyebab (`tidak_ada_panduan` | `alat_tidak_ada` | `router_salah_kelas` | `izin_menolak` | `model_gagal_kuota` | `konteks_hilang` | `timeout_edge` | `regex_tidak_cocok` | lainnya).
4. Apakah ada penegakan izin/sensitivitas panduan di server (ya/tidak, bukti).
5. Daftar prioritas perbaikan (maks 10) berdasarkan dampak.

**Keluaran ke orchestrator:** ringkasan ≤10 baris. Batas: ±40 pemanggilan alat.
