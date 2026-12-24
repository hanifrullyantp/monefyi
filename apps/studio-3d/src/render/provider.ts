import { getStudioAppName } from '../lib/froyekBrand';
import { refundCredit, spendCredit } from './queue';
import type { CreditAccount, RenderJob, RenderOptions, RenderPasses, RenderPrompt, RenderProvider } from './types';
import type { LegacyRenderPasses } from './passes';

type RenderInputPasses = RenderPasses | LegacyRenderPasses;

function escapeXml(value: string): string {
  return value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] || char));
}

export function mockResultImage(label: string, watermark: boolean): string {
  const mark = watermark ? `<text x="12" y="164" font-size="12" fill="#111827">${escapeXml(getStudioAppName())}</text>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#E7D3B0"/><text x="16" y="36" font-size="16" fill="#1F2937">${escapeXml(label)}</text>${mark}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface MockRecord {
  polls: number;
  job: RenderJob;
  label: string;
  watermark: boolean;
}

export function createMockRenderProvider(): RenderProvider {
  const jobs = new Map<string, MockRecord>();
  let seq = 0;
  return {
    async submit(passes, prompt, options) {
      seq += 1;
      const id = `render_${seq}`;
      const job: RenderJob = {
        id,
        status: 'antre',
        image: null,
        error: null,
        credits: options.quality === 'preview' ? 1 : 4,
        seed: options.seed + options.variation,
        drift: null,
      };
      jobs.set(id, { polls: 0, job, label: `${prompt.style} ${options.quality}`, watermark: options.watermark });
      void passes;
      return { jobId: id };
    },
    async poll(jobId) {
      const record = jobs.get(jobId);
      if (!record) return { id: jobId, status: 'gagal', image: null, error: 'Job tidak ditemukan.', credits: 0, seed: 0, drift: null };
      record.polls += 1;
      if (record.job.status === 'gagal') return record.job;
      if (record.polls === 1) record.job = { ...record.job, status: 'jalan' };
      else {
        record.job = {
          ...record.job,
          status: 'selesai',
          image: mockResultImage(record.label, record.watermark),
          drift: { score: 0.04, drifted: false },
        };
      }
      return record.job;
    },
    async cancel(jobId) {
      const record = jobs.get(jobId);
      if (!record || record.job.status === 'selesai') return;
      record.job = { ...record.job, status: 'gagal', error: 'Dibatalkan.' };
    },
  };
}

export function createHttpRenderProvider(config: { endpoint: string; model: string; fetchImpl?: typeof fetch }): RenderProvider {
  const fetchImpl = config.fetchImpl ?? fetch;
  const endpoint = config.endpoint.replace(/\/$/, '');
  return {
    async submit(passes, prompt, options) {
      if (!endpoint) throw new Error('Endpoint render belum diisi di Super Admin.');
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passes, prompt, options, model: config.model }),
      });
      if (!res.ok) throw new Error('Provider render menolak permintaan.');
      const body = await res.json() as { jobId?: string };
      if (!body.jobId) throw new Error('Provider render tidak mengembalikan job.');
      return { jobId: body.jobId };
    },
    async poll(jobId) {
      const res = await fetchImpl(`${endpoint}/${jobId}`);
      if (!res.ok) throw new Error('Status render tidak dapat dibaca.');
      return await res.json() as RenderJob;
    },
    async cancel(jobId) {
      await fetchImpl(`${endpoint}/${jobId}/cancel`, { method: 'POST' });
    },
  };
}

export function providerFromAdmin(settings: { renderEndpoint: string; renderModel: string }, fetchImpl?: typeof fetch): { kind: 'unconfigured' | 'http'; provider: RenderProvider } {
  const endpoint = settings.renderEndpoint.trim();
  if (!endpoint) return { kind: 'unconfigured', provider: { configured: false, async submit() { throw new Error('Endpoint render belum diisi di Super Admin.'); }, async poll() { throw new Error('Provider render belum dikonfigurasi.'); }, async cancel() {} } as RenderProvider };
  return { kind: 'http', provider: { ...createHttpRenderProvider({ endpoint, model: settings.renderModel.trim(), fetchImpl }), configured: true } as RenderProvider };
}

export async function runRenderJob(input: {
  provider: RenderProvider;
  passes: RenderInputPasses;
  prompt: RenderPrompt;
  options: RenderOptions;
  account: CreditAccount;
  day: string;
}): Promise<{ account: CreditAccount; job: RenderJob } | { error: string; account: CreditAccount }> {
  if ((input.provider as RenderProvider & { configured?: boolean }).configured === false) return { error: 'Endpoint render belum diisi di Super Admin.', account: input.account };
  const spent = spendCredit(input.account, input.options.quality, input.day);
  if (!spent.ok) return { error: spent.error, account: input.account };
  try {
    const { jobId } = await input.provider.submit(input.passes as RenderPasses, input.prompt, input.options);
    let job = await input.provider.poll(jobId);
    for (let i = 0; i < 4 && (job.status === 'antre' || job.status === 'jalan'); i += 1) job = await input.provider.poll(jobId);
    if (job.status !== 'selesai') {
      return { error: job.error || 'Render belum selesai.', account: refundCredit(spent.account, spent.cost) };
    }
    return { account: spent.account, job };
  } catch (error) {
    return { error: (error as Error).message || 'Render gagal.', account: refundCredit(spent.account, spent.cost) };
  }
}
