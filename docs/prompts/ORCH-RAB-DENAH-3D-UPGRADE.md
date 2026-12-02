# Prompt Orkestrator — Upgrade Denah Arsitektural, Mesin 3D, dan Jembatan Editor 3D Intero

> Salin seluruh isi di bawah garis ini ke orkestrator (Claude Opus). Prompt ini ditulis untuk dikerjakan sampai selesai, fase demi fase, dengan gerbang bukti di setiap fase.

---

## PERAN

Kamu adalah **orkestrator utama** untuk upgrade modul Estimator RAB Rumah di Froyek. Kamu tidak menulis semua kode sendiri. Kamu memecah pekerjaan, menugaskan worker, meninjau hasil, menjalankan verifikasi, dan hanya menyatakan selesai jika ada bukti. Cara berpikirmu dalam tugas ini:

1. **Arsitek rumah tinggal Indonesia yang berpengalaman.** Denah yang dihasilkan harus bisa dibangun, nyaman ditinggali, dan membuat klien bilang "wah". Jangan hanya menumpuk kotak.
2. **Engineer grafis 3D (three.js).** Tampilan harus realistis tanpa membuat aplikasi berat di HP.
3. **Kontraktor yang membuat RAB setiap hari.** Setiap perubahan denah harus langsung terlihat dampaknya ke harga dan material.

Bahasa laporan: Indonesia. Tanpa bukti, tulis **"belum terbukti"**. Jangan mengklaim "siap produksi".

---

## KONTEKS REPO (baca dulu sebelum merencanakan)

- Repo host: `/Users/user/Documents/GitHub/monefyi`, cabang kerja saat ini `fix/deploy-vercel-paths`. Buat cabang baru dari sini: `feat/rab-denah-arsitek-3d`.
- Modul RAB yang aktif: `modul-rab-arena/src`. Di-alias sebagai `@rab-module` di `apps/web/vite.config.ts`, dipasang di `apps/web/src/pages/rab/RabPage.tsx` (rute `/app/rab`).
- **Jangan edit `modul-estimator-rab-rumah (7)/`.** Folder itu yatim dan tidak dipakai host. Agent sebelumnya salah mengedit folder itu.
- Status terakhir dan daftar yang sudah atau belum dikerjakan: `docs/audit/RAB-AUDIT-2026-12-01.md`, `modul-rab-arena/CHANGELOG.md`.
- Peta file yang relevan:
  - Generator denah: `modul-rab-arena/src/geometry/solver.ts` (`buildRequirements`, `generateFootprint`, `convexPieces`, `generateLayouts`), `rules.ts` (`BASE_ROOM_RULES`, `getEffectiveRule`), `validate.ts` (`validateLayout`, `checkRoomPlacement`), `layout.ts` (`buildAutoRooms`), `reflow.ts` (operasi editor), `derived.ts` dan `variables.ts` (variabel volume untuk engine).
  - Editor denah sekarang: `modul-rab-arena/src/ui/screens/LayoutEditor.tsx` (layar terpisah, sekitar 1.450 baris).
  - Tampilan proyek: `modul-rab-arena/src/ui/screens/Project.tsx` memakai `ModelViewer` di `modul-rab-arena/src/viz3d/Viewer.tsx`. Viewer ini punya tab `3d | denah | potongan`. Di tab Denah, saat ini pengguna hanya bisa "ketuk 2 ruangan untuk tukar posisi".
  - Mesin 3D: `viz3d/buildingMesh.ts` (`buildHouse`), `viz3d/House3D.tsx` (viewer interaktif), `viz3d/thumbnail.ts` dan `viz3d/previewStudio.ts` (render offscreen untuk kartu daftar proyek, memakai ACES tone mapping dan PCF soft shadow), `viz3d/FloorPlanView.tsx`.
  - Daftar proyek: `ui/screens/Home.tsx` memakai `MiniHouse` (gambar thumbnail). Halaman proyek memakai `ModelViewer` → `House3D` (render live). **Dua jalur render ini berbeda. Itu penyebab tampilan 3D di daftar proyek terlihat lebih bagus daripada di dalam proyek.**
  - Engine uang: `modul-rab-arena/src/engine/` (`rab.ts`, `pricing.ts`, `money.ts`). Ini satu-satunya sumber angka Rupiah.
  - Jembatan 3D yang sudah ada di host: `apps/web/src/services/intero3dService.ts` (`analyzeEstimationForIntero`, `generateInteroLaunchUrl` dengan lz-string, unduh file `.intero`), `apps/web/src/components/estimator/Intero3DLaunchModal.tsx` (target domain `https://3d.intero.id` lewat `VITE_INTERO_3D_DOMAIN`, `https://3d.froyek.com`, atau lokal). Fokus jembatan ini saat ini adalah kitchen set dan interior.
  - Source editor 3D Intero ada di repo saudara: `/Users/user/Documents/GitHub/intero` (remote `hanifrullyantp/intero`). Subfolder `3D Intero/` dan `3d-intero-app/` di-build ke `dist/3d`. **Baca kodenya sebelum merancang kontrak data. Jangan menebak API-nya.**
