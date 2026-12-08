# Froyek — Panduan Integrasi (Wiring)

**Froyek** adalah modul **Keuangan Bisnis + Business Intelligence** yang dapat ditempelkan ke aplikasi yang sudah berjalan (ERP, POS, aplikasi proyek, portal klien).

> Tagline: *Kelola. Analisa. Berkembang.*
> Versi dokumen: 2.0 · Multi-tenant ready

---

## 1. Pilih mode integrasi

| Mode | Kapan dipakai | Effort | Isolasi |
|---|---|---|---|
| **A. Iframe embed** | Host ingin go-live cepat, stack apa pun, tanpa menyentuh build | Rendah | Tinggi (origin terpisah) |
| **B. React module** | Host & Froyek satu monorepo / ingin cache & router bersama | Sedang | Sedang |
| **C. REST bridge (headless)** | Host ingin memakai UI sendiri, Froyek hanya mesin keuangan | Tinggi | Tinggi |

Ketiga mode memakai **kontrak data yang sama** (lihat `API-CONTRACT.md`), sehingga bisa berpindah mode tanpa mengubah model bisnis.

---

## 2. Mode A — Iframe embed

### Snippet host

```tsx
const FROYEK_URL = "https://finance.froyek.app";

export function FinancePage({ session }: { session: Session }) {
  const ref = useRef<HTMLIFrameElement>(null);

  function sendInit() {
    ref.current?.contentWindow?.postMessage(
      {
        type: "FROYEK_INIT",
        payload: {
          businessId: session.businessId,
          businessName: session.businessName,
          token: session.financeToken, // JWT berumur pendek
          locale: "id-ID",
          currency: "IDR",
          theme: "light",
          initialRoute: "/dashboard",
        },
      },
      FROYEK_URL
    );
  }

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.origin !== FROYEK_URL) return;
      if (e.data?.type === "FROYEK_READY") sendInit();
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  return (
    <iframe
      ref={ref}
      title="Froyek Finance"
      src={FROYEK_URL}
      onLoad={sendInit}
      style={{ width: "100%", height: "calc(100vh - 64px)", border: 0 }}
      allow="clipboard-write"
    />
  );
}
```

### Kontrak `postMessage`

**Host → Froyek**

```json
{ "type": "FROYEK_INIT", "payload": { "businessId": "...", "token": "...", "locale": "id-ID", "theme": "light", "initialRoute": "/dashboard" } }
{ "type": "FROYEK_NAVIGATE", "payload": { "route": "/reports" } }
{ "type": "FROYEK_REFRESH" }
{ "type": "FROYEK_LOGOUT" }
```

**Froyek → Host**

```json
{ "type": "FROYEK_READY" }
{ "type": "FROYEK_INITIALIZED", "payload": { "businessId": "...", "version": "2.0.0" } }
{ "type": "FROYEK_TXN_CREATED", "payload": { "id": "...", "amount": 45000000, "type": "masuk", "cashAccountId": "kas_utama" } }
{ "type": "FROYEK_NAVIGATE", "payload": { "route": "/reports" } }
{ "type": "FROYEK_ERROR", "payload": { "code": "UNBALANCED", "message": "..." } }
```

> Selalu validasi `event.origin` di kedua arah. Jangan gunakan `"*"` sebagai `targetOrigin`.

---

## 3. Mode B — React module

```tsx
import { FroyekApp } from "@froyek/finance";

export default function Finance() {
  return (
    <FroyekApp
      config={{
        businessId: business.id,
        apiBaseUrl: "/api/finance",
        token: () => getShortLivedToken(),
        locale: "id-ID",
        currency: "IDR",
        initialPage: "dashboard",
        navMode: "sidebar", // "sidebar" | "tabs"
        brand: { name: "Froyek", tagline: "Kelola. Analisa. Berkembang." },
        modules: {
          dashboard: true, analisa: true, transaksi: true, kas: true,
          aset: true, "piutang-hutang": true, operasional: true,
          investor: true, "tax-center": true, laporan: true, pengaturan: true
        }
      }}
      onNavigate={(page) => history.pushState({}, "", `/finance/${page}`)}
      onTransactionCreated={() => invalidateQueries(["finance"])}
    />
  );
}
```

### Label menu yang disarankan di host

```
Keuangan
├─ Dashboard Keuangan     /finance
├─ Transaksi              /finance/transaksi
├─ Kas & Akun             /finance/kas
├─ Aset                  /finance/aset
├─ Piutang & Hutang       /finance/piutang-hutang
├─ Budgeting              /finance/operasional
├─ Pajak                  /finance/tax-center
├─ Investor               /finance/investor
├─ Analisa Usaha          /finance/analisa
└─ Laporan                /finance/laporan
```

---

## 4. Mode C — REST bridge

