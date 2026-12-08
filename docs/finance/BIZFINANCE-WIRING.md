# Keuangan Bisnis (BizFinance ERP) — Analisa & Wiring ke Froyek

> Sumber: paket `bizfinance-erp-development-plan` (Downloads, React 19 · Vite · Tailwind v4 · AG Grid · Recharts · SheetJS).
> Dokumen asli paket: [`INTEGRATION.md`](bizfinance/INTEGRATION.md), [`API-CONTRACT.md`](bizfinance/API-CONTRACT.md), [`EVENTS.md`](bizfinance/EVENTS.md), [`AI-AGENT.md`](bizfinance/AI-AGENT.md).
> Tanggal: 2026-12-08 · Modul readiness: `06-keuangan-cfo`.

## 1. Ringkasan analisa paket

| Aspek | Temuan pada paket asli | Keputusan di Froyek |
|---|---|---|
| Stack | Identik dengan `apps/web` (React 19.2.6, Tailwind 4.1.17, AG Grid 35, Recharts 3, xlsx) | Port langsung sebagai **mode B (React module)** — tanpa iframe, tanpa dependency baru |
| Data | 100% mock (`data/mockData.ts`) di `AppContext` | Diganti adapter Supabase (`data/repository.ts` + `data/dbAdapter.ts`); mock hanya untuk tenant demo |
| Neraca | `labaPlug = totalAset − (modal + laba ditahan + kewajiban)` → **selalu seimbang secara paksa** | Dihapus di mode database. Total diambil dari saldo `planner_finance_accounts` (single-source K1); selisih nyata ditampilkan merah |
| Laba rugi | Omzet = jumlah nilai kontrak project; HPP = realisasi project | Diganti laba rugi **akrual per bulan** dari baris jurnal (kategori akun `pendapatan`/`beban`) |
| Transaksi grid | Edit sel bebas pada transaksi yang sudah tercatat | Baris terposting **read-only** (jurnal immutable). Baris baru/impor XLSX = *draft* → tombol **Posting Draft**. Koreksi via **jurnal pembalik** (hanya `manual`/`transfer`) |
| Double-entry | Disimulasikan di klien (`lib/balance-engine.ts`) | Semua posting lewat RPC `planner_post_journal` (validasi seimbang + kunci periode) |
| CSS global | `:root` font-size, `* { transition }`, override `main h1` | Dilingkup ke `.bizfin-root` (`bizfinance.css`) agar tidak mengubah shell Froyek |
| Navigasi | Sidebar + topbar + bottom-nav sendiri | Dirender di `<Layout>` Froyek; navigasi internal = tab (`PageTabs`) sinkron URL |

## 2. Rute

| URL | Isi |
|---|---|
| `/app/finance-v2` | **Keuangan Bisnis** — Dashboard (menggantikan overview lama) |
| `/app/finance-v2/bisnis/:page` | `analisa`, `transaksi`, `kas`, `aset`, `piutang-hutang`, `operasional`, `tax-center`, `investor`, `laporan`, `lanjutan`, `docs`, `pengaturan`, `notifikasi` |
| `/app/finance-v2/klasik` + `kasbank`, `laporan`, `labarugi`, `perencanaan`, `budget`, `stok`, … | Suite klasik K0–K3 (rekonsiliasi bank CSV, Laporan Bulanan 1 halaman, tutup bulan atomik, revenue recognition) — tetap aktif, ditautkan dari tab **Lanjutan** |

## 3. Peta data (baca)

| Halaman modul | Sumber database | Fungsi |
|---|---|---|
| Neraca (Dashboard) | `planner_finance_accounts.current_balance` | `computeLedgerTotals` |
| Kas & Akun | akun tipe `kas` (project_id → kas project) | `mapKasAccounts` |
| Mutasi / Transaksi | `planner_journal_entries` + `planner_journal_lines` (≤ 3.000 jurnal terbaru, paginasi `.range`) | `mapJournalsToCashFlows` |
| Tren 6 bulan, Laporan L/R & Arus Kas | baris jurnal per bulan (abaikan `period_close`) | `computeMonthlyTrend` |
| Piutang | `planner_receivables` (sisa = amount − paid) | `mapReceivables` |
| Hutang dagang/pajak/lain | `planner_payables.category` | `mapPayables` |
| Stok | `planner_inventory_items` | `mapInventory` |
| Properti | `planner_fixed_assets` | `mapFixedAssets` |
| Pra bayar | `planner_prepaid_items` | `mapPrepaid` |
| Investor & dividen | `planner_investors`, `planner_investor_transactions` (+ estimasi dividen = laba berjalan × % bagi hasil) | `mapInvestors`, `mapDividends` |
| Budgeting | `planner_opex_categories` + `planner_opex_budgets` + `planner_opex_realizations` (7 bulan) | `mapOpexToPosBiaya` |
| Project | store `projects` (`planner_projects`) + kas project | `mapProjects` |
| Notifikasi | turunan: neraca tak seimbang, piutang/hutang jatuh tempo, pajak belum setor, stok minimum, kas negatif, budget lewat | `buildNotifications` |
| Tax Center | estimasi PPh Final 0,5% × omzet akrual + hutang pajak nyata | `useTaxEstimates` |

## 4. Peta aksi (tulis) → layanan F1

