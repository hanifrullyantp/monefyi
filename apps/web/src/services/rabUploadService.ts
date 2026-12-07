import Dexie, { type Table } from 'dexie';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase';
import { parseCsvGrid } from '@rab-module/upload/csvParser';
import { parsePdfPages } from '@rab-module/upload/pdfTextParser';
import { sha256BytesHex, sha256Hex } from '@rab-module/upload/sha256';
import { extractRabFromGrid } from '@rab-module/upload/tableExtractor';
import { parseXlsxBuffer } from '@rab-module/upload/xlsxAdapter';
import type {
  CorpusDocType,
  OcrProvider,
  ParsedRabDocument,
  PdfPageText,
  UploadLifecycleStatus,
  UploadedRabSession,
  XlsxAdapter,
} from '@rab-module/upload/types';

export const RAB_UPLOAD_PRIVATE_BUCKET = 'rab-uploads-private';
export const RAB_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
export const DEFAULT_OCR_MIN_CHARS_PER_PAGE = 80;

export type RabUploadSyncStatus = 'local_only' | 'synced' | 'pending_remote';

export interface StoredRabUploadSession extends UploadedRabSession {
  syncStatus: RabUploadSyncStatus;
  remoteUploadId?: string;
  rawStoragePath?: string | null;
  lastRemoteError?: string | null;
}

export interface PdfTextItemInput {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

export interface PdfJsModuleLike {
  GlobalWorkerOptions?: { workerSrc: string };
  getDocument: (src: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: () => Promise<{ items?: unknown[] }>;
        getViewport?: (opts: { scale: number }) => { width: number; height: number };
        render?: (opts: {
          canvasContext: CanvasRenderingContext2D;
          viewport: { width: number; height: number };
        }) => { promise: Promise<void> };
      }>;
      destroy: () => Promise<void> | void;
    }>;
  };
}

export interface TesseractLike {
  recognize?: (
    image: unknown,
    langs?: string,
  ) => Promise<{ data?: { text?: string; confidence?: number } }>;
  createWorker?: (langs?: string) => Promise<{
    recognize: (image: unknown) => Promise<{ data?: { text?: string; confidence?: number } }>;
    terminate: () => Promise<void>;
  }>;
}

export interface LazyOcrProviderOptions {
  loadTesseract?: () => Promise<TesseractLike | null>;
  hasCanvas?: () => boolean;
  lang?: string;
  pdfjsLoader?: () => Promise<PdfJsModuleLike>;
  renderPdfPages?: (buffer: ArrayBuffer | Uint8Array) => Promise<Uint8Array[]>;
  preferPageImages?: boolean;
}

export interface ParseRabUploadFileOptions {
  docType?: CorpusDocType;
  maxFileSizeBytes?: number;
  minCharsPerPage?: number;
  ocrProvider?: OcrProvider;
  pageImages?: Record<number, ArrayBuffer | Uint8Array> | Map<number, ArrayBuffer | Uint8Array>;
  parsedAt?: string;
  pdfjsLoader?: () => Promise<PdfJsModuleLike>;
  tesseractLoader?: () => Promise<TesseractLike | null>;
  hasCanvas?: () => boolean;
}

export interface SaveRabUploadSessionLocalMeta {
  syncStatus?: RabUploadSyncStatus;
  remoteUploadId?: string;
  rawStoragePath?: string | null;
  lastRemoteError?: string | null;
}

export interface SaveRabUploadSessionRemoteOptions {
  userId?: string;
  rawStoragePath?: string | null;
  /** Default true: bila tabel migrasi belum tersedia atau offline, tetap simpan lokal tanpa melempar error. */
  fallbackLocalOnly?: boolean;
}

export interface SaveRabUploadSessionResult {
  ok: boolean;
  savedLocally: boolean;
  syncedRemote: boolean;
  remoteUploadId: string;
  migrationPending?: boolean;
  offline?: boolean;
  unauthenticated?: boolean;
  error?: string;
  session: StoredRabUploadSession;
}

export interface PrivateBucketUploadParams {
  userId: string;
  uploadId: string;
  file: File | Blob | Uint8Array | ArrayBuffer;
  fileName?: string;
  contentType?: string;
}

export interface PrivateBucketUploadResult {
  ok: boolean;
  bucket: string;
  path: string;
  offline?: boolean;
  missingBucketOrPolicy?: boolean;
  error?: string;
}

export type PrivateBucketDeleteParams =
  | { path: string }
  | { userId: string; uploadId: string; fileName: string };

export interface PrivateBucketDeleteResult {
  ok: boolean;
  bucket: string;
  path: string;
  offline?: boolean;
  error?: string;
}

