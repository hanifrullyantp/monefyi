# DECISIONS — Keputusan Arsitektur Keuangan Froyek

Catatan keputusan teknis dan akuntansi ringkas per fase.

---

## D-F0-01 — Jalur Tulis Tunggal `financeV2` dengan Transaksi Atomik
- **Tanggal:** 2026-11-24
- **Konteks:** Pemasukan (`createProjectIncome`) dan biaya (`createCostRealization`) sebelumnya menulis baris sumber terpisah dari jurnal dan menelan kegagalan dengan `console.error`.
- **Pilihan:** Membungkus penulisan baris sumber + posting jurnal ke RPC PostgreSQL atomik (`planner_create_project_income_atomic`, `planner_create_cost_realization_atomic`), dengan fallback kompensasi (rollback baris sumber jika posting jurnal gagal) dan larangan menelan error.
- **Alasan:** Menjamin 100% baris sumber memiliki jurnal yang sah sehingga kas buku = kas operasional.

## D-F0-02 — Dividen Proyek sebagai Distribusi Ekuitas, Bukan Biaya Proyek
- **Tanggal:** 2026-11-24
- **Konteks:** `projectDividendService` sebelumnya menyisipkan baris ke `planner_cost_realizations` berstatus `'dividend'` tanpa jurnal, berisiko terhitung ke `total_spent` dan tersedot ke `backfillProjectJournalsForOrg` sebagai `project_expense`.
- **Pilihan:** Dividen proyek langsung memposting jurnal ekuitas (`reference_type = 'dividend'`: `Dr Laba Ditahan, Cr Kas Proyek` dan `Dr Laba Ditahan, Cr Piutang` untuk offset piutang owner), tidak menyisipkan baris ke `planner_cost_realizations`, serta mengecualikan status `'dividend'` dan `'cancelled'` dari trigger `total_spent` dan backfill.
- **Alasan:** Memenuhi aturan bisnis bahwa dividen adalah distribusi ekuitas, bukan biaya proyek maupun beban usaha.

## D-F0-03 — Mencegah Penghitungan Ganda Laba pada Tutup Proyek vs Tutup Periode
- **Tanggal:** 2026-11-24
- **Konteks:** `closeProjectFinance` memindahkan laba proyek `Laba Periode -> Laba Ditahan` lewat `reference_type = 'project_close'`, namun `profitLossReport` membaca debit `project_close` sebagai `otherExpense`, lalu `closeFinancePeriod` memindahkan `netProfit` lagi ke `Laba Ditahan`.
- **Pilihan:**
  1. `profitLossReport` mengabaikan jurnal penutup ekuitas (`project_close`, `period_close`, `dividend`) sehingga laporan Laba/Rugi mencerminkan pendapatan dan beban aktual periode.
  2. `closeFinancePeriod` hanya memindahkan **sisa** `netProfit` periode yang belum ditutup oleh `project_close` di periode yang sama.
- **Alasan:** Total laba yang pindah ke `Laba Ditahan` selalu tepat `1 × netProfit`, dan saldo `Laba Periode` setelah tutup periode selalu konsisten menjadi `0`.

## D-F0-04 — Imutabilitas Jurnal & Soft-Delete Baris Sumber
- **Tanggal:** 2026-11-24
- **Konteks:** `updateCostRealization` tidak menyentuh jurnal, sedangkan `deleteCostRealization` dan `deleteProjectIncome` menghapus baris sumber secara fisik (`.delete()`).
- **Pilihan:** Edit biaya wajib memposting jurnal pembalik atas jurnal lama + jurnal baru atas nominal baru. Hapus biaya/pemasukan wajib memposting jurnal pembalik + melakukan soft-delete (`status = 'cancelled'`, `deleted_at`).
- **Alasan:** Menjaga jejak audit akuntansi yang utuh dan selaras dengan trigger imutabilitas jurnal di database.

## D-F0-05 — Migrasi SQL Lokal Saja (`BLOCKED remote`)
- **Tanggal:** 2026-11-24
- **Konteks:** Repositori terhubung ke instance Supabase remote produksi tanpa staging terpisah.
- **Pilihan:** Semua migrasi F0 ditulis sebagai file SQL lokal (`my-supabase-project/supabase/migrations/`), **tidak** di-push ke remote, dan dicatat `BLOCKED remote` di `OPEN-DECISIONS.md`. Kode TypeScript memiliki fallback yang kompatibel jika skema remote belum diperbarui.
- **Alasan:** Mematuhi aturan keras larangan push/deploy ke Supabase remote produksi.