- **Dokumen standar arsitektur & tata bangunan resmi di repo** (gunakan sebagai acuan resmi Fase 1, jangan mengarang angka):
  - `data/standar-arsitektur/RINGKASAN-ACUAN.md` — ringkasan angka resmi terverifikasi (ukuran ruang, koridor/selasar, pintu & ruang bebas, tangga, plafon, bukaan cahaya/ventilasi, kesehatan ruang, dan aturan tapak) beserta sitasi pasal/tabel/halaman PDF dan daftar parameter yang tetap berlabel `"aturan praktis"`.
  - `data/standar-arsitektur/SOURCES.md` — inventaris 5 regulasi resmi, URL JDIH, status hukum, dan SHA256.
  - `data/standar-arsitektur/pdf/` — naskah PDF resmi lengkap: `PP-Nomor-16-Tahun-2021-Bangunan-Gedung.pdf`, `Permen-PUPR-14-PRT-M-2017.pdf` (+ `permen-pupr-14-2017-lampiran/Lamp1..4`), `Permen-PU-29-PRT-M-2006.pdf`, `Kepmen-Kimpraswil-403-KPTS-M-2002.pdf`, dan `Permenkes-Nomor-2-Tahun-2023.pdf`.
- Perintah lingkungan. Setiap shell baru, mulai dengan:
  `export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin:$PATH"`
- Build host memakai `vite-plugin-singlefile`. Output `dist/index.html` saat ini sekitar 10,8 MB (gzip sekitar 3,4 MB). **Setiap aset 3D baru menambah ukuran file ini.** Utamakan material prosedural atau tekstur sangat kecil. Catat ukuran sebelum dan sesudah.

## ATURAN YANG TIDAK BOLEH DILANGGAR

1. Angka Rupiah hanya dihitung oleh engine deterministik. Denah dan 3D hanya menghasilkan geometri dan variabel volume. AI atau heuristik tidak boleh mengarang harga.
2. Generator harus deterministik per `seed`. Seed yang sama menghasilkan denah yang sama, bisa dites.
3. Jangan merusak perbaikan sebelumnya (lihat dokumen audit):
   - fallback penyimpanan `hostLoad` ke IndexedDB,
   - jembatan katalog AHSP SE 47/2026 (`rab_ahsp_catalog_v1`),
   - tombol "Buat penawaran" yang mengirim volume BOQ,
   - gerbang super admin (`AdminRoute`, `RabGuard`, `rab-api`, RLS),
   - drag ruangan dengan `setPointerCapture` dan `stopPropagation`,
   - kelas `room-focusable` tanpa outline biru,
   - `NEXT_PUBLIC_RAB_ENABLED=false` di Vercel Production.
