import test from "node:test";
import assert from "node:assert/strict";
import {
  checkMayarHealth,
  getCachedMayarHealth,
  normalizeMayarApiUrl,
  parseMayarBalances,
} from "./mayarHealthService";
import {
  extractBearerToken,
  isInvalidSupabaseKeyError,
  resetServiceRoleKeyCache,
  runWithSupabaseFallback,
} from "../supabase/server";

test("parseMayarBalances supports Mayar V2 wallet and balanceActive shape", () => {
  const parsed = parseMayarBalances({
    statusCode: 200,
    messages: "success",
    data: {
      wallet: 150000,
      balanceActive: 120000,
      balancePending: 30000,
    },
  });

  assert.equal(parsed.activeBalance, 120000);
  assert.equal(parsed.pendingBalance, 30000);
  assert.equal(parsed.totalBalance, 150000);
});

test("parseMayarBalances supports legacy activeBalance/pendingBalance/balance shape", () => {
  const parsed = parseMayarBalances({
    data: {
      activeBalance: 93000,
      pendingBalance: 10000,
      balance: 103000,
    },
  });

  assert.equal(parsed.activeBalance, 93000);
  assert.equal(parsed.pendingBalance, 10000);
  assert.equal(parsed.totalBalance, 103000);
});

test("parseMayarBalances returns zeroes on empty or invalid payload", () => {
  assert.deepEqual(parseMayarBalances(null), {
    activeBalance: 0,
    pendingBalance: 0,
    totalBalance: 0,
  });
  assert.deepEqual(parseMayarBalances({}), {
    activeBalance: 0,
    pendingBalance: 0,
    totalBalance: 0,
  });
});

test("normalizeMayarApiUrl strips trailing slashes and /hl/v1 or /hl/v2 suffix", () => {
  assert.equal(normalizeMayarApiUrl(), "https://api.mayar.id");
  assert.equal(normalizeMayarApiUrl("  https://api.mayar.id/  "), "https://api.mayar.id");
  assert.equal(normalizeMayarApiUrl("https://api.mayar.io/hl/v2/"), "https://api.mayar.io");
  assert.equal(normalizeMayarApiUrl("https://api.mayar.club/hl/v1"), "https://api.mayar.club");
});

test("extractBearerToken handles case-insensitive Bearer, missing header, and non-bearer", () => {
  assert.equal(
    extractBearerToken({ headers: { get: (k) => (k === "authorization" ? "bearer tok_123" : null) } }),
    "tok_123",
  );
  assert.equal(
    extractBearerToken({ headers: { get: (k) => (k === "Authorization" ? "Bearer tok_456" : null) } }),
    "tok_456",
  );
  assert.equal(
    extractBearerToken({ headers: { get: () => "Basic abc" } }),
    null,
  );
  assert.equal(
    extractBearerToken({ headers: { get: () => null } }),
    null,
  );
});

test("checkMayarHealth with customKey does not overwrite global getCachedMayarHealth()", async () => {
  const originalFetch = globalThis.fetch;
  try {
    const beforeCache = getCachedMayarHealth();
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ data: { wallet: 500000, balanceActive: 500000 } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const testResult = await checkMayarHealth({
      customKey: "test_custom_key_12345",
      customUrl: "https://api.mayar.id",
      triggerAlertOnFail: false,
    });

    assert.equal(testResult.ok, true);
    assert.equal(testResult.balance, 500000);

    const afterCache = getCachedMayarHealth();
    assert.deepEqual(afterCache, beforeCache);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("isInvalidSupabaseKeyError detects invalid key/JWT messages", () => {
  assert.equal(isInvalidSupabaseKeyError({ message: "Invalid API key" }), true);
  assert.equal(isInvalidSupabaseKeyError({ message: "Invalid JWT" }), true);
  assert.equal(isInvalidSupabaseKeyError({ message: "permission denied for table orders" }), false);
  assert.equal(isInvalidSupabaseKeyError(null), false);
});

test("runWithSupabaseFallback retries with anon client when service_role returns Invalid API key", async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  resetServiceRoleKeyCache();

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon_test_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "bad_service_role_key";

    let callCount = 0;
    const result = await runWithSupabaseFallback(null, async () => {
      callCount += 1;
      if (callCount === 1) {
        return { data: null, error: { message: "Invalid API key" } };
      }
      return { data: [{ id: "ord_1" }], error: null };
    });

    assert.equal(callCount, 2);
    assert.equal(result.usedFallback, true);
    assert.equal(result.error, null);
    assert.deepEqual(result.data, [{ id: "ord_1" }]);
  } finally {
    resetServiceRoleKeyCache();
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    if (prevAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAnon;
    if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
  }
});

