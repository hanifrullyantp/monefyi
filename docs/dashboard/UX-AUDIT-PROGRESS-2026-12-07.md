# Progress Audit & Perbaikan UI/UX Dashboard "Froyek Command OS · Kantor AI"

**Tanggal:** 2026-12-07  
**Branch / Worktree:** `feat/dashboard-ux-audit` (dari `origin/main` @ `277ff943`)

---

## Ringkasan Tugas (Semua Selesai & Terverifikasi)

| # | Tugas | Status | File Utama | Ringkasan Hasil |
|---|---|---|---|---|
| 0 | Isolasi worktree & dokumen progres | Done | `docs/dashboard/UX-AUDIT-PROGRESS-2026-12-07.md` | Worktree bersih dibuat dari `origin/main`; skema Supabase `planner_opex_realizations`, `planner_rap_items`, `planner_daily_logs`, `planner_attendance_records` terverifikasi via MCP |
| 1 | Pindahkan 3D AtomOffice ke Hero kiri & safe area chat FAB | Done | `HeroSection.tsx`, `AtomOffice.tsx`, `CustomerSupportWidget.tsx`, `agentic-hq.css`, `Dashboard.tsx` | Panel `Sarang Komando 3D` dipindahkan ke dalam kartu Hero kiri di bawah 4 KPI horizontal dengan ikon + nama jabatan di bawah ikon, adaptif Light/Dark mode (`var(--color-panel)`), hover-pause animasi `.float-y`, dan safe-area chat FAB |
| 2 | Kartu Proyek kolom kanan (`Aktif` / `Tidak aktif` + `Akurasi data` + scroll) | Done | `ProjectPortfolioCard.tsx`, `HeroSection.tsx`, `Workspace.tsx`, `hqAgentOfficeService.ts`, `futuristicAdapter.ts` | Kolom kanan menggantikan 3D lama (`xl:absolute xl:inset-0`, tinggi identik 0px selisih vs Hero kiri), segmen `Aktif` & `Tidak aktif`, `Akurasi data` 4 komponen (`RAP terisi`, `Realisasi tercatat`, `Log harian`, `Absensi`) + tooltip kekurangan, maks 6 baris + scroll internal + CTA `"Lihat semua proyek"`, bagian `ProjectList` lama dihapus |
| 3 | Popover/bottom sheet interaktif pada semua kartu data | Done | `DataQuickPopover.tsx`, `Dashboard.tsx`, `HeroSection.tsx`, `AtomOffice.tsx`, `Workspace.tsx` | 4 kartu KPI, 6 node agent (+ tombol sekunder `"Detail Proses & Analisa"` ke Drawer), baris proyek, dan kartu Arus Kas membuka dialog desktop / bottom sheet mobile (<768px) berisi 3–5 baris ringkasan + CTA navigasi modul + dukungan keyboard (`Esc` tutup & kembalikan fokus) |
| 4 | Hapus kartu "Orkestrasi Skill AI" & dead code aman | Done | `Dashboard.tsx` | Kartu `"Orkestrasi Skill AI · Brief GM & Undo Reversible"` & import `Sparkles` yang tidak terpakai dihapus dari tab Ringkasan (`chat`, `monitor`, `audit`, `/app/uji-agen`, `/app/kantor-agen` tetap dipertahankan) |
| 5 | Perbaiki Kartu Arus Kas (root cause + uji perhitungan) | Done | `projectFinanceService.ts`, `hqAgentOfficeService.ts`, `futuristicAdapter.ts`, `Workspace.tsx`, `cashflowAggregation.test.ts`, `futuristicAdapter.test.ts` | Perbaikan 5 akar masalah: pembagian `/ 1_000_000` ganda & ambiguitas skala Rp vs jt di `normalizeCashflowPoints`, `.slice(5)` rusak pada tanggal lokal, pembulatan `Math.round` untuk transaksi < Rp 1 jt, query `planner_opex_realizations` & agregasi `transactions` demo, serta UI error+retry & empty state |
| 6 | Hapus tab "Planning" & "Realisasi" di popup agent | Done | `Overlays.tsx` | `DrawerTab` kini hanya `'proses' | 'analisa'` (`01 Proses & Jejak SOP`, `02 Analisa & Kendali`); `KANBAN_COLS` dan tautan mati dihapus; `Esc` menutup `AgentDrawer` |
| 7 | Perbaikan Rapi (angka tak turun baris, unify menunggu, menu Aksi, badge sync, legenda, kontras >= 4.5:1, min 11px) | Done | `agentic-hq.css`, `Layout.tsx`, `primitives.tsx`, `Dashboard.tsx`, `HeroSection.tsx`, `AtomOffice.tsx`, `Workspace.tsx`, `Overlays.tsx` | `formatCompactIdr` + `tabular-nums` + `whitespace-nowrap`; label KPI tidak terpotong di 1280px; sinkronisasi tunggal `{decisions.length} menunggu`; aksi sekunder digabung ke dropdown `"Aksi"` dengan penjelasan `"Status Agen"`; badge tunggal `Mode Demo · Simulasi` / `Supabase Live · Tersinkron`; legenda `%` & warna status di `AtomOffice`; kontras teks naik ke WCAG AA >= 4.5:1 & ukuran huruf minimum `11px` |