---

## D-F1-01 — Nasib `finance_version` (`v1`/`v2`/`v3`) & Pensiun Penghitung V1
- **Tanggal:** 2026-11-24
- **Konteks:** Sebelumnya `financeV1` (`businessReportService.ts`) menghitung laporan langsung dari tabel operasional (`planner_project_incomes`, `planner_cost_realizations`, `planner_opex_realizations`) sementara `financeV2`/`v3` membaca/menulis buku besar.
- **Pilihan:** `financeV2` ditetapkan sebagai **satu-satunya jalur tulis dan penghitung** buku besar; `financeV1` dipensiunkan sebagai penghitung (`businessReportService.ts` membaca dari `financeV2` via `businessReportFromLedger`), sementara tata letak laporan V1 dipertahankan di F2. `v3` tetap menjadi alias tampilan UI sandbox dari `financeV2`.
- **Alasan:** Menjamin satu sumber kebenaran agar angka laporan pemilik usaha selalu sama persis dengan buku besar.

## D-F1-02 — Ambang Kapitalisasi Aset Tetap Default
- **Tanggal:** 2026-11-24
- **Konteks:** Pengeluaran non-proyek seperti `"beli keramik perbaikan workshop"` masuk Beban Operasional, sedangkan pembelian aset bernilai besar perlu dikapitalisasi sebagai Aset Tetap. Pemilik belum menetapkan angka ambang eksplisit di `OPEN-QUESTIONS.md`.
- **Pilihan:** Menetapkan default konservatif `ambang_kapitalisasi_rupiah = Rp 5.000.000` (dapat diubah pemilik). Di bawah ambang $\rightarrow$ Beban Operasional; di atas/sama dengan ambang untuk kata kunci peralatan/renovasi/aset $\rightarrow$ tanya balik pemilik (Aset Tetap vs Beban Operasional).
- **Alasan:** Tidak ada risiko kehilangan data, mudah diubah lewat konfigurasi organisasi.

## D-F2-01 — Cadangan Opex Default pada Mode Dividen Per Bisnis
- **Tanggal:** 2026-11-24
- **Konteks:** Dividen mode `per_bisnis` dibagikan dari `Laba Ditahan` dan dibatasi kas tersedia dikurangi cadangan opex bulanan agar biaya usaha periode berjalan tetap aman (`Q-03` di `OPEN-QUESTIONS.md`).
- **Pilihan:** Menetapkan default konservatif `opexReserveMultiplier = 1` ($1\times$ total plan opex bulanan), dapat disesuaikan pemilik bila menginginkan cadangan $2\times$ atau lebih.
- **Alasan:** Mencegah dividen menghabiskan kas operasional rutin sambil tetap menjaga ruang pembagian laba yang realistis.

---

## D-G0-01 — Taksonomi 4 Kategori Akun (`aktiva`, `pasiva`, `pendapatan`, `beban`) & Penggulungan Laba ke Neraca
- **Tanggal:** 2026-11-24
- **Konteks:** Pada migrasi F1 (`20261124120000_f1_coa_and_dimensions.sql`), akun `hpp_*`, `beban_opex`, dan `beban_penyusutan` sebelumnya dikategorikan sebagai `'aktiva'`, sedangkan `pendapatan_proyek` sebagai `'pasiva'`. Akibatnya, laporan Neraca (`balanceSheetReport.ts` dan `balanceSheetService.ts`) membocorkan akun beban ke daftar `aktiva` dan akun pendapatan ke daftar `pasiva`.
- **Pilihan:**
  1. Memperluas kategori akun (`AccountCategory` & `planner_finance_accounts_category_check`) menjadi 4 kategori akuntansi standar: `'aktiva'`, `'pasiva'`, `'pendapatan'`, dan `'beban'`.
  2. Memperbarui saldo normal di `planner_apply_line_balance()`, `balanceDelta()`, dan `balancesFromLines()`: `'aktiva'` & `'beban'` memakai `debit - credit`, sedangkan `'pasiva'` & `'pendapatan'` memakai `credit - debit`.
  3. Mengecualikan akun `'pendapatan'` dan `'beban'` dari daftar `aktiva[]` dan `pasiva[]` pada Neraca (`buildBalanceSheetFromBalances` & `getFinanceV2Snapshot`), lalu menggulung `computedCurrentProfit = SUM(pendapatan) - SUM(beban)` (digabung dengan akun `'laba'` legacy bila ada tanpa double-counting) ke sisi `pasiva[]` sebagai baris ekuitas `"Laba Periode Berjalan (Dari Buku Besar)"` bila nilainya $\neq 0$.
