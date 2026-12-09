# J0 — Audit Skema & Penyebab Bingung Pencatatan Realisasi

**Tanggal:** 2026-12-09 · **Branch:** `feat/fase-j-catat-realisasi`  
**Sumber Kebenaran DB:** `zzwqfmdyncxbolestkqp` (`information_schema.columns` & `information_schema.triggers`)

---

## 1. Skema Tabel Nyata

### A. Proyek & RAP (`planner_projects`, `planner_rap_items`, `planner_work_items`)
- **`planner_projects`**: `id (uuid)`, `org_id (uuid)`, `name (text)`, `status (text)`, `finance_status (text)`, `total_budget (numeric)`, `total_spent (numeric)`, `total_received (numeric)`, `deleted_at (timestamptz)`, dll.
- **`planner_rap_items`**: `id (uuid)`, `project_id (uuid)`, `type (text: material|labor|equipment|overhead|other)`, `name (text)`, `description (text)`, `unit (text)`, `quantity (numeric)`, `unit_price (numeric)`, `supplier (text)`, `notes (text)`, `is_critical (boolean)`, `sort_order (integer)`, `updated_by (uuid)`, `member_id (uuid)`, `source_estimation_item_id (uuid)`.
  - **Penting:** Tidak ada kolom `is_checked` pada `planner_rap_items`. Status tercentang (`none | under | over | done`) dihitung deterministik oleh [`rapItemStatus()`](../../apps/web/src/lib/rapRealizationStats.ts) dari agregasi `planner_cost_realizations` yang menaut `rap_item_id`.

### B. Realisasi Biaya Proyek & Bisnis (`planner_cost_realizations`, `planner_opex_realizations`, `planner_payroll_entries`)
- **`planner_cost_realizations`**: `id (uuid)`, `project_id (uuid)`, `rap_item_id (uuid nullable)`, `date (date)`, `description (text)`, `quantity (numeric)`, `unit_price (numeric)`, `total_amount (numeric)`, `payment_method (text)`, `receipt_url (text)`, `supplier (text)`, `status (text)`, `verified_by (uuid)`, `recorded_by (uuid)`, `journal_entry_id (uuid)`, `synced_at (timestamptz)`, `deleted_at (timestamptz)`, `party_id (uuid)`.
  - **Trigger aktif:** `planner_cost_realizations_touch_derived_{ins,upd,del}` (menghitung ulang `total_spent` proyek otomatis), `trg_a2_emit_cost_realization_event`, dan `trg_i5_audit_planner_cost_realizations`.
- **`planner_opex_categories`** (`id, org_id, name, is_active`) & **`planner_opex_realizations`** (`id, org_id, category_id, paid_date, amount, source_account_id, notes, attachment_url, created_by`).
- **`planner_payroll_entries`** (`id, org_id, user_id, period_month, days_present, base_amount, bonus_amount, deduction_amount, net_amount, status, notes, journal_entry_id, allocation_json`) — **data SDM sensitif**.

### C. Hutang, Pihak, & Undo (`planner_parties`, `planner_payables`, `planner_v_party_debt_detail`, `planner_reversible_actions`)
- **`planner_parties`**: `id, org_id, display_name, normalized_name, kind, created_at`.
- **`planner_payables`**: `id, org_id, creditor_type, creditor_name, creditor_project_id, party_id, category, amount, paid_amount, due_date, status, notes, created_at`.
- **`planner_v_party_debt_detail`**: `org_id, party_id, party_name, project_id, payable_rupiah, receivable_rupiah, ledger_allocation_rupiah, net_position_rupiah`.
- **`planner_reversible_actions`**: `id, org_id, actor_id, action_type, entity_type, entity_id, before_state, after_state, status, expires_at, undone_at, undone_by`.

---

## 2. Alat yang Sudah Ada di Registry & Jalur Aplikasi
- **Alat Agent Core (`agent-core/src/registry.ts`):** `find_project`, `find_party`, `find_wallet`, `get_party_debt`, `prepare_record_cost` + `commit_record_cost` (mewajibkan token + `idempotency_key`), `prepare_entry` + `commit_entry`.
- **Jalur Tulis UI (`apps/web/src/services/costService.ts` & `financeV2/payableService.ts`):**
  - `createCostRealization()` memanggil RPC `planner_create_cost_realization_atomic` (atau fallback atomik insert `planner_cost_realizations` + `postProjectExpenseJournal` + `logProjectAudit`), lalu membaca `recalculateProjectSpent()`.
  - `deleteCostRealization()` membalik jurnal lewat `reverseProjectJournal()` lalu soft-delete (`status = 'cancelled'`, `deleted_at = now`).
  - `createPayable()` mencatat hutang pihak pada `planner_payables` beserta jurnal hutang.

