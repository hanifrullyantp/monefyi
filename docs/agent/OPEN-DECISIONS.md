# OPEN-DECISIONS — Item Operasional Terbuka (Fase E)

Dokumen ini mencatat item yang membutuhkan tindakan admin/pemilik di luar eksekusi agen lokal sesuai aturan `AGENTS.md`.

1. **[TINGGI — `08-R8`] Deploy Edge Function `planner-agent-plan` ke Supabase Produksi (`zzwqfmdyncxbolestkqp`):**
   - **Status saat ini:** Migrasi database [`20261208110000_e1_findings_sot_and_plan_choices.sql`](../../my-supabase-project/supabase/migrations/20261208110000_e1_findings_sot_and_plan_choices.sql) **sudah terpasang** di produksi. Kode Edge Function [`planner-agent-plan/index.ts`](../../my-supabase-project/supabase/functions/planner-agent-plan/index.ts) (paginasi penuh tanpa batas 250, validasi error write, watchdog `tertunda`, timeout LLM 15s) **sudah masuk `main`**, namun belum ter-publish ke Supabase Edge Runtime karena `npx supabase functions deploy` mengembalikan `403` dan bundle melebihi batas payload 1-turn MCP.
   - **Tindakan yang dibutuhkan:** Jalankan workflow GitHub Actions [`.github/workflows/supabase-planner-deploy.yml`](../../.github/workflows/supabase-planner-deploy.yml) (`workflow_dispatch` pada branch `main` untuk fungsi `planner-agent-plan`), lalu verifikasi pindai ulang rencana di `Intero`.

2. **[TINGGI — `08-R6`] Uji Live Sesi Pemilik Terautentikasi (`sk-...c401`) & Eksekusi Perbaikan:**
   - Agen tidak mem-bypass JWT pemilik dan tidak mengeksekusi perbaikan pada data bisnis `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`). Pemilik perlu login di `https://froyek.com/app?tab=home` untuk menguji tanya-jawab AI live (`?view=chat`) serta menjalankan/menyetujui langkah rencana (`?view=rencana`).

3. **[SEDANG — `08-R4`, `08-R5`, `08-R7`] Pilot 2–4 Minggu, Browser Live Sesi Pemilik & Penautan Telegram:**
   - Menunggu setelah uji sesi pemilik aktif (`08-R6`) dan penautan Telegram lewat `/app?tab=home&view=model` atau `tg-link`.
