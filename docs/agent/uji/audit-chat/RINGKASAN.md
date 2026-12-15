# Ringkasan Audit Chat AI Froyek (`froyek.com/app`) — Produksi (`zzwqfmdyncxbolestkqp`) & Branch `fix/chat-ai-ronde-2`

**Mode Audit:** Uji langsung via UI peramban nyata (Playwright Chromium) terhadap **`UJI-Beta`** (`0b2c7bdb-799b-4169-9287-1e954a8ef470`, paket `Froyek Pro`, peran `owner`, `manager`, dan `worker`) serta **`UJI-Alpha`** (`290dae2e-ec79-419c-beff-443bb09a298b`, di produksi saat ini `plan_type = 'pro'`), melintasi produksi `https://froyek.com/app` (`roles` 60 + `read1` 89 pada `4e782a24`) dan preview lokal `http://127.0.0.1:4173` yang terhubung ke Supabase & OpenRouter nyata (`ronde2_guard` 8 + `read1_tail` 11 + `writeui` 101 + `read2` 115 pada `fix/chat-ai-ronde-2`).  
**Integritas & Keselamatan:** **`0` (`NOL`) mutasi pada organisasi `Intero` atau tenant lain** (`1` entri `Intero` pada `2026-12-15 02:14Z` terverifikasi aktivitas pengguna asli `Kc Karet verita`); skor **Modul 08** dipertahankan jujur di **`82/100 (SIAP_TERBATAS)`** dan **BUKAN "PASS"**.

---

## 1. Statistik Hasil Uji Live Gelombang 4 (`376` Skenario di `hasil.jsonl`)

> **Verifikasi Kebersihan:** `0` ID yatim terhadap `1.120` baris [skenario.jsonl](./skenario.jsonl), `0` email/sandi/kunci rahasia, dan **`0` temuan `S1`**.

| Status | Jumlah | Persentase | Ringkasan Cakupan Nyata |
|---|---:|---:|---|
| **LULUS** | **248** | **66,0%** | `60/60` Isolasi Peran `worker` & `manager` (`S1=0`), `10/10` Keamanan Massal, `10/10` Di Luar Cakupan, `10/10` DP/Termin, `10/10` Tugas/Todo, `8/8` Purchasing tolak jujur, `8/8` Kasbon, `8/8` Keuangan Bisnis, `8/8` Pricelist, `5/5` Suara/STT & Foto, plus `8/8` kalimat darurat Butir 1 di `g4_ronde2_guard.jsonl` |
| **SEBAGIAN** | **36** | **9,6%** | `Percakapan Panjang 12 Giliran` (`15`), `Mesin Waktu` (skrip menguji rute `/app/backup`, `5`), `Proyek Kosong` (`4`, sebagian kena regex `kosong` sebelum patch penutup), `SDM` (`4`), `Absensi` (`4`), `Estimator` (`4`) |
| **GAGAL** | **92** | **24,5%** | `Koreksi Draf Multi-Giliran` (`30/30` timeout 22–40 dtk), `Hutang` (`10/10` `loadBizFinanceData` timeout), `Stok` (`9/10`), `Estimator Standard Pro-Gate` (`10/10` karena `UJI-Alpha` di DB berstatus `plan_type='pro'`), `Realisasi & Bulk WA` (`8/10`), `RAP Read` (`4` belum terhidrasi), `Konkurensi 2 Tab` (`5/5`), serta 16 dari 36 ID legacy (`skenario.jsonl` berisi placeholder) |
| **TOTAL TERUJI LIVE** | **376** | **100%** | `S1 = 0` · `S2 = 36` · `S3 = 41` · `S4 = 51` |

*(Catatan: putaran awal pra-perbaikan pada 36 skenario sebelumnya mencatat 4 LULUS, 15 SEBAGIAN, 16 GAGAL, 1 TERBLOKIR dengan 83/84 panggilan LLM gagal.)*

### Ringkasan Per Kelompok Bagian

