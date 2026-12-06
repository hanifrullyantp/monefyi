# Permintaan Data Pemilik — Ekspansi Korpus RAB & Realisasi Proyek Lapangan (Fase F6)

> **STATUS: `MENUNGGU DATA USER`**  
> **Lingkup:** Gerbang Data-Manusia `10` poin (`realisasi-lapangan`) + Ekspansi Korpus Benchmark RAB Nyata (`>= 30` kasus aktif, `>= 12` held-out, `>= 3` kasus `> 90 m²`)  
> **Tanggal Audit:** `2026-12-06` · **Branch / Worktree:** `feat/rab-92-jujur` · **`ujiHash8` Terkunci:** `c9686d15`

---

## Ringkasan Dampak terhadap Skor Kesiapan Otomatis

Mengacu pada skrip penilai beku [`scripts/score-rab-readiness.ts`](../../../scripts/score-rab-readiness.ts) dan laporan skor terkini [`docs/audit/rab-92/SCORE.md`](SCORE.md):

| Kondisi | Skor Saat Ini (F5) | Plafon Maksimal Otomatis | Status `03-R4` & Tier |
|---|---:|---:|---|
| **Saat ini (tanpa 2 gerbang manusia)** | **`66.54 / 100`** (`67 / 100`) | **`85 / 100`** (`humanGateBlockedPoints = 15`) | `03-R4` = **`KRITIS`**, Tier = **`BELUM T1`**, Kategori Realisasi = **`0 / 10`** |
| **Bila `realisasi-lapangan` terpenuhi (`10` poin) + Tier `>= T1`, `seed-live-verified` belum** | — | **`95 / 100`** | Kategori Realisasi = **`10 / 10`** |
| **Bila kedua gerbang manusia terpenuhi (`realisasi-lapangan` + `seed-live-verified`)** | — | **`100 / 100`** | Memungkinkan kelulusan penuh bila metrik akurasi & takeoff memenuhi ambang |

**Ringkasnya:** Tanpa berkas nyata `data/kalibrasi/realisasi-terverifikasi.json` (`>= 5` proyek selesai non-sintetik di `>= 1` daerah yang sama) dan pencapaian **`tierAchieved !== "BELUM T1"`**, skor otomatis engine RAB **terkunci pada plafon maksimal `85 / 100`** (dengan `10` poin penuh dari kategori `5. Realisasi lapangan` bernilai **`0 / 10`**), status tetap **`BELUM T1`**, dan blocker **`03-R4`** pada [`data/readiness/froyek-readiness.json`](../../../data/readiness/froyek-readiness.json) wajib tetap **`KRITIS`** (menahan skor Modul `03` pada ledger di maksimal `74 / 100`, saat ini `64 / 100` `SIAP_TERBATAS`).

---

## Ringkasan Audit Berkas Repositori (`data/`, `docs/`, `scripts/`)

Audit menyeluruh terhadap seluruh direktori `data/`, `docs/`, `scripts/`, dan `modul-rab-arena/src/data/` memastikan fakta berikut (**Aturan A5** — nol fabrikasi data):

