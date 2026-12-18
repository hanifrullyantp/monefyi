# Dokumen Laporan Uji & Jejak Audit — Demo Kontraktor Jaya

- **Fase:** Fase I
- **Versi Dokumen:** v1.2
- **Waktu Dibuat:** 2026-12-09T06:33:11.579Z
- **Rentang Waktu:** 2026-12-09T06:32:11.456Z s.d. 2026-12-09T06:34:11.579Z
- **Ringkasan Sumber (Terhitung Otomatis):** `uji_catatan` (4 baris), `audit_events` (9 baris), `backup_snapshots` (3 baris)

## 1. Ringkasan Uji & Status
| Metrik | Jumlah |
|---|---:|
| Total Skenario Uji | 4 |
| Lulus | 4 |
| Gagal | 0 |
| Butuh Konfirmasi | 0 |
| Total Jejak Audit dalam Rentang | 9 (Pengguna: 8, AI: 0, Sistem: 1) |
| Snapshot dalam Rentang | 3 (Siap: 2, Rusak: 1, Kedaluwarsa: 0) |

## 2. Daftar Skenario Uji & Bukti
| Skenario | Peran | Status | Hasil Aktual | Bukti | Model |
|---|---|---|---|---|---|
| I8-S4-REPORT-RECONCILED | super_admin | lulus | Laporan v1.1 cocok (0 secret bocor) | snapshot:f4025744-e3ac-4104-9aa4-a90970008dd4 ; jejak:b5d005f6-8b24-4052-bd21-ccf17c30fc4a,6b6119d9-4228-43e3-a25b-62ef9ea6ea61,3a682e29-d6fa-4014-93bb-30dfa13f823c | deterministik |
| I8-S1-SNAPSHOT-TIME-MACHINE | owner | lulus | Terbuka (Dibandingkan dengan 9 Des 2026, 13.33, saat ini ada 0 data baru, 1 data berubah, dan 0 data terhapus di 1 bagi… | snapshot:f4025744-e3ac-4104-9aa4-a90970008dd4 ; jejak:14db6a75-c113-4716-8d22-aa4015fc8fe6 | deterministik |
| I8-S2-PARTIAL-RESTORE-UNDO | owner | lulus | Snapshot pengaman 3dd4b642 dibuat & Undo berhasil | snapshot:3dd4b642-8904-48d6-b6ca-22ca5379e86f ; jejak:3a682e29-d6fa-4014-93bb-30dfa13f823c,8a7e8c01-344e-4bbc-9a58-f5cb318f05d3 | deterministik |
| I8-S3-CORRUPT-REJECTED | super_admin | lulus | Snapshot rusak tertolak sebelum pemulihan | snapshot:dd731bf7-eb4b-497a-b28b-c6a19ecccfa2 ; jejak:b5d005f6-8b24-4052-bd21-ccf17c30fc4a | deterministik |

## 3. Perubahan Data & Aksi AI Tercatat di Jejak
| Waktu | Aktor | Sumber | Aksi | Bagian | Hasil | Catatan |
|---|---|---|---|---|---|---|
| 2026-12-09T06:33:11.577Z | sistem | job | backup.corruption_detected | backup_snapshots | gagal | Checksum data snapshot tidak cocok (uji simulasi kerusakan). |
| 2026-12-09T06:33:11.577Z | pengguna | ui | backup.snapshot_created | backup_snapshots | berhasil | Snapshot dibuat dan checksum terverifikasi |
| 2026-12-09T06:33:11.565Z | pengguna | ui | restore.partial_undone | planner_projects | dibatalkan | Pemulihan sebagian dibatalkan (Undo) |
| 2026-12-09T06:33:11.565Z | pengguna | ui | restore.partial_applied | planner_projects | berhasil | Pemulihan sebagian Daftar Proyek (dapat di-Undo) |
| 2026-12-09T06:33:11.565Z | pengguna | ui | backup.snapshot_created | backup_snapshots | berhasil | Snapshot dibuat dan checksum terverifikasi |
| 2026-12-09T06:33:11.507Z | pengguna | ui | planner_projects.updated | planner_projects | berhasil | Perubahan uji S1 pada org demo |
| 2026-12-09T06:33:11.506Z | pengguna | ui | backup.snapshot_created | backup_snapshots | berhasil | Snapshot dibuat dan checksum terverifikasi |
| 2026-12-09T06:33:11.456Z | pengguna | ui | audit.correction | backup_settings | berhasil | Koreksi penjelasan pemilik |
| 2026-12-09T06:33:11.455Z | pengguna | ui | backup_settings.updated | backup_settings | berhasil | Perubahan pengaturan backup & cakupan tabel |

## 4. Insiden Snapshot
- Snapshot `dd731bf7-eb4b-497a-b28b-c6a19ecccfa2` (2026-12-09T06:33:11.565Z): status **rusak** — Checksum data snapshot tidak cocok (uji simulasi kerusakan).

## 5. Risiko Terbuka
- Uji live produksi pada sesi pemilik belum dijalankan (aturan 0 mutasi Intero).