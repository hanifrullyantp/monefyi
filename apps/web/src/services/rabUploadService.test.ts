import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import type { UploadedRabSession } from '@rab-module/upload/types';

/* ---------- Mock Supabase client ---------- */

type SupabaseTableResult = { data: unknown; error: { message: string; code?: string } | null };

let mockAuthUser: { id: string; email?: string } | null = null;
let mockStorageUploadResult: SupabaseTableResult = { data: { path: 'ok' }, error: null };
let mockStorageRemoveResult: SupabaseTableResult = { data: [], error: null };
let mockTableResponses: Record<string, SupabaseTableResult> = {};

const storageUploadCalls: Array<{ bucket: string; path: string; options: unknown }> = [];
const storageRemoveCalls: Array<{ bucket: string; paths: string[] }> = [];
const tableOpCalls: Array<{ table: string; op: string; payload?: unknown }> = [];

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: async () => ({
        data: { user: mockAuthUser },
        error: null,
      }),
      getSession: async () => ({
        data: { session: mockAuthUser ? { user: mockAuthUser, access_token: 'tok' } : null },
        error: null,
      }),
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _file: unknown, options: unknown) => {
          storageUploadCalls.push({ bucket, path, options });
          return mockStorageUploadResult;
        },
        remove: async (paths: string[]) => {
          storageRemoveCalls.push({ bucket, paths });
          return mockStorageRemoveResult;
        },
      }),
    },
    from: (table: string) => ({
      upsert: async (payload: unknown) => {
        tableOpCalls.push({ table, op: 'upsert', payload });
        return mockTableResponses[table] ?? { data: null, error: null };
      },
      insert: async (payload: unknown) => {
        tableOpCalls.push({ table, op: 'insert', payload });
        return mockTableResponses[table] ?? { data: null, error: null };
      },
      delete: () => ({
        eq: () => ({
          eq: async () => {
            tableOpCalls.push({ table, op: 'delete' });
            return mockTableResponses[`${table}:delete`] ?? { data: null, error: null };
          },
        }),
      }),
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: async () => {
              tableOpCalls.push({ table, op: 'select' });
              return mockTableResponses[`${table}:select`] ?? { data: [], error: null };
            },
          }),
        }),
      }),
    }),
  },
}));

/* ---------- Test Helpers ---------- */

function createTestFile(
  content: string | Uint8Array,
  name: string,
  type: string,
): File {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  if (typeof File !== 'undefined') {
    return new File([bytes as BlobPart], name, { type });
  }
  return {
    name,
    type,
    size: bytes.byteLength,
    lastModified: Date.now(),
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    text: async () => new TextDecoder('utf-8').decode(bytes),
  } as unknown as File;
}

/** Bangun berkas PDF 1.4 valid minimal dengan teks tertanam untuk menguji pdfjs-dist secara nyata. */
function buildMinimalPdfBytes(lines: string[]): Uint8Array {
  const escapePdfText = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const textOps = lines
    .map((line, idx) => {
      const y = 760 - idx * 18;
      return `BT /F1 10 Tf 40 ${y} Td (${escapePdfText(line)}) Tj ET`;
    })
    .join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(textOps, 'utf8')} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf, 'utf8'));
}

/* ---------- Test Suite ---------- */

