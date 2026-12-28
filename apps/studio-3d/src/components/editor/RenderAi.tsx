import { useState } from 'react';
import { X } from 'lucide-react';
import { driftScore } from '../../render/drift';
import { captureStructurePasses } from '../../render/passes';
import { RENDER_LIGHTS, RENDER_STYLES, renderPrompt } from '../../render/prompt';
import { providerFromAdmin, runRenderJob } from '../../render/provider';
import type { CreditAccount, RenderJob, RenderLight, RenderQuality, RenderStyle } from '../../render/types';
import { useStore } from '../../store';
import { sceneRef } from './Viewport';

type OfferPosterInput = {
  customerName: string;
  projectName: string;
  materialSummary: string;
  priceRp: number;
  validityDays: number;
  brandName?: string;
};

type RenderAiProps = {
  open: boolean;
  onClose: () => void;
  poster?: OfferPosterInput;
  onPosterPreview?: (svg: string) => void;
  onPosterDownload?: (svg: string) => void;
  onRenderReady?: (imageDataUrl: string, driftScore: number) => void;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function escapeXml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? '');
}

function buildOfferPosterSvg(input: OfferPosterInput, imageDataUrl: string): string {
  const price = `Rp ${Math.max(0, Math.round(input.priceRp)).toLocaleString('id-ID')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="#f4f5ef"/><rect x="36" y="36" width="728" height="928" rx="34" fill="#123b30"/><text x="80" y="118" fill="#b9e8c5" font-family="Arial,sans-serif" font-size="24">${escapeXml(input.brandName || 'Froyek')}</text><text x="80" y="220" fill="#fff" font-family="Arial,sans-serif" font-size="40">${escapeXml(input.projectName)}</text><text x="80" y="270" fill="#fff" font-family="Arial,sans-serif" font-size="26">${escapeXml(input.customerName)}</text><image x="64" y="300" width="672" height="360" preserveAspectRatio="xMidYMid slice" href="${escapeXml(imageDataUrl)}"/><text x="80" y="720" fill="#fff" font-family="Arial,sans-serif" font-size="22">${escapeXml(input.materialSummary)}</text><text x="80" y="815" fill="#b9e8c5" font-family="Arial,sans-serif" font-size="42">${escapeXml(price)}</text><text x="80" y="880" fill="#fff" font-family="Arial,sans-serif" font-size="20">Berlaku ${Math.max(0, Math.round(input.validityDays))} hari sejak diterbitkan</text></svg>`;
}

async function samplesOf(url: string): Promise<number[]> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 18;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, 32, 18);
    const data = ctx.getImageData(0, 0, 32, 18).data;
    const samples: number[] = [];
    for (let x = 1; x < 32; x += 1) {
      const i = (9 * 32 + x) * 4;
      const j = i - 4;
      samples.push(Math.min(1, (Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2])) / 255));
    }
    return samples;
  } catch {
    return [];
  }
}