/* ---------- Format & File Utilities ---------- */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function getExtension(fileName: string): string {
  const base = fileName.trim().toLowerCase();
  const idx = base.lastIndexOf('.');
  return idx >= 0 ? base.slice(idx) : '';
}

export function detectRabUploadFormat(fileName: string, mimeType?: string): 'csv' | 'xlsx' | 'pdf' {
  const ext = getExtension(fileName);
  const mime = (mimeType ?? '').trim().toLowerCase();

  if (
    ext === '.csv' ||
    ext === '.txt' ||
    ext === '.tsv' ||
    mime === 'text/csv' ||
    mime === 'application/csv' ||
    mime === 'text/plain' ||
    mime === 'text/tab-separated-values'
  ) {
    return 'csv';
  }

  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel'
  ) {
    return 'xlsx';
  }

  if (ext === '.pdf' || mime === 'application/pdf') {
    return 'pdf';
  }

  throw new Error(
    `Format berkas "${fileName}" tidak didukung. Gunakan berkas CSV, TXT, XLSX/XLS, atau PDF.`,
  );
}

async function readFileBytes(file: File | Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Uint8Array(await new Response(file).arrayBuffer());
}

async function readFileUtf8Text(file: File, bytes: Uint8Array): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function sanitizeStorageFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? 'rab-upload';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '');
  return cleaned || 'rab-upload';
}

export function buildPrivateRabStoragePath(
  userId: string,
  uploadId: string,
  fileName: string,
): string {
  const safeUser = userId.trim();
  const safeUpload = uploadId.trim();
  if (!safeUser || !safeUpload) {
    throw new Error('userId dan uploadId wajib diisi untuk jalur storage privat.');
  }
  return `${safeUser}/${safeUpload}/${sanitizeStorageFileName(fileName)}`;
}

function toDeterministicUuid(seed: string): string {
  if (UUID_REGEX.test(seed)) return seed.toLowerCase();
  const hex = sha256Hex(seed);
  // Format sebagai UUID v4 valid (version=4, variant=8..b) agar diterima kolom UUID Postgres
  const part1 = hex.slice(0, 8);
  const part2 = hex.slice(8, 12);
  const part3 = `4${hex.slice(13, 16)}`;
  const variantNibble = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const part4 = `${variantNibble}${hex.slice(17, 20)}`;
  const part5 = hex.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

function isMissingRelationOrSchemaError(message?: string | null, code?: string | null): boolean {
  const msg = (message ?? '').toLowerCase();
  const c = (code ?? '').toUpperCase();
  return (
    c === 'PGRST205' ||
    c === '42P01' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('bucket not found')
  );
}

/* ---------- XLSX Adapter (SheetJS) ---------- */

export function createSheetJsXlsxAdapter(xlsxLib: typeof XLSX = XLSX): XlsxAdapter {
  return {
    name: 'sheetjs-xlsx',
    async readSheets(buffer) {
      const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      const workbook = xlsxLib.read(bytes, { type: 'array' });
      return (workbook.SheetNames ?? []).map((name) => {
        const ws = workbook.Sheets?.[name];
        if (!ws) return { name, rows: [] };
        const aoa = xlsxLib.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          defval: '',
          raw: false,
        });
        return {
          name,
          rows: aoa.map((row) =>
            Array.isArray(row)
              ? row.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
              : [],
          ),
        };
      });
    },
  };
}

/* ---------- PDF Text & Coordinate Line Reconstruction (pdfjs-dist) ---------- */

async function defaultLoadPdfJs(): Promise<PdfJsModuleLike> {
  const isNodeEnv =
    typeof window === 'undefined' &&
    typeof process !== 'undefined' &&
    Boolean(process.versions?.node);

  if (isNodeEnv) {
    const legacySpec = 'pdfjs-dist/legacy/build/pdf.mjs';
    const mod = (await import(/* @vite-ignore */ legacySpec)) as unknown as PdfJsModuleLike;
    return mod;
  }

  const pdfjs = (await import('pdfjs-dist')) as unknown as PdfJsModuleLike;
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).href;
  }
  return pdfjs;
}