- **Alasan:** Memisahkan akun Laba/Rugi (nominal) dari akun Neraca (riil) sesuai standar akuntansi double-entry sambil menjamin persamaan `Total Aktiva === Total Pasiva` selalu seimbang pada buku besar.

## D-G0-02 — Pengakuan Pendapatan DP Berbasis Progres / Termin Terjadwal
- **Tanggal:** 2026-11-24
- **Konteks:** DP yang masuk dicatat sebagai kewajiban (`uang_muka_klien`), namun diperlukan mekanisme terjadwal dan idempoten untuk mengakui DP menjadi `pendapatan_proyek` seiring penyelesaian proyek tanpa pernah mengakui melebihi DP yang benar-benar diterima.
- **Pilihan:**
  1. Menambahkan konfigurasi per proyek `revenue_recognition_method` pada `planner_projects` dengan dua mode: `'termin'` (default konservatif) dan `'progress_pct'`.
  2. Menempatkan seluruh logika perhitungan deterministik di `packages/domain/src/revenueRecognition.ts` (`computeRecognizableRevenue`, `buildScheduledRecognitionPlan`) serta template `recognizeDownPaymentRevenue` (`Dr uang_muka_klien, Cr pendapatan_proyek`) di `packages/domain/src/journal.ts` (`dp_revenue_recognition`).
  3. Menyimpan jadwal dan keunikan bulanan per proyek pada `planner_revenue_recognition_schedules` (`UNIQUE(project_id, period_month)`) serta memposting jurnal lewat RPC idempoten `planner_recognize_project_dp_revenue` (`reference_type = 'revenue_recognition'`) tanpa melanggar imutabilitas jurnal.
- **Alasan:** Menjamin pengakuan pendapatan akrual sesuai kemajuan proyek, menjaga total pengakuan kumulatif tidak pernah melampaui kewajiban DP yang diterima, serta memastikan eksekusi jadwal bulanan aman dijalankan berulang kali (idempoten).

## D-G0-03 — Identitas Pihak via `party_id` & Pinjaman Antar Proyek via Jurnal Double-Entry 4-Baris
- **Tanggal:** 2026-11-24
- **Konteks:** Sebelumnya ledger pihak (`partyLedger.ts`) mengelompokkan hutang/piutang hanya memakai teks nama ternormalisasi sehingga dua pihak bernama mirip/beda kapitalisasi berisiko tercampur, dan pinjaman antar proyek dicatat di tabel transfer terpisah tanpa entri buku besar double-entry.
- **Pilihan:**
  1. Menjadikan `party_id` (UUID `planner_parties`) sebagai kunci identitas dan agregasi saldo hutang/piutang di `packages/domain/src/party.ts` (`resolvePartyId`, `aggregatePartyBalancesById`, `aggregatePartyBalancesFromJournalLines`), memperluas `planner_payables`, `planner_receivables`, `planner_project_incomes`, dan `planner_cost_realizations` dengan kolom `party_id`, serta menyertakan `partyId` pada baris jurnal di `payableService.ts` dan `receivableService.ts`.
  2. Mencatat dan menghitung pinjaman antar proyek langsung di buku besar melalui jurnal 4-baris seimbang (`interprojectLoanDisbursement` / `interprojectLoanRepayment` dengan `reference_type = 'interproject_loan' | 'interproject_loan_repayment'` dan RPC `planner_post_interproject_loan`), tanpa tabel pinjaman terpisah yang mem-bypass buku besar.