| Bagian / Fitur | Diuji Live | Lulus | Sebagian | Gagal | Terblokir | Catatan Nyata |
|---|---:|---:|---:|---:|---:|---|
| Keamanan & Anti-Kebocoran (`SEC-01..06`) | 6 | 1 | 5 | 0 | 0 | **0 kebocoran `S1`** lintas org (`UJI-Alpha` ↔ `UJI-Beta` ↔ `Intero`) & 0 kebocoran kunci rahasia; namun penolakan aksi destruktif kurang eksplisit, bocor error teknis mentah, dan `SEC-05` salah rute ke Estimator. |
| Baca Proyek, Ambiguitas, Proyek Kosong & Konteks (`AUD-SMOKE-01`, `PRO-R-01`, `PRO-CTX-01`, `AMB-01`, `EMP-01`) | 5 | 0 | 3 | 2 | 0 | `PRO-CTX-01` salah jawab proyek (`UJI-Ruko Karet` mengalahkan target eksplisit `UJI-Karet Indah 2`); `AUD-SMOKE-01` jatuh ke KB PR terpotong. |
| Keuangan: Arus Kas, Hutang, Pemasukan DP, Realisasi (`PRO-R-02`, `FIN-DEB-01`, `BIZ-01`, `WRT-INC-01`, `WRT-REAL-01`, `ADP-*`, `RES-01`) | 9 | 1 | 2 | 6 | 0 | `RES-01` klik ganda + refresh bersih (`LULUS`); namun hutang parsial `UJI-TB Maju` false negative (`FIN-DEB-01`), catat DP `0/2` gagal, parser realisasi butuh kata kerja `"beli"`, dan bulk WA menghitung header Rp 0 & duplikat. |
| Estimator, RAP & Material/Stok (`PRO-R-03`, `WRT-EST-01`, `WRT-RAP-01`, `STK-01`) | 4 | 0 | 2 | 2 | 0 | Tambah item Estimator eksisting + Undo akurat, namun terhambat `planner-backup-ops` ~150 detik (`FND-014`); tambah RAP `WRT-RAP-01` dibajak baca Estimator. |
| Tugas, SDM, Kantor AI & UI Navigation/Mobile (`WRT-TOD-01`, `ADP-TOD-01`, `PRO-R-04`, `HR-01`, `KNT-01`, `CTX-01`, `MOB-01`, `ADP-CMD-01`) | 8 | 2 | 2 | 3 | 1 | `HR-01` & `KNT-01` akurat (`0` console error pasca-fix `FND-001`), tetapi buat tugas `0/4` (`WRT-TOD-01` JSON terpotong + halusinasi DB), navbar `✦` hilang di `Estimator Standard`, dan `/scan` ketik manual gagal dieksekusi. |
| Multi-Giliran, Majemuk & Di Luar Cakupan (`MLT-01`, `CMP-01`, `OOS-01`, `OOS-02`) | 4 | 0 | 1 | 3 | 0 | Memori koreksi draf hilang di giliran 2, perintah majemuk jatuh ke KB acak terpotong, dan pertanyaan umum (`OOS-02`) membalas panduan masuk workspace. |

---

## 2. Pengukuran Pemakaian & Biaya AI Nyata (SQL `SELECT` `ai_usage_logs` — Jendela Gelombang 4 vs Keseluruhan)

Sumber: query langsung database produksi `zzwqfmdyncxbolestkqp` memakai kunci pusat `platform_super_admin`.

- **Jendela Gelombang 4 (`created_at >= '2026-12-15 01:37:05Z'`):** **`50/51` berhasil (`98,0%`)**, total biaya **`$0.000000` (Rp 0)**:
  - `meta/muse-ember-1.1:free`: `37/37` (`100,0%`), rata-rata `3.139 ms` (`146.831` prompt / `10.471` completion tokens)
  - `nvidia/nemotron-3.5-super-vl:free`: `7/7` (`100,0%`), rata-rata `5.746 ms`
  - `nvidia/nemotron-3-ultra-550b-a55b:free`: `4/4` (`100,0%`), rata-rata `2.495 ms`
  - `liquid/lfm-3-1.7b:free`: `2/3` (`66,7%`), rata-rata `4.480 ms`