describe('services/rabUploadService', () => {
  beforeEach(async () => {
    mockAuthUser = null;
    mockStorageUploadResult = { data: { path: 'ok' }, error: null };
    mockStorageRemoveResult = { data: [], error: null };
    mockTableResponses = {};
    storageUploadCalls.length = 0;
    storageRemoveCalls.length = 0;
    tableOpCalls.length = 0;

    const { clearRabUploadSessionsLocal } = await import('./rabUploadService');
    await clearRabUploadSessionsLocal();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mem-parse berkas CSV UTF-8 dengan BOM dan pemisah ";" menjadi ParsedRabDocument valid', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const csvContent =
      '\uFEFFNo;Uraian Pekerjaan;Satuan;Volume;Harga Satuan;Jumlah Harga\r\n' +
      'I;PEKERJAAN PERSIAPAN;;;;\r\n' +
      '1;Pembersihan lahan dan perataan;m2;120;25000;3000000\r\n' +
      '2;Pasangan dinding bata ringan t.10 cm;m2;85,5;160000;13680000\r\n' +
      ';SUBTOTAL 1;;;;16680000\r\n' +
      ';PPN 11%;;;;1834800\r\n' +
      ';GRAND TOTAL;;;;18514800\r\n';

    const file = createTestFile(csvContent, 'rab-rumah-45.csv', 'text/csv');
    const doc = await parseRabUploadFile(file, { docType: 'rab_perencanaan' });

    expect(doc.fileFormat).toBe('csv');
    expect(doc.fileName).toBe('rab-rumah-45.csv');
    expect(doc.docType).toBe('rab_perencanaan');
    expect(doc.fileSha256).toMatch(/^[0-9a-f]{64}$/);
    const items = doc.rows.filter((r) => r.kind === 'item');
    expect(items).toHaveLength(2);
    expect(items[1].volume).toBeCloseTo(85.5, 4);
    expect(doc.computedItemsSum).toBe(16680000);
    expect(doc.declaredSubtotal).toBe(16680000);
    expect(doc.declaredPpn).toBe(1834800);
    expect(doc.declaredGrandTotal).toBe(18514800);
  });

  it('mem-parse berkas TXT berpemisah tab menggunakan jalur CSV/grid', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const txtContent = [
      'No\tUraian Pekerjaan\tSat\tVol\tHarga Satuan\tJumlah',
      '1\tGalian tanah pondasi\tm3\t24\t95000\t2280000',
      '\tGRAND TOTAL\t\t\t\t2280000',
    ].join('\n');

    const file = createTestFile(txtContent, 'rab-galian.txt', 'text/plain');
    const doc = await parseRabUploadFile(file);

    expect(doc.fileFormat).toBe('csv');
    const items = doc.rows.filter((r) => r.kind === 'item');
    expect(items).toHaveLength(1);
    expect(items[0].satuan).toBe('m³');
    expect(doc.computedItemsSum).toBe(2280000);
  });

  it('mem-parse berkas XLSX multi-sheet via XlsxAdapter dan memilih sheet RAB utama', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');

    const wb = XLSX.utils.book_new();
    const coverSheet = XLSX.utils.aoa_to_sheet([
      ['PROYEK RUMAH TINGGAL'],
      ['Catatan', 'Dokumen Analisa Harga Satuan'],
    ]);
    const rabSheet = XLSX.utils.aoa_to_sheet([
      ['No', 'Uraian Pekerjaan', 'Satuan', 'Volume', 'Harga Satuan', 'Jumlah Harga'],
      ['A', 'PEKERJAAN PONDASI & STRUKTUR', '', '', '', ''],
      ['1', 'Galian tanah pondasi menerus', 'm3', '18.5', '110000', '2035000'],
      ['2', 'Pasangan batu kali 1:4', 'm3', '12', '950000', '11400000'],
      ['', 'SUBTOTAL 1', '', '', '', '13435000'],
      ['', 'GRAND TOTAL', '', '', '', '13435000'],
    ]);
    XLSX.utils.book_append_sheet(wb, coverSheet, 'Cover');
    XLSX.utils.book_append_sheet(wb, rabSheet, 'RAB Detail');

    const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    const file = createTestFile(
      bytes,
      'rab-struktur.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    const doc = await parseRabUploadFile(file);
    expect(doc.fileFormat).toBe('xlsx');
    expect(doc.sheetNames).toEqual(['Cover', 'RAB Detail']);
    expect(doc.selectedSheet).toBe('RAB Detail');
    const items = doc.rows.filter((r) => r.kind === 'item');
    expect(items).toHaveLength(2);
    expect(doc.computedItemsSum).toBe(13435000);
    expect(doc.declaredGrandTotal).toBe(13435000);
  });

  it('mengelompokkan item koordinat PDF per baris seperti pdf-teks.mjs', async () => {
    const { groupPdfItemsIntoLines } = await import('./rabUploadService');
    const { lines } = groupPdfItemsIntoLines([
      { str: '1', transform: [1, 0, 0, 1, 40, 700] },
      { str: '2.000.000', transform: [1, 0, 0, 1, 420, 701.5] },
      { str: 'Galian tanah', transform: [1, 0, 0, 1, 80, 699.5] },
      { str: 'm3', transform: [1, 0, 0, 1, 260, 700] },
      { str: '20', transform: [1, 0, 0, 1, 310, 700] },
      { str: '100.000', transform: [1, 0, 0, 1, 360, 700] },
      { str: 'GRAND TOTAL 2.000.000', transform: [1, 0, 0, 1, 40, 660] },
    ]);

    expect(lines).toEqual([
      '1 Galian tanah m3 20 100.000 2.000.000',
      'GRAND TOTAL 2.000.000',
    ]);
  });

  it('mem-parse PDF berteks tertanam via pdfjs-dist tanpa memanggil OCR', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const pdfBytes = buildMinimalPdfBytes([
      'RENCANA ANGGARAN BIAYA RUMAH TINGGAL',
      'I. PEKERJAAN PERSIAPAN DAN TANAH',
      '1 Pembersihan lahan dan bouwplank m2 100 35.000 3.500.000',
      '2 Galian tanah pondasi menerus m3 24,5 120.000 2.940.000',
      '3 Urugan pasir bawah pondasi m3 4,2 320.000 1.344.000',
      'SUBTOTAL 1 7.784.000',
      'GRAND TOTAL 7.784.000',
    ]);

    const tesseractLoader = vi.fn(async () => null);
    const file = createTestFile(pdfBytes, 'rab-teks.pdf', 'application/pdf');
    const doc = await parseRabUploadFile(file, { tesseractLoader });

    expect(doc.fileFormat).toBe('pdf');
    expect(doc.pageCount).toBe(1);
    expect(doc.metadata?.requiresOcr).toBeUndefined();
    expect(tesseractLoader).not.toHaveBeenCalled();
    const items = doc.rows.filter((r) => r.kind === 'item');
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(doc.computedItemsSum).toBe(7784000);
    expect(doc.declaredGrandTotal).toBe(7784000);
  }, 15_000);

  it('mengembalikan metadata.requiresOcr="true" untuk PDF minim teks (< 80 karakter) di environment tanpa canvas/tesseract', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const scannedLikePdf = buildMinimalPdfBytes(['Scan 1']);
    const file = createTestFile(scannedLikePdf, 'rab-scan.pdf', 'application/pdf');

    const doc = await parseRabUploadFile(file);
    expect(doc.fileFormat).toBe('pdf');
    expect(doc.metadata?.requiresOcr).toBe('true');
    expect(doc.warnings.some((w) => /ocr/i.test(w))).toBe(true);
  });

  it('menjalankan OCR lazy jika teks PDF < 80 karakter dan canvas + tesseract tersedia di runtime', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const scannedLikePdf = buildMinimalPdfBytes(['Scan']);
    const file = createTestFile(scannedLikePdf, 'rab-scan-ocr.pdf', 'application/pdf');

    const recognize = vi.fn(async () => ({
      data: {
        confidence: 91,
        text: [
          '1 Pasangan batu bata merah m2 50 150.000 7.500.000',
          'GRAND TOTAL 7.500.000',
        ].join('\n'),
      },
    }));

    const doc = await parseRabUploadFile(file, {
      hasCanvas: () => true,
      tesseractLoader: async () => ({ recognize }),
      pageImages: { 1: new Uint8Array([137, 80, 78, 71]) },
    });

    expect(recognize).toHaveBeenCalledTimes(1);
    expect(doc.fileFormat).toBe('pdf_ocr');
    expect(doc.metadata?.requiresOcr).toBeUndefined();
    const items = doc.rows.filter((r) => r.kind === 'item');
    expect(items).toHaveLength(1);
    expect(doc.computedItemsSum).toBe(7500000);
  });

  it('menolak format berkas tidak didukung atau ukuran melebihi batas 15 MB', async () => {
    const { parseRabUploadFile } = await import('./rabUploadService');
    const badFile = createTestFile('hello', 'rab.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    await expect(parseRabUploadFile(badFile)).rejects.toThrow(/tidak didukung/i);

    const bigFile = {
      name: 'rab-besar.csv',
      type: 'text/csv',
      size: 16 * 1024 * 1024,
      arrayBuffer: async () => new ArrayBuffer(0),
      text: async () => '',
    } as unknown as File;
    await expect(parseRabUploadFile(bigFile)).rejects.toThrow(/melebihi batas maksimal/i);
  });

  it('mengunggah & menghapus berkas mentah ke bucket privat rab-uploads-private sesuai jalur ${userId}/${uploadId}/${fileName}', async () => {
    const {
      RAB_UPLOAD_PRIVATE_BUCKET,
      uploadRawRabFileToPrivateBucket,
      deleteRawRabFileFromPrivateBucket,
    } = await import('./rabUploadService');

    const file = createTestFile('No;Uraian\n1;Item', '../folder rahasia/RAB Proyek #1.csv', 'text/csv');
    const upRes = await uploadRawRabFileToPrivateBucket({
      userId: 'user-123',
      uploadId: 'upload-456',
      file,
    });

    expect(upRes.ok).toBe(true);
    expect(upRes.bucket).toBe(RAB_UPLOAD_PRIVATE_BUCKET);
    expect(upRes.path).toBe('user-123/upload-456/RAB_Proyek_1.csv');
    expect(storageUploadCalls[0]).toMatchObject({
      bucket: 'rab-uploads-private',
      path: 'user-123/upload-456/RAB_Proyek_1.csv',
    });

    const delRes = await deleteRawRabFileFromPrivateBucket({
      userId: 'user-123',
      uploadId: 'upload-456',
      fileName: '../folder rahasia/RAB Proyek #1.csv',
    });
    expect(delRes.ok).toBe(true);
    expect(storageRemoveCalls[0]).toEqual({
      bucket: 'rab-uploads-private',
      paths: ['user-123/upload-456/RAB_Proyek_1.csv'],
    });
  });

  it('degrade dengan aman ke penyimpanan lokal bila tabel migrasi Supabase belum tersedia atau mode offline', async () => {
    const {
      parseRabUploadFile,
      createUploadedRabSession,
      saveRabUploadSessionRemote,
      getRabUploadSessionLocal,
      listRabUploadSessionsLocal,
    } = await import('./rabUploadService');

    const csvFile = createTestFile(
      'No;Uraian;Sat;Vol;Harga Satuan;Jumlah\n1;Pengecatan dinding;m2;60;45000;2700000\n;GRAND TOTAL;;;;2700000\n',
      'rab-cat.csv',
      'text/csv',
    );
    const parsed = await parseRabUploadFile(csvFile);
    const session: UploadedRabSession = createUploadedRabSession(parsed);

    // Kasus 1: Tabel belum dimigrasi di cloud (PGRST205)
    mockAuthUser = { id: '11111111-1111-4111-8111-111111111111' };
    mockTableResponses['rab_upload'] = {
      data: null,
      error: { message: "Could not find the table 'public.rab_upload' in the schema cache", code: 'PGRST205' },
    };

    const migrationFallback = await saveRabUploadSessionRemote(session);
    expect(migrationFallback.ok).toBe(false);
    expect(migrationFallback.savedLocally).toBe(true);
    expect(migrationFallback.syncedRemote).toBe(false);
    expect(migrationFallback.migrationPending).toBe(true);
    expect(migrationFallback.session.syncStatus).toBe('local_only');

    const stored = await getRabUploadSessionLocal(session.id);
    expect(stored?.id).toBe(session.id);
    expect(stored?.parsed.computedItemsSum).toBe(2700000);

    // Kasus 2: Mode offline
    vi.stubGlobal('navigator', { onLine: false });
    const offlineFallback = await saveRabUploadSessionRemote(session);
    expect(offlineFallback.ok).toBe(false);
    expect(offlineFallback.savedLocally).toBe(true);
    expect(offlineFallback.offline).toBe(true);

    const allLocal = await listRabUploadSessionsLocal();
    expect(allLocal).toHaveLength(1);
  });

  it('menyimpan sesi ke Supabase saat online, login, dan tabel tersedia', async () => {
    const {
      parseRabUploadFile,
      createUploadedRabSession,
      saveRabUploadSessionRemote,
      getRabUploadSessionLocal,
    } = await import('./rabUploadService');

    const csvFile = createTestFile(
      'No;Uraian;Sat;Vol;Harga Satuan;Jumlah\n1;Pemasangan keramik lantai;m2;45;210000;9450000\n;GRAND TOTAL;;;;9450000\n',
      'rab-keramik.csv',
      'text/csv',
    );
    const parsed = await parseRabUploadFile(csvFile);
    const session = createUploadedRabSession(parsed);

    mockAuthUser = { id: '22222222-2222-4222-8222-222222222222' };
    const res = await saveRabUploadSessionRemote(session, {
      rawStoragePath: '22222222-2222-4222-8222-222222222222/up-1/rab-keramik.csv',
    });

    expect(res.ok).toBe(true);
    expect(res.savedLocally).toBe(true);
    expect(res.syncedRemote).toBe(true);
    expect(res.session.syncStatus).toBe('synced');
    expect(tableOpCalls.some((c) => c.table === 'rab_upload' && c.op === 'upsert')).toBe(true);
    expect(tableOpCalls.some((c) => c.table === 'rab_upload_item' && c.op === 'insert')).toBe(true);

    const stored = await getRabUploadSessionLocal(session.id);
    expect(stored?.syncStatus).toBe('synced');
  });

  it('mempertahankan isRabEnabled() default false sesuai Aturan A6', async () => {
    const { isRabEnabled } = await import('../lib/rab');
    expect(isRabEnabled()).toBe(false);
  });
});