| Aksi UI | Layanan | Jurnal |
|---|---|---|
| Tambah akun kas + saldo awal | `createKasAccount` + `createJournalEntry('opening')` | Kas (D) / Modal Disetor (K) |
| Catat masuk/keluar (non-project) | `createJournalEntry('manual')` | Kas ↔ akun lawan per kategori (`categories.ts`) |
| Pendapatan project | `createProjectIncome` (RPC atomik) | Kas Proyek (D) / Pendapatan Proyek (K) |
| Biaya material/tenaga/HPP project | `createCostRealization` (+ item RAP opsional) | HPP sesuai tipe RAP (D) / Kas Proyek (K) |
| Transfer antar kas | `transferKas` | Kas tujuan (D) / Kas asal (K) |
| Batalkan transaksi | `reverseProjectJournal` (idempoten) | Jurnal pembalik |
| Piutang baru / lunas | `createReceivable` / `recordReceivablePayment` | sesuai layanan F1 |
| Hutang baru / bayar (dagang, pajak, lain) | `createPayable` / `recordPayablePayment` | sesuai layanan F1 |
| Stok baru / pakai | `createInventoryItem` + `adjustStock(±)` | Stok ↔ Kas |
| Aset tetap | `createFixedAsset` (straight-line bila umur > 0) | sesuai layanan F1 |
| Pra bayar | `createPrepaidItem` | sesuai layanan F1 |
| Investor / dividen | `createInvestor` + `recordInvestorTransaction('invest'|'dividend')` | Modal / Laba ditahan |
| Pos budget / realisasi | `createOpexCategory` + `upsertOpexBudget` / `createOpexRealization` | Beban Opex (D) / Kas (K) |
| Project baru | `createProject` + `updateProject(contract_value)` + kas project | — |
| Selesaikan project | `closeProjectFinance` (menolak bila ada piutang/hutang/retensi terbuka) | Jurnal `project_close` |

Semua tulis menghormati **kunci periode** (`assertPeriodNotLocked`) — pesan `periode_terkunci` ditampilkan sebagai toast 🔒.

## 5. Kategori ↔ COA F1

`cat-1` Pendapatan Project → `pendapatan_proyek` (project → pemasukan proyek) · `cat-2` Pendapatan Lainnya → `pendapatan_proyek` (*needs_review*) · `cat-3` Material → `hpp_material` · `cat-4` Tenaga Kerja → `hpp_labor` · `cat-15` HPP lain → `hpp_other` · `cat-5..8` Gaji/Sewa/Operasional/Pajak → `beban_opex` · `cat-10` Modal → `modal_disetor` · `cat-11` Pinjaman → `hutang_lain` · `cat-14` Dividen/Prive → `dividen` · `cat-16` Lainnya → *needs_review*.

## 6. UI, Notifikasi & AI Utama Froyek (2026-12-09)

- **Tanpa sidebar kanan & duplikasi chrome:** `showRightPanel` nonaktif + `hideRightPanel: true` pada rute keuangan. Bell notifikasi & widget floating `FinanceAgent` bawaan paket dihapus dari `BizFinanceApp.tsx`.
- **Proporsi UI ringkas:** Header ganda dihapus (cukup bar utilitas ringkas + `PageTabs`), `BalanceSheetV2` & `NeracaScale` diringkas (`grid-cols-1 md:grid-cols-2`), AG Grid `Transaksi.tsx` memakai lebar kolom eksplisit tanpa `flex: 1` di `defaultColDef`, dan status kosong ditambahkan di `Aset.tsx` & `Investor.tsx`.
- **Notifikasi utama (`financeNotificationBridge.ts`):** Peringatan keuangan dikelompokkan per kategori dengan prefiks `bizfin:` (maks 7 butir, bukan 66 item mentah) dan disinkronkan ke `NotificationPanel.tsx` di topbar Froyek dengan persistensi baca di `localStorage` (`froyek-bizfin-read-notif`).
- **AI utama Froyek:** Tombol `Tanya Froyek AI` dan strip proaktif `Dashboard.tsx` memanggil `openChat()` dengan konteks halaman granular (`pageContextRegistry.ts`). Pengetahuan modul ditambahkan ke `scripts/sync-app-knowledge.mjs` (7 entri baru, 21 total) + `appKnowledgeSearch.ts`, dan query keuangan deterministik (neraca, kas, hutang, opex, stok/aset, estimasi PPh Final, laba rugi, analisa kesehatan) dilayani lewat `bizFinanceChatBridge.ts` di `chatCommandEngine.ts`.

## 7. Batasan jujur

- Mutasi & tren dibatasi 3.000 jurnal terbaru per org (cukup untuk 6 bulan pada volume pilot; laporan audit penuh tetap di Suite Klasik).
- Estimasi pajak hanya PPh Final 0,5%; PPh 21/23/4(2) baru tampil bila dicatat sebagai hutang pajak.
- Analisa Usaha (business plan, simulator) masih berbasis input pengguna (tidak disimpan ke DB).
- Uji tulis E2E di tenant pilot pasca-deploy ke `main` belum dijalankan.

## 8. Verifikasi

- `src/pages/keuangan-bisnis/data/__tests__/dbAdapter.test.ts` (16 tes) & `bizFinanceAiAndNotif.test.ts` (4 tes).
- `npm run typecheck:web`, `npm run test:web`, `npm run build:web` — lihat entri `BIZFIN-ERP-01` & `BIZFIN-ERP-02` di `docs/finance/CHANGELOG.md`.