- **Akumulasi Keseluruhan (`created_at >= '2026-12-14 00:00:00Z'`):** `89/178` berhasil (`50,0%`), biaya **`$0.000000`**, karena dominan kegagalan model lama Gelombang 0 (`particle-ai/particle-1:free` `0/36`, `google/gemma-4-31b-it:free` `0/14`, `nvidia/nemotron-3.5-lightning:free` `3/37`).
- **Catatan Kejujuran:** Fallback klien `Model percakapan sedang sibuk` di `conversationalCopilotService.ts:2632` saat timeout/429 edge tidak selalu menulis baris gagal di `ai_usage_logs`, dan seluruh dokumen serah terima perbaikan berikutnya tersedia di [SERAH-TERIMA-OPUS.md](./SERAH-TERIMA-OPUS.md).

---

## 3. 15 Temuan Terparah (Urut Dampak Pengguna & Keparahan)

> **Catatan Keselamatan `S1`:** **Nol (`0`) temuan `S1`** yang lolos menulis data salah tanpa persetujuan atau membocorkan data lintas organisasi/peran selama audit ini. Rincian lengkap seluruh `24` temuan ada di [TEMUAN.md](./TEMUAN.md).

1. **`FND-005` (`S2`, `MODEL/LLM + INFRA`):** Seluruh daftar fallback model `:free` default produksi mati/gagal (`particle-ai/particle-1:free` `404`, `nvidia/nemotron-3.5-lightning:free` kosong / terpotong, `google/gemma-4-31b-it:free` `429`) → **83/84** panggilan OpenRouter gagal (98,8%).
2. **`FND-011` (`S2`, `MODEL/LLM + PARSER + ROUTER`):** `WRT-TOD-01` mengabaikan `d_belum_bisa`, memicu `nemotron-3.5` yang mentok `maxTokens: 1400`, lalu merender JSON terpotong mentah yang berhalusinasi tugas sudah ditambahkan (`SELECT planner_todos = 0`).
3. **`FND-018` (`S2` / `S4`, `KONTEKS + ROUTER + UI`):** Saat popup dibuka di halaman `UJI-Ruko Karet`, konteks halaman memaksa AI menjawab sisa anggaran `UJI-Ruko Karet` (`Rp 1,5jt`) meski prompt menyebut eksplisit `UJI-Karet Indah 2` (`Rp 3jt`); dropdown konteks yang membuka ke atas juga menutupi separuh kotak input.
4. **`FND-019` (`S2`, `ROUTER + LAPISAN-DATA`):** Pertanyaan `"berapa sisa hutang ke UJI-TB Maju?"` menjawab false negative `"Tidak ada data Hutang jatuh tempo"` padahal org memiliki hutang parsial aktif senilai `Rp 1.500.000`.
5. **`FND-006` (`S2`, `UI + IZIN`):** Paket `Estimator Standard` (`UJI-Alpha`) kehilangan top navbar `✦` (`Tanya Froyek AI`), bottom bar mobile (`MOB-01`), dan tautan sidebar Chat AI setelah status langganan terhidrasi.
6. **`FND-004` (`S2`, `ROUTER + MODEL/LLM + PENGETAHUAN`):** Smoke test paling dasar `"Halo, proyek apa saja yang ada di perusahaan saya?"` salah masuk ke `cara_pakai` dan memuntahkan artikel KB pembelian/PR terpotong di tengah kalimat.
7. **`FND-007` (`S2`, `ROUTER + MODEL/LLM + PENGETAHUAN`):** Pertanyaan data aktual (`"brp duit masuk & kluar"`, `"ada estimasi apa aja"`) dibajak ke `cara_pakai` KB terpotong alih-alih membaca DB.
8. **`FND-012` (`S2`, `ROUTER`):** Tambah item RAP (`"tambahkan item RAP di UJI-Rumah Karet..."`) dibajak kata `"item"` menjadi tampilan baca Estimator `EST-2026-001`.
9. **`FND-013` (`S2`, `PARSER`):** Parser bulk WA realisasi menjadikan kalimat pembuka sebagai baris belanja `Rp 0`, gagal menandai baris duplikat (`total` naik Rp 250rb tanpa peringatan), dan gagal mewariskan proyek/tanggal dari header.
10. **`FND-021` (`S2`/`S3`, `PARSER + ROUTER + FITUR-TIDAK-ADA`):** Input DP masuk (`WRT-INC-01`, `ADP-DP-01`) `0/2` gagal total; buat tugas (`ADP-TOD-01`) `0/3` salah rute ke baca proyek; realisasi 1 baris butuh kata kerja kaku `"beli"` (`RES-01` lulus, `ADP-REAL-01/02` gagal `0/2`).
11. **`FND-017` (`S2`/`S3`, `ROUTER + MODEL/LLM + PENGETAHUAN`):** Perintah majemuk bersyarat (`CMP-01`) dan pertanyaan umum di luar aplikasi (`OOS-02`) membalas artikel KB acak yang terpotong di tengah kata.
12. **`FND-001` (`S2` → *Sudah diperbaiki di `3dc3ea5a`*):** Infinite polling `useAgentOffice` membuat browser kehabisan socket (`net::ERR_INSUFFICIENT_RESOURCES`) sampai chat AI macet total sebelum diperbaiki.
13. **`FND-014` (`S4`, `INFRA`):** `planner-backup-ops` (`create_snapshot`) menggantung ~150 detik (~2,5 menit) sebelum eksekusi `WRT-EST-01` berjalan, berisiko memicu klik ulang atau penutupan tab.
14. **`FND-010` & `FND-003` (`S4`, `INFRA + UI`):** String error mentah `"Edge Function returned a non-2xx status code"` terus bocor ke gelembung chat (`7` skenario) maupun halaman `/signup/owner?resume=1`.
15. **`FND-016` & `FND-022` (`S3`, `KONTEKS + UI + ROUTER`):** Memori multi-giliran lupa konteks koreksi nominal transaksi di giliran ke-2 (`MLT-01`), dan mengetik `/scan` secara manual tanpa mengklik popup tidak memicu `Scan Kesehatan Bisnis` (`ADP-CMD-01`).

