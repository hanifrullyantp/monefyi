# Froyek — Events & Webhook

Webhook dikirim `POST application/json` ke endpoint host, ditandatangani **HMAC-SHA256**.

## Header

```
X-Froyek-Signature: sha256=<hex>
X-Froyek-Event: transaction.created
X-Froyek-Delivery: evt_01H...
X-Froyek-Version: 1
```

## Envelope

```json
{
  "id": "evt_01H",
  "type": "transaction.created",
  "version": 1,
  "businessId": "biz_01HX",
  "occurredAt": "2026-02-10T08:12:44Z",
  "data": {}
}
```

Retry: 5× dengan exponential backoff (10s → 1h). Host wajib **idempoten** berdasarkan `id`.
Timeout 10s. Response non-2xx dianggap gagal.

## Daftar event

| Event | Payload inti | Kapan |
|---|---|---|
| `transaction.created` | `id, amount, type, cashAccountId, category, date` | transaksi tersimpan |
| `transaction.updated` | `id, changed[]` | inline edit |
| `transaction.deleted` | `id, reason` | soft delete |
| `receivable.created` | `id, borrower, amount, dueDate` | piutang dicatat |
| `receivable.settled` | `id, amount, cashAccountId` | piutang lunas |
| `payable.paid` | `id, amount, cashAccountId` | hutang dibayar |
| `stock.low` | `stockId, name, quantity, minimum` | stok ≤ minimum |
| `prepaid.expiring` | `id, name, daysLeft, remainingValue` | sisa ≤ 3 hari |
| `project.closed` | `projectId, transferredAmount, targetCashAccountId` | project selesai |
| `dividend.paid` | `investorId, projectId, amount` | dividen dibayar |
| `budget.realized` | `posId, amount, period` | realisasi biaya |
| `tax.due` | `type, period, amount, dueDate` | H-7 jatuh tempo |
| `balance.unbalanced` | `selisih, totalAktiva, totalPasiva, detectedAt` | neraca selisih > toleransi |
| `report.exported` | `type, format, period` | export pdf/xlsx |

## Verifikasi (Node/Express)

```js
import crypto from "node:crypto";
import express from "express";

app.post(
  "/webhooks/froyek",
  express.raw({ type: "application/json" }),
  (req, res) => {
    const received = req.header("X-Froyek-Signature") ?? "";
    const expected =
      "sha256=" +
      crypto
        .createHmac("sha256", process.env.FROYEK_WEBHOOK_SECRET)
        .update(req.body)
        .digest("hex");

    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "invalid signature" });
    }

    const event = JSON.parse(req.body.toString("utf8"));
    switch (event.type) {
      case "transaction.created":
        cache.invalidate(`finance:${event.businessId}`);
        break;
      case "project.closed":
        projection.sync(event.data.projectId);
        break;
      case "balance.unbalanced":
        alerting.warn("Froyek neraca tidak seimbang", event.data);
        break;
    }
    res.status(200).json({ received: true });
  }
);
```

## Event dari host ke Froyek (opsional)

| Event | Efek |
|---|---|
| `host.business.renamed` | perbarui nama bisnis di header |
| `host.user.role_changed` | perbarui RBAC sesi |
| `host.project.created` | tawarkan sinkronisasi project ke kas proyek |

Gunakan endpoint `POST /api/finance/hooks/host` dengan signature yang sama (secret berbeda).
