# Ringkasan Akhir Orkestrasi — Froyek Mobile & Security Hardening

**Tanggal:** 2026-12-01  
**Repo:** `hanifrullyantp/monefyi`  
**PR Ter-merge:** `#17` (`chore/apk-hardening` → `main`), `#18` (`fix/deploy-vercel-paths` → `main`)

---

## Status Tiap Tahap

| Tahap | Deskripsi | Status | Catatan / Bukti Utama |
|---|---|---|---|
| **T0** | Baseline & branch `chore/apk-hardening` | **selesai** | SHA `main` (`63adca34`), `chore/apk-wrap` (`27f0b2e2`), `chore/repo-cleanup-H` (`e218454c`); `0` middleware di repo (`T0.md`). |
| **T1** | Kunci endpoint CRM & hapus password default | **selesai** | RLS `public.profiles` terverifikasi memblokir eskalasi `role`; `/api/crm/customer` & `/api/crm/provision` wajib Bearer token admin (`401`/`403`/`400`); provisioning dipindah ke server-side webhook Mayar dengan `generateLink`; `accountPassword` & `"Estimator2026!"` dihapus (`crmAuth.test.ts` `3/3` lulus; `T1.md`). |
| **T2** | APK config & workflow build | **selesai** | `apps/web/capacitor.config.ts` (`server.url = https://froyek.com/app`), hapus duplikasi root `android/` & `capacitor.config.json`, JDK 21, secret `GOOGLE_SERVICES_JSON_BASE64`, upload artifact, Release hanya via `workflow_dispatch` eksplisit, dan perbaikan YAML (`T2.md`). |
| **T3** | FCM klien & pengirim draft | **selesai** | `fcmNative.ts` hanya aktif saat `Capacitor.isNativePlatform()` (`android`); PWA web push (`pwa.ts`) utuh; draft SQL `froyek_fcm_tokens` & Edge Function `planner-push-notify` (FCM HTTP v1, `priority: high`, hapus token `UNREGISTERED`) tersimpan di `docs/migration/draft/` (`T3.md`). |
| **T4** | Verifikasi lokal & CI APK | **selesai** | `apps/landing` (`npm ci`, `typecheck`, `test:froyek` `10/10`, `crmAuth.test.ts` `3/3`, `test:all-engine`, `next build`) lulus; `apps/web` (`npm ci`, `typecheck`, `vite build`, `cap sync android`) lulus dan `vitest` `807/808` (`1` kegagalan bawaan `main` di `g10ChannelsAndProactiveSim.test.ts`); CI APK Run `46152666362` lulus (`T4.md`). |
| **T5** | PR & GATE-A (+ rotasi & sync CLI) | **selesai** | PR #17 dibuat; password DB & publishable/secret key Supabase baru dibuat dan disinkronkan ke GitHub Secrets & Vercel (`planner-lp2`, `estimator`, `monefyi-planner`) tanpa mencetak nilai rahasia (`T5.md`). |
| **T6** | Merge & Deploy | **selesai** | PR #17 & PR #18 di-merge ke `main`. `Deploy Planner LP2` (`46566800010`), `Deploy Estimator LP` (`46566800026`), dan `Deploy Planner SPA` (`46566799969`) semuanya **LULUS**. APK build pasca-PR #17 (`46205860427`) **LULUS** (`froyek-debug-apk`). |
| **T7** | Verifikasi Pasca-Deploy | **selesai (parsial manual)** | `curl` tanpa token ke `https://froyek.com/api/crm/customer` & `/api/crm/provision` mengembalikan **`401`**. `https://froyek.com/app` merespons **`HTTP 200`**. Uji login interaktif browser (Chrome remote debugging timeout) dan uji APK di HP fisik **belum diperiksa otomatis**. |

---

## Risiko yang Tersisa

1. **Legacy `anon` & `service_role` keys Supabase masih aktif:** Publishable/secret key baru (`froyek_pub_232710` / `froyek_sec_232710`) sudah disinkronkan ke GitHub & Vercel, tetapi legacy JWT keys sengaja belum dinonaktifkan agar layanan lain tidak putus mendadak. Nonaktifkan legacy keys (`PUT /v1/projects/{ref}/api-keys/legacy?enabled=false`) atau rotasi JWT secret di Dashboard Supabase setelah seluruh klien terverifikasi.
2. **Tabel `froyek_fcm_tokens` & Edge Function `planner-push-notify` masih berupa draft:** Sesuai Aturan Keras #1, keduanya belum dijalankan ke Supabase produksi dan membutuhkan `FIREBASE_SERVICE_ACCOUNT_JSON` serta `FROYEK_PUSH_SECRET`. Notifikasi push native APK baru aktif setelah deploy manual dilakukan.
3. **Kegagalan `Build Android APK` terbaru (`46566799989`) di `main`:** Terjadi error TypeScript `Parameter 'k' implicitly has an 'any' type` dari commit lain di `main` di luar PR #17/#18. APK yang terverifikasi lulus adalah artifact `froyek-debug-apk` dari Run `46205860427`.
4. **Uji login browser & perangkat fisik HP:** Perlu verifikasi manual oleh pemilik (`https://froyek.com/app` login dan install APK `froyek-debug-apk` di HP).
5. **Link Lynk di `.github/workflows/estimator-lp-deploy.yml`:** Tetap `http://lynk.id/...` karena verifikasi `https://lynk.id/...` mengembalikan `HTTP/2 403` (Cloudflare).

---

## Langkah Rollback

1. **Aplikasi Web & Workflow (`main`):**
   - Revert merge commit PR #18 / PR #17 (`git revert -m 1 <merge_sha>`) atau lakukan **Instant Rollback** pada dashboard Vercel untuk project `planner-lp2`, `estimator`, dan `monefyi-planner` ke deployment sebelum 2026-11-29.
2. **Kredensial Supabase / Vercel:**
   - Karena legacy `anon` & `service_role` keys masih aktif dan key baru telah disinkronkan ke Vercel, rollback deployment Vercel lama atau pemulihan env tetap kompatibel selama legacy keys belum dinonaktifkan.
3. **Database & Edge Function FCM:**
   - Belum ada perubahan skema produksi atau Edge Function yang dideploy, sehingga tidak diperlukan rollback database untuk komponen FCM.