---

## Ringkasan Sebelum / Sesudah

| Aspek | Sebelum | Sesudah |
|---|---|---|
| Layout baris utama desktop | Hero di kiri, 3D di kanan; daftar proyek terpisah di bawah (`ProjectList`) membuat tinggi kanan ≠ kiri | Hero + 4 KPI + 3D `Sarang Komando` di kolom kiri; `Portofolio Proyek` (`Aktif`/`Tidak aktif`) di kolom kanan dengan tinggi **identik 0px selisih** (`876px` @1280, `879px` @1440, `855px` @1920) |
| Node 3D di mode terang | Latar node hardcoded gelap (`rgba(10,17,20,0.94)`) bertabrakan dengan teks `--color-bone` gelap di `.light` | Menggunakan `var(--color-panel)` / `var(--color-panel-2)` yang adaptif Light & Dark mode dengan kontras tinggi |
| Akses cepat data & mobile | Hanya node agent yang bisa diklik; mobile belum punya bottom sheet seragam | 4 KPI, 6 node agent, baris proyek, & kartu Arus Kas seluruhnya membuka `DataQuickPopover` (dialog di desktop, bottom sheet di `390px`) + CTA ke halaman terkait |
| Kartu Arus Kas | Menampilkan `0` / salah skala akibat `/ 1_000_000` ganda, `.slice(5)` tanggal lokal, `opex` terlewat, & `transactions` demo terlewat | Menampilkan total Masuk/Keluar/Bersih akurat dari `planner_project_incomes`, `planner_cost_realizations`, `planner_opex_realizations`, & `transactions` demo, plus error+retry & empty state |
| Popup Agent (`AgentDrawer`) | Memiliki 4 tab termasuk `Planning` & `Realisasi` | Hanya 2 tab bersih (`01 Proses & Jejak SOP` dan `02 Analisa & Kendali`) tanpa tautan mati |
| Header & Tipografi | 5 tombol sekunder berjajar, badge sync terpisah antara topbar & dashboard, angka `menunggu` berbeda sumber, serta banyak teks `7.5px–10px` | 1 menu dropdown `"Aksi"` berisi penjelasan status, 1 badge sync gabungan, 1 sumber angka `menunggu` (`visibleDecisions.length`), 0 class teks `< 11px` (`minFontSize: 11px` di Playwright) |

---

## Verifikasi Nyata yang Dijalankan

