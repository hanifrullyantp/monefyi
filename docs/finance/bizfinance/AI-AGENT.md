# Froyek AI Finance Agent

Agent keuangan tertanam yang **membaca, menghitung, menganalisa, dan menulis** data Froyek.
Seluruh aksi tulis wajib dikonfirmasi pengguna dan tetap melewati aturan double-entry.

## Kapabilitas

| Kemampuan | Contoh | Efek |
|---|---|---|
| Read | `ringkasan`, `kas`, `piutang`, `budget`, `laba`, `neraca` | membaca snapshot real-time |
| Analyze | `analisa keuangan`, `cek kesehatan`, `apa yang salah` | skor kesehatan, rasio, temuan |
| Write | `catat pengeluaran 500rb listrik dari kas utama` | merencanakan transaksi + konfirmasi |
| Write | `buat anggaran sewa 3jt` | pos biaya baru |
| Write | `realisasi gaji 10jt dari kas utama` | realisasi + kas keluar |
| Write | `catat piutang PT Maju 15jt tempo 2026-03-01` | piutang baru |
| Write | `catat hutang supplier semen 8jt tempo 2026-03-05` | hutang dagang baru |
| Navigate | `buka laporan` | pindah halaman |

## Proaktif (rules)

- Piutang `belum_lunas` dengan `jatuh_tempo < hari ini` → **danger**.
- Hutang jatuh tempo ≤ 7 hari → **warning**.
- Stok ≤ minimum → **warning**.
- Realisasi > anggaran → **danger**.
- Kas < 1,5× biaya operasional bulanan → **danger**.
- `|Aset − (Kewajiban + Modal)| > 1000` → **danger**.
- Nominal pengeluaran > saldo kas → peringatan sebelum eksekusi.

Badge jumlah isu kritis tampil pada tombol agent; strip proaktif muncul di Dashboard.

## Eksekusi tulis

1. Agent mem-parse intent → menghasilkan `AgentCommand` + ringkasan baris data.
2. UI menampilkan kartu **Butuh konfirmasi** (dry-run).
3. Pengguna menekan **Jalankan** → state aplikasi diperbarui (kas, transaksi, budget, piutang/hutang).
4. Transaksi diberi `created_by: "Froyek Agent"`; toast konfirmasi ditampilkan.

## Integrasi mode host

- **Iframe**: kirim `postMessage { type: "FROYEK_AI_PROMPT", payload: { text } }`; agent membalas
  `{ type: "FROYEK_AI_REPLY", payload: { text, lines, insights, plan } }`. Eksekusi tetap di dalam Froyek.
- **React module**: dispatch event `froyek:open-agent` untuk membuka panel.
- **REST bridge**: gunakan endpoint tulis resmi (`POST /transactions`, `/budgets/...`,
  `/receivables`, `/payables`) agar validasi double-entry tidak terlewati.

## Batas keamanan

- Tidak ada auto-post tanpa konfirmasi.
- Tidak menghapus data, menutup project, atau mengubah tarif pajak dari chat.
- Selalu memakai tenant aktif dari sesi (JWT), bukan parameter bebas.
