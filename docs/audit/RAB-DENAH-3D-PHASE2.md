# Fase 2 — Editor Denah Inline & Dampak RAB Real-time

## Keputusan Arsitektur

### 1. Ekstraksi Logika Bersama (`usePlanEditor.ts` & `PlanEditor.tsx`)
Seluruh state draf (`rooms`, `levels`, `openings`, `furniture`, `seed`, `typology`), undo/redo (`past`/`future` hingga 100 langkah), pointer gesture (`setPointerCapture`, `stopPropagation`, ambang gerak 4 px), `applySnap`, reflow geometri (`reflow.ts`), pemasangan pintu/jendela pada dinding, toggle simbol & furnitur, serta generator alternatif dipusatkan di `modul-rab-arena/src/ui/plan/usePlanEditor.ts` dan `PlanEditor.tsx` dengan prop `variant: "inline" | "full"`.

### 2. Alasan Mempertahankan Tombol "Editor denah" (`variant="full"`)
- **Mode `inline`** di tab **Denah** `ModelViewer` dioptimalkan untuk iterasi cepat di konteks proyek: pengguna dapat menggeser ruang, menarik sisi, mengubah sudut, menambah ruang/bukaan, atau memilih alternatif generator sambil melihat kartu total RAB dan spesifikasi tanpa berpindah layar.
- **Mode `full`** (`Editor denah` di header `Project.tsx`) dipertahankan untuk pekerjaan tata letak mendalam di layar penuh: panel kanan khusus *Peringatan & Saran* satu-ketuk (maks. 3 peringatan aktif), inspektor ukuran numerik Lebar × Panjang, kontrol *Perluas Bangunan* & *Salin L1 ke L2*, serta perbandingan visual 3 tipologi sekaligus tanpa memadati kartu viewer `300–380 px`.
- Keduanya berbagi 100% hook dan komponen yang sama tanpa duplikasi logika.

### 3. Alasan Model Penerapan DRAFT (`Terapkan` / `Batal` + Guard Draf Kotor)
- Eksplorasi tata letak (drag/resize/ganti tipologi) sering bersifat eksperimental; menahan perubahan pada state draf dengan hitung ulang `EngineClient` ter-debounce `200 ms` memungkinkan pratinjau real-time `Total Rp`, `Δ ±Rp`, dan 3–5 delta material BOQ utama (`rab.items`) tanpa langsung menimpa proyek tersimpan atau memicu penyimpanan persisten prematur.
- Perpindahan tab (`3d | denah | potongan`), perpindahan rute dari `Project.tsx`, dan `beforeunload` dijaga dengan dialog konfirmasi in-app (bukan `window.confirm`) agar perubahan draf tidak hilang secara tidak sengaja.
- Fungsi pembentuk model sementara `buildProjectFromDraft` menyamakan sinkronisasi `area`, `floors`, `doors`, `windows`, `openings`, dan `furniture` dengan `applyLayout` di `context.tsx`, sehingga total chip inline **100% identik** dengan `RabDetail` setelah tombol **Terapkan** diklik.
