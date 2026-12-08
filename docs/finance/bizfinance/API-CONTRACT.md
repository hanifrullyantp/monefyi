# Froyek — API Contract

Base URL: `https://finance.froyek.app/api/finance`
Auth: `Authorization: Bearer <JWT>` · Tenant: claim `biz` · Locale `id-ID` · Currency `IDR`

Semua response menyertakan `businessId` dan `serverTime`.

---

## 1. Balance sheet

`GET /balance-sheet?asOf=YYYY-MM-DD`

```json
{
  "businessId": "biz_01HX",
  "asOf": "2026-02-01",
  "aktiva": { "kasUtama": 97500000, "kasProyek": 0, "piutang": 82000000,
              "stok": 40100000, "properti": 247300000, "praBayar": 0 },
  "pasiva": { "dagang": 23500000, "pajak": 700000,
              "lainnya": 80000000, "modal": 425000000,
              "simpanan": 75500000, "laba": 0 },
  "totalAktiva": 466925000,
  "totalPasiva": 604650000,
  "isBalanced": false,
  "selisih": -137725000,
  "lastUpdated": "2026-02-01T03:00:00Z"
}
```

Aturan: `totalAktiva = Σ aktiva`, `totalPasiva = Σ kewajiban + Σ modal`, `isBalanced = |totalAktiva − totalPasiva| ≤ 1`.

---

## 2. Cash accounts

| Method | Path | Keterangan |
|---|---|---|
| GET | `/cash-accounts?jenis=bisnis\|project` | daftar kas + saldo |
| POST | `/cash-accounts` | buat akun |
| PATCH | `/cash-accounts/:id` | ubah nama/status |
| POST | `/cash-transfers` | transfer antar kas (netral di neraca) |

```json
// POST /cash-transfers
{ "fromCashAccountId": "kas_proyek_a", "toCashAccountId": "kas_utama",
  "amount": 8500000, "date": "2026-02-01", "note": "Tutup project A" }
```

---

## 3. Transactions

`GET /transactions?from&to&type=masuk|keluar&cashAccountId&page&limit`

```json
{ "data": [ { "id": "txn_1", "tanggal": "2026-02-10", "keterangan": "Termin 2",
              "kategori_id": "cat-1", "akun_kas_id": "kas_utama",
              "jumlah_masuk": 45000000, "jumlah_keluar": 0,
              "status": "aktif" } ],
  "meta": { "page": 1, "limit": 50, "total": 127,
            "summary": { "masuk": 185500000, "keluar": 67200000, "net": 118300000 } } }
```

`POST /transactions`

```json
{ "businessId": "biz_01HX", "cashAccountId": "kas_utama", "date": "2026-02-10",
  "description": "Termin 2 Renovasi Rumah A", "category": "income_project",
  "amount": 45000000, "projectId": "proj_a",
  "tax": { "type": "pph_final_05", "auto": true } }
```

Response `201`:

```json
{ "id": "txn_01H", "amount": 45000000,
  "postings": [
    { "account": "kas_utama", "side": "debit", "amount": 45000000 },
    { "account": "laba_berjalan", "side": "credit", "amount": 45000000 } ],
  "balanceSheet": { "totalAktiva": 511925000, "totalPasiva": 511925000, "isBalanced": true } }
```

`PATCH /transactions/:id` — partial update (inline grid). `DELETE` = soft delete (`deleted_at`).

Bulk: `POST /transactions/bulk` `{ "action": "update_kategori"|"delete", "ids": [], "data": {} }`

Import: `POST /transactions/import` (multipart) → preview + validation.  
Commit: `POST /transactions/import/confirm` `{ "rows": [], "duplicateAction": "skip|overwrite" }`.

---

## 4. Receivables & payables