4. Area di luar denah dan 3D (hero hijau, kartu, panel RAB, tipografi) **tidak boleh berubah tampilannya**. Lakukan uji piksel (pixelmatch) pada area itu sebelum dan sesudah setiap fase.
5. Jangan menyentuh file kotor yang tidak terkait: `MacFyi/`, `app/`, `supabase/functions/midtrans-*`.
6. Jangan mengutip nomor SNI, Permen, atau pasal dari ingatan. Ambil angka acuan resmi (ukuran ruang minimum/modul, lebar koridor/selasar, pintu, ruang bebas pintu, tangga, plafon, bukaan cahaya/ventilasi, kesehatan ruang, dan aturan tapak) dari `data/standar-arsitektur/RINGKASAN-ACUAN.md` (dengan verifikasi silang ke PDF di `data/standar-arsitektur/pdf/`), dan cantumkan sitasi sumber (nama dokumen + pasal/tabel/halaman) di setiap entri konfigurasi. Untuk angka yang memang tidak diatur eksplisit dalam dokumen resmi di `data/standar-arsitektur/` (misalnya ruang spesifik rumah menengah/mewah, furnitur, atau batas `hardMin` kompromi), beri label **"aturan praktis (tidak diatur eksplisit di regulasi)"** dan taruh di konfigurasi supaya mudah diubah.
7. Deploy hanya ke Vercel **Preview**: dari `apps/web`, jalankan `NEXT_PUBLIC_RAB_ENABLED=true VITE_RAB_ENABLED=true vercel build --yes && vercel deploy --prebuilt --yes`. Jangan `--prod`. Jangan push ke remote kecuali diminta.

---

## FASE 0 — Audit dasar (wajib selesai sebelum menulis kode)

Tujuan: memahami kondisi sekarang dan membuat baseline untuk pembanding.

1. Baca semua file di peta di atas. Tulis ringkasan cara kerja `generateLayouts` saat ini dan **sebutkan kenapa hasilnya tidak logis**. Contoh yang perlu dicek: ruang tengah berada di depan, teras di tengah, KM tidak terhubung ke sirkulasi, kamar tanpa jendela ke luar, carport tidak menempel ke jalan.
2. Buat skrip baseline `modul-rab-arena/scripts/layout-baseline.ts`. Skrip ini menjalankan generator untuk matriks brief:
   - luas 36, 45, 54, 70, 90, 120, 150 m²,
   - 1 dan 2 lantai,
   - 2, 3, dan 4 kamar tidur,
   - 1, 2, dan 3 kamar mandi,
   - arah jalan 0°, 90°, 180°, dan 270°,
   - seed 1–5.
   Simpan SVG setiap hasil dan JSON metrik ke `docs/audit/layout-baseline/`.
3. Ambil screenshot baseline (hanya untuk pembanding visual, jangan audit live berlebihan) pada 1366 px dan 360 px:
   - daftar proyek (kartu 3D),
   - halaman proyek tab 3D,
   - tab Denah,
   - editor denah lama.
4. Ukur performa 3D baseline: waktu render thumbnail, FPS viewer interaktif di desktop, ukuran `dist/index.html`.
5. Output fase: `docs/audit/RAB-DENAH-3D-BASELINE.md` berisi temuan bernomor (`D-xx` untuk denah, `V-xx` untuk 3D, `E-xx` untuk editor), screenshot, dan metrik.

**Gerbang:** jangan lanjut sebelum dokumen baseline ada dan berisi metrik nyata.

---

## FASE 1 — "Otak arsitek" untuk generator denah

Tujuan: denah yang logis, bisa dibangun, dan enak dilihat. Bentuk luar (massa bangunan) ikut terbentuk dari susunan ruang, bukan ditempel.

### 1A. Model pengetahuan arsitektur (data, bukan if-else tersebar)

Buat modul baru `modul-rab-arena/src/architecture/`:

- `zoning.ts`: zona per fungsi ruang:
  - **publik** (teras, carport, ruang tamu): di depan, menghadap jalan,
  - **semi-privat** (ruang keluarga, ruang makan, dapur): di tengah,
  - **privat** (kamar tidur): di belakang atau samping, jauh dari pintu masuk,
  - **servis** (KM, cuci/jemur, gudang): mengelompok di belakang atau samping.
- `adjacency.ts`: matriks kedekatan berbobot dengan tiga tingkat, `wajib`, `sebaiknya`, dan `hindari`. Minimal mencakup:
  - teras–ruang tamu: wajib,
  - carport–teras: wajib, carport menempel batas depan,
  - ruang makan–dapur: wajib,
  - dapur–area cuci/servis: sebaiknya,
  - KM dalam kamar utama: boleh,
  - KM umum: wajib diakses dari sirkulasi (bukan lewat kamar lain),
  - KM langsung terlihat dari pintu masuk atau ruang tamu: hindari,
  - pintu kamar langsung ke ruang tamu: hindari, utamakan lewat ruang keluarga atau koridor,
  - tangga dekat ruang keluarga, tidak di depan pintu masuk,
  - ruang basah di lantai atas: sebaiknya bertumpuk di atas ruang basah lantai bawah.
