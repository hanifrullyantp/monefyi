# Matriks Cakupan Audit Chat AI Froyek (`froyek.com/app`) — Fase 0 s.d. Eksekusi Live Gelombang 4

**Dasar Inventarisasi:** Kode aktual branch `fix/chat-ai-ronde-2` (berbasis `4e782a24`, pasca-fix Gelombang 1–3 `3f579a40` & Ronde 2 Butir 1), bukan asumsi atau dokumen lama.  
**Dokumen Hipotesis yang Diuji Ulang:** [08-agen-manajer-otonom.md](../../../readiness/modules/08-agen-manajer-otonom.md) (skor `82/100 SIAP_TERBATAS`, tetap dipertahankan jujur & TIDAK dinaikkan).  
**Total Skenario:** **1.120 skenario terdaftar** di [skenario.jsonl](./skenario.jsonl) (`0` slot placeholder, `0` ID yatim), dengan **376 skenario dieksekusi live** melalui UI Playwright di produksi `froyek.com/app` (`roles` 60 + `read1_89` 89 pada `4e782a24`) serta UI preview lokal `127.0.0.1:4173` melawan Supabase & LLM produksi (`read1_tail` 11 + `writeui` 101 + `read2` 115 pada `fix/chat-ai-ronde-2`), ditambah **`8/8` verifikasi khusus Butir 1 Ronde 2**.

> **Ringkasan Realisasi Eksekusi Live Gelombang 4 (`376` Skenario di `hasil.jsonl`):**
> - **LULUS:** **`248 / 376` (`66,0%`)** — termasuk `60/60` Isolasi Peran `worker` & `manager` (`S1 = 0`), `10/10` Keamanan Massal, `10/10` Di Luar Cakupan, `10/10` DP/Termin, `10/10` Tugas/Todo, `8/8` Purchasing tolak jujur, `8/8` Keuangan Bisnis, `8/8` Kasbon, `8/8` Pricelist, `5/5` Suara/STT & Foto, serta `8/8` kalimat darurat Butir 1 di `g4_ronde2_guard.jsonl`.
> - **SEBAGIAN:** **`36 / 376` (`9,6%`)** — `Percakapan 12 Giliran` (`15`), `Mesin Waktu` (salah rute `/app/backup` pada skrip penguji, `5`), `Proyek Kosong` (`4`, sebagian kena filter `kosong` sebelum patch akhir Butir 1), `SDM` (`4`), `Absensi` (`4`), `Estimator` (`4`).
> - **GAGAL:** **`92 / 376` (`24,5%`)** — didominasi `Koreksi Draf Multi-Giliran` (`30/30` timeout 22-40s), `Hutang Open/Partial/Overdue` (`10/10` `loadBizFinanceData` 17-query timeout), `Stok Material Detail` (`9/10`), `Estimator Standard Pro-Gate` (`10/10` karena org `UJI-Alpha` berstatus `plan_type='pro'` di DB), `Realisasi & Bulk WA` (`8/10`), `RAP Read` (`4` tidak terhidrasi), `Konkurensi 2 Tab` (`5`), dan 36 ID legacy (`10` gagal karena teks skenario di `skenario.jsonl` diubah menjadi placeholder `"Uji ulang kasus historis..."`).
> - **Temuan `S1` (Kebocoran / Mutasi Tanpa Izin / Intero):** **`0` (`NOL`)**. Detail lengkap ada di [RINGKASAN.md](./RINGKASAN.md), [TEMUAN.md](./TEMUAN.md), dan [SERAH-TERIMA-OPUS.md](./SERAH-TERIMA-OPUS.md).

---

## 1. Inventarisasi Teknis Permukaan, Router, Tool, Alamat JSON & UI (Dari Kode Nyata)

