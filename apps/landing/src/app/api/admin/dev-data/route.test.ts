import assert from "node:assert/strict";
import test from "node:test";
import { buildCommandCenterData, readCommandCenterDocument } from "@/lib/readiness/commandCenter";
import { GET, OPTIONS } from "./route";

const url = "http://localhost/api/admin/dev-data";

test("Dev Data menolak permintaan dashboard, dokumen, dan pencarian tanpa token", async () => {
  for (const search of ["", "?doc=AGENTS.md", "?q=read-first"]) {
    const response = await GET(new Request(url + search));
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { ok: false, error: "Login admin diperlukan." });
  }
});

test("Preflight Dev Data mengizinkan header Authorization tanpa mengirim data", async () => {
  const response = OPTIONS(new Request(url, { method: "OPTIONS", headers: { Origin: "https://froyek.com" } }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://froyek.com");
  assert.match(response.headers.get("access-control-allow-headers") ?? "", /Authorization/i);
  assert.equal(await response.text(), "");
});

test("Payload dashboard tidak menyertakan isi dokumen dan berada di bawah batas Vercel", () => {
  const data = buildCommandCenterData();
  assert.ok(data.docs.length > 0);
  assert.ok(data.docs.every(doc => !("content" in doc)));
  assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, data })) < 4_500_000);
  const bundled = data.docs.find(doc => doc.exists);
  assert.ok(bundled);
  assert.equal(typeof readCommandCenterDocument(bundled.path), "string");
  assert.equal(readCommandCenterDocument(`../${bundled.path}`), undefined);
});

test("Dev Data membatasi dashboard, dokumen, dan pencarian ke Super Admin", async t => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.example",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
    ADMIN_EMAILS: "admin@example.test",
  };
  const previous = Object.keys(env).map(key => [key, process.env[key]] as const);
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  let superAdmin = false;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    assert.equal(request.headers.get("authorization"), "Bearer test-token");
    switch (new URL(request.url).pathname) {
      case "/auth/v1/user": return Response.json({ id: "test-user", email: env.ADMIN_EMAILS });
      case "/rest/v1/rpc/is_super_admin": return Response.json(superAdmin);
      default: throw new Error(`Permintaan Supabase tidak terduga: ${request.url}`);
    }
  });

  const headers = { Authorization: "Bearer test-token" };
  const denied = await GET(new Request(url, { headers }));
  assert.equal(denied.status, 403);
  const searchUrl = new URL(url);
  searchUrl.searchParams.set("q", "  ReAd-FiRsT TeRdElEgAsI  ");
  const deniedSearch = await GET(new Request(searchUrl, { headers }));
  assert.equal(deniedSearch.status, 403);
  assert.deepEqual(await deniedSearch.json(), { ok: false, error: "Akses Super Admin diperlukan." });

  superAdmin = true;
  const response = await GET(new Request(url, { headers }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { data } = await response.json();
  const doc = data.docs.find((item: { exists: boolean }) => item.exists);
  assert.ok(doc);
  assert.ok(!("content" in doc));
  const docUrl = new URL(url);
  docUrl.searchParams.set("doc", doc.path);
  const document = await GET(new Request(docUrl, { headers }));
  assert.equal(document.status, 200);
  assert.deepEqual(await document.json(), { ok: true, content: readCommandCenterDocument(doc.path) });
  docUrl.searchParams.set("doc", `../${doc.path}`);
  const missing = await GET(new Request(docUrl, { headers }));
  assert.equal(missing.status, 404);

  const search = await GET(new Request(searchUrl, { headers }));
  assert.equal(search.status, 200);
  assert.equal(search.headers.get("cache-control"), "no-store");
  assert.deepEqual(await search.json(), {
    ok: true,
    paths: ["AGENTS.md", "docs/readiness/modules/07-fondasi-data-infrastruktur.md"],
  });

  searchUrl.searchParams.append("q", "anti-penggelembungan nilai");
  const intersection = await GET(new Request(searchUrl, { headers }));
  assert.equal(intersection.status, 200);
  assert.deepEqual(await intersection.json(), { ok: true, paths: ["AGENTS.md"] });

  searchUrl.searchParams.set("q", "frasa uji yang tidak ada: dev-data-zq7x9");
  const noMatches = await GET(new Request(searchUrl, { headers }));
  assert.equal(noMatches.status, 200);
  assert.deepEqual(await noMatches.json(), { ok: true, paths: [] });

  searchUrl.searchParams.set("doc", "AGENTS.md");
  const documentWithQuery = await GET(new Request(searchUrl, { headers }));
  assert.equal(documentWithQuery.status, 200);
  assert.deepEqual(await documentWithQuery.json(), { ok: true, content: readCommandCenterDocument("AGENTS.md") });
});