| Method | Path | Keterangan |
|---|---|---|
| GET | `/receivables?status=unpaid` | piutang aktif |
| POST | `/receivables` | catat piutang |
| POST | `/receivables/:id/settle` | pelunasan → kas masuk |
| GET | `/payables?type=supplier\|tax\|other` | hutang |
| POST | `/payables/:id/pay` | pembayaran → kas keluar |

```json
// POST /receivables/:id/settle
{ "cashAccountId": "kas_utama", "date": "2026-02-12", "amount": 15000000 }
```

---

## 5. Assets, prepaid, depreciation

`GET /assets?type=stock|property|prepaid`

```json
{ "stock":      [ { "id": "s_1", "nama_bahan": "Semen", "satuan": "Sak",
                    "jumlah": 50, "harga_satuan": 65000, "total_nilai": 3250000,
                    "stok_minimum": 20 } ],
  "property":   [ { "id": "p_1", "nama_aset": "Mobil Pick Up", "nilai_beli": 150000000,
                    "nilai_sekarang": 132000000, "penyusutan_per_bulan": 2500000,
                    "kondisi": "Baik" } ],
  "prepaid":    [ { "id": "pb_1", "nama_item": "Voucher Listrik", "total_bayar": 500000,
                    "tanggal_mulai": "2026-02-01", "tanggal_selesai": "2026-02-28",
                    "total_hari": 28, "nilai_sisa": 383333 } ] }
```

`POST /assets/stock/:id/consume` `{ "quantity": 5, "projectId": "proj_a" }` → stok ↓, HPP project ↑.

---

## 6. Budgeting

| Method | Path |
|---|---|
| GET | `/budgets?period=2026-02` |
| POST | `/budgets` |
| POST | `/budgets/:posId/realizations` |
| GET | `/budgets/templates` |
| POST | `/budgets/templates` |
| POST | `/budgets/templates/:id/apply` |

```json
// POST /budgets/:posId/realizations
{ "amount": 3000000, "cashAccountId": "kas_utama",
  "date": "2026-02-05", "note": "Sewa kantor Feb" }
```

Varians: `selisih = anggaran − realisasi`, `efisiensi = selisih / anggaran`.

---

## 7. Projects

```json
// POST /projects
{ "name": "Renovasi Rumah A", "client": "Pak Ahmad", "contractValue": 45000000,
  "estimatedHpp": 30000000, "startDate": "2026-02-01",
  "investorIds": ["inv_1"], "status": "berjalan" }

// POST /projects/:id/close
{ "targetCashAccountId": "kas_utama" }
```

Penutupan project: sisa kas project ditransfer ke kas bisnis, project diarsipkan (riwayat tetap ada), laba masuk perhitungan periode.

---

## 8. Tax

`GET /tax/summary?year=2026` → PPh final 0,5 %, PPh 21, PPh 23, PPh 4(2), status setor/lapor.  
`POST /tax/:type/set` `{ "period": "2026-02", "amount": 425000, "cashAccountId": "kas_utama" }`

---

## 9. Reports

| Method | Path |
|---|---|
| GET | `/reports/income-statement?from&to&projectId` |
| GET | `/reports/cash-flow?from&to` |
| GET | `/reports/per-project?from&to` |
| GET | `/reports/investor/:id` |
| GET | `/reports/budget-evaluation?period` |
| GET | `/reports/export?format=pdf\|xlsx&type=` |

---

## 10. Error format

```json
{ "error": { "code": "UNBALANCED", "message": "Posting tidak seimbang",
             "details": { "selisih": 50000 },
             "requestId": "req_01H" } }
```

| Code | HTTP | Arti |
|---|---|---|
| `UNAUTHORIZED` | 401 | token tidak ada / expired |
| `FORBIDDEN` | 403 | role/tenant tidak cocok |
| `VALIDATION` | 422 | payload salah |
| `UNBALANCED` | 409 | double-entry tidak seimbang |
| `CONFLICT` | 409 | duplikat transaksi |
| `LOCKED` | 423 | periode sudah ditutup |
| `RATE_LIMITED` | 429 | terlalu banyak request |