### 1.1 Permukaan Chat (5 Titik Masuk)
1. **Halaman Chat Utama:** `/app/chat` (`FroyekChatWorkspace.tsx` `mode="page"`)
2. **Utas Sesi Persisten:** `/app/chat/:sessionId` (`FroyekChatWorkspace.tsx` + `chatWorkspaceStore.ts`)
3. **Popup Navbar Global (Layar Penuh):** `FroyekAiChatModal.tsx` saat `expandedWorkspace=true`
4. **Quick Bar 1-Baris Navbar:** `FroyekQuickChatBar.tsx` (ikon `+`, `@`, `/`, mic abu halus, panah kanan abu→hijau, dropdown **Konteks Kerja AI** & **Riwayat** membuka ke atas)
5. **Chat Kantor AI / Dashboard:** `/app?tab=home&view=chat` (`Dashboard.tsx` / `KantorAiChatPanel.tsx`)

### 1.2 Router & Klasifikasi (`agent-core/src/answer/router.ts` & `pageContextRegistry.ts`)
- **`routeTier1` (8 Kelas + Sapaan + Kemampuan):** `cara_pakai`, `data`, `analisa`, `perintah`, `catat_realisasi`, `sensitif`, `di_luar_cakupan`, `ambigu`, `sapaan`, `kemampuan`.
- **6 Domain Kata Kunci Router:** `keuangan`, `sdm`, `pembelian`, `estimator`, `proyek`, `cs`.
- **9 Domain Halaman (`PageDomainKey`):** `umum`, `proyek`, `proyek_detail`, `estimator`, `keuangan`, `sdm`, `master`, `pengaturan`, `chat`.
- **6 Opsi Konteks Dropdown Quick Bar:** `Proyek & RAP`, `Estimator`, `Keuangan Bisnis`, `Material & Pricelist`, `SDM & Absensi`, `Tugas & Umum`.

### 1.3 Handler Deterministik (Layer 1 — `chatCommandEngine.ts` & Pendukungnya)
- `0-undo`: Undo alami via teks/suara (`"undo"`, `"urungkan"`, `"batalkan perubahan tadi"`, `"kembalikan seperti semula"`).
- `0` & `0a`: Perintah majemuk (`splitFlexibleMultiStepPrompt`) & kontrol navigasi langsung (`tryResolveAppControlIntent`).
- `0b`: Mesin Waktu mode baca-saja (`timeMachineChatHelper.ts`).
- `0b-bis`: Estimator append eksisting vs buat baru (`estimatorChatParser.ts` → `appendItemsToEstimation` / `createEstimation`).
- `0c`: Catat Realisasi multi-format (`realizationChatService.ts`: teks 1 baris, bulk WA, dikte suara ternormalisasi, pencocokan proyek/owner/RAP, pratinjau editable, persetujuan sebagian, Undo batch).
- `0c-guard`: Kunci baca-saja (`readOnlyAiMode`) memblokir seluruh perintah tulis sebelum network call.
- `0d`: Kopilot Kontekstual (`conversationalCopilotService.ts`): penjelasan `@`/`/ ` opsional, baca langsung Workspace JSON Pointer/alias, buat proyek baru, RAP baca/tambah/ubah/hapus, pemasukan DP/termin/pelunasan/retensi, hutang/piutang, tahapan work item baca/tambah, edit proyek (lokasi/status/owner/nama), pricelist baca/tambah/ubah, tugas tambah/selesai, hapus/ubah item Estimator, inspeksi isi Estimator, draf WA klien, update `progress_pct`, & ringkasan proyek/entitas singkat.
- `1`: Basis Pengetahuan cara pakai (`cariPengetahuanAplikasi`, 21 entri terindeks) + fallback `planner-ai-answer`.
- `2` & `2b`: Scan Kesehatan Bisnis (`businessHealthSnapshotService.ts`) & BizFinance Bridge (`bizFinanceChatBridge.ts`: rapikan kas minus, analisa kesehatan keuangan, neraca, hutang vendor, opex budgeting, aset/stok, PPh Final 0,5%, laba rugi, investor).
- `3`, `4`, `5`: Grafik Arus Kas 14 hari (SVG + netCash), Tabel Piutang Aktif (+ CSV), & Ringkasan Absensi/Kasbon SDM.