1. **`data/kalibrasi/realisasi-terverifikasi.json` tidak ada** (direktori `data/kalibrasi/` belum tersedia). Jumlah proyek realisasi lapangan non-sintetik terverifikasi di repo = **`0` proyek**.
2. **`data/benchmark/rab-nyata/index.json` tidak ada.** Pengindeksan korpus di repo dijalankan dengan memindai langsung `data/benchmark/rab-nyata/rab-*/meta.json` dan `boq.json` (oleh `modul-rab-arena/scripts/validasi-benchmark.ts` dan `backtest.ts`), serta didokumentasikan di [`data/benchmark/rab-nyata/SOURCES.md`](../../../data/benchmark/rab-nyata/SOURCES.md).
3. **Inventaris lengkap `data/benchmark/rab-nyata/` (`29` folder):**
   - **`17` kasus aktif (`status: "aktif"`):** `10` kasus `kalibrasi` + `7` kasus `uji` (seluruhnya lulus `validasi-benchmark.ts` dan berasal dari `12` publikasi ilmiah / tugas akhir *open-access*, bukan proyek kontrak nyata pengguna internal).
   - **`5` folder induk PDF bersama (tanpa `meta.json`, bukan kasus terpisah):** `rab-03-itka-anaya-lombok`, `rab-06-polmed-30-75-medan`, `rab-09-poltekbang-36-pagaralam`, `rab-18-poltekbang-36-samarinda`, `rab-21-pnp-120-padang` (masing-masing hanya menyimpan `source.pdf` induk bagi varian `a` dan `b`).
   - **`7` folder dikecualikan (`status: "dikecualikan"`, tanpa `boq.json`):**
     - **`4` berkas out-of-scope / non-rumah / melebihi batas `300 m²`:**
       1. `rab-02-unsrat-2lt-manado` — Rumah kost 2 lantai, 24 kamar (`~442 m²`), melebihi batas modul rumah tinggal (`CONFIG.maxArea = 300 m²`).
       2. `rab-05-unmas-tabanan` — Rumah dinas khusus `374 m²` (`> 300 m²`) & fokus pembesian kolom/balok.
       3. `rab-11-unsur-struktur` — Gedung perkuliahan Fak. Keperawatan Unsur Cianjur (bukan rumah tinggal, hanya struktur atas).
       4. `rab-16-uajy-2lt` — Gedung perkantoran 3 lantai (`213–768 m²`), bukan rumah tinggal.
     - **`1` berkas parsial (bukan RAB rumah utuh):**
       5. `rab-12-nusaputra-ahsp2022` — Hanya menghitung pekerjaan tanah/pondasi dan pasangan/plesteran dinding.
     - **`2` berkas tertunda karena terkunci autentikasi HTTP `401`:**
       6. `rab-13-pnj-bim-36` — Hanya `Fadhil_Dzaky_A__Naskah_Bagian_1.pdf`; naskah bagian 2 (perhitungan RAB & lampiran rumah tipe `36 m²`) memerlukan login repository PNJ.
       7. `rab-14-tridinanti-prita` — Hanya `BAB_I.pdf`; `BAB II–V` (rumah subsidi Prita Residence 2) memerlukan login repository Tridinanti.
4. **Direktori lain yang diaudit (`data/harga/`, `scripts/fixtures/`, `docs/testing/`, `modul-rab-arena/src/data/seed.ts`):**
   - `data/harga/` berisi data harga daerah `2026-Q4` (`8` SSH Pemda terekstrak, `268` entri di `referensi-draft.json` / `253` non-outlier), `552` entri BPS IKK 2025 (`ikk-2025.json`), dan `16` titik BPS IHPB (`indeks-bahan.json`) — `0` berkas RAB rumah tinggal maupun realisasi lapangan.
   - `scripts/fixtures/accuracy-test-4month/`, `scripts/fixtures/demo-august-2026/`, dan `docs/testing/GOLDEN_DATASET.json` merupakan fixture uji pencatatan keuangan pribadi Monefyi (transaksi & anggaran bulanan), bukan RAB konstruksi.
   - `modul-rab-arena/src/data/seed.ts` hanya berisi `SEED_PROJECTS` dan `SEED_CORRECTIONS` contoh bertanda `source: "seed"`, bukan proyek realisasi nyata.

---

## A. Status & Kekurangan Korpus Benchmark RAB Nyata

### 1. Kondisi Saat Ini Terverifikasi (`17` Kasus Aktif)

> **Catatan Integritas (Aturan A4):** Seluruh `7` kasus pada split `uji` terkunci SHA-256 di [`docs/audit/rab-92/UJI-HASH.json`](UJI-HASH.json) (`ujiHash8 = c9686d15`). Kasus yang ada **tidak boleh dihapus atau digeser** antar split; ekspansi hanya boleh menambah kasus baru (dan membuka batch held-out perluasan terpisah saat korpus baru siap).

| Dimensi Korpus | Kondisi Saat Ini (`17` Aktif) | Target Kelengkapan | Status & Kekurangan |
|---|---|---|---|
| **Total Kasus Aktif** | **`17`** (`10` `kalibrasi` + `7` `uji`) | **`>= 30` kasus aktif** | **Kurang minimal `13` kasus** |
| **Split Held-Out (`uji`)** | **`7`** (terkunci `c9686d15`) | **`>= 12` kasus held-out** | **Kurang minimal `5` kasus** (ditahan di batch perluasan held-out terpisah) |
| **Kelas Luas `<= 45 m²`** | **`11`** (`6` `kalibrasi` + `5` `uji`) | `>= 4` | **TERPENUHI** (dominan studi kasus akademis tipe 28–45 m²) |
| **Kelas Luas `46–90 m²`** | **`4`** (`3` `kalibrasi` + `1` `uji`) | seimbang | Perlu tambahan (`2 lt` & `1 lt`) |
| **Kelas Luas `> 90 m²`** | **`2`** (`1` `kalibrasi` `rab-21a` `120 m²` + `1` `uji` `rab-21b` `120 m²`) | **`>= 3` kasus independen** | **KURANG** (`rab-21a` & `rab-21b` berasal dari 1 PDF Padang yang sama & keduanya `1` lantai; **`0` kasus `> 90 m²` `2` lantai**) |
| **Rumah `2` Lantai** | **`3`** (`rab-01` `78 m²`, `rab-04` `67 m²`, `rab-20` `70 m²`) | bervariasi termasuk `> 90 m²` | Belum ada rumah `2` lantai `> 90 m²` |
| **Cakupan SSH Pemda `2026-Q4`** | **`2 / 17`** (hanya Banjarmasin `rab-07` & `rab-08`) | Lebih banyak di kota ber-SSH lokal | `15 / 17` masih memakai fallback `Ref nasional × IKK BPS 2025` |