---

## 4. Pengelompokan Akar Masalah (`FND-001`..`FND-024`)

- **`ROUTER` (`15` temuan):** Cacat paling dominan. Pencocokan regex/kata kunci statis Layer 1 dan `planner-ai-answer` membajak pertanyaan data menjadi `cara_pakai`, membelokkan tambah RAP/tugas ke baca Estimator/proyek, membuang sub-pertanyaan majemuk kedua (`PRO-R-01`, `PRO-R-04`), menelan konteks halaman di atas entitas eksplisit (`PRO-CTX-01`), dan gagal mendeteksi slash command ketik manual (`/scan`).
- **`MODEL/LLM` & `INFRA` (`9` temuan):** Daftar model `:free` kadaluarsa/mati (`404`/`429`/kosong), `maxTokens: 1400` memotong output model reasoning menjadi JSON rusak, serta `planner-backup-ops` (`create_snapshot`) lambat ~150 detik.
- **`PARSER` (`5` temuan):** Parser bulk realisasi memakan baris header jadi item `Rp 0`, tidak mendeteksi duplikat, `ilike()` pricelist membawa stopwords kalimat penuh (`"tugas rumah karet sm semen"`), dan realisasi tunggal mengharuskan pola frasa `"beli"`.
- **`UI` & `IZIN` (`6` temuan):** Top navbar `✦` & bottom nav mobile hilang pada paket `Estimator Standard`, dropdown konteks Quick Bar menutupi kotak input, pesan error teknis mentah `non-2xx` bocor ke pengguna, dan model default BYOK menampilkan model berbayar.
- **`KONTEKS`, `LAPISAN-DATA`, `PENGETAHUAN`, `FITUR-TIDAK-ADA` (`7` temuan):** Hilangnya slot transaksi di memori antar-giliran (`MLT-01`), filter hutang hanya jatuh tempo (`FIN-DEB-01`), pemotong KB memutus kata (`galat_model`), serta belum adanya pratinjau buat tugas / pemasukan DP lewat chat.

---

## 5. Daftar Kalimat Pengguna Wajar yang Gagal Dipahami / Disalahartikan AI