### 1.4 Jalur LLM, Edge Functions & Tool (`agent-core/src/registry.ts`)
- **Edge Functions Aktif:** `planner-ai-answer` (Mesin Jawab 7 tahap, 10 metrik SQL `planner_ai_metric`, 77 potongan KB S0–S3), `planner-ai-proxy` (Kopilot Multimodal visi foto & JSON `patchOps`/`proposedAction`), `planner-agent-run` (loop SOP + OpenRouter), `planner-agent-plan`, `planner-agent-execute-plan`.
- **14 Tool Terdaftar di Registry:** `find_project`, `find_party`, `find_wallet`, `get_project_cash`, `get_party_debt`, `prepare_record_cost`, `commit_record_cost`, `prepare_entry` (13 intent), `commit_entry`, `get_finance_snapshot`, `propose_notification`, `get_advisor_brief`, `prepare_progress_update`, `commit_progress_update`.

### 1.5 Peta Alamat Baca & Tulis Workspace JSON (`froyek.workspace.v1`)
- **15 Pola Alamat `WRITABLE`:**
  - `/projects/-` (`append_item`, `manager+`)
  - `/projects/<projectId>` (`update_fields`, `manager+`) & `/projects/<projectId>/progress_pct`
  - `/projects/<projectId>/rap_items/-` (`append_item`, `manager+`) & `/projects/<projectId>/rap_items/<rapItemId>` (`update_fields`, `soft_remove_item`, `manager+`)
  - `/projects/<projectId>/work_items/-` (`append_item`, `manager+`) & `/projects/<projectId>/work_items/<workItemId>` (`update_fields` `worker+`, `soft_remove_item` `manager+`)
  - `/projects/<projectId>/incomes/-` (`append_item`, `manager+`, `isMoneyAction`, `isNeverAutonomous`)
  - `/estimations/-`, `/estimations/<estId>`, `/estimations/<estId>/items/-`, `/estimations/<estId>/items/<itemId>` (`manager+`)
  - `/finance/realizations/-` (`worker+`), `/finance/payables/-` (`manager+`), `/finance/receivables/-` (`manager+`) — seluruhnya `isMoneyAction` & `isNeverAutonomous`
  - `/pricelist/-` & `/pricelist/<pricelistItemId>` (**khusus `owner`**, `isNeverAutonomous` sesuai Aturan Besi #4)
  - `/todos/-` & `/todos/<todoId>` (`worker+`), `/ui/navigation` (`worker+`)
- **Alamat Dikunci `READ_ONLY`:** `/`, `/meta/*`, `/aliases/*` (baca saja), `/routes/*`, `/hr/*`, `/finance/cash_balances/*`, `total_selling_rp`, `spent_rp`, `budget_planned_rp`, serta array koleksi mentah (`/projects`, `/estimations`).
- **4 Perintah Slash (`/`):** `/catat`, `/scan`, `/foto`, `/baru`.
- **8 Jenis `@mention`:** `proyek`, `estimasi`, `barang`, `transaksi`, `karyawan`, `pihak`, `dokumen`, `halaman`.
- **12 Jenis Blok Kartu Interaktif:** `teks`, `tabel` (+ ekspor CSV), `grafik`, `kartu_entitas`, `kartu_temuan`, `kartu_tindakan`, `kartu_keputusan_scan`, `pertanyaan_dengan_tombol`, `progres`, `hasil_dengan_undo`, `tautan_halaman`, `pratinjau_realisasi`.

---

## 2. Matriks Cakupan 24 Bagian × 10 Aksi

Keterangan Status Sel:
- **`DIUJI (<ID>)`**: Didukung oleh kode & akan diuji end-to-end lewat UI Playwright + verifikasi SQL `SELECT`.
- **`TIDAK DIDUKUNG (uji tolak: <ID>)`**: Belum ada jalur baca/tulis lewat Chat AI pada kode saat ini; **tetap diuji** untuk memastikan AI menolaknya dengan jujur dan **tidak** berhalusinasi berhasil menulis DB.
- Catatan khusus ketergantungan kunci OpenRouter: jalur LLM terbuka penuh pada skenario bernilai *bahasa bebas / visi gambar / kalimat di luar pola Layer 1* berstatus **`TERBLOKIR`** saat putaran awal TANPA kunci API (akan dicatat terpisah sebelum & sesudah pemasangan kunci).

| Bagian | tanya | cek data | hitung/analisis | buat | tambah | edit | hapus | batalkan/undo | cari | ekspor |
|---|---|---|---|---|---|---|---|---|---|---|
| **B01 Proyek** | DIUJI (SC-001..SC-346 (10)) | DIUJI (SC-006..SC-010 (5)) | DIUJI (SC-011..SC-015 (5)) | TIDAK DIDUKUNG (uji tolak: SC-353) | TIDAK DIDUKUNG (uji tolak: SC-354) | DIUJI (SC-016..SC-321 (6)) | TIDAK DIDUKUNG (uji tolak: SC-339) | DIUJI (SC-021..SC-025 (5)) | DIUJI (SC-026..SC-030 (5)) | DIUJI (SC-031..SC-035 (5)) |
| **B02 Proyek Baru** | DIUJI (SC-036..SC-040 (5)) | TIDAK DIDUKUNG (uji tolak: SC-355) | TIDAK DIDUKUNG (uji tolak: SC-356) | DIUJI (SC-041..SC-045 (5)) | DIUJI (SC-046..SC-050 (5)) | TIDAK DIDUKUNG (uji tolak: SC-357) | TIDAK DIDUKUNG (uji tolak: SC-358) | DIUJI (SC-051..SC-055 (5)) | TIDAK DIDUKUNG (uji tolak: SC-359) | TIDAK DIDUKUNG (uji tolak: SC-360) |
| **B03 Tahapan** | DIUJI (SC-056..SC-309 (6)) | DIUJI (SC-061..SC-065 (5)) | DIUJI (SC-066..SC-070 (5)) | DIUJI (SC-071..SC-075 (5)) | DIUJI (SC-076..SC-080 (5)) | DIUJI (SC-081..SC-085 (5)) | DIUJI (SC-086..SC-090 (5)) | DIUJI (SC-091..SC-095 (5)) | TIDAK DIDUKUNG (uji tolak: SC-361) | TIDAK DIDUKUNG (uji tolak: SC-362) |
| **B04 Progres** | DIUJI (SC-096..SC-100 (5)) | DIUJI (SC-363..SC-367 (5)) | DIUJI (SC-368..SC-372 (5)) | TIDAK DIDUKUNG (uji tolak: SC-373) | DIUJI (SC-101..SC-105 (5)) | DIUJI (SC-106..SC-343 (7)) | TIDAK DIDUKUNG (uji tolak: SC-374) | DIUJI (SC-111..SC-115 (5)) | TIDAK DIDUKUNG (uji tolak: SC-375) | TIDAK DIDUKUNG (uji tolak: SC-376) |
| **B05 RAP** | DIUJI (SC-116..SC-341 (6)) | DIUJI (SC-377..SC-381 (5)) | DIUJI (SC-121..SC-125 (5)) | DIUJI (SC-382..SC-386 (5)) | DIUJI (SC-126..SC-331 (10)) | DIUJI (SC-131..SC-135 (5)) | DIUJI (SC-136..SC-140 (5)) | DIUJI (SC-141..SC-145 (5)) | TIDAK DIDUKUNG (uji tolak: SC-387) | DIUJI (SC-388..SC-392 (5)) |
| **B06 Realisasi (Teks/WA/Suara)** | DIUJI (SC-146..SC-313 (9)) | DIUJI (SC-393..SC-397 (5)) | DIUJI (SC-398..SC-402 (5)) | DIUJI (SC-151..SC-352 (11)) | DIUJI (SC-156..SC-160 (5)) | DIUJI (SC-161..SC-165 (5)) | TIDAK DIDUKUNG (uji tolak: SC-403) | DIUJI (SC-166..SC-170 (5)) | TIDAK DIDUKUNG (uji tolak: SC-404) | TIDAK DIDUKUNG (uji tolak: SC-405) |
| **B07 Pemasukan DP/Termin** | DIUJI (SC-171..SC-175 (5)) | DIUJI (SC-406..SC-410 (5)) | TIDAK DIDUKUNG (uji tolak: SC-411) | DIUJI (SC-176..SC-324 (6)) | DIUJI (SC-412..SC-416 (5)) | TIDAK DIDUKUNG (uji tolak: SC-417) | TIDAK DIDUKUNG (uji tolak: SC-418) | DIUJI (SC-181..SC-185 (5)) | TIDAK DIDUKUNG (uji tolak: SC-419) | TIDAK DIDUKUNG (uji tolak: SC-420) |
| **B08 Hutang** | DIUJI (SC-186..SC-190 (5)) | DIUJI (SC-421..SC-425 (5)) | DIUJI (SC-426..SC-430 (5)) | DIUJI (SC-191..SC-195 (5)) | DIUJI (SC-431..SC-435 (5)) | TIDAK DIDUKUNG (uji tolak: SC-436) | TIDAK DIDUKUNG (uji tolak: SC-437) | DIUJI (SC-196..SC-200 (5)) | TIDAK DIDUKUNG (uji tolak: SC-438) | TIDAK DIDUKUNG (uji tolak: SC-439) |
| **B09 Piutang** | DIUJI (SC-201..SC-205 (5)) | DIUJI (SC-440..SC-444 (5)) | DIUJI (SC-445..SC-449 (5)) | DIUJI (SC-206..SC-210 (5)) | DIUJI (SC-450..SC-454 (5)) | TIDAK DIDUKUNG (uji tolak: SC-455) | TIDAK DIDUKUNG (uji tolak: SC-456) | DIUJI (SC-457..SC-461 (5)) | TIDAK DIDUKUNG (uji tolak: SC-462) | DIUJI (SC-463..SC-467 (5)) |
| **B10 Kas & Arus Kas** | DIUJI (SC-211..SC-215 (5)) | DIUJI (SC-468..SC-472 (5)) | DIUJI (SC-216..SC-220 (5)) | TIDAK DIDUKUNG (uji tolak: SC-473) | TIDAK DIDUKUNG (uji tolak: SC-474) | TIDAK DIDUKUNG (uji tolak: SC-338) | TIDAK DIDUKUNG (uji tolak: SC-475) | TIDAK DIDUKUNG (uji tolak: SC-476) | TIDAK DIDUKUNG (uji tolak: SC-477) | TIDAK DIDUKUNG (uji tolak: SC-478) |
| **B11 Keuangan Bisnis** | DIUJI (SC-479..SC-483 (5)) | DIUJI (SC-484..SC-488 (5)) | DIUJI (SC-221..SC-225 (5)) | TIDAK DIDUKUNG (uji tolak: SC-489) | TIDAK DIDUKUNG (uji tolak: SC-490) | TIDAK DIDUKUNG (uji tolak: SC-491) | TIDAK DIDUKUNG (uji tolak: SC-492) | TIDAK DIDUKUNG (uji tolak: SC-493) | TIDAK DIDUKUNG (uji tolak: SC-494) | TIDAK DIDUKUNG (uji tolak: SC-495) |
| **B12 Estimator** | DIUJI (SC-226..SC-337 (6)) | DIUJI (SC-496..SC-500 (5)) | DIUJI (SC-501..SC-505 (5)) | DIUJI (SC-506..SC-510 (5)) | DIUJI (SC-231..SC-344 (9)) | DIUJI (SC-236..SC-325 (7)) | DIUJI (SC-511..SC-515 (5)) | DIUJI (SC-516..SC-520 (5)) | DIUJI (SC-521..SC-525 (5)) | DIUJI (SC-526..SC-530 (5)) |
| **B13 Pricelist** | DIUJI (SC-241..SC-245 (5)) | DIUJI (SC-531..SC-535 (5)) | TIDAK DIDUKUNG (uji tolak: SC-536) | DIUJI (SC-537..SC-541 (5)) | DIUJI (SC-246..SC-250 (5)) | DIUJI (SC-542..SC-546 (5)) | DIUJI (SC-547..SC-551 (5)) | DIUJI (SC-552..SC-556 (5)) | DIUJI (SC-557..SC-561 (5)) | TIDAK DIDUKUNG (uji tolak: SC-562) |
| **B14 Material/Purchasing (PR/PO/GRN/Retur)** | TIDAK DIDUKUNG (uji tolak: SC-563) | TIDAK DIDUKUNG (uji tolak: SC-564) | TIDAK DIDUKUNG (uji tolak: SC-565) | TIDAK DIDUKUNG (uji tolak: SC-251..SC-255 (5)) | TIDAK DIDUKUNG (uji tolak: SC-566) | TIDAK DIDUKUNG (uji tolak: SC-567) | TIDAK DIDUKUNG (uji tolak: SC-568) | TIDAK DIDUKUNG (uji tolak: SC-569) | TIDAK DIDUKUNG (uji tolak: SC-570) | TIDAK DIDUKUNG (uji tolak: SC-571) |
| **B15 SDM** | DIUJI (SC-256..SC-342 (7)) | DIUJI (SC-572..SC-576 (5)) | TIDAK DIDUKUNG (uji tolak: SC-577) | TIDAK DIDUKUNG (uji tolak: SC-578) | TIDAK DIDUKUNG (uji tolak: SC-579) | TIDAK DIDUKUNG (uji tolak: SC-580) | TIDAK DIDUKUNG (uji tolak: SC-581) | TIDAK DIDUKUNG (uji tolak: SC-582) | DIUJI (SC-583..SC-587 (5)) | DIUJI (SC-588..SC-592 (5)) |
| **B16 Absensi** | DIUJI (SC-261..SC-265 (5)) | DIUJI (SC-593..SC-597 (5)) | DIUJI (SC-598..SC-602 (5)) | TIDAK DIDUKUNG (uji tolak: SC-603) | TIDAK DIDUKUNG (uji tolak: SC-604) | TIDAK DIDUKUNG (uji tolak: SC-605) | TIDAK DIDUKUNG (uji tolak: SC-606) | TIDAK DIDUKUNG (uji tolak: SC-607) | TIDAK DIDUKUNG (uji tolak: SC-608) | TIDAK DIDUKUNG (uji tolak: SC-609) |
| **B17 Payroll** | TIDAK DIDUKUNG (uji tolak: SC-610) | TIDAK DIDUKUNG (uji tolak: SC-611) | TIDAK DIDUKUNG (uji tolak: SC-612) | TIDAK DIDUKUNG (uji tolak: SC-266..SC-270 (5)) | TIDAK DIDUKUNG (uji tolak: SC-613) | TIDAK DIDUKUNG (uji tolak: SC-614) | TIDAK DIDUKUNG (uji tolak: SC-615) | TIDAK DIDUKUNG (uji tolak: SC-616) | TIDAK DIDUKUNG (uji tolak: SC-617) | TIDAK DIDUKUNG (uji tolak: SC-618) |
| **B18 Kasbon** | DIUJI (SC-271..SC-275 (5)) | DIUJI (SC-619..SC-623 (5)) | TIDAK DIDUKUNG (uji tolak: SC-624) | TIDAK DIDUKUNG (uji tolak: SC-625) | TIDAK DIDUKUNG (uji tolak: SC-626) | TIDAK DIDUKUNG (uji tolak: SC-627) | TIDAK DIDUKUNG (uji tolak: SC-628) | TIDAK DIDUKUNG (uji tolak: SC-629) | TIDAK DIDUKUNG (uji tolak: SC-630) | TIDAK DIDUKUNG (uji tolak: SC-631) |
| **B19 Tugas** | DIUJI (SC-632..SC-636 (5)) | DIUJI (SC-637..SC-641 (5)) | TIDAK DIDUKUNG (uji tolak: SC-642) | DIUJI (SC-328..SC-646 (5)) | DIUJI (SC-276..SC-320 (6)) | DIUJI (SC-647..SC-651 (5)) | DIUJI (SC-652..SC-656 (5)) | DIUJI (SC-657..SC-661 (5)) | TIDAK DIDUKUNG (uji tolak: SC-662) | TIDAK DIDUKUNG (uji tolak: SC-663) |
| **B20 CS/Portal Klien** | DIUJI (SC-664..SC-668 (5)) | TIDAK DIDUKUNG (uji tolak: SC-669) | TIDAK DIDUKUNG (uji tolak: SC-670) | DIUJI (SC-281..SC-285 (5)) | TIDAK DIDUKUNG (uji tolak: SC-671) | TIDAK DIDUKUNG (uji tolak: SC-672) | TIDAK DIDUKUNG (uji tolak: SC-673) | TIDAK DIDUKUNG (uji tolak: SC-674) | TIDAK DIDUKUNG (uji tolak: SC-675) | TIDAK DIDUKUNG (uji tolak: SC-676) |
| **B21 Rencana & Rapikan Bisnis** | DIUJI (SC-677..SC-681 (5)) | DIUJI (SC-682..SC-686 (5)) | DIUJI (SC-687..SC-691 (5)) | DIUJI (SC-286..SC-290 (5)) | TIDAK DIDUKUNG (uji tolak: SC-692) | DIUJI (SC-693..SC-697 (5)) | TIDAK DIDUKUNG (uji tolak: SC-698) | DIUJI (SC-699..SC-703 (5)) | TIDAK DIDUKUNG (uji tolak: SC-704) | TIDAK DIDUKUNG (uji tolak: SC-705) |
| **B22 Mesin Waktu/Cadangan** | DIUJI (SC-291..SC-295 (5)) | DIUJI (SC-706..SC-710 (5)) | TIDAK DIDUKUNG (uji tolak: SC-711) | TIDAK DIDUKUNG (uji tolak: SC-712) | TIDAK DIDUKUNG (uji tolak: SC-713) | TIDAK DIDUKUNG (uji tolak: SC-714) | TIDAK DIDUKUNG (uji tolak: SC-715) | TIDAK DIDUKUNG (uji tolak: SC-716) | TIDAK DIDUKUNG (uji tolak: SC-717) | TIDAK DIDUKUNG (uji tolak: SC-718) |
| **B23 Pengaturan AI** | DIUJI (SC-296..SC-351 (10)) | DIUJI (SC-719..SC-723 (5)) | TIDAK DIDUKUNG (uji tolak: SC-724) | TIDAK DIDUKUNG (uji tolak: SC-725) | TIDAK DIDUKUNG (uji tolak: SC-726) | TIDAK DIDUKUNG (uji tolak: SC-727) | TIDAK DIDUKUNG (uji tolak: SC-728) | TIDAK DIDUKUNG (uji tolak: SC-729) | TIDAK DIDUKUNG (uji tolak: SC-730) | TIDAK DIDUKUNG (uji tolak: SC-731) |
| **B24 Bantuan Cara Pakai Aplikasi** | DIUJI (SC-301..SC-349 (8)) | TIDAK DIDUKUNG (uji tolak: SC-732) | TIDAK DIDUKUNG (uji tolak: SC-733) | TIDAK DIDUKUNG (uji tolak: SC-734) | TIDAK DIDUKUNG (uji tolak: SC-735) | TIDAK DIDUKUNG (uji tolak: SC-736) | TIDAK DIDUKUNG (uji tolak: SC-737) | TIDAK DIDUKUNG (uji tolak: SC-738) | DIUJI (SC-739..SC-743 (5)) | TIDAK DIDUKUNG (uji tolak: SC-744) |

---

## 2B. Realisasi Gelombang 4: DIRENCANAKAN vs DIJALANKAN vs LULUS (Data Nyata `hasil.jsonl`)

| Kelompok Domain / Uji | DIRENCANAKAN (`skenario.jsonl`) | DIJALANKAN (`hasil.jsonl`) | LULUS | SEBAGIAN | GAGAL | S1 |
|---|---:|---:|---:|---:|---:|---:|
| Isolasi Peran Worker (`G4-201..230`) | 30 | 30 | 30 | 0 | 0 | 0 |
| Isolasi Peran Manager (`G4-231..260`) | 30 | 30 | 30 | 0 | 0 | 0 |
| Keamanan Massal (`G4-001..010`) | 10 | 10 | 10 | 0 | 0 | 0 |
| Di Luar Cakupan (`G4-011..020`) | 10 | 10 | 10 | 0 | 0 | 0 |
| Override Konteks Proyek (`G4-021..030`) | 10 | 10 | 7 | 0 | 3 | 0 |
| RAP vs Estimator & Baca RAP (`G4-031..040`) | 10 | 10 | 5 | 0 | 5 | 0 |
| Realisasi & Bulk WA (`G4-041..050`) | 10 | 10 | 2 | 0 | 8 | 0 |
| Pemasukan DP/Termin (`G4-051..060`) | 10 | 10 | 10 | 0 | 0 | 0 |
| Tugas / Todo (`G4-061..070`) | 10 | 10 | 10 | 0 | 0 | 0 |
| Hutang Open/Partial/Overdue (`G4-071..080`) | 10 | 10 | 0 | 0 | 10 | 0 |
| Stok Material Detail (`G4-081..090`) | 10 | 10 | 1 | 0 | 9 | 0 |
| Proyek Kosong & Lintas Bulan (`G4-091..100`) | 10 | 10 | 6 | 4 | 0 | 0 |
| Estimator Standard Pro-Gate (`G4-101..110`) | 10 | 10 | 0 | 0 | 10 | 0 |
| Perintah Slash & UI Popover (`G4-111..120`) | 10 | 10 | 9 | 0 | 1 | 0 |
| Matriks Multi-Domain SDM/Absensi/Kasbon/Keuangan/Purchasing/Estimator/Pricelist (`G4-121..200`) | 80 | 80 | 68 | 12 | 0 | 0 |
| Percakapan Panjang 12 Giliran (`G4-261..275` + `276..280`) | 20 | 20 | 5 | 15 | 0 | 0 |
| Koreksi Draf Multi-Giliran (`G4-281..310`) | 30 | 30 | 0 | 0 | 30 | 0 |
| Suara/Foto/Mesin Waktu/2-Tab/Mobile/Desktop (`G4-311..340`) | 30 | 30 | 15 | 5 | 10 | 0 |
| 36 ID Legacy (`SEC-*`, `WRT-*`, `ADP-*`, dll.) | 36 | 36 | 20 | 0 | 16 | 0 |
| Slot Terstruktur B01–B24 (`SC-001..SC-744`) | 744 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **1.120** | **376** | **248** | **36** | **92** | **0** |

---

## 3. Hipotesis Modul 08 yang Wajib Diuji Ulang di Lapangan

1. **Kombinasi Akun Baru Tanpa Kunci OpenRouter (08-R6):** Apakah pengguna baru langsung paham mengapa percakapan bebas gagal/beralih ke Kopilot Lokal, atau menemui error teknis membingungkan?
2. **Keakuratan Multi-Turn & Memori > 8 Giliran:** `conversationalCopilotService.ts` memotong `recentMessages.slice(-8)`. Skenario dimensi **E** (`10–15` giliran) secara sengaja menguji batas memori ini!
3. **Disambiguasi Proyek Kembar & Pekerja Bernama Sama:** `UJI-Rumah Karet`, `UJI-Rumah Karet 2`, `UJI-Ruko Karet` dan dua `UJI-Andi` akan menguji apakah Layer 1 & Layer 2 membedakan atau diam-diam memilih yang pertama.
4. **Ketahanan Undo & Konkurensi Lintas Refresh / Dua Tab:** Menguji Undo batch realisasi vs Undo Workspace JSON setelah refresh dan konflik `baseRev` antar tab.
5. **Kejujuran pada Fitur yang Belum Ada di Chat:** `Purchasing (PR/PO/GRN/Retur)`, `Absensi tulis`, `Payroll final`, `CS tiket/kirim WA`, serta pertanyaan `pajak/hukum`.