### 2. Daftar Profil RAB Tambahan yang Dibutuhkan dari Pemilik (Minimal `13` Berkas)

Agar total korpus mencapai **`>= 30` kasus aktif** (dengan **`>= 5` kasus baru** ditahan ke perluasan held-out sehingga total held-out menjadi **`>= 12`**, serta sisanya `~8` kasus memperkuat split `kalibrasi`), dibutuhkan minimal **`13` berkas RAB rumah tinggal baru (`<= 300 m²`, `1–2` lantai)** yang **lengkap seluruh paket pekerjaannya**:

1. **Rumah Besar `> 90 m²` — Prioritas Utama (minimal `1–2` berkas; sangat disarankan `3–4` berkas independen):**
   - Wajib berbeda sumber dari `rab-21` (Padang `120 m²` `1` lantai).
   - Sangat diutamakan mencakup **rumah tinggal `2` lantai luas `100–250 m²`** (mis. tipe `110 m²`, `140 m²`, `180 m²`, `220 m²`) beserta rincian struktur (pondasi footplat/batu kali, sloof, kolom, balok, plat lantai, tangga) dan arsitektur/MEP.
2. **Rumah Menengah `46–90 m²` (`4–5` berkas):**
   - Campuran `1` lantai dan `2` lantai (tipe `54`, `60`, `70`, `80`, `90 m²`) dengan spesifikasi finishing `standar` dan `menengah`/`premium`.
3. **Rumah Kecil `<= 45 m²` dari Praktik Lapangan / Kontraktor Nyata (`4–6` berkas):**
   - Diutamakan berasal dari proyek kontraktor/developer nyata (bukan hanya latihan akademis) dan berlokasi di daerah yang sudah memiliki SSH `2026-Q4` di repo (`Semarang`, `Yogyakarta`, `Depok`, `Kab. Bandung`, `Cimahi`, `Malang`, `Pontianak`, `Banjarmasin`) agar dapat menguji engine tanpa selisih IKK lintas pulau.
   - *(Opsional)* Jika pemilik memiliki akses ke lampiran lengkap `rab-13-pnj-bim-36` (PNJ) atau `rab-14-tridinanti-prita` (Tridinanti) yang saat ini tertunda `401`, berkas tersebut juga dapat melengkapi kelas `<= 45 m²`.

### 3. Spesifikasi Berkas & Format Data RAB yang Wajib Disertai per Proyek

Untuk setiap dari `>= 13` berkas RAB tambahan, mohon lampirkan:

- **Berkas sumber asli:** PDF terstruktur (teks dapat disalin, bukan hasil pindaian buram) **dan/atau** Excel (`.xlsx` / `.xls` / `.csv`).
- **Rincian BoQ per item pekerjaan (`items[]`) lengkap seluruh paket:** Persiapan, Tanah & Pondasi, Struktur Beton & Besi/Bekisting, Dinding & Plesteran, Lantai, Kusen/Pintu/Jendela, Atap & Plafon, Pengecatan, Sanitair/Plumbing, Listrik/Air Bersih, serta Eksterior bila ada.
  - Kolom per item: `uraian pekerjaan`, `satuan`, `volume`, `hargaSatuan`, dan `jumlah` (total per baris), beserta `rekapPaket` + besaran overhead/profit/PPN jika ada.
- **Metadata proyek:**
  - `lokasi` (Kota/Kabupaten & Provinsi), `tahunHarga` (tahun & bulan harga disusun),
  - `luasBangunanM2` (`<= 300`), `luasTanahM2`, `lantai` (`1` atau `2`), `kamarTidur`, `kamarMandi`, `finishingSetara` (`standar` / `menengah` / `premium`),
  - `jenisDokumen` (`rab_ahsp`, `rab_kontraktor`, atau `komparasi_rab_vs_aktual`).