export function groupPdfItemsIntoLines(rawItems: PdfTextItemInput[]): {
  lines: string[];
  items: NonNullable<PdfPageText['items']>;
} {
  const items: NonNullable<PdfPageText['items']> = [];
  for (const it of rawItems) {
    if (!it || typeof it.str !== 'string' || !it.str.trim()) continue;
    items.push({
      text: it.str,
      x: Array.isArray(it.transform) ? Number(it.transform[4] ?? 0) : 0,
      y: Array.isArray(it.transform) ? Number(it.transform[5] ?? 0) : 0,
      width: it.width,
      height: it.height,
    });
  }

  // Kelompokkan per baris berdasarkan toleransi koordinat Y <= 2.5 (identik dengan pdf-teks.mjs)
  const rows: { y: number; parts: { x: number; text: string }[] }[] = [];
  for (const it of items) {
    const bucket = rows.find((r) => Math.abs(r.y - it.y) <= 2.5);
    if (bucket) {
      bucket.parts.push({ x: it.x, text: it.text });
    } else {
      rows.push({ y: it.y, parts: [{ x: it.x, text: it.text }] });
    }
  }

  rows.sort((a, b) => b.y - a.y);
  const lines = rows
    .map((r) =>
      r.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text.trim())
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean);

  return { lines, items };
}

