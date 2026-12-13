import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const OVERCLAIM_RE = /\b(auto\s*kaya|100%\s*otomatis\s*tanpa\s*cek|jaminan\s*pasti\s*untung|anti\s*rugi\s*selamanya)\b/i;
const FILENAME_RE = /^([a-z0-9_]+)_(\d{2,3})_(\d)\.mp4$/;

const SidecarSchema = z.object({
  schema_version: z.literal('froyek.content.v1'),
  filename: z.string().regex(FILENAME_RE, 'Wajib format slug_urutan3digit_klip.mp4'),
  wave: z.number().int().min(1).max(10),
  angle: z.string().min(3),
  title: z.string().min(5),
  duration_sec: z.number().min(5).max(180),
  cover_second: z.number().min(0),
  cover_headline: z.string().max(48),
  preferred_slot_wib: z.enum(['07:30', '11:30', '15:30', '18:30', '20:30']).default('11:30'),
  beats: z.array(z.object({ sec: z.number(), text: z.string() })).min(2),
  captions: z.object({
    tiktok: z.string().max(2200),
    youtube: z.string().max(100),
    instagram: z.string().max(2200),
    facebook: z.string().max(2200),
  }),
});

const server = new McpServer({
  name: 'froyek-content-mcp',
  version: '1.0.0',
});

// 1. Validasi Deterministik Pasangan .mp4 + .froyek.json (0 Token AI)
server.tool(
  'content_validate_sidecar_pair',
  'Validasi deterministik file .froyek.json + .mp4 dari Google Drive atau folder lokal (0 token AI)',
  {
    sidecarJsonText: z.string().describe('Isi mentah file .froyek.json'),
  },
  async ({ sidecarJsonText }) => {
    const parsedJson = JSON.parse(sidecarJsonText);
    const validated = SidecarSchema.parse(parsedJson);
    const allCaptions = Object.values(validated.captions).join(' ');
    if (OVERCLAIM_RE.test(allCaptions)) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Tertahan Guardrail: Ditemukan kata overclaim pada caption.' }],
      };
    }
    const hash = crypto.createHash('sha256').update(sidecarJsonText).digest('hex').slice(0, 16);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ ok: true, idempotencyKey: hash, filename: validated.filename, slot: validated.preferred_slot_wib }, null, 2),
        },
      ],
    };
  }
);

// 2. Scan Folder Lokal / Mounted Google Drive (/01_INBOX_RAW/)
server.tool(
  'content_scan_inbox_folder',
  'Scan pasangan .mp4 dan .froyek.json di folder sinkronisasi Google Drive / lokal',
  {
    folderPath: z.string().describe('Path folder 01_INBOX_RAW'),
  },
  async ({ folderPath }) => {
    const entries = await fs.readdir(folderPath);
    const sidecars = entries.filter((f) => f.endsWith('.froyek.json'));
    const report = [];

    for (const sc of sidecars) {
      const baseMp4 = sc.replace(/\.froyek\.json$/, '.mp4');
      const hasMp4 = entries.includes(baseMp4);
      const raw = await fs.readFile(path.join(folderPath, sc), 'utf8');
      const check = SidecarSchema.safeParse(JSON.parse(raw));
      report.push({
        sidecar: sc,
        mp4Found: hasMp4,
        schemaValid: check.success,
        errors: check.success ? [] : check.error.issues.map((i) => i.message),
      });
    }

    return {
      content: [{ type: 'text', text: JSON.stringify({ folderPath, totalPairs: report.length, report }, null, 2) }],
    };
  }
);

// 3. Generator Jadwal Deterministik 5 Slot WIB Harian
server.tool(
  'content_schedule_5slots_wib',
  'Jadwalkan daftar file video ke 5 slot harian WIB (07:30, 11:30, 15:30, 18:30, 20:30)',
  {
    startDate: z.string().describe('YYYY-MM-DD'),
    filenames: z.array(z.string()).min(1),
  },
  async ({ startDate, filenames }) => {
    const slots = ['07:30', '11:30', '15:30', '18:30', '20:30'];
    const baseDate = new Date(`${startDate}T00:00:00Z`);
    const schedule = filenames.map((fn, idx) => {
      const dayOffset = Math.floor(idx / 5);
      const slot = slots[idx % 5];
      const d = new Date(baseDate.getTime() + dayOffset * 86_400_000).toISOString().slice(0, 10);
      const idempotencyKey = crypto.createHash('sha256').update(`${d}|${slot}|${fn}`).digest('hex').slice(0, 16);
      return { date: d, slotWib: slot, filename: fn, idempotencyKey };
    });

    return {
      content: [{ type: 'text', text: JSON.stringify({ scheduledCount: schedule.length, schedule }, null, 2) }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
