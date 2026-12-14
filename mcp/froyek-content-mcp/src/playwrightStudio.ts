import path from 'node:path';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

export type StudioPlatform = 'tiktok' | 'youtube' | 'instagram' | 'facebook';

const STUDIO_URLS: Record<StudioPlatform, string> = {
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload',
  youtube: 'https://studio.youtube.com',
  instagram: 'https://www.instagram.com/',
  facebook: 'https://business.facebook.com/latest/composer',
};

function resolveSessionDir(platform: StudioPlatform): string {
  const base = process.env.MCP_SESSIONS_DIR?.trim() || path.resolve(process.cwd(), '.sessions');
  return path.join(base, platform);
}

export async function captureStudioLoginQr(platform: StudioPlatform): Promise<{
  ok: boolean;
  authenticated: boolean;
  qrDataUrl: string | null;
  currentUrl: string;
}> {
  const userDataDir = resolveSessionDir(platform);
  await fs.mkdir(userDataDir, { recursive: true });
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    viewport: { width: 1280, height: 840 },
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto(STUDIO_URLS[platform], { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(2500);
    const currentUrl = page.url();
    const isLoginScreen =
      /login|accounts\.google|auth|checkpoint/i.test(currentUrl) ||
      (await page.locator('input[type="password"]').count()) > 0;
    const pngBuffer = await page.screenshot({ type: 'png' });
    return {
      ok: true,
      authenticated: !isLoginScreen,
      qrDataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
      currentUrl,
    };
  } finally {
    await context.close();
  }
}

export async function uploadViaPlaywrightStudio(params: {
  platform: StudioPlatform;
  videoFilePath: string;
  caption: string;
}): Promise<{ ok: boolean; externalUrl?: string; error?: string }> {
  const userDataDir = resolveSessionDir(params.platform);
  await fs.mkdir(userDataDir, { recursive: true });
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    viewport: { width: 1280, height: 840 },
  });

  try {
    const page = context.pages()[0] || (await context.newPage());
    await page.goto(STUDIO_URLS[params.platform], { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForTimeout(2500);

    if (/login|accounts\.google|auth/i.test(page.url())) {
      return {
        ok: false,
        error: `Sesi Playwright ${params.platform} belum login. Jalankan content_studio_login_qr terlebih dahulu.`,
      };
    }

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.waitFor({ state: 'attached', timeout: 15_000 });
    await fileInput.setInputFiles(params.videoFilePath);
    await page.waitForTimeout(4000);

    const editable = page
      .locator('[contenteditable="true"], textarea[placeholder*="caption" i], textarea')
      .first();
    if ((await editable.count()) > 0) {
      await editable.click();
      await editable.fill(params.caption.slice(0, 2200));
    }

    return {
      ok: true,
      externalUrl: page.url(),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Playwright Studio upload gagal.',
    };
  } finally {
    await context.close();
  }
}

