export type IntegrationFlow = 'A' | 'B' | 'C' | 'D' | 'E';
export type IntegrationStatus = 'SIAP' | 'SEBAGIAN' | 'BELUM_RUSAK' | 'BELUM_DICEK';
export type IntegrationPriority = 'P0' | 'P1' | 'P2' | 'P3';

export interface IntegrationArrow {
  id: string;
  alur: IntegrationFlow;
  dari: string;
  ke: string;
  status: IntegrationStatus;
  bukti: string;
  kekurangan: string;
  langkahPerbaikan: string;
  prioritas: IntegrationPriority;
  tanggalCek: string;
}

export interface FlowMeta {
  id: IntegrationFlow;
  title: string;
  subtitle: string;
}

export const INTEGRATION_FLOW_META: readonly FlowMeta[] = [
  {
    id: 'A',
    title: 'Alur A — RAB Rumah ke Proyek & Laporan Bisnis',
    subtitle: 'RAB Rumah → 3D Rumah → Jadikan Proyek → RAP → Realisasi → Analisa → Tutup Proyek → Keuangan Bisnis',
  },
  {
    id: 'B',
    title: 'Alur B — Studio 3D Rumah ke RAB & Proyek',
    subtitle: '3D Rumah → Auto RAB Live → Jadikan Proyek & Hilir Proyek',
  },
  {
    id: 'C',
    title: 'Alur C — Estimator ke 3D Kitchen Set & Proyek',
    subtitle: 'Estimator → 3D Kitchen Set → Jadikan Proyek & Hilir Proyek',
  },
  {
    id: 'D',
    title: 'Alur D — Keuangan Satu Sumber Kebenaran (Ledger)',
    subtitle: 'Biaya, Pemasukan, Opex, Transfer, Payroll, Bon, Hutang, Piutang, Stok/Aset, Immutability, & View Proyek',
  },
  {
    id: 'E',
    title: 'Alur E — Agen AI, SDM, Purchasing, Channel, PDF, Pembayaran & Akuisisi',
    subtitle: 'Agen AI, Absensi → Payroll, Purchasing → Stok/Hutang, Channel, PDF, Mayar, dan Form froyek.com',
  },
] as const;

