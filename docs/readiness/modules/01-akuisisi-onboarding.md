# 01 · Akuisisi Klien, CRM & Onboarding

- **Route / Permukaan:** `froyek.com` · `/login` · `/signup` · `/join` · `/onboarding`
- **Lokasi Kode:** `apps/landing/src/app/`, `apps/landing/src/app/api/crm/`, `apps/web/src/pages/auth/`, `apps/web/src/pages/onboarding/`, `apps/web/src/pages/join/`
- **Bobot Ekosistem:** `12%`
- **Skor Terkini:** **77 / 100** (`SIAP_TERBATAS`) · Target: `92 / 100`
- **Sumber Bukti:** `FIX_FINAL_REPORT.md` · `OPEN-DECISIONS.md` · `docs/migration/orch/FINAL.md`

## Rincian Rubrik
| Dimensi | Nilai |
|---|---:|
| Stabilitas | 80 |
| Akurasi Data | 78 |
| Kelengkapan Fitur | 72 |
| Keamanan & Deploy | 76 |
| Pengujian Otomatis | 78 |

## Sudah Selesai & Terbukti
- **`01-D1` Kunci endpoint CRM & hapus password default bawaan:** `/api/crm/customer` & `/api/crm/provision` wajib Bearer admin (`curl` produksi tanpa token mengembalikan `401`; `crmAuth.test.ts` 3/3 lulus).
- **`01-D2` Migrasi brand Froyek, rute `/reset-password`, & alur `/join-by-code`:** `PlannerLP2` (`apps/landing`) & `apps/web` bebas kebocoran label publik lama dan CTA undangan berfungsi.
- **`01-D3` Checkout Midtrans Snap / Mayar & deploy produksi 4 domain (`21196f0a`):** CI `planner-lp2-deploy` `#47003595520` (`froyek.com`), `estimator-lp-deploy` `#47004219108` (`estimator.froyek.com`), `planner-spa-deploy` `#47004584093` (`froyek.com/app`), & `supabase-planner-deploy` `#46983860735` (`planner-midtrans-webhook` v2, `planner-checkout` v22, `monefyi-public-config` v29 `ACTIVE`) seluruhnya sukses; `curl` live `HTTP 200`.

## Belum Selesai / Blocker Terbuka
- **`01-R1` [TINGGI] `OwnerWizard` langkah 2 & 3 masih placeholder:** Pemilik baru belum langsung membuat proyek & mengundang anggota pertama di wizard (`apps/web/src/pages/onboarding/OwnerWizard.tsx`).
- **`01-R2` [SEDANG] Verifikasi SPF/DKIM Resend `@froyek.com` & signature webhook LP2:** Email transaksional masih fallback `@support.monefyi.com`; route `/api/crm/lead` & webhook perlu rate-limit/HMAC lebih ketat.
- **`01-R3` [SEDANG] Keputusan kuota `Free Plan` (`F-04`):** Perlu keputusan apakah user gratis dibuka 1 proyek trial atau tetap diwajibkan Froyek Pro.
- **`01-R4` [SEDANG] Isi kredensial Midtrans & Payment Notification URL:** Kode Midtrans Snap seamless (`snap.js`, `/api/checkout/midtrans`, `/api/webhook/midtrans`, `MidtransSettingsCard`, & *auto-fallback* Midtrans → Mayar → Lynk.id) serta migrasi DB `20261202103915` sudah masuk `main`; tinggal mengisi `Client Key` & `Server Key` di `/admin/settings?tab=payment` serta menempelkan `https://froyek.com/api/webhook/midtrans` di Midtrans Dashboard (`docs/planner/MIDTRANS_PAYMENT.md`).