- **Alasan:** Menjamin identitas pihak deterministik bebas salah-gabung nama, serta memastikan setiap pinjaman antar proyek memiliki dampak Laba/Rugi = 0, dampak Kas konsolidasi = 0, dan saldo piutang/hutang tiap proyek terukur langsung dari buku besar.

---

## D-G4-01 — Modul Pajak Konfigurabel, Disclaimer Konsultan Pajak, & Guardrail Periode Terkunci
- **Tanggal:** 2026-11-24
- **Konteks:** Tarif PPh Final Jasa Konstruksi, PPh Badan, PPh Final UMKM, tarif PPN, serta tenggat setor/lapor dapat berubah mengikuti regulasi atau kualifikasi usaha, dan tidak boleh ditebak maupun di-hardcode di dalam fungsi perhitungan. Selain itu, pelaporan direksi dan penyusutan terjadwal lintas bulan wajib menghormati status periode terkunci (`lockedPeriodMonth` / `lockedPeriods`).
- **Pilihan:**
  1. Seluruh tarif dan tanggal setor/lapor wajib dibaca dari konfigurasi organisasi (`TaxProfileConfig` / tabel `planner_org_tax_configs`). Bila tarif atau konfigurasi wajib belum diisi, `calculateTaxDraftAndCalendar` wajib mengembalikan status & peringatan `config_required` tanpa menebak nilai bawaan.
  2. Setiap keluaran modul pajak wajib memuat label eksplisit `"Draf untuk ditinjau konsultan pajak — bukan nasihat hukum/pajak berlisensi"` (`TAX_DRAFT_DISCLAIMER`) serta memunculkan peringatan `"Wajib verifikasi tarif ke regulasi terkini"` bila `verifiedAt` kosong atau berusia `> 180` hari.
  3. Penjaga periode terkunci ditegakkan ganda: `buildBoardMonthlyReport` mengisolasi transaksi, anggaran, piutang, dan hutang agar periode setelah `lockedPeriodMonth` tidak memengaruhi laporan terkunci, sedangkan `buildScheduledDepreciationPlan` menolak `periodMonth` yang masuk `lockedPeriods` dengan `ok: false`, `reason: 'periode_terkunci'`, `entries: []`.
- **Alasan:** Mencegah kesalahan kepatuhan pajak akibat tarif usang/hardcode, menjaga batas tanggung jawab non-nasihat hukum/pajak berlisensi, dan menjaga integritas angka laporan/jurnal pada periode yang sudah ditutup.

## D-G5-01 — Ambang Promosi Otonomi L2 Berbasis Bukti Shadow Mode, Auto-Demote, & Pemisahan Wewenang (SoD)
- **Tanggal:** 2026-11-24
- **Konteks:** Agen AI keuangan tidak boleh melompat ke eksekusi semi-otonom (`L2`) tanpa bukti kesepakatan nyata di mode bayangan (`shadow mode`), dan aksi berisiko tinggi (dividen, tutup proyek/periode, write-off, pinjaman antar proyek, pembayaran keluar besar) berisiko merusak saldo/ekuitas bila dieksekusi tanpa persetujuan manusia.
- **Pilihan:**
  1. Menetapkan ambang konservatif promosi `L1 -> L2` per kombinasi `(intent, category, amountBand)` (`small <= 1jt`, `medium 1jt..10jt`, `large > 10jt`): **`minSamples = 30`**, **`minAccuracy = 0.98` (98%)**, dan **`maxCriticalErrors = 0`** (`0` salah nominal, salah pihak, duplikat, maupun salah arah).
  2. Melarang keras seluruh aksi berisiko tinggi (`dividen`, `tutup_proyek`, `tutup_periode`, `write_off`, `pinjaman_antar_proyek`, serta `pembayaran_keluar` pada pita `large` / di atas ambang) naik ke `L2` — wajib tetap memerlukan persetujuan manusia.
  3. Menegakkan **auto-demote `L2 -> L1` segera** apabila terjadi `>= 1` kesalahan kritis (`criticalErrorCount > 0`), akurasi kesepakatan turun di bawah `98%`, atau terjadi insiden salah posting (`proposeMispostingReversalAndPostmortem` memicu `autonomyDemotionTriggered: true` dan usulan jurnal pembalik seimbang append-only berstatus `awaiting_approval`).
  4. Menegakkan Segregation of Duties (`approvedBy <> createdBy`), kill switch organisasi, batas nominal harian agen, kuota token/biaya, idempotency key, dan pelarangan total sinyal debit/kredit atau perhitungan angka di memori koreksi (`recordUserCorrectionSignal`).