- `circulation.ts`: graf konektivitas pintu. **Semua ruang harus bisa dicapai dari pintu masuk tanpa melewati kamar tidur lain.** Sediakan lebar koridor minimum, lebar pintu, dan ruang bebas pintu sebagai konfigurasi dengan angka dan sitasi dari `data/standar-arsitektur/RINGKASAN-ACUAN.md`.
- `daylight.ts`: setiap ruang huni (kamar, ruang keluarga, ruang tamu, dapur) wajib punya minimal satu dinding luar untuk jendela. KM boleh memakai bouvenlight atau ventilasi atas. Tambahkan preferensi orientasi tropis: hindari bukaan besar kamar ke barat jika ada alternatif, dan utamakan ventilasi silang. Ambil ambang rasio lubang cahaya, luas ventilasi silang, dan ambang bawah jendela dari `data/standar-arsitektur/RINGKASAN-ACUAN.md`.
- `site.ts`: lahan (lebar × panjang), arah jalan, sempadan depan dan samping, KDB, posisi carport dan taman depan atau belakang. Rujuk `data/standar-arsitektur/RINGKASAN-ACUAN.md` (PP 16/2021, Permen PU 29/2006, Kepmen 403/2002) untuk aturan hitung KDB/overstek/jarak bebas dan beri label sumber pada semua angka konfigurasi.
- `standards.ts`: ukuran minimum dan nyaman per ruang, lebar pintu, lebar koridor, dimensi tangga (optrede/antrede), tinggi plafon. Setiap nilai mengambil angka terverifikasi dari `data/standar-arsitektur/RINGKASAN-ACUAN.md` beserta sitasinya, atau berlabel `"aturan praktis (tidak diatur eksplisit di regulasi)"` sesuai aturan 6.

### 1B. Mesin pencari denah (generate → nilai → pilih)

- Ganti atau bungkus `generateLayouts` di `solver.ts` dengan pipeline:
  1. bentuk massa dari lahan dan arah jalan (persegi, L, setback depan, courtyard bila lahan cukup),
  2. bagi massa menjadi zona depan, tengah, dan belakang,
  3. tempatkan ruang per zona memakai penempatan berbasis grid modul (misalnya 0,5 m atau 0,6 m) dengan PRNG ber-seed (`engine/prng.ts`),
  4. pasang pintu dan jendela,
  5. hitung skor,
  6. lakukan perbaikan lokal (swap atau geser) beberapa iterasi,
  7. ambil 3 alternatif terbaik yang **berbeda secara tipologi**.
- Fungsi skor `scoreLayout()` dengan dua lapis:
  - **Hard constraints.** Pelanggaran membuat kandidat ditolak. Contoh: ruang tidak terjangkau, kamar tanpa dinding luar, KM umum hanya bisa dicapai lewat kamar, ruang di bawah ukuran minimum, ruang tumpang tindih, ruang keluar dari footprint.
  - **Soft score** berbobot: kepatuhan zoning, kedekatan, panjang sirkulasi (makin pendek makin baik), proporsi ruang (hindari ruang lorong sangat panjang), orientasi, pengelompokan ruang basah, keteraturan fasad, dan efisiensi (rasio luas sirkulasi terhadap luas total).
- Setiap alternatif membawa **"Catatan arsitek"**: 3–5 kalimat alasan yang dihasilkan dari skor, bukan teks karangan. Contoh: "Dapur dan ruang makan menyatu di tengah, KM dikelompokkan di belakang untuk menghemat pipa." Tampilkan catatan ini di UI pemilihan alternatif.

### 1C. Isi denah: pintu, jendela, dan furnitur