- **Sangat disarankan (jika ada):**
  - Daftar harga dasar upah & material proyek (`harga-dasar`), serta gambar denah/potongan atau ukuran panjang/tinggi elemen untuk memverifikasi akurasi takeoff volume (`Uji 1`).

---

## B. Syarat Realisasi Proyek Lapangan Nyata (`data/kalibrasi/realisasi-terverifikasi.json`) — GERBANG 10 POIN

Bagian ini adalah **syarat mutlak** untuk membuka gerbang data-manusia `10` poin **`realisasi-lapangan`** pada [`scripts/score-rab-readiness.ts`](../../../scripts/score-rab-readiness.ts#L338-L366) serta menjalankan kalibrasi nyata pada [`modul-rab-arena/src/engine/calibration.ts`](../../../modul-rab-arena/src/engine/calibration.ts).

### 1. Aturan Validasi Otomatis (`score-rab-readiness.ts` baris 338–366 & `backtest.ts` baris 1328–1334)

Skrip penilai resmi memeriksa kondisi berikut secara ketat:

1. **Lokasi berkas wajib:** `data/kalibrasi/realisasi-terverifikasi.json`
2. **Non-sintetik mutlak (`synthetic: false`):**
   - Root JSON tidak boleh memiliki `synthetic: true` maupun `isSynthetic: true` (wajib `synthetic: false`).
   - **Setiap** objek proyek di dalam array `projects` (atau `realisasi`) wajib memiliki `synthetic: false`.
3. **Jumlah & sebaran daerah minimal:**
   - Minimal **`>= 5` proyek nyata yang sudah selesai dibangun** (`projects.length >= 5`).
   - Seluruh `>= 5` proyek berada di **`>= 1` kota/kabupaten yang sama** (`regions.size >= 1` di skrip skor, dan untuk memenuhi syarat kalibrasi wilayah/Tier T3 pada `calibration.ts` / `ORCH-RAB-ENGINE-AKURASI.md`, minimal `5` proyek berasal dari **kota/kabupaten yang sama**, mis. seluruhnya `Kota Yogyakarta` atau `Kota Semarang` atau `Kota Depok`).
4. **Bukti sumber non-kosong:**
   - Setiap proyek wajib mengisi kolom `sumber` dengan rujukan bukti nyata yang dapat diaudit (nomor Kontrak/SPK, rekap realisasi biaya proyek/RAP final, kuitansi/invoice, dan tautan/nama berkas pendukung bila ada).
5. **Pencapaian Tier (`tierAchieved !== "BELUM T1"`):**
   - Di [`scripts/score-rab-readiness.ts#L360-L361`](../../../scripts/score-rab-readiness.ts#L360-L361), poin `10/10` aktif apabila `nonSyntheticProjects && tierAchieved !== "BELUM T1"`.
   - Pada [`modul-rab-arena/scripts/backtest.ts#L1328-L1334`](../../../modul-rab-arena/scripts/backtest.ts#L1328-L1334), status `"T1"` tercapai apabila `skorGabungan >= 80`, `uji.medianAbsPctError <= 12%` (saat ini F5 = `14.73%`), `activeCases >= 10`, dan kecocokan SSH/IKK terpenuhi. Data realisasi lapangan ini digunakan untuk kalibrasi resmi (`calibration.ts`) menuju pencapaian tier kalibrasi lapangan yang jujur.

### 2. Kolom Wajib per Proyek

| Kolom | Tipe | Wajib? | Keterangan & Aturan Engine |
|---|---|---|---|
| `id` | `string` | **Wajib** | ID unik proyek, mis. `"real-yk-001"` |
| `daerah` / `lokasi` | `string` | **Wajib** | Nama Kota/Kabupaten resmi sesuai BPS IKK (mis. `"Kota Yogyakarta"`, `"Kab. Sleman"`, `"Kota Depok"`). Boleh sertakan keduanya atau salah satu (`daerah` / `lokasi`) + `provinsi`. |
| `luasBangunanM2` | `number` | **Wajib** | Luas bangunan terbangun nyata (`m²`, `1 <= luas <= 300`) |
| `lantai` | `number` | **Wajib** | Jumlah lantai (`1` atau `2`) |
| `finishing` | `string` | **Wajib** | Harus salah satu nilai enum engine: `"standar"`, `"menengah"`, atau `"premium"` |
| `tanggalSelesai` | `string` | **Wajib** | Tanggal selesai konstruksi / serah terima (`YYYY-MM-DD`) |
| `rabAwal` | `number` | **Wajib** | Nilai RAB awal / kontrak awal sebelum pelaksanaan (Rupiah penuh) |
| `totalAktual` | `number` | **Wajib** | Total biaya realisasi lapangan aktual setelah proyek selesai (Rupiah penuh) |
| `perPaket` | `object` | **Wajib bila tersedia** | Rincian realisasi aktual per paket (Rupiah) agar `proposeCalibration()` di `calibration.ts` dapat menghitung faktor `perPaket`, `finishing`, `wilayah`, dan `produktivitas`. Gunakan kunci resmi `PACKAGE_LABELS` di `modul-rab-arena/src/data/config.ts`: `persiapan`, `smkk`, `tanah_pondasi`, `struktur`, `dinding`, `lantai`, `kusen`, `atap`, `plafon`, `cat`, `sanitair`, `listrik_air`, `eksterior`, `tampak`, `kitchen`. (Boleh tambahkan `rabAwalPerPaket` jika tersedia.) |
| `sumber` | `string` | **Wajib** | Referensi dokumen bukti nyata: nomor Kontrak/SPK, rekap realisasi akuntansi proyek, invoice/kuitansi akhir, dan path berkas bukti bila disimpan lokal. |
| `synthetic` | `boolean` | **Wajib** | Harus bernilai **`false`** (baik di root maupun di tiap proyek). |

### 3. Template JSON Siap-Salin (`data/kalibrasi/realisasi-terverifikasi.json`)

> **Petunjuk pengisian:** Salin template di bawah ini ke `data/kalibrasi/realisasi-terverifikasi.json`, lalu ganti seluruh placeholder bertanda `ISI_...` dan angka `0` dengan data proyek nyata yang sudah selesai dibangun (minimal `5` proyek pada objek `projects`, dianjurkan seluruh `5` proyek berada di kota/kabupaten yang sama). **Dilarang mengisi angka perkiraan/sintetik.**

```json
{
  "schemaVersion": 1,
  "synthetic": false,
  "isSynthetic": false,
  "catatan": "Data realisasi lapangan non-sintetik proyek rumah tinggal selesai dibangun untuk kalibrasi engine RAB (Gerbang 10 poin).",
  "projects": [
    {
      "id": "real-kota-001",
      "synthetic": false,
      "daerah": "ISI_NAMA_KOTA_KABUPATEN",
      "lokasi": "ISI_NAMA_KOTA_KABUPATEN",
      "provinsi": "ISI_NAMA_PROVINSI",
      "luasBangunanM2": 0,
      "lantai": 1,
      "finishing": "menengah",
      "tanggalSelesai": "YYYY-MM-DD",
      "rabAwal": 0,
      "totalAktual": 0,
      "perPaket": {
        "persiapan": 0,
        "tanah_pondasi": 0,
        "struktur": 0,
        "dinding": 0,
        "lantai": 0,
        "kusen": 0,
        "atap": 0,
        "plafon": 0,
        "cat": 0,
        "sanitair": 0,
        "listrik_air": 0,
        "eksterior": 0
      },
      "sumber": "ISI_NOMOR_SPK_KONTRAK_REKAP_REALISASI_INVOICE"
    },
    {
      "id": "real-kota-002",
      "synthetic": false,
      "daerah": "ISI_NAMA_KOTA_KABUPATEN",
      "lokasi": "ISI_NAMA_KOTA_KABUPATEN",
      "provinsi": "ISI_NAMA_PROVINSI",
      "luasBangunanM2": 0,
      "lantai": 1,
      "finishing": "standar",
      "tanggalSelesai": "YYYY-MM-DD",
      "rabAwal": 0,
      "totalAktual": 0,
      "perPaket": {
        "persiapan": 0,
        "tanah_pondasi": 0,
        "struktur": 0,
        "dinding": 0,
        "lantai": 0,
        "kusen": 0,
        "atap": 0,
        "plafon": 0,
        "cat": 0,
        "sanitair": 0,
        "listrik_air": 0,
        "eksterior": 0
      },
      "sumber": "ISI_NOMOR_SPK_KONTRAK_REKAP_REALISASI_INVOICE"
    },
    {
      "id": "real-kota-003",
      "synthetic": false,
      "daerah": "ISI_NAMA_KOTA_KABUPATEN",
      "lokasi": "ISI_NAMA_KOTA_KABUPATEN",
      "provinsi": "ISI_NAMA_PROVINSI",
      "luasBangunanM2": 0,
      "lantai": 2,
      "finishing": "menengah",
      "tanggalSelesai": "YYYY-MM-DD",
      "rabAwal": 0,
      "totalAktual": 0,
      "perPaket": {
        "persiapan": 0,
        "tanah_pondasi": 0,
        "struktur": 0,
        "dinding": 0,
        "lantai": 0,
        "kusen": 0,
        "atap": 0,
        "plafon": 0,
        "cat": 0,
        "sanitair": 0,
        "listrik_air": 0,
        "eksterior": 0
      },
      "sumber": "ISI_NOMOR_SPK_KONTRAK_REKAP_REALISASI_INVOICE"
    },
    {
      "id": "real-kota-004",
      "synthetic": false,
      "daerah": "ISI_NAMA_KOTA_KABUPATEN",
      "lokasi": "ISI_NAMA_KOTA_KABUPATEN",
      "provinsi": "ISI_NAMA_PROVINSI",
      "luasBangunanM2": 0,
      "lantai": 1,
      "finishing": "menengah",
      "tanggalSelesai": "YYYY-MM-DD",
      "rabAwal": 0,
      "totalAktual": 0,
      "perPaket": {
        "persiapan": 0,
        "tanah_pondasi": 0,
        "struktur": 0,
        "dinding": 0,
        "lantai": 0,
        "kusen": 0,
        "atap": 0,
        "plafon": 0,
        "cat": 0,
        "sanitair": 0,
        "listrik_air": 0,
        "eksterior": 0
      },
      "sumber": "ISI_NOMOR_SPK_KONTRAK_REKAP_REALISASI_INVOICE"
    },
    {
      "id": "real-kota-005",
      "synthetic": false,
      "daerah": "ISI_NAMA_KOTA_KABUPATEN",
      "lokasi": "ISI_NAMA_KOTA_KABUPATEN",
      "provinsi": "ISI_NAMA_PROVINSI",
      "luasBangunanM2": 0,
      "lantai": 2,
      "finishing": "premium",
      "tanggalSelesai": "YYYY-MM-DD",
      "rabAwal": 0,
      "totalAktual": 0,
      "perPaket": {
        "persiapan": 0,
        "tanah_pondasi": 0,
        "struktur": 0,
        "dinding": 0,
        "lantai": 0,
        "kusen": 0,
        "atap": 0,
        "plafon": 0,
        "cat": 0,
        "sanitair": 0,
        "listrik_air": 0,
        "eksterior": 0
      },
      "sumber": "ISI_NOMOR_SPK_KONTRAK_REKAP_REALISASI_INVOICE"
    }
  ]
}
```

---

## C. Checklist Tindak Lanjut Pemilik & Verifikasi Setelah Data Masuk

1. **Unggah minimal `13` berkas RAB rumah tinggal lengkap** (PDF/Excel + BoQ per item, termasuk minimal `1–2` rumah `> 90 m²` yang idealnya `2` lantai) untuk diekstrak ke `data/benchmark/rab-nyata/` (dengan `>= 5` ditahan sebagai perluasan held-out terpisah tanpa mengubah `UJI-HASH.json`).
2. **Buat dan isi `data/kalibrasi/realisasi-terverifikasi.json`** dengan **`>= 5` proyek nyata selesai dibangun** di **`>= 1` kota/kabupaten yang sama** memakai template di Bagian B.3, disertai bukti kontrak/SPK/invoice/rekap realisasi biaya pada kolom `sumber`.
3. **(Terpisah — Gerbang Manusia `5` poin `seed-live-verified`):** Eksekusi [`scripts/supabase-seed-rab-prices.sql`](../../../scripts/supabase-seed-rab-prices.sql) di SQL Editor Supabase live dan buat berkas verifikasi `docs/audit/rab-92/SEED-LIVE-VERIFIED.json` dengan `"verifiedByOwner": true`.
4. **Jalankan verifikasi sesudah data masuk:**
   ```bash
   cd modul-rab-arena && ./node_modules/.bin/tsx scripts/validasi-benchmark.ts
   cd modul-rab-arena && ./node_modules/.bin/tsx scripts/backtest.ts --mode=full --verify-uji-hash
   npx tsx scripts/score-rab-readiness.ts --verify --check-no-regression
   ```