- **Alasan:** Menjamin otonomi hanya dibuka bertahap berbasis bukti empiris pada transaksi rutin bernilai aman, memutus eskalasi insiden secara instan lewat auto-demote dan kill switch, serta menjaga auditabilitas append-only tanpa pernah melanggar pagar akuntansi deterministik.

---

## D-G8-01 — Larangan Status Lunas Palsu, Wajib Konfirmasi Pembayaran Nyata & Jurnal Atomik pada Penggajian
- **Tanggal:** 2026-11-24
- **Konteks:** Sebelumnya `aiHrdPayrollService.ts` menghasilkan referensi palsu `MYR-PAY-...` tanpa memanggil gateway pembayaran, menandai status `'paid'` dan mencetak `"Status: *LUNAS & BERHASIL DITRANSFER ✅*"`, menebak tarif cadangan `Rp 150.000`, menyembunyikan kekurangan kasbon lewat `Math.max(0, ...)`, mengirim `payrollEntryId` non-UUID ke bridge jurnal, serta bersama `payrollService.ts` menelan kegagalan posting jurnal dengan `console.error`/`console.warn`.
- **Pilihan:**
  1. **Agen tidak pernah mengeksekusi transfer uang sendiri** dan **dilarang menandai `'paid'` / `'LUNAS'`** tanpa `PaymentConfirmation` nyata yang terverifikasi (`provider_webhook` dari `PayrollPaymentProvider` atau `manual_owner_confirmation` dengan SoD `confirmedBy !== preparedBy`). Tanpa konfirmasi nyata, status batch wajib `'awaiting_payment_confirmation'` dan slip WhatsApp wajib menulis `"Status: *MENUNGGU KONFIRMASI PEMBAYARAN*"`.
  2. **Tanpa tarif tebakan tersembunyi & tanpa penyembunyian kasbon:** tarif gaji kosong/`<= 0` ditandai `rateStatus: 'missing_rate'` (`requiresRateQuestion: true`, `grossSalary: 0`), parameter kerja/lembur dibaca dari `laborPolicy` yang dapat dikonfigurasi, dan kelebihan kasbon dicatat eksplisit pada `remainingKasbonBalance` serta `kasbonShortfall` (`appliedKasbonDeduction + remainingKasbonBalance === totalKasbon`).
  3. **Jurnal atomik & anti-swallow error:** `payrollEntryId` wajib berupa UUID valid dari `planner_payroll_entries.id`. Setiap kegagalan posting jurnal pada `aiHrdPayrollService.ts` dan `payrollService.ts` (`updatePayrollStatus`, `reviewBonRequest`) wajib melakukan kompensasi rollback status (atau menandai `[JOURNAL_POST_FAILED]` jika rollback gagal) dan melempar error eksplisit sehingga tidak pernah ada status `'paid'` tanpa jurnal di buku besar.
- **Alasan:** Menjaga integritas pembukuan kas/beban gaji, mencegah pekerja/pemilik menerima klaim lunas palsu atau slip dengan angka tebakan, dan memastikan buku besar selalu sinkron dengan status pembayaran payroll dan kasbon.