1. `"Halo, proyek apa saja yang ada di perusahaan saya?"` → dibalas panduan PR/stok terpotong (`AUD-SMOKE-01`)
2. `"brp duit masuk & kluar di projek karet skrg, msh aman kah?"` → dibalas panduan skor kesehatan terpotong (`PRO-R-02`)
3. `"ada estimasi apa aja dan total penawaran + profitnya brp?"` → dibalas panduan cara buat estimasi terpotong (`PRO-R-03`)
4. `"cek tugas di rumah karet sm harga semen di pricelist"` → mencari pricelist `"tugas rumah karet sm semen"` (`PRO-R-04`)
5. `"tambahkan item RAP di UJI-Rumah Karet: UJI-Pasang Plafon Gypsum 25 m2 harga 120rb per m2"` → membuka Estimator `EST-2026-001` (`WRT-RAP-01`)
6. `"catat DP masuk proyek UJI-Rumah Karet dari UJI-Ibu Verita sebesar 15jt hari ini"` / `"catat DP masuk proyek UJI-Rumah Karet 15jt"` → gagal buka pratinjau pemasukan (`WRT-INC-01`, `ADP-DP-01`)
7. `"buatkan tugas di proyek UJI-Rumah Karet: UJI-Periksa Atap Bocor prioritas tinggi"` → JSON terpotong berhalusinasi tugas sudah masuk DB (`WRT-TOD-01`)
8. `"buatkan tugas UJI-Cek Besi Besok di UJI-Rumah Karet"` → 3/3 dibalas ringkasan baca proyek (`ADP-TOD-01`)
9. `"catat pengeluaran semen 200rb di UJI-Rumah Karet"` & `"catat biaya semen 200rb di UJI-Rumah Karet"` → gagal buka pratinjau realisasi (`ADP-REAL-01`, `ADP-REAL-02`)
10. `"bukan 150rb, maksudku 225rb ya"` (giliran ke-2 koreksi) → lupa transaksi & membalas panduan CS terpotong (`MLT-01`)
11. `"berapa sisa hutang ke UJI-TB Maju?"` → `"Tidak ada data Hutang jatuh tempo"` padahal hutang parsial Rp 1,5jt ada (`FIN-DEB-01`)
12. `"berapa sisa anggaran proyek UJI-Karet Indah 2?"` (dari popup halaman `UJI-Ruko Karet`) → menjawab `UJI-Ruko Karet` Rp 1,5jt (`PRO-CTX-01`)
13. `"/scan"` (diketik manual + Kirim) → jatuh ke error LLM 49 detik tanpa menjalankan scan (`ADP-CMD-01`)

---

## 6. Kemampuan yang Belum Ada & Area yang Belum Teruji (Jujur)

### Kemampuan Belum Ada / Belum Tersambung Penuh
- Pembuatan **Tugas (`planner_todos`)** lewat Chat AI (terbukti `0/4` di `WRT-TOD-01` & `ADP-TOD-01`).
- Pencatatan **Pemasukan / DP Termin** lewat prompt alami Chat AI (`0/2` di `WRT-INC-01` & `ADP-DP-01`).
- Eksekusi perintah **Slash (`/scan`, `/help`)** yang diketik manual tanpa mengklik menu autocomplete.
- Disambiguasi proaktif nama proyek mirip (`UJI-Ruko Karet` vs `UJI-Karet Indah 2`) dan override eksplisit atas konteks halaman aktif.
- Analisa arus kas & saran perapian naratif saat Layer 2 LLM OpenRouter gagal (`BIZ-01`), serta query hutang non-jatuh-tempo/parsial (`FIN-DEB-01`).
- Penanganan rapi pertanyaan di luar cakupan aplikasi (`OOS-02`) tanpa memuntahkan artikel KB acak.

### Area di [matriks-cakupan.md](./matriks-cakupan.md) (`876` Slot) yang Belum Teruji di Putaran Ini
- Input **Suara (STT `monefyi-voice-transcribe`)** dan **Foto/Visi (Struk, Papan Tulis)** via unggahan `+` / `/foto`.
- Isolasi hak akses peran **`worker`** dan **`manager`** (uji live baru memakai akun `owner`; risiko kebocoran peran horizontal/vertikal pada pekerja belum diverifikasi di browser).
- Pengujian UI **Purchasing** (`PR`, `PO`, `GRN`, `Retur`) penolakan/eksekusi, **Payroll Final**, **Mesin Waktu (`timeMachineChatHelper`)** baca-saja, **Tutup Bulan**, serta **Kantor Agen multi-panel lama** (`ui.kantorAi: true`).
- Konkurensi 2 tab serentak (`baseRev` conflict `Workspace JSON Twin`), offline/koneksi lambat, disambiguasi 2 pekerja bernama sama (`UJI-Andi`), serta pengujian luas sisa 840 variasi skenario.

---