export function RenderAi({ open, onClose, poster, onPosterPreview, onPosterDownload, onRenderReady }: RenderAiProps) {
  const designDomain = useStore((s) => s.designDomain);
  const houseScene = useStore((s) => s.houseScene);
  const lightingPreset = useStore((s) => s.lightingPreset);
  const projectName = useStore((s) => s.projectName);
  const items = useStore((s) => s.items);
  const settings = useStore((s) => s.settings);
  const [style, setStyle] = useState<RenderStyle>('Modern');
  const [light, setLight] = useState<RenderLight>('siang');
  const [color, setColor] = useState('#e6efe7');
  const [quality, setQuality] = useState<RenderQuality>('preview');
  const [lockCamera, setLockCamera] = useState(true);
  const [lockMaterials, setLockMaterials] = useState(true);
  const [seed, setSeed] = useState(7);
  const [promptText, setPromptText] = useState('');
  const [account, setAccount] = useState<CreditAccount>({ plan: 'gratis', balance: 12, usedToday: 0, day: today(), dailyLimit: 3 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [split, setSplit] = useState(55);
  const [shown, setShown] = useState<
    | { kind: 'preview'; before: string; prompt: string; preview: string }
    | { kind: 'job'; before: string; prompt: string; job: RenderJob; driftVerified: boolean }
    | null
  >(null);
  const [adminProvider, setAdminProvider] = useState(providerFromAdmin({ renderEndpoint: '', renderModel: '' }));

  if (!open) return null;

  const isArch = designDomain === 'architecture';
  const scenePrompt = () => {
    if (isArch && houseScene) {
      const { materials, facade, levels, roof } = houseScene;
      return [
        `Visualisasi rumah "${houseScene.meta.projectName}": fasad ${facade.style}, ${levels.length} lantai, atap ${roof.type}.`,
        materials && `Material: dinding luar ${materials.exteriorWall} (${materials.exteriorWallColor}), lantai ${materials.defaultFloor}, atap ${materials.roofMaterial} (${materials.roofColor}).`,
        `Gaya ${style}, cahaya ${light} (preset kanvas ${lightingPreset}), warna utama ${color}.`,
        'Pertahankan geometri dan jumlah elemen pada adegan.',
        lockCamera && 'Pertahankan sudut kamera.',
        lockMaterials && 'Pertahankan warna material utama.',
      ].filter(Boolean).join('\n');
    }
    if (isArch) return `Visualisasi adegan 3D "${projectName}". Gaya ${style}, cahaya ${light}, warna utama ${color}. Pertahankan geometri pada adegan.`;
    return `${renderPrompt({
      nama: projectName,
      tinggiTotalCm: Math.round(settings.globalCabinetHeight / 10),
      materials: items.map((item) => ({ nama: item.name, warna: item.materials.doorColor })),
      countertop: settings.countertop.type,
      style,
      light,
      lockCamera,
      lockMaterials,
    })}\nWarna utama: ${color}.`;
  };

  const enhancePrompt = () => {
    const context = scenePrompt();
    const marker = '\n\nKonteks adegan:\n';
    const direction = promptText.split(marker)[0].trim();
    setPromptText(direction && direction !== context ? `${direction}${marker}${context}` : context);
  };

  const make = async (variation: number) => {
    setError('');
    setBusy(true);
    setStatus('antre');
    try {
      const prompt = promptText.trim() || scenePrompt();
      const ctl = sceneRef.current;
      if (!ctl) { setError('Viewport 3D belum siap.'); setStatus('gagal'); return; }
      const passes = captureStructurePasses({ renderer: ctl.renderer, scene: ctl.scene, camera: ctl.camera, width: ctl.renderer.domElement.width, height: ctl.renderer.domElement.height, seed: seed + variation });
      const before = passes.shaded;
      if (isArch) {
        const imgUrl = passes.shaded;
        setShown({ kind: 'preview', before, prompt, preview: imgUrl });
        const edgeSamples = await Promise.all([samplesOf(passes.segment), samplesOf(imgUrl)]);
        const verifiedDrift = edgeSamples[0].length > 0 && edgeSamples[1].length > 0;
        const drift = verifiedDrift ? driftScore(edgeSamples[0], edgeSamples[1]) : { score: 1, drifted: true };
        if (verifiedDrift && !drift.drifted && imgUrl.startsWith('data:image/png;base64,')) onRenderReady?.(imgUrl, drift.score);
        setStatus('preview');
        setSeed((cur) => cur + 1);
        return;
      }
      let chosen = adminProvider;
      if (chosen.kind === 'unconfigured' && typeof fetch !== 'undefined') {
        try {
          const response = await fetch('/api/3d/admin');
          if (response.ok) {
            const admin = await response.json() as { settings?: { renderEndpoint?: string; renderModel?: string } };
            chosen = providerFromAdmin({ renderEndpoint: admin.settings?.renderEndpoint ?? '', renderModel: admin.settings?.renderModel ?? '' });
            setAdminProvider(chosen);
          }
        } catch { /* standalone Studio remains usable without admin */ }
      }
      const result = await runRenderJob({
        provider: chosen.provider,
        passes,
        prompt: { text: prompt, style, light },
        options: { quality, seed, variation, watermark: account.plan === 'gratis', lockCamera, lockMaterials },
        account,
        day: today(),
      });
      setAccount(result.account);
      if ('error' in result && !('job' in result)) { setError(result.error); setStatus('gagal'); return; }
      if (!('job' in result)) return;
      let job = result.job as RenderJob;
      const edges = await Promise.all([samplesOf(passes.segment), job.image ? samplesOf(job.image) : Promise.resolve([])]);
      const driftVerified = edges[0].length > 0 && edges[1].length > 0;
      if (driftVerified) job = { ...job, drift: driftScore(edges[0], edges[1]) };
      setShown({ kind: 'job', before, prompt, job, driftVerified });
      if (job.image && job.image.startsWith('data:image/png;base64,') && job.drift && !job.drift.drifted) onRenderReady?.(job.image, job.drift.score);
      setStatus(job.status);
      setSeed(job.seed);
    } catch (renderError) {
      setError(renderError instanceof Error ? renderError.message : 'Render tidak dapat diselesaikan.');
      setStatus('gagal');
    } finally {
      setBusy(false);
    }
  };

  const share = () => {
    if (!shown || shown.kind !== 'job' || !shown.driftVerified || !shown.job.image || !shown.job.drift) return;
    const isPng = shown.job.image.startsWith('data:image/png') || shown.job.image.startsWith('data:image/jpeg');
    const link = document.createElement('a');
    link.href = shown.job.image;
    link.download = isPng ? 'render-froyek-3d.png' : account.plan === 'gratis' ? 'render-klien-watermark.svg' : 'render-klien.svg';
    link.click();
  };

  const posterSvg = () => {
    const imageDataUrl = shown?.kind === 'preview' ? shown.preview : shown?.kind === 'job' ? shown.job.image : null;
    if (!poster || !Number.isFinite(poster.priceRp) || !imageDataUrl?.startsWith('data:image/png;base64,')) return;
    return buildOfferPosterSvg(poster, imageDataUrl);
  };

  const previewPoster = () => {
    const svg = posterSvg();
    if (svg) onPosterPreview?.(svg);
  };

  const downloadPoster = () => {
    const svg = posterSvg();
    if (svg) onPosterDownload?.(svg);
  };

  return (
    <div className="fixed z-50 flex flex-col rounded-2xl overflow-hidden" style={{ left: 16, bottom: 44, width: 'min(390px, calc(100vw - 24px))', maxHeight: 'min(640px, calc(100vh - 110px))', background: 'var(--bg-panel)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
      <div className="flex items-center justify-between px-3.5 py-2.5">
        <strong>{isArch ? 'Render Pratinjau 3D Froyek' : 'Render AI'}</strong>
        <button type="button" className="icon-btn" aria-label="Tutup render" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="flex flex-col gap-3 px-3.5 pb-3.5 overflow-auto text-[13px]">
        <p style={{ color: 'var(--text-secondary)' }}>
          {isArch ? 'Pratinjau memakai kanvas aktif. Teks prompt tidak mengubah hasil WebGL.' : 'Prompt dapat disusun dari adegan dan material proyek. Render membutuhkan provider yang dikonfigurasi.'}
        </p>
        <div className="flex flex-wrap gap-1">{RENDER_STYLES.map((item) => <button key={item} type="button" className={`btn btn-sm ${style === item ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStyle(item)}>{item}</button>)}</div>
        <div className="flex flex-wrap gap-1">{RENDER_LIGHTS.map((item) => <button key={item} type="button" className={`btn btn-sm ${light === item ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLight(item)}>{item}</button>)}</div>
        <label className="flex items-center gap-2">Warna utama <input aria-label="Warna utama render" type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
        <div className="flex gap-1">
          <button type="button" className={`btn btn-sm ${quality === 'preview' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setQuality('preview')}>Preview</button>
          <button type="button" className={`btn btn-sm ${quality === 'final' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setQuality('final')}>Final</button>
        </div>
        <label className="flex gap-2"><input type="checkbox" checked={lockCamera} onChange={(e) => setLockCamera(e.target.checked)} />Kunci kamera</label>
        <label className="flex gap-2"><input type="checkbox" checked={lockMaterials} onChange={(e) => setLockMaterials(e.target.checked)} />Kunci warna material</label>
        <label className="flex flex-col gap-1">Prompt render
          <textarea className="input min-h-24 w-full resize-y" rows={4} value={promptText} onChange={(e) => setPromptText(e.target.value)} placeholder="Tulis arahan atau buat prompt dari adegan…" />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPromptText(scenePrompt())}>Generate Prompt</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={enhancePrompt}>Enhance Prompt</button>
        </div>
        {!isArch && <p>Kredit {account.balance}. Hari ini {account.usedToday}/{account.dailyLimit}. Paket {account.plan} memakai watermark.</p>}
        {error && <p style={{ color: '#B42318' }}>{error}</p>}
        {status && <p>Status: {status}</p>}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void make(0)}>{isArch ? 'Ambil pratinjau kanvas' : 'Render AI'}</button>
        {shown && ((shown.kind === 'preview' && shown.preview) || (shown.kind === 'job' && shown.job.image)) && (
          <>
            <div style={{ position: 'relative', height: 180, borderRadius: 8, overflow: 'hidden' }}>
              <img src={shown.before} alt="Sebelum render" style={{ width: '100%', height: 180, objectFit: 'cover' }} />
              <img src={shown.kind === 'preview' ? shown.preview : shown.job.image || ''} alt="Hasil render" style={{ position: 'absolute', inset: 0, width: '100%', height: 180, objectFit: 'cover', clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            </div>
            <input aria-label="Sebelum dan sesudah" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} />
            <p style={{ color: 'var(--text-secondary)' }}>{shown.prompt}</p>
            <div className="flex flex-wrap gap-1">
               <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void make(1)}>Ulang dengan variasi</button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={shown.kind !== 'job' || !shown.driftVerified || Boolean(shown.job.drift?.drifted)} onClick={share}>Bagikan ke klien</button>
                {poster && onPosterPreview && <button type="button" className="btn btn-secondary btn-sm" onClick={previewPoster}>Pratinjau poster</button>}
                {poster && onPosterDownload && <button type="button" className="btn btn-secondary btn-sm" onClick={downloadPoster}>Unduh poster</button>}
             </div>
              {shown.kind === 'job' && (!shown.driftVerified || shown.job.drift?.drifted) && <p style={{ color: '#B42318' }}>{shown.driftVerified && shown.job.drift?.drifted ? 'Drift struktur tinggi.' : 'Verifikasi drift belum tersedia.'} Ekspor diblokir sampai capture ulang terverifikasi.</p>}
          </>
        )}
      </div>
    </div>
  );
}