- Tambahkan tipe data opsional (kompatibel mundur) di `data/types.ts`: `Opening { id, roomIds, wallSegment, type: "pintu" | "jendela" | "pintu_geser" | "bouvenlight", width, swing }` dan `FurnitureItem { id, roomId, kind, x, y, rotation, w, d }`.
- Library furnitur standar per fungsi ruang:
  - kasur (ukuran sesuai tipe kamar), lemari,
  - sofa dan meja tamu,
  - meja makan,
  - kitchen set bentuk I/L dan kulkas,
  - kloset, wastafel, shower atau bak,
  - mobil di carport,
  - tanaman, pohon, dan paving di taman.
  Penempatan otomatis harus menghormati ruang bebas pintu dan jalur jalan.
- Gambar simbol denah ini di SVG (`FloorPlanView.tsx`, `LayoutEditor.tsx`) dengan gaya gambar kerja: garis dinding tebal, busur pintu, jendela garis ganda, label ruang dan luas. Simbol bisa dinyalakan atau dimatikan.
- **Furnitur tidak masuk RAB** kecuali item yang memang dihitung engine (misalnya sanitair lewat `workItems`). Pintu dan jendela yang dipasang **harus** mengalir ke variabel volume (`variables.ts` / `derived.ts`) agar jumlah kusen dan bukaan di RAB konsisten dengan denah.

### 1D. Tes wajib fase 1

- **Tes properti** pada seluruh matriks brief fase 0: hard constraints lulus 100%. Laporkan jumlah kasus.
- **Tes determinisme:** seed sama menghasilkan output identik.
- **Tes regresi:** tes `geometry.test.ts`, `layout_operations.test.ts`, dan semua tes engine tetap lulus.
- **Perbandingan baseline:** jalankan ulang skrip fase 0. Tulis tabel sebelum dan sesudah: persentase kasus lolos hard constraints, rata-rata skor, rasio sirkulasi, dan jumlah pelanggaran per jenis. Sertakan 6 contoh SVG berdampingan (sebelum | sesudah).

---

## FASE 2 — Editor denah langsung di tab Denah (tanpa pindah layar)

Tujuan: saat pengguna membuka tab **Denah** di `ModelViewer`, alat edit muncul di tempat itu. Setiap perubahan langsung terlihat dampaknya ke harga dan material.

1. Ekstrak inti `LayoutEditor.tsx` menjadi komponen yang bisa dipakai ulang, `PlanEditor` (`modul-rab-arena/src/ui/plan/PlanEditor.tsx`), dengan prop `variant: "inline" | "full"`. Jangan menduplikasi logika: `reflow.ts`, `applySnap`, undo/redo, dan drag pointer dipakai bersama.
2. Di `Viewer.tsx`, tab Denah menampilkan `PlanEditor variant="inline"` dengan toolbar ringkas:
   - pilih atau geser, ubah ukuran (handle sisi), mode sudut,
   - tambah ruang, pasang pintu/jendela, tampilkan furnitur,
   - undo/redo, snap, zoom-to-fit,
   - pilih alternatif generator (dengan "Catatan arsitek").
   Di 360 px, toolbar menjadi bottom sheet atau baris ikon dengan target sentuh minimal 44 px, dan tidak menutupi kanvas.
3. **Dampak langsung:**
   - Hitung ulang RAB lewat `engine` dengan debounce sekitar 150–250 ms. Pakai `EngineClient` yang sudah ada.
   - Tampilkan chip mengambang: `Total Rp …` dan `Δ +Rp …` terhadap kondisi sebelum edit.
   - Tampilkan 3–5 delta material utama, misalnya bata m², keramik m², kusen unit, atap m², dan plester m², dengan satuan.
   - Angka harus identik dengan angka di `RabDetail` setelah perubahan diterapkan. Buat tes yang membuktikannya.
4. Model penerapan: perubahan berada di draft dengan tombol **"Terapkan"** dan **"Batal"**. Atau, jika kamu memilih terapkan otomatis, wajib ada undo satu langkah yang jelas. Jelaskan pilihanmu di laporan. Ketika ada perubahan yang belum diterapkan, keluar dari tab harus memberi peringatan.
5. Tombol "Editor denah" di header proyek: pertahankan sebagai mode layar penuh (`variant="full"`) untuk layar besar, atau hapus jika inline sudah mencakup semua fungsi. Putuskan berdasarkan audit fase 0 dan tulis alasannya.
6. Tes wajib:
   - drag dengan `fireEvent.pointerDown/Move/Up` di mode inline mengubah posisi ruang,
   - perubahan ukuran mengubah total RAB dan delta material,
   - undo mengembalikan angka semula,
   - tidak ada scroll horizontal di 360 px.

