import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalJsonStringify, sha256BytesHex, sha256Hex } from "./sha256";

function nodeSha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

describe("sha256Hex", () => {
  it("matches NIST/Node SHA-256 for empty string", () => {
    const expected = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    expect(sha256Hex("")).toBe(expected);
    expect(sha256Hex("")).toBe(nodeSha256(""));
  });

  it("matches NIST/Node SHA-256 for 'abc'", () => {
    const expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(sha256Hex("abc")).toBe(expected);
    expect(sha256Hex("abc")).toBe(nodeSha256("abc"));
  });

  it("matches Node SHA-256 for 'froyek-rab-split-v1:case-001'", () => {
    const input = "froyek-rab-split-v1:case-001";
    expect(sha256Hex(input)).toBe(nodeSha256(input));
  });

  it("matches Node SHA-256 across multi-block boundaries and UTF-8 characters", () => {
    const samples = [
      "a".repeat(55),
      "a".repeat(56),
      "a".repeat(64),
      "a".repeat(128),
      "Pekerjaan pasangan dinding bata ringan m² & beton bertulang m³ — Rp 125.000.000 ✅",
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    ];
    for (const s of samples) {
      expect(sha256Hex(s)).toBe(nodeSha256(s));
    }
  });

  it("hashes raw byte buffers identically to Node crypto", () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255, 42, 99]);
    const expected = createHash("sha256").update(bytes).digest("hex");
    expect(sha256BytesHex(bytes)).toBe(expected);
  });
});

describe("canonicalJsonStringify", () => {
  it("produces identical output regardless of key insertion order", () => {
    const a = { z: 1, a: { d: true, b: [3, 2, 1] }, m: "halo" };
    const b = { m: "halo", a: { b: [3, 2, 1], d: true }, z: 1 };
    expect(canonicalJsonStringify(a)).toBe(canonicalJsonStringify(b));
    expect(canonicalJsonStringify(a)).toBe('{"a":{"b":[3,2,1],"d":true},"m":"halo","z":1}');
    expect(sha256Hex(canonicalJsonStringify(a))).toBe(sha256Hex(canonicalJsonStringify(b)));
  });

  it("omits undefined/function object properties and normalizes array undefined to null", () => {
    const value = {
      b: undefined,
      a: 1,
      fn: () => 2,
      arr: [1, undefined, () => 3, "x"],
    };
    expect(canonicalJsonStringify(value)).toBe('{"a":1,"arr":[1,null,null,"x"]}');
  });

  it("handles Date via toJSON and rejects circular references", () => {
    const dt = new Date("2026-12-07T00:00:00.000Z");
    expect(canonicalJsonStringify({ createdAt: dt })).toBe('{"createdAt":"2026-12-07T00:00:00.000Z"}');

    const cyc: Record<string, unknown> = { a: 1 };
    cyc.self = cyc;
    expect(() => canonicalJsonStringify(cyc)).toThrow(TypeError);
  });
});