1. **TypeScript:** `npx tsc -p tsconfig.json --noEmit` -> **0 error** (exit 0).
2. **Unit Tests (Vitest):**
   - `src/lib/dashboard/__tests__/cashflowAggregation.test.ts` -> **9/9 passed** (`buildDailyCashflowSeries` UTC chronological, Rp -> jt tanpa pembulatan hilangkan sub-juta, opex, filter 7h/30h, input kosong).
   - `src/lib/dashboard/__tests__/futuristicAdapter.test.ts` -> **5/5 passed** (`computeProjectDataAccuracy`, `normalizeCashflowPoints`, `isActive` segmentation, `cashflowMeta`, `heroMetrics.inflowRp`, `planner_agent_inbox`/`tasks`/`messages`).
   - Total: **2 files passed, 14/14 tests passed**.
3. **Production Build:** `npm run build` (`vite build`) -> **3.701 modul ter-transform**, `dist/index.html` selesai tanpa error.
4. **Playwright E2E Audit (`verify-dashboard-ux.mjs` pada Chrome headless terhadap `vite preview`):**
   - **1280×800:** `leftHeight: 876`, `rightHeight: 876` (`heightDiff: 0`), `overflowX: false`, `atomInsideLeft: true`, `nodeOverlapPairs: []`, `fabOverlapsNode: false`, `anyKpiWrapped: false`, `kpiTruncatedText: []`, `minFontSize: 11`, `atomHasSamePendingCount: true` (`3 menunggu`), `hasOrkestrasi: false`, `cashHasNonZero: true`.
   - **1440×900:** `leftHeight: 879`, `rightHeight: 879` (`heightDiff: 0`), semua assertion hijau.
   - **1920×1080:** `leftHeight: 855`, `rightHeight: 855` (`heightDiff: 0`), semua assertion hijau.
   - **390×844 (Mobile):** `overflowX: false`, `nodeOverlapPairs: []`, `fabOverlapsNode: false`, `minFontSize: 11`, `mobileBottomSheet: { opened: true, anchoredBottom: true }`.
   - **Interaksi Klik:** 4 KPI popovers + `Esc` tutup, node 3D `Proyek` -> Popover -> `"Detail Proses & Analisa"` -> `AgentDrawer` (`hasPlanningTab: false`, `hasRealisasiTab: false`, `hasProsesTab: true`, `hasAnalisaTab: true`), kartu Proyek (`Aktif`/`Tidak aktif` tabs, klik baris -> popover + `"Lihat semua proyek"`), `CashFlow` popover (`Buka halaman Keuangan`), dropdown `"Aksi"`, `pageErrors: []`, `consoleErrors: []`.
5. **Readiness Check:** `node scripts/sync-readiness.mjs && node scripts/sync-readiness.mjs --check` -> **lulus** (exit 0).

---

## Sisa Temuan / Catatan

1. Perubahan berada pada worktree/branch terisolasi **`feat/dashboard-ux-audit`** (`/Users/user/.gemini/antigravity/brain/74e75d87-ea8e-4c3b-9ca5-6d3b24f7169d/scratch/dashboard-ux-audit`), belum di-merge ke `main` dan belum di-deploy ke `froyek.com`.
2. Verifikasi browser E2E dijalankan pada **Mode Demo**; jalur live query (`planner_project_incomes`, `planner_cost_realizations`, `planner_opex_realizations`, `planner_rap_items`, `planner_daily_logs`, `planner_attendance_records`) terverifikasi skema kolomnya via `supabase_mcp:execute_sql`, lolos typecheck & unit test logika agregasinya, dan siap diuji ulang pada sesi login tenant produksi setelah deploy.
3. Pada layar mobile `390×844` saat scroll `y = 0`, tombol FAB chat kanan bawah (`CustomerSupportWidget`) mengambang di pojok kanan viewport di atas tepi grid KPI (wajar untuk FAB fixed), sementara pada area `Sarang Komando 3D` tidak menimpa node agent mana pun (`fabOverlapsNode: false`).
