import {
  getCorsHeaders,
  handleCorsPreflightRequest,
  jsonResponse,
} from "./cors.ts";

const STUDIO_ORIGIN = "https://3d.froyek.com";
const INTERO_ORIGIN = "https://3d.intero.id";
const REQUESTED_ORIGINS = [
  "https://froyek.com",
  "https://app.froyek.com",
  "http://localhost:5173",
  "http://localhost:3000",
];

Deno.test("requested web origins receive their exact ACAO", () => {
  for (const origin of REQUESTED_ORIGINS) {
    const headers = getCorsHeaders(new Request("https://example.supabase.co/functions/v1/studio-handoff", {
      headers: { Origin: origin },
    }));

    if (headers["Access-Control-Allow-Origin"] !== origin) {
      throw new Error(`Expected exact ACAO for ${origin}`);
    }
  }
});

Deno.test("Intero Studio origin receives its exact ACAO", () => {
  const headers = getCorsHeaders(new Request("https://example.supabase.co/functions/v1/studio-handoff", {
    headers: { Origin: INTERO_ORIGIN },
  }));

  if (headers["Access-Control-Allow-Origin"] !== INTERO_ORIGIN) {
    throw new Error("Expected exact ACAO for the Intero Studio origin");
  }
});

Deno.test("Studio OPTIONS preflight returns the exact Studio ACAO", () => {
  const response = handleCorsPreflightRequest(new Request("https://example.supabase.co/functions/v1/studio-handoff", {
    method: "OPTIONS",
    headers: { Origin: STUDIO_ORIGIN },
  }));

  if (!response) throw new Error("Expected an OPTIONS response");
  if (response.status !== 204) throw new Error(`Expected 204, got ${response.status}`);
  if (response.headers.get("Access-Control-Allow-Origin") !== STUDIO_ORIGIN) {
    throw new Error("Studio preflight must return the exact Studio origin");
  }
});

Deno.test("Studio JSON response returns the exact Studio ACAO", async () => {
  const response = jsonResponse(
    new Request("https://example.supabase.co/functions/v1/studio-handoff", {
      method: "POST",
      headers: { Origin: STUDIO_ORIGIN },
    }),
    { ok: true },
  );

  if (response.headers.get("Access-Control-Allow-Origin") !== STUDIO_ORIGIN) {
    throw new Error("Studio JSON must return the exact Studio origin");
  }
  if (response.headers.get("Content-Type") !== "application/json") {
    throw new Error("JSON response must retain its content type");
  }
  if ((await response.json()).ok !== true) throw new Error("Unexpected JSON response");
});

Deno.test("untrusted origins are never reflected in ACAO", () => {
  const headers = getCorsHeaders(new Request("https://example.supabase.co/functions/v1/studio-handoff", {
    headers: { Origin: "https://evil.example" },
  }));

  if (headers["Access-Control-Allow-Origin"] === "https://evil.example") {
    throw new Error("Untrusted origin must never be reflected in ACAO");
  }
});
