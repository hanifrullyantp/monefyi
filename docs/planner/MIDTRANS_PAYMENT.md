# Midtrans Snap — Default Utama Pembayaran Seamless (+ Auto-Fallback Mayar → Lynk.id)

Mulai pembaruan ini, **Midtrans Snap** menjadi gateway pembayaran default pertama di seluruh ekosistem Froyek (`/checkout`, `/pilih`, dan upgrade di `/app`), dengan pengalaman popup in-app langsung (`snap.js`) tanpa redirect keluar halaman, serta rantai auto-fallback anti-gagal **Midtrans → Mayar → Lynk.id**.

## 1. Arsitektur & Rantai Auto-Fallback

| Urutan | Provider | Perilaku Checkout |
|---|---|---|
| **1 (Default Utama)** | `midtrans` | Membuat transaksi Snap (`POST /snap/v1/transactions`) lalu membuka modal `window.snap.pay` langsung di atas halaman checkout/aplikasi. |
| **2 (Auto-Fallback 1)** | `mayar` | Otomatis dipakai bila `MIDTRANS_SERVER_KEY` belum diisi atau API Midtrans mengalami gangguan/timeout. |
| **3 (Auto-Fallback 2)** | `lynk` | Otomatis dipakai bila Midtrans & Mayar sama-sama tidak tersedia, lengkap dengan tombol konfirmasi WhatsApp. |

Switch manual tetap tersedia kapan saja lewat:
- **Admin UI:** `/admin/pricing` (Gateway Pembayaran) atau switcher admin di halaman pricing.
- **Env Override:** `NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER`, `VITE_PLANNER_PAYMENT_PROVIDER`, dan `PLANNER_PAYMENT_PROVIDER` (`midtrans` | `mayar` | `lynk`).
- **DB Config:** `app_config.platform_settings.planner_payment_provider`.

## 2. Pemasangan Kredensial (Pilih Salah Satu atau Keduanya)

### Cara A — Langsung dari Admin Dashboard (Paling Cepat)
1. Buka **Midtrans Dashboard** (`dashboard.midtrans.com` atau `dashboard.sandbox.midtrans.com`) → **Settings → Access Keys**.
2. Salin **Client Key**, **Server Key**, dan **Merchant ID** (opsional).
3. Masuk ke **Admin Froyek → Page Setup (`/admin/settings?tab=payment`) → Midtrans Snap Payment Gateway**.
4. Pilih mode **Sandbox** (untuk uji coba) atau **Production Live**, tempel **Client Key** & **Server Key**, klik **Uji Server Key**, lalu klik **Simpan Kunci Midtrans**.
5. Kredensial tersimpan di Supabase Cloud (`winning_engine_config.batch_diagnostics_snapshot.midtrans_config`) dan otomatis dibaca oleh Next.js API (`/api/checkout/midtrans`, `/api/webhook/midtrans`) maupun Supabase Edge Functions (`planner-checkout`, `planner-midtrans-webhook`, `monefyi-public-config`).

### Cara B — Environment Variables / Secrets (Vercel & Supabase)
- **Vercel (`apps/landing`):**
  - `MIDTRANS_SERVER_KEY` (rahasia, server-only)
  - `MIDTRANS_CLIENT_KEY` atau `NEXT_PUBLIC_MIDTRANS_CLIENT_KEY`
  - `MIDTRANS_IS_PRODUCTION` (`false` untuk Sandbox, `true` untuk Production)
  - `NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER=midtrans`
- **Vercel (`apps/web`):**
  - `VITE_PLANNER_PAYMENT_PROVIDER=midtrans`
  - `VITE_MIDTRANS_CLIENT_KEY` (opsional, karena Edge Function `planner-checkout` juga mengembalikan `clientKey`)
- **Supabase Edge Functions Secrets:**
  - `MIDTRANS_SERVER_KEY`
  - `MIDTRANS_CLIENT_KEY`
  - `MIDTRANS_IS_PRODUCTION`
  - `PLANNER_PAYMENT_PROVIDER=midtrans`

## 3. Pengaturan Webhook di Midtrans Dashboard

Di Midtrans Dashboard → **Settings → Configuration → Payment Notification URL**, isi dengan endpoint aktif:
- **Checkout Landing & `/pilih` (`apps/landing`):**
  `https://froyek.com/api/webhook/midtrans`
- **Checkout dari dalam SPA `/app` (`planner-checkout` Edge Function):**
  `https://<PROJECT_REF>.supabase.co/functions/v1/planner-midtrans-webhook`

Verifikasi keamanan:
- Kedua endpoint webhook memvalidasi `SHA512(order_id + status_code + gross_amount + ServerKey)` secara *constant-time*.
- Status dianggap lunas hanya pada `settlement` atau `capture` dengan `fraud_status === "accept"`.

## 4. Langkah Deploy Supabase

```bash
cd my-supabase-project
supabase db push
supabase functions deploy planner-checkout planner-midtrans-webhook monefyi-public-config --no-verify-jwt
```

Migrasi yang ditambahkan: `my-supabase-project/supabase/migrations/20261202160000_planner_midtrans_default_payment.sql`.

## 5. Simulator & Uji Coba Sandbox

1. Set mode **Sandbox** dengan kunci `SB-Mid-client-...` & `SB-Mid-server-...`.
2. Buka `/checkout?plan=standard` atau `/pilih`, isi nama/email/WA, pilih metode pembayaran (QRIS / BCA VA / Mandiri / BRI / BNI / GoPay / Kartu).
3. Popup Snap terbuka langsung di halaman yang sama.
4. Gunakan **Midtrans Payment Simulator** (`simulator.sandbox.midtrans.com`) untuk menyimulasikan pembayaran QRIS / Virtual Account VA / GoPay.
5. Verifikasi di **Admin CRM** bahwa status order berubah menjadi `Deal / Paid` (`paymentProvider: midtrans`, `verifiedViaMidtrans: true`), email aktivasi terkirim via Resend, dan `planner_org_subscriptions` terisi `payment_provider = 'midtrans'`.