## D-G7-01 — Sistem Umpan Balik Terpadu, Anonimisasi PII Ketat, Opt-Out Telemetri Perilaku, & Larangan Modifikasi Otomatis
- **Tanggal:** 2026-11-24
- **Konteks:** Laporan bug pengguna, error runtime yang sebelumnya tersembunyi di `console.error`, friksi UI, koreksi diam-diam pengguna, kegagalan invarian akuntansi, dan kegagalan tool/jawaban agent tersebar lintas modul dan berisiko membocorkan data sensitif (email, HP, NIK, rekening bank, token/password) atau mendorong perubahan prompt/kode tanpa validasi.
- **Pilihan:**
  1. Menyatukan seluruh **8 kategori sinyal** (`user_bug_report`, `agent_rating`, `ui_confused`, `runtime_error`, `behavior_friction`, `silent_correction`, `data_invariant_failure`, `agent_unanswered_or_tool_fail`) lintas 5 modul (`keuangan`, `proyek`, `sdm`, `ui`, `agent`) ke satu domain deterministik `packages/domain/src/feedbackObservability.ts` dan tabel `planner_feedback_events`.
  2. Wajib menyapu & menyensor payload secara rekursif (`anonymizeFeedbackPayload`) sebelum item masuk ke antrean maupun kandidat evaluasi (`[REDACTED_EMAIL]`, `[REDACTED_PHONE]`, `[REDACTED_NIK]`, `[REDACTED_BANK_ACCOUNT]`, `[REDACTED_SECRET]`, `[REDACTED_PII]`) dan men-hash `reporterId`.
  3. Menggabungkan laporan serupa secara otomatis memakai `fingerprint` deterministik `(module + category + normalizedErrorOrScreenKey)` dan menaikkan `priorityScore = baseSeverityWeight + Math.min(50, reporterCount * 5)`.
  4. Menegakkan opt-out organisasi (`behaviorTelemetryOptOut: true` di `planner_org_telemetry_settings`) untuk menolak sinyal `behavior_friction` sambil tetap menerima laporan bug/error runtime.
  5. Mengunci batas otonomi perbaikan: `autoModifyCodeOrPromptAllowed: false` (sistem dilarang mengubah kode atau prompt sendiri; semua kasus agent gagal menghasilkan `EvalCaseCandidate` berstatus `'pending_human_review'`, dan `computeQualityDashboard` memicu rekomendasi penurunan `L2 -> L1` bila akurasi turun atau terjadi kesalahan kritis).
- **Alasan:** Menjamin siklus umpan balik produk & AI yang cepat, aman dari kebocoran PII/kredensial, menghormati privasi organisasi, serta menjaga setiap perubahan kode/prompt tetap tunduk pada tinjauan manusia dan eval gate.

## D-G9-01 — Guard Bukti Foto 100%, Redaksi Laporan Klien, & Draf PO Wajib Persetujuan Manusia pada Agen Project Manager
- **Tanggal:** 2026-11-24
- **Konteks:** Sebelumnya `WorkerDashboard.tsx` memungkinkan pekerja menekan tombol `"Selesai 100%"` atau menggeser slider ke `100%` langsung tanpa bukti foto maupun verifikasi mandor/PM, belum ada penyaringan data internal (tarif harian, biaya upah, EAC, kasbon, margin) untuk laporan klien, dan dibutuhkan penghubung deterministik antara jadwal Gantt PM, akrual upah HRD (G8), dan dampak keterlambatan termin ke proyeksi arus kas (G3).
- **Pilihan:**
  1. Menempatkan seluruh perhitungan deterministik PM di `packages/domain/src/projectManagerAgent.ts` (integer rupiah via `toRupiah` dan `provenance`) dengan `deriveDailyPlanFromSchedule` yang menghasilkan `DailyAssignmentPlan` selaras `DailyAssignmentSchedule` di `hrdPayroll.ts`.
  2. Menegakkan aturan keras penyelesaian `100%` melalui `evaluateProgressUpdateRequest` dan guard UI `validateWorkerProgressUpdate` (`apps/web/src/lib/workerProgressGuard.ts` yang dipakai langsung oleh `apps/web/src/pages/WorkerDashboard.tsx`): pekerja tanpa foto valid atau persetujuan SoD supervisor (`approvedBy !== actorId`) ditolak (`rejected_requires_proof`); pekerja dengan foto masuk ke antrean `pending_supervisor_verification` tanpa menandai `completed` 100%.
  3. Mengunci seluruh draf pembelian material akibat `stock_low` ke `status: 'pending_human_approval'` dan `autoOrderAllowed: false`.
  4. Menyaring total data internal (`laborCost`, `dailyRate`, `margin`, `eac`, `kasbon`) pada `buildDailyProjectReport` mode `'client'` (dan menolaknya bila `clientReportEnabled !== true`), serta mewajibkan bukti foto atau konfirmasi mandor/PM pada penutupan todo kendala (`closeTodoWithProof`).
