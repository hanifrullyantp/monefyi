import os from 'node:os';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { callAdminWorkerApi, registerContentTools, resolveAdminWorkerConfig } from './tools.js';
import { uploadViaPlaywrightStudio, type StudioPlatform } from './playwrightStudio.js';

async function runDaemonLoop() {
  const cfg = resolveAdminWorkerConfig();
  if (!cfg.workerToken) {
    console.error('[froyek-content-mcp] MCP_WORKER_TOKEN wajib diisi untuk mode --daemon.');
    process.exit(1);
  }

  const workerName = process.env.MCP_WORKER_NAME || `froyek-mcp-${os.hostname()}`;
  console.log(`[froyek-content-mcp] Worker daemon aktif (${workerName}) -> ${cfg.adminBaseUrl}`);

  const tick = async () => {
    try {
      await callAdminWorkerApi('/api/admin/content/worker', {
        action: 'heartbeat',
        workerName,
        hostLabel: `${os.hostname()} (${os.platform()})`,
        version: '1.1.0',
        capabilities: ['google_drive', 'playwright_studio', 'wib_5slot_cron'],
        driveRootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || null,
      });

      await callAdminWorkerApi('/api/cron/content-tick', {});

      const claimed = await callAdminWorkerApi('/api/admin/content/worker', {
        action: 'claim_studio_jobs',
      });
      if (!claimed.paused && Array.isArray(claimed.jobs)) {
        for (const job of claimed.jobs) {
          const item = job.admin_content_items;
          const localDir = process.env.LOCAL_VIDEO_CACHE_DIR || '';
          const videoPath = localDir && item?.code_slug ? `${localDir}/${item.code_slug}` : '';
          if (!videoPath) {
            await callAdminWorkerApi('/api/admin/content/worker', {
              action: 'complete_job',
              publishId: job.id,
              success: false,
              errorMessage: 'LOCAL_VIDEO_CACHE_DIR belum diset pada Worker untuk mode Playwright Studio.',
            });
            continue;
          }
          const caption =
            item?.platform_variants_json?.captions?.[job.platform] || item?.title || '';
          const up = await uploadViaPlaywrightStudio({
            platform: job.platform as StudioPlatform,
            videoFilePath: videoPath,
            caption,
          });
          await callAdminWorkerApi('/api/admin/content/worker', {
            action: 'complete_job',
            publishId: job.id,
            success: up.ok,
            externalPostUrl: up.externalUrl,
            errorMessage: up.error,
          });
        }
      }
    } catch (err) {
      console.error('[froyek-content-mcp] Daemon tick warning:', err instanceof Error ? err.message : err);
    }
  };

  await tick();
  setInterval(tick, 60_000);
}

if (process.argv.includes('--daemon')) {
  await runDaemonLoop();
} else {
  const server = new McpServer({
    name: 'froyek-content-mcp',
    version: '1.1.0',
  });
  registerContentTools(server);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
