import { describe, expect, it } from 'vitest';
import { driftScore } from '../src/render/drift';
import { renderPrompt } from '../src/render/prompt';
import { createMockRenderProvider, providerFromAdmin, runRenderJob } from '../src/render/provider';
import { buildPasses } from '../src/render/passes';
import { getStudioAppName } from '../src/lib/froyekBrand';
import type { CreditAccount, RenderOptions, RenderPrompt } from '../src/render/types';

const account = (): CreditAccount => ({ plan: 'gratis', balance: 12, usedToday: 0, day: '2026-11-07', dailyLimit: 3 });

const passes = buildPasses('data:image/svg+xml,before', { position: [1, 2, 3], target: [0, 1, 0], fov: 40 }, 7);

const prompt: RenderPrompt = { text: 'uji', style: 'Japandi', light: 'hangat' };

function options(over: Partial<RenderOptions> = {}): RenderOptions {
  return { quality: 'preview', seed: 7, variation: 0, watermark: true, lockCamera: true, lockMaterials: true, ...over };
}

describe('render AI', () => {
  it('mock selesai dan menampilkan gambar dummy', async () => {
    const result = await runRenderJob({
      provider: createMockRenderProvider(),
      passes,
      prompt,
      options: options(),
      account: account(),
      day: '2026-11-07',
    });
    expect('job' in result).toBe(true);
    if (!('job' in result)) return;
    expect(result.job.status).toBe('selesai');
    expect(result.job.image?.startsWith('data:image/svg+xml')).toBe(true);
    expect(result.job.image).toContain(encodeURIComponent(getStudioAppName()));
    expect(result.account.balance).toBe(11);
    expect(result.account.usedToday).toBe(1);
  });

  it('prompt menyebut material dan gaya tanpa teks bebas dari user', () => {
    const text = renderPrompt({
      nama: 'Dapur Bu Ani',
      tinggiTotalCm: 240,
      materials: [{ nama: 'Kabinet bawah', warna: '#C9A97A' }],
      countertop: 'granit_hitam',
      style: 'Industrial',
      light: 'malam',
      lockCamera: true,
      lockMaterials: true,
    });
    expect(text).toContain('Industrial');
    expect(text).toContain('#C9A97A');
    expect(text).toContain('240 cm');
    expect(text).toContain('Kunci posisi kamera');
  });

  it('mendeteksi pergeseran geometri dan menolak batas harian', async () => {
    expect(driftScore([0, 0, 0], [1, 1, 1]).drifted).toBe(true);
    expect(driftScore([0.2, 0.2], [0.25, 0.22]).drifted).toBe(false);
    const provider = createMockRenderProvider();
    let current = account();
    current = (await runRenderJob({ provider, passes, prompt, options: options(), account: current, day: '2026-11-07' })).account;
    current = (await runRenderJob({ provider, passes, prompt, options: options(), account: current, day: '2026-11-07' })).account;
    const blocked = await runRenderJob({ provider, passes, prompt, options: options(), account: current, day: '2026-11-07' });
    const again = await runRenderJob({ provider, passes, prompt, options: options(), account: blocked.account, day: '2026-11-07' });
    expect('error' in again && again.error).toBe('Batas render harian habis.');
  });

  it('endpoint admin memilih provider HTTP, kosong tetap unconfigured', async () => {
    expect(providerFromAdmin({ renderEndpoint: '', renderModel: '' }).kind).toBe('unconfigured');
    let body = '';
    const http = providerFromAdmin({ renderEndpoint: 'https://render.example/jobs', renderModel: 'vendor/model' }, async (url, init) => {
      body = String(init?.body || url);
      if (String(url).endsWith('/jobs')) return new Response(JSON.stringify({ jobId: 'job_9' }), { status: 200 });
      return new Response(JSON.stringify({ id: 'job_9', status: 'selesai', image: 'data:image/svg+xml,ok', error: null, credits: 1, seed: 7, drift: null }), { status: 200 });
    });
    expect(http.kind).toBe('http');
    const submitted = await http.provider.submit(passes, prompt, options());
    expect(submitted.jobId).toBe('job_9');
    expect(body).toContain('vendor/model');
    const done = await http.provider.poll('job_9');
    expect(done.status).toBe('selesai');
  });
});