export async function extractPdfPagesFromBuffer(
  buffer: ArrayBuffer | Uint8Array,
  options?: { pdfjsLoader?: () => Promise<PdfJsModuleLike> },
): Promise<PdfPageText[]> {
  const pdfjs = await (options?.pdfjsLoader ?? defaultLoadPdfJs)();
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;

  try {
    const pages: PdfPageText[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const rawItems = (content.items ?? []) as PdfTextItemInput[];
      const { lines, items } = groupPdfItemsIntoLines(rawItems);
      const text = lines.join('\n');
      pages.push({
        pageNumber: p,
        text,
        lines,
        items,
        hasEmbeddedText: text.replace(/\s+/g, '').length > 0,
      });
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

/* ---------- Lazy OCR Provider (tesseract.js opsional di runtime browser) ---------- */

function defaultHasCanvasSupport(): boolean {
  return typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined';
}

async function defaultLoadTesseract(): Promise<TesseractLike | null> {
  try {
    // Hindari resolusi statis Vite saat paket opsional tesseract.js belum terpasang
    const pkgName = `tesseract${'.js'}`;
    const mod = (await import(/* @vite-ignore */ pkgName)) as {
      default?: TesseractLike;
    } & TesseractLike;
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

async function renderPdfPagesToPngBuffers(
  buffer: ArrayBuffer | Uint8Array,
  pdfjsLoader: () => Promise<PdfJsModuleLike>,
): Promise<Uint8Array[]> {
  if (typeof document === 'undefined') return [];
  const pdfjs = await pdfjsLoader();
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({
    data,
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const images: Uint8Array[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      if (!page.getViewport || !page.render) continue;
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      await page.render({ canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (blob) {
        images.push(new Uint8Array(await blob.arrayBuffer()));
      }
    }
  } finally {
    await doc.destroy();
  }
  return images;
}

export function createLazyTesseractOcrProvider(options?: LazyOcrProviderOptions): OcrProvider {
  const checkCanvas = options?.hasCanvas ?? defaultHasCanvasSupport;
  const loadTesseract = options?.loadTesseract ?? defaultLoadTesseract;
  const pdfjsLoader = options?.pdfjsLoader ?? defaultLoadPdfJs;
  const lang = options?.lang ?? 'ind+eng';
  let cachedTesseract: TesseractLike | null | undefined;

  async function resolveTesseract(): Promise<TesseractLike | null> {
    if (!checkCanvas()) return null;
    if (cachedTesseract !== undefined) return cachedTesseract;
    cachedTesseract = await loadTesseract();
    return cachedTesseract;
  }

  async function runOcrOnImage(
    tesseract: TesseractLike,
    image: ArrayBuffer | Uint8Array,
    mimeType = 'image/png',
  ): Promise<{ text: string; confidence?: number; lines?: string[] }> {
    const bytes = image instanceof Uint8Array ? image : new Uint8Array(image);
    const input =
      typeof Blob !== 'undefined'
        ? new Blob([bytes as BlobPart], { type: mimeType })
        : bytes;

    let result: { data?: { text?: string; confidence?: number } } | undefined;
    if (typeof tesseract.recognize === 'function') {
      result = await tesseract.recognize(input, lang);
    } else if (typeof tesseract.createWorker === 'function') {
      const worker = await tesseract.createWorker(lang);
      try {
        result = await worker.recognize(input);
      } finally {
        await worker.terminate();
      }
    }

    const text = result?.data?.text ?? '';
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      text,
      confidence: result?.data?.confidence,
      lines,
    };
  }

  const canRenderPdfDirectly =
    !options?.preferPageImages &&
    (Boolean(options?.renderPdfPages) || typeof document !== 'undefined');

  const provider: OcrProvider = {
    name: 'tesseract-lazy-browser',
    async isAvailable() {
      const tesseract = await resolveTesseract();
      return Boolean(
        tesseract &&
          (typeof tesseract.recognize === 'function' ||
            typeof tesseract.createWorker === 'function'),
      );
    },
    async extractTextFromImage(image, mimeType) {
      const tesseract = await resolveTesseract();
      if (!tesseract) {
        throw new Error('OCR tidak tersedia pada environment tanpa canvas atau tesseract.js.');
      }
      return runOcrOnImage(tesseract, image, mimeType);
    },
  };

  if (canRenderPdfDirectly) {
    provider.extractPdfPages = async (buffer) => {
      const tesseract = await resolveTesseract();
      if (!tesseract) return [];
      const pageImages = options?.renderPdfPages
        ? await options.renderPdfPages(buffer)
        : await renderPdfPagesToPngBuffers(buffer, pdfjsLoader);
      const pages: PdfPageText[] = [];
      for (let i = 0; i < pageImages.length; i++) {
        const res = await runOcrOnImage(tesseract, pageImages[i], 'image/png');
        pages.push({
          pageNumber: i + 1,
          text: res.text,
          lines: res.lines,
          hasEmbeddedText: false,
          ocrUsed: true,
          confidence: res.confidence,
        });
      }
      return pages;
    };
  }

  return provider;
}

/* ---------- Entry Point Parser Unggahan Browser ---------- */

export async function parseRabUploadFile(
  file: File,
  options?: ParseRabUploadFileOptions,
): Promise<ParsedRabDocument> {
  const maxBytes = options?.maxFileSizeBytes ?? RAB_UPLOAD_MAX_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      `Ukuran berkas "${file.name}" (${Math.round(file.size / 1024 / 1024)} MB) melebihi batas maksimal ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    );
  }

  const format = detectRabUploadFormat(file.name, file.type);
  const bytes = await readFileBytes(file);
  if (bytes.byteLength > maxBytes) {
    throw new Error(
      `Ukuran berkas "${file.name}" melebihi batas maksimal ${Math.round(maxBytes / 1024 / 1024)} MB.`,
    );
  }

  const fileSha256 = sha256BytesHex(bytes);
  const fileSizeBytes = file.size > 0 ? file.size : bytes.byteLength;

  if (format === 'csv') {
    const text = await readFileUtf8Text(file, bytes);
    const grid = parseCsvGrid(text);
    return extractRabFromGrid(grid, {
      fileName: file.name,
      format: 'csv',
      fileFormat: 'csv',
      parseMethod: 'csv_grid',
      fileSizeBytes,
      fileSha256,
      docType: options?.docType,
      parsedAt: options?.parsedAt,
    });
  }

  if (format === 'xlsx') {
    const xlsxAdapter = createSheetJsXlsxAdapter(XLSX);
    return parseXlsxBuffer(bytes, xlsxAdapter, file.name, {
      docType: options?.docType,
      fileSha256,
      parsedAt: options?.parsedAt,
    });
  }

  // Jalur PDF: ekstrak teks koordinat per halaman via pdfjs-dist, lalu serahkan ke parsePdfPages
  const pages = await extractPdfPagesFromBuffer(bytes, {
    pdfjsLoader: options?.pdfjsLoader,
  });
  const ocrProvider =
    options?.ocrProvider ??
    createLazyTesseractOcrProvider({
      loadTesseract: options?.tesseractLoader,
      hasCanvas: options?.hasCanvas,
      pdfjsLoader: options?.pdfjsLoader,
      preferPageImages: Boolean(options?.pageImages),
    });

  return parsePdfPages(pages, {
    fileName: file.name,
    ocrProvider,
    minCharsPerPage: options?.minCharsPerPage ?? DEFAULT_OCR_MIN_CHARS_PER_PAGE,
    pdfBuffer: bytes,
    pageImages: options?.pageImages,
    fileSizeBytes,
    fileSha256,
    docType: options?.docType,
    parsedAt: options?.parsedAt,
  });
}

export function createUploadedRabSession(
  parsed: ParsedRabDocument,
  overrides?: Partial<UploadedRabSession>,
): UploadedRabSession {
  const now = new Date().toISOString();
  return {
    id: overrides?.id ?? parsed.id,
    createdAt: overrides?.createdAt ?? now,
    updatedAt: overrides?.updatedAt ?? now,
    status: overrides?.status ?? 'terproses',
    fileName: overrides?.fileName ?? parsed.fileName,
    fileFormat: overrides?.fileFormat ?? parsed.fileFormat,
    fileSha256: overrides?.fileSha256 ?? parsed.fileSha256,
    parsed,
    mapping: overrides?.mapping,
    params: overrides?.params,
    report: overrides?.report,
    anonymization: overrides?.anonymization,
    consent: overrides?.consent,
    candidate: overrides?.candidate,
    linkedProjectId: overrides?.linkedProjectId,
    notes: overrides?.notes,
  };
}

/* ---------- Penyimpanan Lokal IndexedDB (Dexie) dengan Fallback Memori ---------- */

class RabUploadDatabase extends Dexie {
  sessions!: Table<StoredRabUploadSession, string>;

  constructor() {
    super('froyek-rab-uploads');
    this.version(1).stores({
      sessions: 'id, updatedAt, status, syncStatus',
    });
  }
}

interface LocalUploadStore {
  get(id: string): Promise<StoredRabUploadSession | null>;
  put(record: StoredRabUploadSession): Promise<void>;
  list(): Promise<StoredRabUploadSession[]>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
}

const memorySessions = new Map<string, StoredRabUploadSession>();

const memoryStore: LocalUploadStore = {
  async get(id) {
    return memorySessions.get(id) ?? null;
  },
  async put(record) {
    memorySessions.set(record.id, record);
  },
  async list() {
    return Array.from(memorySessions.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  },
  async remove(id) {
    memorySessions.delete(id);
  },
  async clear() {
    memorySessions.clear();
  },
};

let dexieInstance: RabUploadDatabase | null = null;

function getDexieDb(): RabUploadDatabase | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dexieInstance) {
    dexieInstance = new RabUploadDatabase();
  }
  return dexieInstance;
}

async function withLocalStore<T>(
  op: (store: LocalUploadStore) => Promise<T>,
): Promise<T> {
  const db = getDexieDb();
  if (!db) {
    return op(memoryStore);
  }
  const dexieStore: LocalUploadStore = {
    async get(id) {
      return (await db.sessions.get(id)) ?? null;
    },
    async put(record) {
      await db.sessions.put(record);
    },
    async list() {
      return db.sessions.orderBy('updatedAt').reverse().toArray();
    },
    async remove(id) {
      await db.sessions.delete(id);
    },
    async clear() {
      await db.sessions.clear();
    },
  };
  try {
    return await op(dexieStore);
  } catch {
    return op(memoryStore);
  }
}

export async function saveRabUploadSessionLocal(
  session: UploadedRabSession,
  meta?: SaveRabUploadSessionLocalMeta,
): Promise<StoredRabUploadSession> {
  const existing = await getRabUploadSessionLocal(session.id);
  const now = new Date().toISOString();
  const record: StoredRabUploadSession = {
    ...session,
    updatedAt: session.updatedAt || now,
    syncStatus: meta?.syncStatus ?? existing?.syncStatus ?? 'local_only',
    remoteUploadId: meta?.remoteUploadId ?? existing?.remoteUploadId ?? toDeterministicUuid(session.id),
    rawStoragePath:
      meta?.rawStoragePath !== undefined ? meta.rawStoragePath : (existing?.rawStoragePath ?? null),
    lastRemoteError:
      meta?.lastRemoteError !== undefined ? meta.lastRemoteError : (existing?.lastRemoteError ?? null),
  };
  await withLocalStore((store) => store.put(record));
  return record;
}

export async function getRabUploadSessionLocal(id: string): Promise<StoredRabUploadSession | null> {
  return withLocalStore((store) => store.get(id));
}

export async function listRabUploadSessionsLocal(): Promise<StoredRabUploadSession[]> {
  return withLocalStore((store) => store.list());
}

export async function deleteRabUploadSessionLocal(id: string): Promise<void> {
  await withLocalStore((store) => store.remove(id));
}

export async function clearRabUploadSessionsLocal(): Promise<void> {
  await withLocalStore((store) => store.clear());
}

/* ---------- Layer Storage Privat Supabase ('rab-uploads-private') ---------- */

export async function uploadRawRabFileToPrivateBucket(
  params: PrivateBucketUploadParams,
): Promise<PrivateBucketUploadResult> {
  const fileName =
    params.fileName ??
    (typeof File !== 'undefined' && params.file instanceof File ? params.file.name : 'rab-upload');
  const path = buildPrivateRabStoragePath(params.userId, params.uploadId, fileName);

  if (isNavigatorOffline()) {
    return {
      ok: false,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
      offline: true,
      error: 'Sedang offline; berkas mentah tidak diunggah ke cloud.',
    };
  }

  try {
    const contentType =
      params.contentType ??
      (typeof Blob !== 'undefined' && params.file instanceof Blob && params.file.type
        ? params.file.type
        : undefined);
    const { error } = await supabase.storage
      .from(RAB_UPLOAD_PRIVATE_BUCKET)
      .upload(path, params.file, {
        ...(contentType ? { contentType } : {}),
        upsert: true,
      });

    if (error) {
      const missingBucketOrPolicy = isMissingRelationOrSchemaError(error.message);
      return {
        ok: false,
        bucket: RAB_UPLOAD_PRIVATE_BUCKET,
        path,
        missingBucketOrPolicy,
        error: error.message,
      };
    }

    return {
      ok: true,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
    };
  } catch (err) {
    return {
      ok: false,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function deleteRawRabFileFromPrivateBucket(
  params: PrivateBucketDeleteParams,
): Promise<PrivateBucketDeleteResult> {
  const path =
    'path' in params
      ? params.path
      : buildPrivateRabStoragePath(params.userId, params.uploadId, params.fileName);

  if (isNavigatorOffline()) {
    return {
      ok: false,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
      offline: true,
      error: 'Sedang offline; penghapusan berkas di cloud ditunda.',
    };
  }

  try {
    const { error } = await supabase.storage.from(RAB_UPLOAD_PRIVATE_BUCKET).remove([path]);
    if (error) {
      return {
        ok: false,
        bucket: RAB_UPLOAD_PRIVATE_BUCKET,
        path,
        error: error.message,
      };
    }
    return {
      ok: true,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
    };
  } catch (err) {
    return {
      ok: false,
      bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      path,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/* ---------- Layer Persistensi Supabase Opsional (Graceful Degradation) ---------- */

async function resolveAuthenticatedUserId(explicitUserId?: string): Promise<string | null> {
  if (explicitUserId) return explicitUserId;
  try {
    const authObj = supabase.auth as {
      getUser?: () => Promise<{ data?: { user?: { id?: string } | null } }>;
      getSession?: () => Promise<{ data?: { session?: { user?: { id?: string } | null } | null } }>;
    };
    if (typeof authObj.getUser === 'function') {
      const res = await authObj.getUser();
      if (res?.data?.user?.id) return res.data.user.id;
    }
    if (typeof authObj.getSession === 'function') {
      const res = await authObj.getSession();
      if (res?.data?.session?.user?.id) return res.data.session.user.id;
    }
  } catch {
    return null;
  }
  return null;
}

function buildUploadItemRows(
  session: UploadedRabSession,
  remoteUploadId: string,
  userId: string,
): Record<string, unknown>[] {
  if (session.mapping && session.mapping.rows.length > 0) {
    return session.mapping.rows.map((mapped) => ({
      upload_id: remoteUploadId,
      owner_id: userId,
      row_index: mapped.rowIndex,
      row_kind: mapped.sourceRow.kind,
      section_heading: mapped.sourceRow.paketHint ?? null,
      raw_description: mapped.sourceRow.uraian,
      raw_unit: mapped.sourceRow.satuan ?? null,
      normalized_unit: mapped.matchedSatuan ?? mapped.sourceRow.satuan ?? null,
      volume: mapped.sourceRow.volume ?? null,
      unit_price: mapped.sourceRow.hargaSatuan ?? null,
      total_price: mapped.sourceRow.jumlah ?? null,
      mapped_work_item_id: mapped.workItemId,
      mapped_analisis_id: mapped.analisisId,
      confidence_score: mapped.confidence,
      confidence_band: mapped.band,
      needs_confirmation: mapped.needsConfirmation,
      user_confirmed: mapped.userConfirmed,
    }));
  }

  return session.parsed.rows.map((row) => ({
    upload_id: remoteUploadId,
    owner_id: userId,
    row_index: row.rowIndex,
    row_kind: row.kind,
    section_heading: row.paketHint ?? null,
    raw_description: row.uraian,
    raw_unit: row.satuan ?? null,
    normalized_unit: row.satuan ?? null,
    volume: row.volume ?? null,
    unit_price: row.hargaSatuan ?? null,
    total_price: row.jumlah ?? null,
    mapped_work_item_id: null,
    mapped_analisis_id: null,
    confidence_score: row.parseConfidence ?? null,
    confidence_band: 'unmapped',
    needs_confirmation: true,
    user_confirmed: false,
  }));
}

export async function saveRabUploadSessionRemote(
  session: UploadedRabSession,
  options?: SaveRabUploadSessionRemoteOptions,
): Promise<SaveRabUploadSessionResult> {
  const existingLocal = await getRabUploadSessionLocal(session.id);
  const remoteUploadId = existingLocal?.remoteUploadId ?? toDeterministicUuid(session.id);

  // Selalu simpan lokal terlebih dahulu agar analisis privat tidak pernah hilang
  let localRecord = await saveRabUploadSessionLocal(session, {
    syncStatus: 'pending_remote',
    remoteUploadId,
    rawStoragePath:
      options?.rawStoragePath !== undefined
        ? options.rawStoragePath
        : (existingLocal?.rawStoragePath ?? null),
    lastRemoteError: null,
  });

  if (isNavigatorOffline()) {
    localRecord = await saveRabUploadSessionLocal(session, {
      syncStatus: 'local_only',
      remoteUploadId,
      lastRemoteError: 'Mode offline',
    });
    return {
      ok: false,
      savedLocally: true,
      syncedRemote: false,
      remoteUploadId,
      offline: true,
      error: 'Sedang offline; sesi disimpan lokal di IndexedDB.',
      session: localRecord,
    };
  }

  const userId = await resolveAuthenticatedUserId(options?.userId);
  if (!userId) {
    localRecord = await saveRabUploadSessionLocal(session, {
      syncStatus: 'local_only',
      remoteUploadId,
      lastRemoteError: 'Pengguna belum masuk',
    });
    return {
      ok: false,
      savedLocally: true,
      syncedRemote: false,
      remoteUploadId,
      unauthenticated: true,
      error: 'Sesi disimpan lokal; login diperlukan untuk sinkronisasi cloud.',
      session: localRecord,
    };
  }

  try {
    const uploadPayload = {
      id: remoteUploadId,
      owner_id: userId,
      file_name: session.fileName,
      file_format: session.fileFormat,
      file_size_bytes: Math.max(0, Math.round(session.parsed.fileSizeBytes ?? 0)),
      raw_storage_bucket: RAB_UPLOAD_PRIVATE_BUCKET,
      raw_storage_path: localRecord.rawStoragePath ?? null,
      raw_deleted_at: session.rawDeletedAt ?? null,
      parse_method: session.parsed.metadata?.parseMethod ?? session.fileFormat,
      parse_accuracy_hint:
        session.mapping?.metrics.averageConfidence !== undefined
          ? Math.round(session.mapping.metrics.averageConfidence * 10000) / 10000
          : null,
      project_params: (session.params ?? {}) as Record<string, unknown>,
      lifecycle_status: session.status as UploadLifecycleStatus,
    };

    const { error: uploadErr } = await supabase
      .from('rab_upload')
      .upsert(uploadPayload, { onConflict: 'id' });

    if (uploadErr) {
      const migrationPending = isMissingRelationOrSchemaError(
        uploadErr.message,
        (uploadErr as { code?: string }).code,
      );
      localRecord = await saveRabUploadSessionLocal(session, {
        syncStatus: 'local_only',
        remoteUploadId,
        lastRemoteError: uploadErr.message,
      });
      if (options?.fallbackLocalOnly === false && !migrationPending) {
        throw new Error(uploadErr.message);
      }
      return {
        ok: false,
        savedLocally: true,
        syncedRemote: false,
        remoteUploadId,
        migrationPending,
        error: uploadErr.message,
        session: localRecord,
      };
    }

    // Sinkronkan baris item RAB unggahan
    const itemRows = buildUploadItemRows(session, remoteUploadId, userId);
    if (itemRows.length > 0) {
      await supabase
        .from('rab_upload_item')
        .delete()
        .eq('upload_id', remoteUploadId)
        .eq('owner_id', userId);
      const { error: itemErr } = await supabase.from('rab_upload_item').insert(itemRows);
      if (itemErr && !isMissingRelationOrSchemaError(itemErr.message)) {
        console.warn('[rabUploadService] gagal simpan rab_upload_item:', itemErr.message);
      }
    }

    // Sinkronkan hasil perbandingan benchmark bila sudah tersedia (Fase U3)
    if (session.report) {
      const analysisPayload = {
        upload_id: remoteUploadId,
        owner_id: userId,
        linked_project_id: session.linkedProjectId ?? null,
        engine_total: session.report.benchmarkTotal,
        engine_p10: session.report.benchmarkP10,
        engine_p90: session.report.benchmarkP90,
        user_total: session.report.uploadedGrandTotal,
        diff_rp: session.report.totalDiffAmount,
        diff_pct: session.report.totalDiffPercent,
        report_payload: session.report as unknown as Record<string, unknown>,
        honest_disclaimer: session.report.disclaimers as unknown as Record<string, unknown>,
      };
      const { error: analysisErr } = await supabase
        .from('rab_upload_analysis')
        .insert(analysisPayload);
      if (analysisErr && !isMissingRelationOrSchemaError(analysisErr.message)) {
        console.warn('[rabUploadService] gagal simpan rab_upload_analysis:', analysisErr.message);
      }
    }

    // Sinkronkan persetujuan korpus bila sudah dipilih pengguna (terpisah dari ToS)
    if (session.consent) {
      const consentPayload = {
        upload_id: remoteUploadId,
        owner_id: userId,
        opted_in: session.consent.optedIn,
        consent_tier: session.consent.tier,
        separated_from_tos: session.consent.separatedFromTos,
        consent_text_version: session.consent.consentTextVersion,
        legal_review_status: session.consent.legalReviewStatus,
        preview_payload_sha256: session.consent.previewPayloadSha256,
        consented_at: session.consent.optedIn ? session.consent.consentedAt : null,
        revoked_at: session.consent.revokedAt ?? null,
        revocation_reason: session.consent.revocationReason ?? null,
      };
      const { error: consentErr } = await supabase
        .from('rab_corpus_consent')
        .upsert(consentPayload, { onConflict: 'upload_id' });
      if (consentErr && !isMissingRelationOrSchemaError(consentErr.message)) {
        console.warn('[rabUploadService] gagal simpan rab_corpus_consent:', consentErr.message);
      }
    }

    localRecord = await saveRabUploadSessionLocal(session, {
      syncStatus: 'synced',
      remoteUploadId,
      lastRemoteError: null,
    });

    return {
      ok: true,
      savedLocally: true,
      syncedRemote: true,
      remoteUploadId,
      session: localRecord,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const migrationPending = isMissingRelationOrSchemaError(message);
    localRecord = await saveRabUploadSessionLocal(session, {
      syncStatus: 'local_only',
      remoteUploadId,
      lastRemoteError: message,
    });
    return {
      ok: false,
      savedLocally: true,
      syncedRemote: false,
      remoteUploadId,
      migrationPending,
      error: message,
      session: localRecord,
    };
  }
}

export async function listRabUploadSessionsRemoteFallbackLocal(): Promise<{
  sessions: StoredRabUploadSession[];
  fromSupabase: boolean;
  migrationPending?: boolean;
  error?: string;
}> {
  const localSessions = await listRabUploadSessionsLocal();

  if (isNavigatorOffline()) {
    return {
      sessions: localSessions,
      fromSupabase: false,
      error: 'Sedang offline; menampilkan sesi dari penyimpanan lokal.',
    };
  }

  const userId = await resolveAuthenticatedUserId();
  if (!userId) {
    return {
      sessions: localSessions,
      fromSupabase: false,
    };
  }

  try {
    const { data, error } = await supabase
      .from('rab_upload')
      .select(
        'id,file_name,file_format,file_size_bytes,raw_storage_path,lifecycle_status,project_params,created_at,updated_at',
      )
      .eq('owner_id', userId)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (error) {
      return {
        sessions: localSessions,
        fromSupabase: false,
        migrationPending: isMissingRelationOrSchemaError(
          error.message,
          (error as { code?: string }).code,
        ),
        error: error.message,
      };
    }

    const byRemoteId = new Map<string, StoredRabUploadSession>();
    for (const s of localSessions) {
      if (s.remoteUploadId) byRemoteId.set(s.remoteUploadId, s);
    }

    const merged: StoredRabUploadSession[] = [...localSessions];
    for (const row of data ?? []) {
      const remoteId = String(row.id);
      if (byRemoteId.has(remoteId)) continue;
      const fileFormat = (row.file_format as StoredRabUploadSession['fileFormat']) ?? 'csv';
      const fileName = String(row.file_name ?? 'rab-upload');
      merged.push({
        id: remoteId,
        remoteUploadId: remoteId,
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
        status: (row.lifecycle_status as UploadLifecycleStatus) ?? 'unggahan',
        fileName,
        fileFormat,
        fileSha256: sha256Hex(remoteId),
        rawStoragePath: row.raw_storage_path ? String(row.raw_storage_path) : null,
        syncStatus: 'synced',
        params: (row.project_params as UploadedRabSession['params']) ?? undefined,
        parsed: {
          id: remoteId,
          fileName,
          fileFormat,
          fileSizeBytes: Number(row.file_size_bytes ?? 0),
          fileSha256: sha256Hex(remoteId),
          parsedAt: String(row.created_at ?? new Date().toISOString()),
          rows: [],
          summaries: [],
          computedItemsSum: 0,
          currency: 'IDR',
          warnings: [
            'Metadata sesi dimuat dari cloud; rincian baris lengkap tersedia pada perangkat asal atau setelah unggah ulang.',
          ],
        },
      });
    }

    merged.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return {
      sessions: merged,
      fromSupabase: true,
    };
  } catch (err) {
    return {
      sessions: localSessions,
      fromSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
