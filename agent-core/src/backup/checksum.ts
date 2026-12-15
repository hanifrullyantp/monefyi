export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJsonStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`)
    .join(',')}}`;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const buf = new Uint8Array(bytes).buffer;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const hashBuf = await subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  throw new Error('WebCrypto subtle.digest tidak tersedia untuk verifikasi SHA-256.');
}

async function readStreamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function gzipCompressText(text: string): Promise<{ bytes: Uint8Array; compressed: boolean }> {
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('gzip');
    const writer = cs.writable.getWriter();
    // Mulai membaca readable stream bersamaan dengan write() agar tidak deadlock backpressure di Deno >64KB (FND-014)
    const readPromise = readStreamToBytes(cs.readable);
    const writePromise = writer.write(raw).then(() => writer.close());
    const [out] = await Promise.all([readPromise, writePromise]);
    return { bytes: out, compressed: true };
  }
  return { bytes: raw, compressed: false };
}

export async function gzipDecompressToText(bytes: Uint8Array): Promise<string> {
  const isGzipMagic = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzipMagic && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const readPromise = readStreamToBytes(ds.readable);
    const writePromise = writer.write(new Uint8Array(bytes)).then(() => writer.close());
    const [out] = await Promise.all([readPromise, writePromise]);
    return new TextDecoder().decode(out);
  }
  return new TextDecoder().decode(bytes);
}
