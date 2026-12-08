# OPEN-DECISIONS — Item Operasional Terbuka (Fase E)

Dokumen ini mencatat item yang membutuhkan tindakan admin/pemilik di luar eksekusi agen lokal sesuai aturan `AGENTS.md`.

1. **[SELESAI — `08-R8`] Deploy Edge Function `planner-agent-plan` ke Supabase Produksi (`zzwqfmdyncxbolestkqp`):**
   - **Status saat ini:** **SUDAH TERPASANG (`ACTIVE`, `v3`, `verify_jwt: true`)** melalui GitHub Actions run `48181180692` (`.github/workflows/supabase-planner-deploy.yml` dengan `skip_db_push=true`, `only_function=planner-agent-plan`, commit `84c37743`). Migrasi SQL [`20261208110000_e1_findings_sot_and_plan_choices.sql`](../../my-supabase-project/supabase/migrations/20261208110000_e1_findings_sot_and_plan_choices.sql) juga sudah terpasang di produksi.

2. **[TINGGI — `08-R6`] Uji Live Sesi Pemilik Terautentikasi (`sk-...c401`) & Eksekusi Perbaikan:**
   - Agen tidak mem-bypass JWT pemilik dan tidak mengeksekusi perbaikan pada data bisnis `Intero` (`072144fe-05e4-45c4-9138-61a62cdb18f8`). Pemilik perlu login di `https://froyek.com/app?tab=home` untuk menguji tanya-jawab AI live (`?view=chat`) serta menjalankan/menyetujui langkah rencana (`?view=rencana`).

3. **[SEDANG — `08-R4`, `08-R5`, `08-R7`] Pilot 2–4 Minggu, Browser Live Sesi Pemilik & Penautan Telegram:**
   - Menunggu setelah uji sesi pemilik aktif (`08-R6`) dan penautan Telegram lewat `/app?tab=home&view=model` atau `tg-link`.