Host memakai UI sendiri, Froyek menjadi mesin kalkulasi & penyimpanan. Minimal implementasi:

1. `GET /balance-sheet`
2. `POST /transactions` (double-entry otomatis)
3. `GET/POST /receivables`, `/payables`
4. `GET /reports/income-statement`, `/cash-flow`, `/per-project`
5. `GET /budgets`, `POST /budgets/:posId/realizations`

Detail kontrak: [`API-CONTRACT.md`](./API-CONTRACT.md).

---

## 5. Adapter data bila host sudah punya tabel keuangan

Jangan mengubah kontrak API; buat adapter di lapisan server.

```ts
export interface FroyekAdapter {
  listCashAccounts(businessId: string): Promise<CashAccount[]>;
  listTransactions(businessId: string, filter: TxFilter): Promise<Transaction[]>;
  createTransaction(input: TransactionInput): Promise<TransactionResult>;
  getBalanceSheet(businessId: string, asOf: string): Promise<BalanceSheet>;
  listReceivables(businessId: string): Promise<Receivable[]>;
  listPayables(businessId: string): Promise<Payable[]>;
  listAssets(businessId: string): Promise<Asset[]>;
  listBudgets(businessId: string, period: string): Promise<BudgetLine[]>;
  closeProject(projectId: string, targetCashId: string): Promise<void>;
}
```

Tabel minimum yang disarankan (jika menyimpan sendiri):

```
cash_accounts, transactions, transaction_postings,
receivables, payables, assets, prepaids,
budgets, budget_realizations,
projects, investors, dividends, tax_records, audit_log
```

---

## 6. Atomicity & double-entry

Setiap mutasi wajib menghasilkan dua sisi seimbang:

```
Terima pembayaran project : Kas Utama ↑  | Laba Berjalan ↑
Beli material tunai       : Stok ↑       | Kas Utama ↓
Pinjam bank               : Kas Utama ↑  | Hutang Lain ↑
Bayar hutang supplier     : Kas Utama ↓  | Hutang Dagang ↓
Pakai stok untuk project  : Stok ↓       | Laba Berjalan ↓
Penyusutan aset           : Properti ↓   | Laba Berjalan ↓
```

Neraca selalu:

```
Total Aset = Total Kewajiban + Total Modal
```

Server menolak transaksi (HTTP 409) jika hasil posting di luar toleransi (default Rp 1). Semua operasi tulis harus berada dalam satu DB transaction + rollback.

---

## 7. Checklist go-live

- [ ] Tentukan mode integrasi (A/B/C) dan domain produksi.
- [ ] Endpoint token host menerbitkan JWT dengan `businessId` + role `finance_*`.
- [ ] Menu “Keuangan” ditambahkan ke navigasi host.
- [ ] Data master dipetakan: kas, project, vendor, klien.
- [ ] Webhook didaftarkan (lihat `EVENTS.md`).
- [ ] Uji alur: terima pembayaran → neraca berubah; bayar hutang → kas turun; tutup project → transfer kas.
- [ ] Uji laporan: laba rugi, neraca, arus kas, per project, evaluasi budgeting.
- [ ] Audit trail aktif (siapa, kapan, sebelum/sesudah).
- [ ] Backup & retensi dokumen pajak (disarankan 10 tahun).
- [ ] Rollout pilot 1 bisnis sebelum rilis luas.

---

## 8. Theming, layout & density

Froyek memakai token warna dan skala ukuran agar tampil konsisten di dalam host.

- **Brand**: emerald `#10B981`, navy `#0F172A`, danger `#EF4444`, warning `#F97316`.
- **Density**: pengguna dapat memilih **Compact (13.5px)**, **Standar (15px)**, atau **Besar (16px)**
  melalui Pengaturan → Kepadatan Informasi. Preferensi disimpan di `localStorage` (`froyek-density`).
  Host dapat menetapkan default dengan menambahkan class `density-compact` pada `<html>` sebelum mount.
- **Nav mode**: `sidebar` atau `tabs` (top navigation). Pada iframe, kirim `navMode` di `FROYEK_INIT`.
- **Embedding height**: gunakan `height: calc(100vh - <tinggi header host>)`. Froyek memakai sidebar/tab internal
  dan satu area scroll, sehingga tidak membuat double scrollbar.
- **Print/PDF**: laporan sudah memiliki print stylesheet A4; tombol Cetak/Export menggunakan window.print().
  Untuk export server-side, gunakan `GET /reports/export`.

---

## 9. Dukungan

| Dokumen | Isi |
|---|---|
| `docs/INTEGRATION.md` | Dokumen ini |
| `docs/API-CONTRACT.md` | Endpoint & payload |
| `docs/EVENTS.md` | Webhook & event envelope |

Di dalam aplikasi, buka menu **Manajemen → Dokumentasi** untuk versi interaktif yang bisa disalin langsung.