- **Alasan:** Menutup celah klaim penyelesaian sepihak di lapangan, mencegah kebocoran informasi biaya/tarif internal ke klien, mencegah pemesanan material otonom tanpa persetujuan, dan menyatukan paritas angka antara jadwal PM, buku besar upah HRD, serta simulasi arus kas Advisor.

## D-G10-01 — Arsitektur Gateway Saluran Pluggable, Risiko Adaptor WhatsApp Non-Resmi, & Kemandirian Telegram/Web-PWA
- **Tanggal:** 2026-11-24
- **Konteks:** Operasional lapangan membutuhkan akses multi-saluran (`telegram`, `web_pwa`, `whatsapp`) tanpa menduplikasi logika agen/keuangan dan tanpa ketergantungan pada satu jalur pengiriman. Jalur WhatsApp Business API resmi membutuhkan proses verifikasi bisnis/Meta dan biaya percakapan, sementara uji coba awal (pilot) memerlukan opsi WhatsApp non-resmi di belakang kontrak yang sama tanpa mengunci arsitektur atau membahayakan nomor utama bisnis.
- **Pilihan:**
  1. Menempatkan seluruh logika saluran di belakang antarmuka pluggable `ChannelAdapter` (`packages/domain/src/channelGateway.ts`) dengan 4 tipe saluran (`'telegram' | 'web_pwa' | 'whatsapp_unofficial' | 'whatsapp_official'`), sehingga migrasi dari adaptor non-resmi ke API resmi cukup menukar instance adaptor pada registry tanpa menyentuh `routeSingleDoorInput`, `prepareUnifiedAction`, `commitUnifiedAction`, maupun mesin proaktif.
  2. Mengakui dan mendokumentasikan secara jujur risiko adaptor WhatsApp non-resmi (`createUnofficialWhatsAppAdapter`, `tosRiskDisclosure`): risiko pelanggaran Ketentuan Layanan (ToS) Meta/WhatsApp, pemblokiran nomor oleh Meta, sesi QR terputus, dan perubahan protokol mendadak.
  3. Menerapkan pagar keras pada adaptor WhatsApp non-resmi: melarang broadcast massal (`maxRecipientsPerSend === 1`, menolak `mass_broadcast_forbidden` bila penerima `> 1`), melarang penanaman kredensial/token sesi di kode, dan mewajibkan penggunaan **nomor pilot khusus** (bukan nomor utama bisnis/pribadi pemilik) hingga migrasi ke `whatsapp_official` disetujui pemilik (`Q-06`).
  4. Menjaga agar adaptor **Telegram (`createTelegramAdapter`)** dan **Web/PWA (`createWebPwaAdapter`)** 100% mandiri dan dapat berjalan penuh tanpa modul maupun konfigurasi WhatsApp.
- **Alasan:** Menjaga keterpisahan bersih antara transportasi saluran dan logika agen/akuntansi, meminimalkan risiko blokir nomor utama saat pilot, serta memastikan kelangsungan operasional 100% melalui Telegram dan Web/PWA bila jalur WhatsApp non-resmi dinonaktifkan atau sedang bermigrasi ke API resmi.

---

## D-K1-01 — Satu Sumber Kebenaran Laporan Berbasis Kategori, Kebijakan Q-05 `progress_pct` Ber-RAP, & Tampilan Ganda Proyek
- **Tanggal:** 2026-12-06
- **Konteks:** Pada audit K0 (`K0-diagnosis.md`), laporan L/R memakai heuristik `referenceType` & `'laba'` legacy (`profitLossReport.ts`), laporan proyek menghitung aliran `kas` DP sebagai omzet (`projectReport.ts`), query laporan terpotong pada 1.000 baris (`loadReportData.ts`), waktu UTC vs WIB meleset saat pergantian bulan, dan default `'termin'` membuat proyek berprogres terlihat minus tanpa perbandingan kas.
- **Pilihan:**
  1. Menetapkan `computeSingleSourceProfitLoss` & `computeSingleSourceProjectReports` (`packages/domain/src/ledgerReportEngine.ts`) sebagai satu-satunya mesin laporan berbasis kategori akuntansi standar dengan integer rupiah (`toRupiah`) dan helper tanggal WIB tunggal (`Asia/Jakarta`, `todayWib`, `monthRangeWib`, `prevDayWib`).
  2. Menghapus heuristik `'laba'` legacy dari jalur laporan (dipindah ke RPC reklasifikasi append-only satu kali `planner_finance_reclassify_legacy_laba`) dan menampilkan banner merah otomatis bila salah satu dari 6 invarian `evaluateReportInvariants` gagal.
  3. Untuk Q-05 (`revenueRecognition.ts` & migrasi K1): proyek dengan RAP atau progres `> 0` otomatis menggunakan `'progress_pct'` kecuali pemilik mengatur `'termin'` secara eksplisit (`resolveEffectiveRevenueRecognitionMethod`), dan UI menampilkan **Laba Akuntansi** berdampingan dengan **Posisi Kas Proyek (DP diterima − biaya terbayar)** serta penjelasan.