export const INTEGRATION_ARROWS: readonly IntegrationArrow[] = [
  // ALUR A
  {
    id: 'A1',
    alur: 'A',
    dari: 'RAB Rumah',
    ke: 'Auto 3D Rumah',
    status: 'SEBAGIAN',
    bukti: 'modul-rab-arena/src/ui/screens/Project.tsx:109-154, apps/web/src/pages/rab/RabPage.tsx:108-228, apps/web/src/services/froyek3dBridge.ts:460-689. Uji: houseScene.test.ts (6/6), houseSceneContract.test.ts (2/2), froyek3dBridge.test.ts (7/7) lulus.',
    kekurangan: 'Terkunci hanya super admin (apps/web/src/lib/rab.ts:14-23); live patch dari 3D baru tersimpan saat klik Simpan (RabPage.tsx:162-227 belum oper onApplyProject).',
    langkahPerbaikan: 'Buka akses sesuai paket & teruskan handler onApplyProject di RabPage agar sinkronisasi live tersimpan otomatis.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'A2',
    alur: 'A',
    dari: 'RAB Rumah',
    ke: 'Jadikan Proyek',
    status: 'SEBAGIAN',
    bukti: 'modul-rab-arena/src/ui/screens/RabDetail.tsx:116-194, apps/web/src/services/rabService.ts:169-244. Uji: rabService.test.ts (7/7) lulus.',
    kekurangan: 'Belum ada jalur langsung (wajib lewat Estimator); semua item RAB di-hardcode jenis="bahan" & category=paket sehingga seluruhnya jatuh ke type="other" (hpp_other).',
    langkahPerbaikan: 'Tambahkan konversi langsung RAB -> Proyek dan petakan jenis bahan/upah/alat ke tipe RAP HPP yang akurat.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'A3',
    alur: 'A',
    dari: 'Estimator / Penawaran',
    ke: 'Proyek + Auto RAP',
    status: 'SEBAGIAN',
    bukti: 'apps/web/src/components/estimator/ConvertEstimationWizard.tsx:74-661, estimationConvertService.ts:10-97, RPC convert_estimation_to_project (20261107100000). Uji: estimatorProjectSync.test.ts (1/1) lulus; prod DB: 4 proyek hasil konversi.',
    kekurangan: 'Migrasi DP & planner_work_items berjalan di JS secara non-atomik; draft dari RAB hasilkan 0 work_items; proyek tidak menyimpan tautan model 3D; linkEstimationToExistingProject:266 menelan error insert RAP.',
    langkahPerbaikan: 'Satukan migrasi DP & work_items ke dalam RPC atomik dan simpan referensi model_3d_id pada planner_projects.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'A4',
    alur: 'A',
    dari: 'RAP Proyek',
    ke: 'Realisasi Biaya',
    status: 'SEBAGIAN',
    bukti: 'TabV2Rap.tsx, costService.ts:117-199, planner_create_cost_realization_atomic, fix lokal 20261209120000 & accountService.ts (commit 2b4fe16d). Uji: rpcDomainParity.test.ts (7/7), managerAccessAndTransfer.test.ts (7/7) lulus.',
    kekurangan: 'Fix lookup-first untuk role manager belum di-deploy ke server produksi; BizFinance repository.ts:256-268 mengabaikan akun Kas pilihan user; prod DB: 2 biaya (Rp 15 jt) tanpa jurnal.',
    langkahPerbaikan: 'Deploy migrasi 20261209120000 dan apps/web, perbaiki penerusan kasId di repository.ts, lalu minta persetujuan backfill data lama.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'A5',
    alur: 'A',
    dari: 'Realisasi Biaya',
    ke: 'Auto Analisa',
    status: 'SIAP',
    bukti: 'TabV2Analisa.tsx:20-241, analyzeService.ts:177-259, Edge planner-analyze v57 ACTIVE. Uji: analyzeService.test.ts (11/11) lulus.',
    kekurangan: 'Minor: rapLearningService.ts belum dipicu otomatis saat proyek berstatus completed.',
    langkahPerbaikan: 'Panggil trigger rapLearningService saat alur tutup proyek dijalankan.',
    prioritas: 'P3',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'A6',
    alur: 'A',
    dari: 'Proyek Selesai (completed)',
    ke: 'Laporan Keuangan Bisnis',
    status: 'BELUM_RUSAK',
    bukti: 'Projects.tsx:828-841, kasService.ts:65-198 (fix kolisi lokal 49bd37f4), dbAdapter.ts:559, Kas.tsx:377. Prod DB: 14/14 proyek completed punya closed_at=NULL & final_profit=NULL; rev_rec_schedules=0.',
    kekurangan: 'Ubah status completed tidak menutup keuangan & belum ada RPC tutup proyek; revenueRecognitionService 0 pemanggil UI (Rp 148 jt DP macet); Kas.tsx sembunyikan tombol tutup saat completed; kasus lintas-bulan Laba Ditahan belum ditangani di periode.',
    langkahPerbaikan: 'Buat RPC tutup proyek atomik, pasang UI pengakuan DP, tampilkan wizard tutup untuk proyek completed, dan selaraskan pengecekan project_close lintas bulan.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },

  // ALUR B
  {
    id: 'B1',
    alur: 'B',
    dari: 'Studio 3D Rumah',
    ke: 'Auto RAB Live',
    status: 'SEBAGIAN',
    bukti: 'apps/studio-3d/src/architecture/bridgeRuntime.ts:486-591, RabLiveHud.tsx:158-218, Intero3DLaunchModal.tsx:167-170. Uji: froyek3dBridge.test.ts (7/7), houseScene.test.ts (6/6) lulus.',
    kekurangan: 'Sinkronisasi 2-arah hanya aktif bila dibuka dari /app/rab; mode standalone 3d.froyek.com hanya unduh .froyek3d.json; dari Estimator Intero3DLaunchModal.tsx:513 memakai applyBack no-op & tanpa nonce.',
    langkahPerbaikan: 'Satukan satu skema FroyekBuildingModelV1 dan aktifkan import/export langsung antara 3D standalone, RAB, dan Estimator.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'B2',
    alur: 'B',
    dari: 'Auto RAB (dari 3D)',
    ke: 'Jadikan Proyek -> Selesai',
    status: 'SEBAGIAN',
    bukti: 'Mewarisi alur RabDetail.tsx -> Estimator -> ConvertEstimationWizard -> costService/kasService (A2–A6).',
    kekurangan: 'Mewarisi seluruh kekurangan A2–A6 (wajib lewat Estimator, kategori RAP collapse ke other, & alur tutup proyek terputus).',
    langkahPerbaikan: 'Selesaikan perbaikan A2, A3, dan A6 secara berurutan.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },

  // ALUR C
  {
    id: 'C1',
    alur: 'C',
    dari: 'Estimator',
    ke: 'Auto 3D Kitchen Set',
    status: 'SEBAGIAN',
    bukti: 'EstimatorForm.tsx:96,1357, intero3dService.ts:65-299, apps/studio-3d/src/lib/estimator-launch.ts:4-98. Uji: intero3dService.test.ts (7/7) lulus.',
    kekurangan: 'Terkunci hanya super admin; komunikasi 1-arah saja (belum ada sync balik ProjectData mm ke Estimator & desain tidak tersimpan di planner_estimations/projects).',
    langkahPerbaikan: 'Tambahkan bridge postMessage 2-arah untuk ProjectData (kabinet) serta simpan snapshot 3D di planner_estimations.',
    prioritas: 'P3',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'C2',
    alur: 'C',
    dari: 'Estimator Kitchen Set',
    ke: 'Jadikan Proyek + RAP',
    status: 'SEBAGIAN',
    bukti: 'estimationConvertService.ts & ConvertEstimationWizard.tsx (mewarisi A3–A6; kategori pricelist & work_items terjaga untuk item produk).',
    kekurangan: 'Gap non-atomik DP & work_items serta mewarisi gap hilir A4–A6.',
    langkahPerbaikan: 'Atomisasi konversi Estimator -> Proyek dan sambungkan ke alur tutup proyek.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },

  // ALUR D
  {
    id: 'D1',
    alur: 'D',
    dari: 'Biaya Proyek',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'costService.ts:117-199, planner_create_cost_realization_atomic, migrasi lokal 20261209120000. Uji: rpcDomainParity.test.ts (7/7), managerAccessAndTransfer.test.ts (7/7) lulus. Prod DB: 2 biaya (Rp 15 jt) tanpa jurnal.',
    kekurangan: 'Migrasi manager-safe COA belum di-deploy; repository.ts abaikan kasId; repairImportCosts (costService.ts:472,504) & projectJsonService.ts:427 bypass jurnal.',
    langkahPerbaikan: 'Deploy migrasi 20261209120000, tutup jalur bypass impor/restore tanpa jurnal, dan selesaikan daftar #4.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D2',
    alur: 'D',
    dari: 'Pemasukan Proyek',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'incomeService.ts:90-179, planner_create_project_income_atomic, migrasi lokal 20261209120000. Uji: rpcDomainParity.test.ts (7/7) lulus. Prod DB: 7 pemasukan received (Rp 198,2 jt) tanpa jurnal.',
    kekurangan: 'Migrasi manager-safe COA belum di-deploy; BizFinance repository.ts:243-255 memaksa category="termin" (DP jadi pendapatan langsung) & abaikan kasId; belum ada fitur edit pemasukan.',
    langkahPerbaikan: 'Deploy migrasi 20261209120000, perbaiki kategori DP di BizFinance, tambahkan edit dengan reversal+new, dan backfill #4.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D3',
    alur: 'D',
    dari: 'Opex / Biaya Kantor',
    ke: 'Jurnal Keuangan',
    status: 'BELUM_RUSAK',
    bukti: 'opexService.ts:127-177, packages/domain/src/ledgerReportEngine.ts:208-214. Prod DB: 3 dari 8 opex (Rp 1,014 jt) tanpa jurnal.',
    kekurangan: 'Non-atomik, belum punya kolom journal_entry_id, mendebit akun legacy "laba" (hilang dari L/R ledgerReportEngine), jalur V1 skip jurnal (withJournal:false), tanpa void/edit.',
    langkahPerbaikan: 'Ubah opexService agar mendebit beban_opex secara atomik via RPC, hapus jalur withJournal:false, dan backfill 3 opex lama.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D4',
    alur: 'D',
    dari: 'Transfer Kas & Antar Proyek',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'projectTransferService.ts, interprojectLoanService.ts, migrasi lokal 20261209120000 (commit 2b4fe16d). Uji: managerAccessAndTransfer.test.ts (7/7), partyAndInterprojectLoan.test.ts (9/9) lulus. Prod DB: 29/29 transfer (Rp 20,47 jt) belum berjurnal.',
    kekurangan: 'Kode & migrasi pengembalian interproject_loan + kompensasi projectTransferService sudah selesai di repo & lolos PG lokal, tetapi belum di-deploy ke server produksi; transferKas biasa belum mengisi project_id bila sumber/tujuan kas proyek.',
    langkahPerbaikan: 'Deploy migrasi 20261209120000 + apps/web, dan jalankan backfill 29 transfer lama setelah disetujui.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D5',
    alur: 'D',
    dari: 'Payroll',
    ke: 'Jurnal Keuangan',
    status: 'BELUM_RUSAK',
    bukti: 'payrollService.ts:254-343, payrollJournalBridge.ts:12-82, undoService.ts:190-199. Prod DB: 6/6 payroll tanpa journal_entry_id (0 paid, 1 approved, 5 draft).',
    kekurangan: 'Proses 3 langkah non-atomik, mendebit akun legacy "laba" tanpa project_id, gagal tautan tidak membalik jurnal, dan undoService revert status tanpa reversal.',
    langkahPerbaikan: 'Pindahkan bayar payroll ke 1 RPC atomik memakai akun beban/hutang_gaji + project_id serta hubungkan undoService ke reversal.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D6',
    alur: 'D',
    dari: 'Bon / Kasbon',
    ke: 'Jurnal Keuangan',
    status: 'BELUM_RUSAK',
    bukti: 'payrollService.ts:378-457, payrollJournalBridge.ts:87-133, aiHrdPayrollService.ts:787-798.',
    kekurangan: 'HrEmployees.tsx belum memiliki aksi pencairan paid; AI HRD mengubah bon ke paid tanpa jurnal; bridge mencatat kasbon ke beban "laba" (seharusnya piutang karyawan); undo tidak membalik jurnal.',
    langkahPerbaikan: 'Ganti akun piutang kasbon karyawan, wajibkan jurnal di jalur pencairan HRD & AI, dan tambahkan reversal pada undo.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D7',
    alur: 'D',
    dari: 'Hutang (AP) & Pelunasan',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'payableService.ts (fix referenceType="payable_payment" + SHA-256 UUID v5 + withInFlightIdempotency di commit 49bd37f4). Uji: journalIdempotency.test.ts (6/6) lulus.',
    kekurangan: 'Fix anti-kolisi & klik ganda sudah di-commit tetapi belum di-deploy; masih mendebit akun legacy "laba", belum menyimpan journal_entry_id, dan deletePayable masih hard-delete tanpa reversal.',
    langkahPerbaikan: 'Deploy apps/web commit #2, pindahkan akun dari "laba" ke beban/hpp sesuai sumber, dan ganti hard-delete dengan soft-delete + reversal.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D8',
    alur: 'D',
    dari: 'Piutang (AR) & Pelunasan',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'receivableService.ts (fix referenceType="receivable_receipt" + SHA-256 UUID v5 + withInFlightIdempotency di commit 49bd37f4). Uji: journalIdempotency.test.ts (6/6) lulus. Prod DB: 56 jurnal project_income merujuk receivable.id.',
    kekurangan: 'Fix anti-kolisi cicilan & klik ganda belum di-deploy; masih mengkredit akun legacy "laba" saat createReceivable; deleteReceivable masih hard-delete tanpa reversal.',
    langkahPerbaikan: 'Deploy apps/web commit #2, pindahkan akun dari "laba" ke pendapatan yang tepat, dan lindungi delete dengan reversal.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D9',
    alur: 'D',
    dari: 'Pembelian / Stok / Aset / Prabayar',
    ke: 'Jurnal Keuangan',
    status: 'SEBAGIAN',
    bukti: 'inventoryService.ts, fixedAssetService.ts, prepaidService.ts (fix reference_id unik per mutasi/bulan/hari di commit 49bd37f4). Uji: journalIdempotency.test.ts (6/6) lulus.',
    kekurangan: 'Fix anti-kolisi belum di-deploy; PO/GRN masih 0 jurnal (E3); ketiga layanan masih mendebit "laba" (seharusnya hpp/beban_penyusutan/beban_opex) dan hard-delete UI tidak membalik jurnal.',
    langkahPerbaikan: 'Deploy apps/web commit #2, ganti akun debit "laba" dengan akun beban sesuai COA F1, dan hubungkan delete ke jurnal pembalik.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D10',
    alur: 'D',
    dari: 'Edit, Hapus & Pembatalan',
    ke: 'Immutability + Reversal Jurnal',
    status: 'SEBAGIAN',
    bukti: 'Trigger planner_reject_journal_mutation (20261124142000:11-36), projectJournalBridge.ts:166-209, deleteProjectTransfer (2b4fe16d). Prod DB: 51 jurnal aktif kehilangan sumber.',
    kekurangan: 'Immutability DB aktif (UPDATE/DELETE jurnal ditolak), namun reverseProjectJournal membuang project_id & party_id + pakai tanggal UTC; edit biaya non-atomik; hard-delete subledger AP/AR/Stok/Aset/Prabayar & undo payroll/bon belum membalik jurnal.',
    langkahPerbaikan: 'Salin project_id & party_id di reverseProjectJournal memakai orgToday(), buat edit biaya/pemasukan atomik, dan wajibkan reversal di semua delete/undo.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'D11',
    alur: 'D',
    dari: 'Buku Besar (planner_journal_lines)',
    ke: 'Keuangan Proyek (VIEW project_id)',
    status: 'BELUM_RUSAK',
    bukti: 'TabV2Keuangan.tsx:66-265, ProjectDetailV2.tsx:184-195, apps/web/src/pages/keuangan-bisnis/data/repository.ts:66,137-181. Uji: m1M2MinusPalsu.test.ts (4/4), k2MonthlyReportAndClose.test.ts (13/13) lulus.',
    kekurangan: 'Keuangan di /app/projects melakukan 0 query ke planner_journal_* (membaca tabel operasional terpisah); terjadi divergensi 3 arah antara Proyek, BizFinance (current_balance + limit 3.000 baris), dan Laporan Klasik (buang "laba").',
    langkahPerbaikan: 'Buat SQL VIEW/RPC buku besar terfilter project_id sebagai satu sumber tampilan keuangan proyek serta satukan query BizFinance & Laporan.',
    prioritas: 'P1',
    tanggalCek: '2026-12-09',
  },

  // ALUR E
  {
    id: 'E1',
    alur: 'E',
    dari: 'Agen AI',
    ke: 'Proyek / Keuangan / SDM / Purchasing',
    status: 'SEBAGIAN',
    bukti: 'planner-agent-run/index.ts:102-272, planner-agent-execute-plan/index.ts:45-200, chatCommandEngine.ts:1159-1302, bizFinanceChatBridge.ts:22.',
    kekurangan: '5 agen spesialis baru terhubung di unit test; planner-agent-run hanya punya 4 read tool (write -> prepared_only); execute-plan hanya 3 write allowlist; action card chatCommandEngine hanya ubah state lokal.',
    langkahPerbaikan: 'Lengkapi tool executor tervalidasi di planner-agent-execute-plan melalui RPC atomik dengan persetujuan owner/manager.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E2',
    alur: 'E',
    dari: 'Absensi',
    ke: 'Payroll',
    status: 'SEBAGIAN',
    bukti: 'HrEmployees.tsx:1143, payrollService.ts:196-252, attendanceService.ts:479-515. Prod DB: 72 absensi, 6 payroll (1 approved, 5 draft, 0 paid).',
    kekurangan: 'generatePayrollForOrg belum auto-potong kasbon disetujui (deduction_amount:0), alokasi proyek bergantung planner_labor_slots manual, & belum tersambung ke jurnal pembayaran (D5).',
    langkahPerbaikan: 'Otomatiskan potongan kasbon disetujui pada generatePayrollForOrg dan sambungkan disbursement payroll ke jurnal (D5).',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E3',
    alur: 'E',
    dari: 'Purchasing (PO / GRN)',
    ke: 'Stok & Hutang (AP)',
    status: 'BELUM_RUSAK',
    bukti: '20261206203000_a7_purchasing_domain.sql:6-327. Prod DB: PO=0, GRN=0, inventory=0.',
    kekurangan: 'Baru tersedia skema tabel & view variansi RAP; belum ada UI, write service, trigger DB, maupun posting jurnal ke stok/hutang_dagang.',
    langkahPerbaikan: 'Bangun service & UI Purchasing sehingga GRN otomatis menambah stok / biaya RAP dan mencatat hutang_dagang.',
    prioritas: 'P2',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E4',
    alur: 'E',
    dari: 'WhatsApp / Telegram / FCM',
    ke: 'Notifikasi & Command Bot',
    status: 'BELUM_DICEK',
    bukti: 'Telegram: tg-webhook/tg-dispatch v17 ACTIVE (handleUpdate.ts:68). WA: apps/landing/src/app/api/webhook/whatsapp/route.ts (dinonaktifkan default + token guard di commit b1f29c76, live 401). FCM: fcmNative.ts:45-108.',
    kekurangan: 'Telegram live belum teruji E2E (0 akun tertaut di DB); webhook WA dimatikan sambil menunggu implementasi resmi Meta Signature + penyimpanan server; Edge Function planner-push-notify & tabel froyek_fcm_tokens belum dibuat.',
    langkahPerbaikan: 'Uji Telegram linking E2E di akun uji, putuskan arsitektur WhatsApp resmi, dan buat infrastruktur FCM push jika diperlukan.',
    prioritas: 'P3',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E5',
    alur: 'E',
    dari: 'Estimator / Keuangan / RAB',
    ke: 'PDF Generator',
    status: 'SEBAGIAN',
    bukti: 'pdfMakeSetup.ts:1-37, apps/web/src/lib/financeV2/reports/exportPdf.ts:1-244, apps/web/src/pages/keuangan-bisnis/pages/Laporan.tsx:45-65. Uji: k2MonthlyReportAndClose.test.ts (13/13) lulus.',
    kekurangan: 'Quotation, Invoice, Kwitansi, Proforma, Kontrak & Laporan V2 Klasik memakai pdfmake nyata; namun tombol PDF di keuangan-bisnis/Laporan.tsx masih window.print() dan /app/rab belum punya ekspor PDF langsung.',
    langkahPerbaikan: 'Hubungkan tombol ekspor PDF Keuangan Bisnis & /app/rab ke generator pdfMakeSetup yang sudah ada.',
    prioritas: 'P3',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E6',
    alur: 'E',
    dari: 'Pembayaran (Mayar / Midtrans)',
    ke: 'Aktivasi Akun & Entitlement',
    status: 'BELUM_DICEK',
    bukti: 'planner-midtrans-webhook, planner-mayar-webhook v22 ACTIVE, apps/landing/src/app/api/webhook/mayar/route.ts (commit b1f29c76, live 401 tanpa token). Prod DB: 11 checkout pending, 0 paid.',
    kekurangan: 'Belum ada transaksi settlement live terverifikasi; env MAYAR_WEBHOOK_SECRET perlu dikonfigurasi & urlHook Mayar perlu diupdate dengan token; webhook Mayar landing masih melewati grant_product_entitlement untuk order Estimator.',
    langkahPerbaikan: 'Set MAYAR_WEBHOOK_SECRET di Vercel & Supabase, perbarui urlHook Mayar, perbaiki grant_product_entitlement order Estimator, lalu uji sandbox settlement.',
    prioritas: 'P0',
    tanggalCek: '2026-12-09',
  },
  {
    id: 'E7',
    alur: 'E',
    dari: 'Form Pendaftar froyek.com',
    ke: 'Server CRM & Keamanan Admin',
    status: 'SIAP',
    bukti: 'FroyekLandingDev.tsx:100, apps/landing/src/app/api/crm/lead/route.ts, crmAdminGuard.ts, admin.ts exact Set match (commit b1f29c76, deploy froyek.com & estimator.froyek.com, live curl GET=401, home=200). Uji: crmAuth.test.ts & securityHardening.test.ts (10/10) lulus.',
    kekurangan: 'Route admin lain dengan klien admin server memakai requireAdminRequest/requireEngineAuth yang kini juga mewajibkan exact match + email terverifikasi; disarankan audit berkala untuk log akses historis.',
    langkahPerbaikan: 'Pantau log akses pasca rilis dan tambahkan alert bila terjadi lonjakan 401/403 pada route CRM.',
    prioritas: 'P0',
    tanggalCek: '2026-12-09',
  },
];

export interface IntegrationFlowSummary {
  flow: IntegrationFlow;
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
}

export interface IntegrationSummary {
  total: number;
  siap: number;
  sebagian: number;
  belumRusak: number;
  belumDicek: number;
  persentaseSiap: number;
  byFlow: Record<IntegrationFlow, IntegrationFlowSummary>;
}

function summarizeSlice(
  flow: IntegrationFlow,
  items: readonly IntegrationArrow[],
): IntegrationFlowSummary {
  const total = items.length;
  const siap = items.filter((a) => a.status === 'SIAP').length;
  const sebagian = items.filter((a) => a.status === 'SEBAGIAN').length;
  const belumRusak = items.filter((a) => a.status === 'BELUM_RUSAK').length;
  const belumDicek = items.filter((a) => a.status === 'BELUM_DICEK').length;
  const persentaseSiap = total > 0 ? Math.round((siap / total) * 1000) / 10 : 0;
  return { flow, total, siap, sebagian, belumRusak, belumDicek, persentaseSiap };
}

/** Menghitung ringkasan status dan persentase kesiapan secara otomatis dari daftar panah integrasi. */
export function computeIntegrationSummary(
  arrows: readonly IntegrationArrow[] = INTEGRATION_ARROWS,
): IntegrationSummary {
  const flows: IntegrationFlow[] = ['A', 'B', 'C', 'D', 'E'];
  const byFlow = {} as Record<IntegrationFlow, IntegrationFlowSummary>;
  for (const flow of flows) {
    byFlow[flow] = summarizeSlice(
      flow,
      arrows.filter((a) => a.alur === flow),
    );
  }

  const total = arrows.length;
  const siap = arrows.filter((a) => a.status === 'SIAP').length;
  const sebagian = arrows.filter((a) => a.status === 'SEBAGIAN').length;
  const belumRusak = arrows.filter((a) => a.status === 'BELUM_RUSAK').length;
  const belumDicek = arrows.filter((a) => a.status === 'BELUM_DICEK').length;
  const persentaseSiap = total > 0 ? Math.round((siap / total) * 1000) / 10 : 0;

  return {
    total,
    siap,
    sebagian,
    belumRusak,
    belumDicek,
    persentaseSiap,
    byFlow,
  };
}
