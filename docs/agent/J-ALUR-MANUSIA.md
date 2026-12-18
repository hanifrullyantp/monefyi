# J0 — Alur Manusia Mencatat Realisasi & Hutang di UI Froyek

Dokumen ini adalah acuan perilaku AI agar pencatatan dari Chat mengikuti alur resmi aplikasi, bukan menulis langsung melewati aturan RAP/jurnal.

## 1. Mencatat Realisasi yang Cocok Persis dengan Item RAP (Centang)
1. Pengguna membuka Proyek → tab **RAP & Realisasi** (`TabV2Rap.tsx`).
2. Pada mode daftar cek (`RapChecklistView.tsx`), pengguna mencentang item RAP (mis. `"Engsel 180°"`, rencana `2 psg × Rp 35.000 = Rp 70.000`).
3. Hook `useRapChecklistDraft.save()` memanggil `setRapItemRealization()` (`costService.ts`):
   - Memanggil `deleteCostsByRapItemId()` bila sebelumnya sudah ada realisasi untuk `rap_item_id` tsb.
   - Memanggil `createCostRealization({ project_id, rap_item_id, date, description: "Realisasi: ...", quantity, unit_price, total_amount, status: 'recorded' })`.
4. `createCostRealization()` mengeksekusi RPC atomik `planner_create_cost_realization_atomic` (atau fallback insert + `postProjectExpenseJournal()` + `logProjectAudit()`).
5. Trigger DB `planner_cost_realizations_touch_derived_*` menghitung ulang `planner_projects.total_spent`.
6. **Status tercentang:** UI menurunkannya lewat `rapItemStatus(rapItem, rapActuals[rapItem.id])` menjadi `'done'` / `'under'` / `'over'`. **AI tidak menulis kolom `is_checked` di `planner_rap_items`**.

## 2. Realisasi Cocok Item RAP Tetapi Nominal Berbeda (Selisih)
1. Di `RapRealizationDialog.tsx` atau edit nominal draft checklist, pengguna mengisi jumlah atau nominal aktual sesungguhnya (mis. RAP Rp 200.000, belanja Rp 215.000).
2. `createCostRealization()` menulis `total_amount = 215.000` dengan `rap_item_id` item tersebut.
3. **Nilai RAP (`planner_rap_items.quantity`, `unit_price`) TIDAK diubah.** Selisih (`realisasi - RAP = +Rp 15.000`) muncul sebagai status `'over'` / `'under'` dan ditampilkan jelas pada pratinjau AI.

## 3. Pengeluaran Tidak Ada di Item RAP (Realisasi Tanpa RAP)
1. Di `ProjectTransactionModals.tsx`, pengguna mencatat biaya tanpa memilih item RAP (`rap_item_id: null`).
2. Sistem tetap mencatat ke `planner_cost_realizations` dengan `rap_item_id = null` dan membuat jurnal biaya proyek.
3. Di pratinjau AI, baris ini ditandai **"Tanpa RAP · Perlu dicek"** dan menawarkan opsi menambah item RAP baru hanya jika pemilik memilihnya.

## 4. Sumber Dana Hutang Pihak (Contoh `(Indra)`)
1. Ketika belanja dibayari terlebih dulu oleh pihak (mis. `Indra`), di `ProjectPayablePanel.tsx` / `payableService.ts` pihak (`planner_parties`) dan hutangnya (`planner_payables`, `party_id`) ditautkan.
2. Realisasi proyek tetap tercatat sekali dengan `party_id` / `payment_method = 'hutang:<pihak>'` agar jurnal mengkredit akun hutang (bukan kas) sehingga **tidak terjadi pencatatan biaya dua kali**.
3. Bila pihak/hutang ke `Indra` belum ada pada organisasi, AI menawarkan tombol membuat pihak/hutang baru ke `Indra` dengan konfirmasi pemilik.

## 5. Pengeluaran Non-Proyek (SDM Gaji Umum & Operasional Bisnis)
1. Jika pengeluaran adalah gaji tetap karyawan lintas proyek/kantor (`planner_payroll_entries`) atau biaya operasional kantor bukan milik proyek (`planner_opex_realizations` dengan `planner_opex_categories`), pencatatan diarahkan ke Keuangan Bisnis / SDM sesuai izin peran (bukan dipaksakan ke `planner_cost_realizations` proyek).
2. Data gaji (`upah` / `gaji`) bersifat sensitif SDM: hanya tampil dan diproses bagi peran yang berhak (`owner`, `manager`/HR), dan disamarkan/ditolak untuk `worker`.

## 6. Pembatalan (Undo)
1. Manusia membatalkan realisasi melalui `deleteCostRealization(id, projectId)`:
   - Memanggil `reverseProjectJournal(journal_entry_id)` untuk membalik jurnal.
   - Melakukan soft-delete `planner_cost_realizations` (`status = 'cancelled'`, `deleted_at = now`) dan `recalculateProjectSpent()`.
   - Trigger DB menurunkan `total_spent` dan status item RAP di UI otomatis kembali seperti semula.
2. Dari Chat AI, seluruh kelompok catatan yang disetujui ditautkan lewat `undoGroupId` (`planner_reversible_actions`) sehingga satu klik **Batalkan semua (Undo)** memulihkan setiap realisasi, jurnal, hutang baru, dan status RAP ke kondisi awal.