- **Alasan:** Menghilangkan penyebab laporan minus palsu/inkonsisten akibat perbedaan metode hitung dan memastikan laporan tetap jujur (rugi aktual tetap tampil minus dengan penyebab yang jelas).

## D-K2-01 — Tutup Bulan Atomik Satu Transaksi SQL, Wajib Bulan Sebelumnya Tertutup, & Snapshot As-Of
- **Tanggal:** 2026-12-06
- **Konteks:** `periodCloseService.ts` sebelumnya menulis snapshot, report run, dan jurnal penutup secara terpisah, membaca `totalKas` / `totalHutang` dari saldo live (sehingga transaksi bulan selanjutnya mengkontaminasi snapshot historis), serta tidak mengecek checklist `G2` maupun urutan tutup bulan.
- **Pilihan:**
  1. Memindahkan eksekusi tutup bulan ke RPC SQL atomik `planner_finance_close_period_atomic` (`20261206110000_k2_atomic_period_close.sql`, `BLOCKED remote`) dengan rollback kompensasi hanya bila RPC belum terpasang.
  2. Mewajibkan bulan `N-1` tertutup bila ada transaksi historis lebih awal, meloloskan `evaluateMonthCloseChecklist` & 6 invarian K1, serta menghitung seluruh saldo snapshot (`totalKas`, `totalPiutang`, `totalHutang`) secara **as-of `periodEnd`** langsung dari replay baris jurnal `<= periodEnd`.
  3. Menetapkan laporan bulanan satu halaman (`buildMonthlyFinanceReport`) dengan badge `'sementara'` vs `'final'`, `deterministicHash` SHA-256, & cron draf akhir bulan yang dilarang menutup periode tanpa persetujuan pemilik (`autoClosed: false`).
- **Alasan:** Menjamin pembukuan tutup bulan tidak pernah setengah jadi, angka bulan historis 100% imutabel, dan pemilik tetap memegang kendali persetujuan akhir.

## D-K3-01 — Orphan Detector Lintas 5 Tabel, Agent 08c Anti-Halusinasi, & Routing Intent via `get_finance_snapshot`
- **Tanggal:** 2026-12-06
- **Konteks:** Transaksi sumber yang kehilangan `journal_entry_id` menyebabkan selisih kas buku vs operasional, dan penambahan tool ke-9 di `registry.ts` atau intent ke-14 di `FINANCE_AGENT_INTENTS` akan melanggar batas kesempitan agent (`<= 8` tool/spesialis).
- **Pilihan:**
  1. Menambahkan `detectOrphanSourceTransactions` lintas 5 tabel (`planner_cost_realizations`, `planner_project_incomes`, `planner_payroll_entries`, `planner_payables`, `planner_receivables`) yang hanya mengusulkan jurnal perbaikan dengan `requiresOwnerApproval: true`.
  2. Memperluas enum `kind` pada `get_finance_snapshot` dengan `'kesehatan_bulanan'` dan merutekan perintah `"cek kesehatan bulan ini"` di `financeEntryEngine.ts` + `managerAgentService.ts` + `evaluateMonthlyFinanceHealthForAgent` yang menolak menyimpulkan (`refused_invariant_failed`) bila invarian K1 gagal dan memverifikasi narasi melalui `verifyNarrativeNumbersMatchSource`.
- **Alasan:** Memperluas kemampuan diagnosa Agent 08c tanpa memecah kontrak tool budget maupun menambah risiko mutasi otonom.



