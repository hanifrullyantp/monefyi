# Remediasi artefak demo publik (terpisah dari rilis fitur)

Status: **diizinkan pemilik 31 Desember 2026** (commit, PR, merge setelah review dan CI lulus, purge URL terdampak bila perlu). Hasil dicatat di laporan dev-os.
Diperiksa: 31 Desember 2026.

## Sumber

`apps/web/public/app/finance-v2/bisnis/laporan/index.html` (±16,7 MB, ada di `origin/main`, commit asal `ce5df3df`).
Dibangun dengan `VITE_DEV_DEMO_AUTH:"true"`. Disajikan oleh proyek Vercel `monefyi-planner`;
`froyek.com` (proyek `planner-lp2`) dan `estimator.froyek.com` (proyek `estimator`) meneruskan `/app/*` ke sana.

Pemindaian pola (JWT, `sk-…`, `sb_secret_`, `AIza…`, private key) pada berkas: tidak ada temuan.
Ini bukan jaminan bahwa berkas bebas data sensitif.

## URL terdampak (HTTP 200, penanda demo ada)

Untuk `https://froyek.com`, `https://estimator.froyek.com`, dan `https://monefyi-planner.vercel.app`:

- `/app/finance-v2/bisnis/laporan`
- `/app/finance-v2/bisnis/laporan/index.html`

`www.froyek.com` hanya meneruskan (308) ke `froyek.com`. URL deployment unik `monefyi-planner-oop0fh6z9-…` menjawab 302.
`app.planner.monefyi.com` tidak dapat dihubungi dari mesin pemeriksa (belum diverifikasi).

## Perbaikan

Cabang lokal `hotfix/hapus-artefak-demo` dari `origin/main` (worktree di folder temp `opencode/hotfix-demo`):

1. Hapus berkas HTML statis di atas.
2. Tambah pagar build `apps/web/buildGuard.ts` dan pasang di `vite.config.ts`.
3. Naikkan cache service worker `froyek-web-v2` → `v3`. Service worker menyimpan respons navigasi
   sebagai `/index.html`, sehingga browser yang pernah membuka URL demo bisa menyimpan bundel demo sebagai shell luring.

Bukti lokal: `npm run build` exit 0, `dist/app` tidak ada, 0 berkas berpenanda demo, tes pagar 3/3.

## Menjalankan (setelah diizinkan)

1. Commit di cabang hotfix, buka PR ke `main`, merge. Perubahan `apps/web/**` memicu workflow `Deploy Planner SPA`.
   Jangan ikutkan perubahan fitur dari `feat/studio3d-wave1-guard`.
2. Jika URL di `froyek.com`/`estimator.froyek.com` masih memuat penanda setelah deploy, purge CDN cache
   proyek `planner-lp2` dan `estimator` (dashboard Vercel → Caches → Purge).
3. Jangan rollback/promote deployment `monefyi-planner` yang dibuat sebelum hotfix. Menghapus deployment lama
   bersifat permanen dan memerlukan izin terpisah.

## Verifikasi (tanpa mencoba login demo)

- Kedua URL terdampak pada ketiga host: tanpa `VITE_DEV_DEMO_AUTH:"true"`, ukuran ±3 KB (shell SPA).
- `/app/login` dan `/login` pada ketiga host: 200, shell SPA, aset JS termuat 200 tanpa penanda.
- `/sw.js` memuat `froyek-web-v3`.
- Pemilik mencoba login akun normal miliknya.

Catatan: browser yang menyimpan salinan lama baru bersih setelah membuka situs lagi dan service worker baru aktif.