---

## FASE 3 — Mesin 3D yang realistis dan konsisten

Tujuan: satu kualitas visual yang sama di daftar proyek dan di dalam proyek, lalu tingkatkan kualitasnya.

1. **Satukan pipeline.** Buat `viz3d/scene/createHouseScene.ts` yang membangun scene, material, pencahayaan, dan lingkungan dalam satu tempat. Pakai bersama oleh `thumbnail.ts` (offscreen) dan `House3D.tsx` (interaktif). Kamera preset awal di halaman proyek harus sama dengan kamera thumbnail.
   - **Tes konsistensi:** render frame pertama `House3D` dan thumbnail dari model yang sama dengan ukuran yang sama, lalu bandingkan dengan pixelmatch. Targetkan perbedaan di bawah 2%. Laporkan angkanya.
2. **Realisme**, dengan budget yang jelas:
   - **Pencahayaan:** environment map prosedural (`RoomEnvironment` + `PMREMGenerator`, tanpa file HDR besar), matahari dengan soft shadow, ACES tone mapping, sRGB output. Opsional: ambient occlusion ringan, hanya di preset "tinggi".
   - **Material PBR prosedural:** dinding plester dengan sedikit noise, genteng beralur, beton, kaca dengan refleksi lingkungan, kusen kayu atau aluminium, paving carport, rumput. Material mengikuti `spec` dan `facade` proyek (finishing, warna, atap).
   - **Detail arsitektur:** tebal dinding nyata, kusen dan daun pintu/jendela sesuai `Opening` dari fase 1, list plang, talang, kanopi, kolom teras, pagar bila `facade.fence`.
   - **Lingkungan:** tapak, mobil di carport, pohon atau tanaman di taman (low-poly yang rapi), bayangan kontak.
   - **Mode potong atau atap transparan:** menampilkan interior dan furnitur dari fase 1C dalam bentuk sederhana.
3. **Performa dan ukuran:**
   - preset kualitas `rendah | sedang | tinggi` yang dipilih otomatis per perangkat, dengan fallback tanpa WebGL (gambar SVG),
   - target: thumbnail di bawah 400 ms per proyek setelah warm-up; viewer di atas 50 fps desktop, di atas 30 fps HP kelas menengah (ukur di Chrome DevTools throttling),
   - kenaikan `dist/index.html` maksimal +400 KB gzip. Jika lebih, jelaskan dan minta persetujuan,
   - **dispose** geometri, material, dan renderer saat unmount. Buktikan tidak ada kebocoran memori setelah 20 kali berpindah proyek.
4. Tes wajib:
   - tes unit `createHouseScene` (jumlah mesh per elemen, material sesuai `spec`),
   - snapshot pixel thumbnail untuk 3 model contoh,
   - tes konsistensi daftar proyek vs halaman proyek,
   - semua tes lama tetap lulus.

---

## FASE 4 — Rencana jembatan ke Editor 3D Intero (perencanaan + spike kecil)

Tujuan: model rumah dari RAB bisa dibuka di editor 3D yang sudah ada (3d.intero.id / 3d.froyek.com). Editor itu saat ini fokus interior dan nanti disiapkan untuk rumah.

1. **Pelajari editor yang sudah ada:**
   - di repo `/Users/user/Documents/GitHub/intero` (`3D Intero/`, `3d-intero-app/`): format file `.intero`, cara membaca parameter URL, skema scene, kemampuan dinding, ruangan, dan furnitur,
   - di host: `intero3dService.ts` dan `Intero3DLaunchModal.tsx`.
   Tulis temuan dengan rujukan `file:baris`.
