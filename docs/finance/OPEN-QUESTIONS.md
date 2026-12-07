# OPEN QUESTIONS — Pertanyaan Terbuka untuk Pemilik

Daftar pertanyaan bisnis/akuntansi untuk diputuskan pemilik sebelum atau saat memasuki fase berikutnya (F1–F4).

---

## Q-01 — Ambang Kapitalisasi Aset Tetap (Menjelang F1 & F3)
- **Konteks:** Pengeluaran bisnis non-proyek seperti `"beli keramik perbaikan workshop"` masuk ke Beban Operasional (perawatan), namun pembelian bernilai besar atau berumur panjang (misalnya mesin/peralatan bengkel) perlu dikapitalisasi sebagai **Aset Tetap** bila nilainya di atas ambang kapitalisasi.
- **Pertanyaan:** Berapa nilai rupiah minimum (**ambang kapitalisasi**) di mana sistem/AI harus menanyakan atau menyarankan pencatatan sebagai **Aset Tetap** alih-alih Beban Operasional? (Usulan default: Rp 2.500.000 atau Rp 5.000.000 per item).

## Q-02 — Mode Default Dividen Organisasi (Menjelang F1 & F2)
- **Konteks:** Pemilik dapat memilih mode dividen **per PROYEK** (langsung ke investor/pihak proyek setelah proyek bersih) atau **per BISNIS** (profit dikumpulkan di Laba Ditahan lalu dibagi per periode).
- **Pertanyaan:** Untuk organisasi baru, mode mana yang sebaiknya menjadi default (`per_bisnis` vs `per_proyek`), dan apakah satu organisasi boleh mencampur proyek tertentu dengan mode berbeda atau wajib satu mode per organisasi?

## Q-03 — Kebijakan Cadangan Kas / Opex Sebelum Pembagian Dividen (Menjelang F2)
- **Konteks:** Dividen dibatasi oleh kas tersedia dan cadangan opex.
- **Pertanyaan:** Berapa bulan cadangan opex yang harus ditahan secara default sebelum dividen boleh dibagikan (mis. `1 ×` atau `2 ×` rata-rata rencana opex bulanan, atau diisi manual oleh pemilik)?

## Q-04 — Nasib `finance_version` (`v1`, `v2`, `v3`) & Data Historis `total_spent` / `total_received` (Menjelang F1)
- **Konteks:** Saat ini masih ada referensi `finance_version` (`v1`, `v2`, `v3`) di tipe & pengaturan migrasi, serta kolom turunan `total_spent` / `total_received` di `planner_projects`.
- **Pertanyaan:** Pada F1 saat `financeV1` dipensiunkan sebagai penghitung (hanya tata letaknya yang dipakai di F2), apakah kita mengunci seluruh organisasi ke satu jalur `financeV2` saja tanpa toggle `v1`?

## Q-05 — Kebijakan Default Pengakuan Pendapatan DP Proyek (`termin` vs `progress_pct`) (G0-5 & Pembaruan K1)
- **Konteks:** Proyek kini memiliki kolom `revenue_recognition_method` (G0-5 awal `'termin'`, diperbarui di K1 untuk membedakan proyek ber-RAP vs non-RAP) serta tabel jadwal `planner_revenue_recognition_schedules`.
- **Asumsi Sementara K1 (Opsi Paling Aman & Konsisten):** Pada K1 (`D-K1-01`), proyek yang memiliki RAP atau progres fisik (`progress_pct > 0`) otomatis memakai **`'progress_pct'`** lewat `resolveEffectiveRevenueRecognitionMethod` agar pengakuan pendapatan DP sebanding progres/biaya (tidak menyesatkan minus akibat penundaan DP), sedangkan **`'termin'`** berlaku bila diatur eksplisit oleh pemilik. Di UI Laporan Proyek & Kartu Proyek selalu tampil berdampingan **"Laba Akuntansi"** dan **"Posisi Kas Proyek (DP diterima − biaya terbayar)"**. Menunggu konfirmasi final pemilik jika seluruh proyek tanpa terkecuali harus dikunci ke `'termin'` murni.

## Q-06 — Persetujuan Risiko Jalur WhatsApp Non-Resmi vs Jadwal Migrasi ke WhatsApp Business API Resmi (G10-2)
- **Konteks:** Sesuai `D-G10-01`, adaptor `whatsapp_unofficial` dibangun di belakang antarmuka pluggable `ChannelAdapter` (tanpa broadcast massal, `maxRecipientsPerSend === 1`, tanpa kredensial tertanam di kode) untuk kebutuhan pilot, namun memiliki risiko nyata pelanggaran ToS Meta/WhatsApp, pemblokiran nomor, dan sesi QR terputus, sementara Telegram dan Web/PWA berjalan 100% mandiri.
- **Pertanyaan:** Apakah pemilik menyetujui penggunaan sementara adaptor `whatsapp_unofficial` khusus dengan **nomor pilot terdedikasi** selama fase uji coba (dengan risiko ToS/blokir nomor tersebut), atau memilih langsung mengaktifkan WhatsApp Business API resmi (`whatsapp_official`) sejak awal serta menetapkan target tanggal migrasi penuh dari jalur non-resmi ke API resmi?