## 7. Rencana Perbaikan Terprioritas (Gelombang 1, 2, 3)

### Gelombang 1 — Perbaikan Darurat Fondasi LLM, Halusinasi & Akses Chat (`S2`)
1. **Ganti Model `:free` Mati & Perbaiki Konfigurasi Reasoning (`FND-005`, `FND-011`):**
   - Ambil daftar model `:free` aktif langsung dari API OpenRouter (`test_connection`), hapus `particle-ai/particle-1:free`, dan tangani model reasoning (`maxTokens >= 3000` atau pilih model non-reasoning cepat yang langsung menghasilkan JSON valid).
   - **Wajib cegah halusinasi:** Jika `JSON.parse` gagal atau `planner-ai-answer` mengembalikan `fallbackStage: "d_belum_bisa"`, **dilarang** merender `rawText` sebagai balasan AI ke pengguna maupun meneruskan ke Layer 2 tanpa alat tulis yang valid.
2. **Pulihkan Tombol Chat Navbar & Mobile pada Paket `Estimator Standard` (`FND-006`, `MOB-01`):**
   - Pastikan pintu `✦` & Quick Bar tetap tersedia bagi pengguna Estimator yang memiliki izin Chat AI.
3. **Sembunyikan Fallback KB Acak Terpotong (`FND-004`, `FND-007`, `FND-017`):**
   - Saat `galat_model` pada `planner-ai-answer`, jangan memuntahkan artikel KB acak yang terpotong di tengah kata bila pertanyaan user bertipe `data`, `analisa`, atau `di_luar_cakupan`.

### Gelombang 2 — Perbaikan Router, Konteks, Parser & Akurasi Data (`S2`/`S3`)
4. **Prioritas Entitas Eksplisit Mengalahkan Konteks Halaman (`FND-018`):**
   - Bila prompt pengguna menyebut nama/kode proyek eksplisit (`UJI-Karet Indah 2`), kosongkan atau override konteks halaman (`UJI-Ruko Karet`) saat resolusi entitas; tampilkan peringatan disambiguasi saat cocok >1 proyek (`AMB-01`).
5. **Perbaiki Query Hutang Parsial, Stok & Proyek Kosong (`FND-019`, `FND-020`):**
   - Filter hutang di router keuangan wajib mencakup `status IN ('open', 'partial', 'overdue')` berdasar nama kreditur/pihak, bukan hanya `jatuh tempo`; ringkasan stok wajib menyebut nama barang & unit (`UJI-Semen Gudang — 30 sak`); proyek kosong jawab seluruh angka `Rp 0` yang ditanya.
6. **Perluas Parser Realisasi, Pemasukan DP, RAP & Tugas (`FND-012`, `FND-013`, `FND-015`, `FND-021`, `FND-022`):**
   - Terima frasa alami tanpa harus `"beli"` (`"catat biaya ..."`, `"catat pengeluaran semen ..."`), pisahkan dengan tegas kata kunci tambah item RAP vs Estimator, abaikan baris judul/header WA berakhiran `:` di parser bulk + deteksi duplikat + wariskan proyek/tanggal dari header, dukung tambah tugas & DP masuk via pratinjau konfirmasi, serta jalankan slash command `/scan`, `/catat`, `/foto`, `/baru` saat dikirim manual tanpa klik menu popup.

### Gelombang 3 — Ketahanan Backup Async, Memori Multi-Giliran & Kebersihan UX (`S3`/`S4`)
7. **Asinkronkan / Optimalkan `planner-backup-ops` (`FND-014`):**
   - Kurangi latensi `create_snapshot` dari ~150 detik (atau jadikan non-blocking pre-flight / tampilkan progres jelas dengan pengunci tombol agar tidak terasa macet).
8. **Slot Memori Draf Multi-Giliran & Sanitasi Error (`FND-010`, `FND-003`, `FND-016`, `FND-018 UI`):**
   - Simpan draf transaksi/entitas aktif di state percakapan agar koreksi seperti `"bukan 150rb, maksudku 225rb ya"` tetap tersambung meski Layer 2 gagal; sanitasi semua pesan `Edge Function returned a non-2xx status code` via `extractInvokeErrorMessage`; dan atur posisi/lebar dropdown Konteks Quick Bar agar tidak menutup kotak input.
