import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  buildMidtransAuthHeader,
  checkMidtransHealth,
  classifyMidtransTransactionStatus,
  inferMidtransIsProduction,
  mapMethodToMidtransEnabledPayments,
  verifyMidtransSignature,
} from "./midtransHealthService";
import { resolvePaymentProvider } from "../checkout/paymentProvider";

test("resolvePaymentProvider defaults to midtrans and honors overrides", () => {
  const prev = process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER;
  delete process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER;
  assert.equal(resolvePaymentProvider(), "midtrans");
  assert.equal(resolvePaymentProvider("mayar"), "mayar");
  assert.equal(resolvePaymentProvider("lynk"), "lynk");
  process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER = "mayar";
  assert.equal(resolvePaymentProvider(), "mayar");
  assert.equal(resolvePaymentProvider("midtrans"), "midtrans");
  if (prev === undefined) delete process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER;
  else process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER = prev;
});

test("buildMidtransAuthHeader appends trailing colon before base64 encoding", () => {
  const header = buildMidtransAuthHeader("SB-Mid-server-TEST123");
  assert.equal(header, `Basic ${Buffer.from("SB-Mid-server-TEST123:").toString("base64")}`);
});

test("verifyMidtransSignature validates SHA-512 signature and rejects tampering", () => {
  const serverKey = "SB-Mid-server-SECRET";
  const orderId = "FYK-TEST-123";
  const statusCode = "200";
  const grossAmount = "93000.00";
  const validSig = createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest("hex");

  assert.equal(
    verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey: validSig, serverKey }),
    true,
  );
  assert.equal(
    verifyMidtransSignature({ orderId, statusCode, grossAmount: "1000.00", signatureKey: validSig, serverKey }),
    false,
  );
  assert.equal(
    verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey: "deadbeef", serverKey }),
    false,
  );
});

test("classifyMidtransTransactionStatus distinguishes settlement, capture accept/challenge, pending, failed, refunded", () => {
  assert.equal(classifyMidtransTransactionStatus("settlement"), "paid");
  assert.equal(classifyMidtransTransactionStatus("capture", "accept"), "paid");
  assert.equal(classifyMidtransTransactionStatus("capture", "challenge"), "pending");
  assert.equal(classifyMidtransTransactionStatus("capture", "deny"), "failed");
  assert.equal(classifyMidtransTransactionStatus("pending"), "pending");
  assert.equal(classifyMidtransTransactionStatus("expire"), "failed");
  assert.equal(classifyMidtransTransactionStatus("cancel"), "failed");
  assert.equal(classifyMidtransTransactionStatus("refund"), "refunded");
});

test("mapMethodToMidtransEnabledPayments maps UI payment channels cleanly", () => {
  assert.deepEqual(mapMethodToMidtransEnabledPayments("qris"), ["other_qris", "gopay", "shopeepay"]);
  assert.deepEqual(mapMethodToMidtransEnabledPayments("bca_va"), ["bca_va"]);
  assert.deepEqual(mapMethodToMidtransEnabledPayments("mandiri_va"), ["echannel"]);
  assert.equal(mapMethodToMidtransEnabledPayments("unknown_method"), undefined);
});

test("inferMidtransIsProduction infers sandbox vs production from key prefix", () => {
  assert.equal(inferMidtransIsProduction("SB-Mid-server-abc", "SB-Mid-client-xyz"), false);
  assert.equal(inferMidtransIsProduction("Mid-server-abc", "Mid-client-xyz"), true);
  assert.equal(inferMidtransIsProduction("Mid-server-abc", "Mid-client-xyz", false), false);
});

test("checkMidtransHealth treats Midtrans 404 (unknown dummy order) as healthy and 401 as unauthorized", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status_code: "404", status_message: "Transaction doesn't exist." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    const okRes = await checkMidtransHealth({
      customServerKey: "SB-Mid-server-VALID",
      customClientKey: "SB-Mid-client-VALID",
      customIsProduction: false,
      triggerAlertOnFail: false,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, "healthy");

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status_code: "401", status_message: "Access denied" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    const failRes = await checkMidtransHealth({
      customServerKey: "SB-Mid-server-BAD",
      customClientKey: "SB-Mid-client-BAD",
      customIsProduction: false,
      triggerAlertOnFail: false,
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, "unauthorized");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

