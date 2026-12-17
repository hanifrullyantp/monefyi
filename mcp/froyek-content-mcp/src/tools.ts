import fs from 'node:fs/promises';
import path from 'node:path';
import { google } from 'googleapis';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  buildWibSchedule,
  DAILY_WIB_SLOTS,
  validateSidecarPairText,
} from './schema.js';
import { captureStudioLoginQr } from './playwrightStudio.js';

export interface AdminWorkerConfig {
  adminBaseUrl: string;
  workerToken: string;
}

export function resolveAdminWorkerConfig(): AdminWorkerConfig {
  return {
    adminBaseUrl: (process.env.FROYEK_ADMIN_URL || 'https://froyek.com').replace(/\/$/, ''),
    workerToken: (process.env.MCP_WORKER_TOKEN || process.env.ENGINE_CRON_SECRET || '').trim(),
  };
}

export async function callAdminWorkerApi(
  pathname: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<any> {
  const cfg = resolveAdminWorkerConfig();
  if (!cfg.workerToken) {
    throw new Error('MCP_WORKER_TOKEN belum diset di environment worker.');
  }
  const res = await fetchImpl(`${cfg.adminBaseUrl}${pathname}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-mcp-worker-token': cfg.workerToken,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `HTTP ${res.status} dari ${pathname}`);
  }
  return json;
}

export async function scanLocalInboxFolder(folderPath: string) {
  const entries = await fs.readdir(folderPath);
  const sidecars = entries.filter((f) => f.endsWith('.froyek.json'));
  const report = [];

  for (const sc of sidecars) {
    const baseMp4 = sc.replace(/\.froyek\.json$/, '.mp4');
    const hasMp4 = entries.includes(baseMp4);
    const raw = await fs.readFile(path.join(folderPath, sc), 'utf8');
    const check = validateSidecarPairText(raw);
    report.push({
      sidecar: sc,
      mp4Found: hasMp4,
      schemaValid: check.ok,
      errors: check.ok ? [] : check.errors,
    });
  }

  return { folderPath, totalPairs: report.length, report };
}

export function registerContentTools(server: McpServer) {
  // 1. Sync Google Drive (via API server atau local folder fallback)
  server.tool(
    'content_sync_google_drive',
    'Sinkronkan folder Google Drive /01_INBOX_RAW/ (0 token AI)',
    {
      driveFolderId: z.string().optional(),
      localFolderPath: z.string().optional(),
    },
    async ({ driveFolderId, localFolderPath }) => {
      if (localFolderPath) {
        const localRes = await scanLocalInboxFolder(localFolderPath);
        return { content: [{ type: 'text', text: JSON.stringify(localRes, null, 2) }] };
      }

      const cfg = resolveAdminWorkerConfig();
      if (cfg.workerToken) {
        const res = await callAdminWorkerApi('/api/admin/content/drive/sync', {
          rootFolderId: driveFolderId || process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
        });
        return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
      }

      // Direct Googleapis Service Account fallback jika berjalan standalone
      const folderId = driveFolderId || process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '';
      if (!folderId) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'GOOGLE_DRIVE_ROOT_FOLDER_ID atau MCP_WORKER_TOKEN wajib diset.' }],
        };
      }
      const auth = new google.auth.GoogleAuth({
        scopes: ['https://www.googleapis.com/auth/drive'],
      });
      const drive = google.drive({ version: 'v3', auth });
      const list = await drive.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields: 'files(id, name, mimeType)',
        pageSize: 100,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true, files: list.data.files || [] }, null, 2) }],
      };
    },
  );

  // 2. Riset Tren & Hook
  server.tool(
    'content_research_trends',
    'Jalankan atau ambil riset tren TikTok/YT/IG/FB dari backend Froyek',
    {
      query: z.string().default('#rabrumah'),
      platform: z.enum(['tiktok', 'youtube', 'instagram', 'facebook']).default('tiktok'),
    },
    async ({ query, platform }) => {
      const res = await callAdminWorkerApi('/api/admin/content/mcp-exec', {
        tool: 'content_research_trends',
        args: { query, platforms: [platform] },
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    },
  );

  // 3. Validasi & Audit Sidecar + Guardrail Anti-Overclaim
  server.tool(
    'content_modify_and_validate',
    'Validasi deterministik sidecar .froyek.json & cek anti-overclaim (0 token AI)',
    {
      sidecarJsonText: z.string(),
    },
    async ({ sidecarJsonText }) => {
      const res = validateSidecarPairText(sidecarJsonText);
      if (!res.ok) {
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
        };
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: true,
                idempotencyKey: res.idempotencyKey,
                filename: res.data.filename,
                slot: res.data.preferred_slot_wib,
                status: 'READY',
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // 4. Penjadwalan Batch 5 Slot WIB
  server.tool(
    'content_schedule_batch',
    'Jadwalkan daftar file video ke 5 slot WIB harian (07:30, 11:30, 15:30, 18:30, 20:30)',
    {
      startDate: z.string().describe('YYYY-MM-DD'),
      filenames: z.array(z.string()).min(1),
    },
    async ({ startDate, filenames }) => {
      const schedule = buildWibSchedule(startDate, filenames, DAILY_WIB_SLOTS);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              { scheduledCount: schedule.length, timezone: 'Asia/Jakarta', schedule },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // 5. Publish Sekarang (via API server / Playwright)
  server.tool(
    'content_publish_now',
    'Eksekusi upload video terjadwal ke platform target',
    {
      publishId: z.string(),
    },
    async ({ publishId }) => {
      const res = await callAdminWorkerApi('/api/admin/content/mcp-exec', {
        tool: 'content_publish_now',
        args: { publishId },
      });
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    },
  );

  // 6. Sinkronisasi Analitik 4 Platform
  server.tool(
    'content_sync_analytics',
    'Tarik metrik views, likes, dan komentar terbaru dari platform',
    {},
    async () => {
      const res = await callAdminWorkerApi('/api/admin/content/analytics/sync', {});
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    },
  );

  // 7. Capture QR Login Playwright Studio
  server.tool(
    'content_studio_login_qr',
    'Buka sesi browser Playwright Studio dan ambil screenshot QR login',
    {
      platform: z.enum(['tiktok', 'youtube', 'instagram', 'facebook']),
      accountId: z.string().optional(),
    },
    async ({ platform, accountId }) => {
      const capture = await captureStudioLoginQr(platform);
      if (accountId && resolveAdminWorkerConfig().workerToken) {
        await callAdminWorkerApi('/api/admin/content/worker', {
          action: 'report_qr',
          accountId,
          qrDataUrl: capture.qrDataUrl,
          studioConnected: capture.authenticated,
        });
      }
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: capture.ok,
                platform,
                authenticated: capture.authenticated,
                currentUrl: capture.currentUrl,
                hasQrScreenshot: Boolean(capture.qrDataUrl),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // Alias kompatibilitas mundur
  server.tool(
    'content_validate_sidecar_pair',
    'Alias validasi sidecar .froyek.json',
    { sidecarJsonText: z.string() },
    async ({ sidecarJsonText }) => {
      const res = validateSidecarPairText(sidecarJsonText);
      return {
        isError: !res.ok,
        content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
      };
    },
  );

  server.tool(
    'content_scan_inbox_folder',
    'Scan folder lokal / mounted Google Drive 01_INBOX_RAW',
    { folderPath: z.string() },
    async ({ folderPath }) => {
      const res = await scanLocalInboxFolder(folderPath);
      return { content: [{ type: 'text', text: JSON.stringify(res, null, 2) }] };
    },
  );

  server.tool(
    'content_schedule_5slots_wib',
    'Alias jadwal 5 slot harian WIB',
    { startDate: z.string(), filenames: z.array(z.string()).min(1) },
    async ({ startDate, filenames }) => {
      const schedule = buildWibSchedule(startDate, filenames, DAILY_WIB_SLOTS);
      return {
        content: [{ type: 'text', text: JSON.stringify({ scheduledCount: schedule.length, schedule }, null, 2) }],
      };
    },
  );
}