## Riwayat Update Agent
- **2026-12-01 — Audit Ekosistem Awal (`77/100`):** Rekonsiliasi `FIX_FINAL_REPORT.md` & `docs/migration/orch/FINAL.md`.
- **2026-12-03 — Midtrans Snap Default, Disk IO Cleanup & Rollout 4 Domain (`77/100`):** Mengintegrasikan 51 file bersih dari workspace lokal ke `main` (`21196f0a`), lulus `apps/web` (`9/9` + `vite build`) & `apps/landing` (`28/28` + `next build` 74 halaman), dan menuntaskan rollout produksi `froyek.com`, `estimator.froyek.com`, `froyek.com/app`, serta Edge Functions Midtrans (`HTTP 200`).
- **2026-12-16 — Landing `froyek.com` Ringan dari Awal sampai Akhir (3D + Seluruh Seksi) (`77/100` tetap):** Profil CPU di layar 390px menemukan beban saat scroll: pembuatan 10 gambar canvas sekaligus (738 ms), dokumen Before/After (576 ms), dan mockup Cara Kerja (175 ms) semuanya dijalankan di depan, serta seluruh bagian bawah dipasang dengan satu `innerHTML` raksasa. Perbaikan: gambar canvas dibuat *lazy* per gambar via `IntersectionObserver`; Before/After & Cara Kerja baru diinisialisasi saat mendekati layar; bagian bawah dipasang bertahap per seksi (jeda 16 ms); Three.js di-*tree-shake* ke satu bundel hero (`three.min.js` 654 KB dihapus; hero+3D kini 120 KB brotli, bagian bawah 55 KB brotli); redraw layar denah 3D per 1% (bukan 0,1%); di layar <860px WebGL tanpa anti-aliasing & bayangan, pixel ratio 1, dibatasi 30 fps. Terverifikasi uji fungsional Playwright 1280px & 390px (0 tumpang tindih Stage 05, 8 seksi, footer, 2/2 gambar lazy, 0 galat). **Batas bukti:** WebGL diuji dengan renderer perangkat lunak (SwiftShader), bukan GPU HP nyata; tugas init 3D pertama masih ~2,4 dtk di renderer itu. Perlu diukur di HP sungguhan.
- **2026-12-16 — Optimasi Performa Landing `froyek.com` Lighthouse 100/100/100/100 (Mobile & Desktop) & Perbaikan Anti-Tumpang-Tindih Hero Stage 05 (`77/100` tetap):** Memperbaiki tabrakan kartu pin 3D RAB (**Struktur 2 Lantai**, **Arsitektur & Finishing**, **MEP & Lanskap**) dengan teks kiri di Stage 05 menggunakan pembatas koordinat dinamis `minHudX = cachedCopyRight + 26` (`overlaps: []` di 1440/1280/1024/390px) + memudarkan penuh `heroEyebrowBar` di Stage 05; menghapus `cdn.tailwindcss.com` runtime (diganti CSS kritis statis ~4 KB gzip), self-host font `.woff2` (`/fonts/*` immutable) & `/vendor/three.min.js`, memisahkan bundle di bawah `920vh` (`/vendor/froyek-landing-app.js`) + `IntersectionObserver` pause WebGL saat keluar viewport, serta menyetel Edge cache `s-maxage=3600, stale-while-revalidate=86400`. Terverifikasi Lighthouse **Desktop 100/100/100/100** (`LCP 0.2 s`, `CLS 0`) & **Mobile 100/100/100/100** (`LCP 1.1 s`, `TBT 10 ms`, `CLS 0`).
- **2026-12-16 — Landing Page 3D Scrollytelling Hero + Agent AI & Perbaikan Favicon Froyek (`77/100` tetap):** Memasang gabungan `froyek_3d_scrollytelling_hero` (halaman awal `#hero`) dilanjutkan `froyek_agent_ai_untuk_manajemen_proyek` (`#manifesto`–`<footer>`) sebagai landing page utama `froyek.com` (`apps/landing/public/froyek-home.html` + `beforeFiles` rewrite di `next.config.ts` tanpa mengubah UI kecuali mengganti 3 placeholder logo dengan logo resmi Froyek), serta mengganti `src/app/icon.png` dan `src/app/apple-icon.png` yang masih berlogo 0-coret ke ikon resmi Froyek + menyetel `icons` eksplisit di `layout.tsx`. Terverifikasi `tsc --noEmit`, `34/34` unit test, `next build` (87/87 rute), dan Playwright desktop 1440px & mobile 390px (`0 pageErrors`, `0 consoleErrors`).

