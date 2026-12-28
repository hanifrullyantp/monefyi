import test from "node:test";
import assert from "node:assert/strict";
import { isContentTickCronRequest } from "../contentTickAuth";

const request = (authorization: string | null) => ({
  headers: { get: (name: string) => name === "authorization" ? authorization : null },
});

test("content tick accepts the dedicated secret", () => {
  assert.equal(
    isContentTickCronRequest(request("Bearer dedicated-content-secret"), {
      CONTENT_CRON_SECRET: "dedicated-content-secret",
      CRON_SECRET: "legacy-secret",
    }),
    true,
  );
});

test("content tick retains the legacy CRON_SECRET", () => {
  assert.equal(
    isContentTickCronRequest(request("Bearer legacy-secret"), {
      CONTENT_CRON_SECRET: "dedicated-content-secret",
      CRON_SECRET: "legacy-secret",
    }),
    true,
  );
});

test("content tick rejects empty and invalid credentials", () => {
  const env = { CONTENT_CRON_SECRET: "dedicated-content-secret", CRON_SECRET: "legacy-secret" };
  assert.equal(isContentTickCronRequest(request(null), env), false);
  assert.equal(isContentTickCronRequest(request("Bearer "), env), false);
  assert.equal(isContentTickCronRequest(request("Bearer wrong-secret"), env), false);
  assert.equal(isContentTickCronRequest(request("Basic dedicated-content-secret"), env), false);
  assert.equal(isContentTickCronRequest(request("Bearer dedicated-content-secret"), {}), false);
});