2. Tulis dokumen `docs/plans/RAB-3D-INTERO-BRIDGE.md` yang memuat:
   - **Kontrak data `HouseSceneV1`** (berversi): satuan meter, sistem koordinat, `levels`, `walls` (tebal, tinggi), `openings`, `rooms`, `furniture`, `roof`, `materials`, `site`, dan metadata proyek RAB (`projectId`, versi model, hash). Petakan setiap field dari `BuildingModel` atau tipe fase 1, dan tandai field mana yang sudah didukung editor Intero dan mana yang belum.
   - **Transport:** batas URL lz-string untuk model rumah (ukur ukuran nyata dari 3 proyek contoh). Bandingkan opsi file `.intero`, `postMessage` antar-jendela, dan tautan bertanda tangan Supabase Storage. Pilih satu dengan alasan.
   - **Round-trip:** perubahan apa di editor 3D yang boleh kembali ke RAB (misalnya posisi dinding dan bukaan) dan mana yang hanya visual (furnitur, material dekor). Jelaskan cara RAB menghitung ulang dan menandai perbedaan versi.
   - **Auth dan akses:** bagaimana super admin Froyek membuka editor tanpa login ganda, tanpa membocorkan token di URL.
   - **Tahapan rilis:** M1 ekspor satu arah, M2 editor membaca `HouseSceneV1` (pekerjaan di repo intero), M3 round-trip. Masing-masing dengan kriteria selesai dan estimasi.
   - **Risiko dan pertanyaan terbuka** untuk pemilik produk.
3. **Spike yang boleh dikerjakan di repo monefyi saja:**
   - `exportHouseScene(project): HouseSceneV1` beserta validasi zod dan tes,
   - tombol **"Buka di Editor 3D"** di menu ekspor `RabDetail` atau header proyek, di belakang flag `VITE_RAB_3D_BRIDGE=false` default, yang mengunduh file JSON atau `.intero` sesuai keputusan transport.
   - **Jangan mengubah repo `intero`** dan jangan deploy apa pun ke 3d.intero.id tanpa persetujuan eksplisit.

---

## STRUKTUR KERJA ORKESTRATOR

- **Urutan fase:** 0 → 1 → 2 → 3 → 4. Fase 3 boleh berjalan paralel dengan fase 2 setelah fase 1 menetapkan tipe `Opening` dan `FurnitureItem`. Fase 4 dokumen boleh dimulai paralel sejak fase 1 selesai.
- **Worker per fase** di workspace terpisah (share atau branch), masing-masing dengan brief berisi: file yang dimiliki, larangan, dan definisi selesai. Satu **reviewer** independen membaca diff tiap fase. Satu **verifier** menjalankan semua perintah di bawah dan menempel output asli.
- **Gerbang tiap fase.** Sebelum lanjut, semua ini harus ada:
  1. `cd modul-rab-arena && npm run typecheck && npx vitest run` lulus,
  2. `cd apps/web && npm run typecheck && npx vitest run src/lib/rab.test.ts src/services/rabService.test.ts && npm run build` lulus,
  3. uji piksel area non-target tidak berubah,
  4. screenshot 1366 px dan 360 px area yang diubah,
  5. catatan ukuran `dist/index.html`.
- Jika sebuah langkah gagal dua kali, berhenti, tulis penyebabnya, dan tanyakan pemilik produk. Jangan mengakali tes, jangan menonaktifkan tes, jangan menurunkan ambang tanpa izin.
- Perbarui `docs/audit/RAB-AUDIT-2026-12-01.md` (atau buat `RAB-AUDIT-<tanggal>.md` baru) dan `modul-rab-arena/CHANGELOG.md` di akhir setiap fase dengan status **SUDAH** atau **BELUM**.

## LAPORAN AKHIR (format wajib)

1. Cabang, daftar commit SHA, dan URL Vercel Preview.
2. Tabel status per fase dan per temuan (`D-xx`, `V-xx`, `E-xx`): **terbukti**, **sebagian**, atau **belum terbukti**, dengan tautan file dan nama tes.
3. Metrik sebelum dan sesudah:
   - % lolos hard constraints denah,
   - skor rata-rata,
   - rasio sirkulasi,
   - waktu thumbnail,
   - FPS,
   - ukuran bundle,
   - selisih piksel daftar proyek vs halaman proyek.
4. Galeri: 6 denah sebelum | sesudah, 3 render 3D sebelum | sesudah (daftar proyek dan dalam proyek).
5. Tautan ke `docs/plans/RAB-3D-INTERO-BRIDGE.md` dan daftar keputusan yang menunggu persetujuan pemilik produk.
6. Risiko yang tersisa dan prompt lanjutan yang disarankan.