---

## 3. Penyebab Fitur Input Cepat & Parser Lama Bingung
Pemeriksaan terhadap [`costParser.ts`](../../apps/web/src/lib/costParser.ts), [`CommandModal.tsx`](../../apps/web/src/components/CommandModal.tsx), dan [`planner-parse-command`](../../my-supabase-project/supabase/functions/planner-parse-command/index.ts) menemukan **6 akar masalah**:
1. **`extractSupplier()` menganggap semua isi kurung `(...)` adalah nama supplier mentah:** `(Indra 100K)` atau `(Indra 100)` dianggap nama toko `"Indra 100K"`, gagal mengenali pihak hutang `Indra` dan angka ambigu `100K`/`100` yang bisa berarti upah harian, bukan transaksi baru.
2. **Hanya mendukung pembagian multi-proyek format `:` + `NK`:** `parseKSegments()` gagal pada pembagian berbasis hari seperti `"gaji Tyo 4.5 hari Verita, 1 hari kanopi aloevera"` dan `"tmbahan BBM Tyo 5 hari Verita 1 hari kanopi aloevera"`.
3. **Salah kategori pada `"Tambahan BBM ..."`:** Kata `"hari"` atau nama pekerja membuat aturan lama berisiko mengira catatan BBM sebagai upah, bukan `bbm`. Juga tidak ada normalisasi `tmbahan → tambahan` dan `kawan² → kawan2`.
4. **Tidak ada pencocokan ke `planner_rap_items` maupun deteksi duplikat:** Input cepat lama hanya melempar teks ke `planner-parse-command` tanpa membandingkan dengan item RAP proyek (tidak tahu cocok pas, beda nominal/selisih, atau tanpa RAP) dan tanpa mengecek realisasi ganda.
5. **Tidak pernah bertanya dengan tombol bila konteks kurang:** Saat proyek tidak disebut (seperti `"10.000 makanan kawan² di lokasi (Indra)"`), AI diam-diam menebak atau menaruh `undefined`.
6. **Terpisah dari Chat AI Fase G & belum ada input suara ID di `ChatComposer`:** `SpeechRecognition` hanya menempel di `CommandModal` lama, tidak menormalkan angka lisan Indonesia (`"seratus dua puluh ribu"`, `"satu koma lima juta"`), dan tidak lewat jalur pratinjau chat.

---

## 4. Keputusan Desain J0

1. **Pencocokan & Pemecahan Teks Deterministik Dulu (`konteks → opsi → pilihan → alasan`)**
   - *Konteks:* Kuota model `:free` dibatasi 20 req/menit & 1.000 req/hari; parsing teks bulk 29 baris tidak boleh dipecah menjadi puluhan panggilan LLM.
   - *Opsi:* (a) kirim seluruh bulk ke `planner-parse-command` / OpenRouter LLM, atau (b) bangun parser + kamus + matcher deterministik di `agent-core/src/realization/` dan hanya pakai LLM untuk kalimat tak terurai/penjelasan.
   - *Pilihan:* **(b) Engine deterministik di `agent-core/src/realization/` terhubung ke Fase H.**
   - *Alasan:* Hemat kuota (`0` LLM call untuk 29 baris fixture), angka pembagian proyek dihitung persis oleh kode (tanpa halusinasi model), bisa diaudit dan diuji unit 100%.

2. **Satu Model Pratinjau Bulk Editable & Batch Undo di Chat (`konteks → opsi → pilihan → alasan`)**
   - *Konteks:* Realisasi bisa berisi campuran baris siap catat, baris perlu klarifikasi (proyek kosong / kurung ambigu / duplikat), dan baris lintas proyek.
   - *Opsi:* (a) render 29 kartu terpisah di utas chat, atau (b) satu blok `pratinjau_realisasi` berisi tabel editable, tombol `Setujui semua yang siap` / `Tinjau yang perlu dicek` / `Batalkan`, + maksimal 3 tombol tanya konteks.
   - *Pilihan:* **(b) Satu blok pratinjau tabel editable + 1 grup Undo.**
   - *Alasan:* Ringkas di layar 380px & 1280px, pengguna tetap punya kendali penuh per baris, idempotensi terjaga di tingkat batch, dan satu klik Undo memulihkan seluruh kelompok.
