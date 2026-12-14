import { useState } from 'react';
import { X } from 'lucide-react';
import { driftScore } from '../../render/drift';
import { buildPasses } from '../../render/passes';
import { RENDER_LIGHTS, RENDER_STYLES, renderPrompt } from '../../render/prompt';
import { mockResultImage, providerFromAdmin, runRenderJob } from '../../render/provider';
import type { CreditAccount, RenderCamera, RenderJob, RenderLight, RenderQuality, RenderStyle } from '../../render/types';
import { useStore } from '../../store';
import { sceneRef } from './Viewport';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function readCamera(): RenderCamera {
  const ctl = sceneRef.current;
  if (!ctl) return { position: [3.2, 2.4, 4.2], target: [0, 0.9, 0], fov: 40 };
  const fov = ctl.camera === ctl.camP ? ctl.camP.fov : 40;
  return {
    position: [ctl.camera.position.x, ctl.camera.position.y, ctl.camera.position.z],
    target: [ctl.controls.target.x, ctl.controls.target.y, ctl.controls.target.z],
    fov,
  };
}

function currentFrame(): string {
  try {
    const shot = sceneRef.current?.screenshot('jpg');
    if (shot) return shot;
  } catch { /* tampilan dummy tetap bisa dibuat */ }
  return mockResultImage('Tampilan dapur', false);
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

export function RenderAi({ open, onClose }: { open: boolean; onClose: () => void }) {
  const designDomain = useStore((s) => s.designDomain);
  const houseScene = useStore((s) => s.houseScene);
  const lightingPreset = useStore((s) => s.lightingPreset);
  const projectName = useStore((s) => s.projectName);
  const items = useStore((s) => s.items);
  const settings = useStore((s) => s.settings);
  const [style, setStyle] = useState<RenderStyle>('Modern');
  const [light, setLight] = useState<RenderLight>('siang');
  const [quality, setQuality] = useState<RenderQuality>('preview');
  const [lockCamera, setLockCamera] = useState(true);
  const [lockMaterials, setLockMaterials] = useState(true);
  const [seed, setSeed] = useState(7);
  const [account, setAccount] = useState<CreditAccount>({ plan: 'gratis', balance: 12, usedToday: 0, day: today(), dailyLimit: 3 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [split, setSplit] = useState(55);
  const [shown, setShown] = useState<{ before: string; prompt: string; job: RenderJob } | null>(null);
  const chosen = providerFromAdmin({ renderEndpoint: '', renderModel: '' });

  if (!open) return null;

  const make = async (variation: number) => {
    setError('');
    setBusy(true);
    setStatus('antre');
    const isArch = designDomain === 'architecture' && Boolean(houseScene);
    const before = currentFrame();
    if (isArch && houseScene) {
      const prompt = `Render ${houseScene.facade.style} rumah ${houseScene.levels.length} lantai atap ${houseScene.roof.type} · preset ${lightingPreset} · ${style} · ${light}`;
      let imgUrl = before;
      try {
        imgUrl = sceneRef.current?.screenshot('png') || before;
      } catch { /* fallback to current frame */ }
      setBusy(false);
      setShown({
        before,
        prompt,
        job: {
          id: `arch-render-${Date.now()}`,
          status: 'selesai',
          seed: seed + variation,
          image: imgUrl,
          watermarked: false,
          prompt,
          camera: readCamera(),
          createdAt: new Date().toISOString(),
        } as unknown as RenderJob,
      });
      setStatus('selesai');
      setSeed((cur) => cur + 1);
      return;
    }
    const passes = buildPasses(before, readCamera(), seed + variation);
    const prompt = renderPrompt({
      nama: projectName,
      tinggiTotalCm: Math.round(settings.globalCabinetHeight / 10),
      materials: items.slice(0, 8).map((item) => ({ nama: item.name, warna: item.materials.doorColor })),
      countertop: settings.countertop.type,
      style,
      light,
      lockCamera,
      lockMaterials,
    });
    const result = await runRenderJob({
      provider: chosen.provider,
      passes,
      prompt: { text: prompt, style, light },
      options: { quality, seed, variation, watermark: account.plan === 'gratis', lockCamera, lockMaterials },
      account,
      day: today(),
    });
    setAccount(result.account);
    setBusy(false);
    if ('error' in result && !('job' in result)) { setError(result.error); setStatus('gagal'); return; }
    if (!('job' in result)) return;
    let job = result.job as RenderJob;
    const edges = await Promise.all([samplesOf(passes.segment), job.image ? samplesOf(job.image) : Promise.resolve([])]);
    const drift = driftScore(edges[0], edges[1]);
    if (edges[0].length && edges[1].length) job = { ...job, drift };
    setShown({ before, prompt, job });
    setStatus(job.status);
    setSeed(job.seed);
  };

  const share = () => {
    if (!shown?.job.image) return;
    const isPng = shown.job.image.startsWith('data:image/png') || shown.job.image.startsWith('data:image/jpeg');
    const link = document.createElement('a');
    link.href = shown.job.image;
    link.download = isPng ? 'render-froyek-3d.png' : account.plan === 'gratis' ? 'render-klien-watermark.svg' : 'render-klien.svg';
    link.click();
  };

  const isArch = designDomain === 'architecture' && Boolean(houseScene);

  return (
    <div className="fixed z-50 flex flex-col rounded-2xl overflow-hidden" style={{ left: 16, bottom: 44, width: 'min(390px, calc(100vw - 24px))', maxHeight: 'min(640px, calc(100vh - 110px))', background: 'var(--bg-panel)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)' }}>
      <div className="flex items-center justify-between px-3.5 py-2.5">
        <strong>{isArch ? 'Render Pratinjau 3D Froyek' : 'Render AI'}</strong>
        <button type="button" className="icon-btn" aria-label="Tutup render" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="flex flex-col gap-3 px-3.5 pb-3.5 overflow-auto text-[13px]">
        <p style={{ color: 'var(--text-secondary)' }}>
          {isArch ? 'Mengambil tangkapan WebGL PBR aktif sesuai preset cahaya & kamera 3D.' : 'Prompt dibuat dari proyek. Provider aktif: mock.'}
        </p>
        <div className="flex flex-wrap gap-1">{RENDER_STYLES.map((item) => <button key={item} type="button" className={`btn btn-sm ${style === item ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStyle(item)}>{item}</button>)}</div>
        <div className="flex flex-wrap gap-1">{RENDER_LIGHTS.map((item) => <button key={item} type="button" className={`btn btn-sm ${light === item ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLight(item)}>{item}</button>)}</div>
        <div className="flex gap-1">
          <button type="button" className={`btn btn-sm ${quality === 'preview' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setQuality('preview')}>Preview</button>
          <button type="button" className={`btn btn-sm ${quality === 'final' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setQuality('final')}>Final</button>
        </div>
        <label className="flex gap-2"><input type="checkbox" checked={lockCamera} onChange={(e) => setLockCamera(e.target.checked)} />Kunci kamera</label>
        <label className="flex gap-2"><input type="checkbox" checked={lockMaterials} onChange={(e) => setLockMaterials(e.target.checked)} />Kunci warna material</label>
        <p>Kredit {account.balance}. Hari ini {account.usedToday}/{account.dailyLimit}. Paket {account.plan} memakai watermark.</p>
        {error && <p style={{ color: '#B42318' }}>{error}</p>}
        {status && <p>Status: {status}</p>}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void make(0)}>Render AI</button>
        {shown?.job.image && (
          <>
            <div style={{ position: 'relative', height: 180, borderRadius: 8, overflow: 'hidden' }}>
              <img src={shown.before} alt="Sebelum render" style={{ width: '100%', height: 180, objectFit: 'cover' }} />
              <img src={shown.job.image} alt="Hasil render" style={{ position: 'absolute', inset: 0, width: '100%', height: 180, objectFit: 'cover', clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            </div>
            <input aria-label="Sebelum dan sesudah" type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} />
            <p style={{ color: 'var(--text-secondary)' }}>{shown.prompt}</p>
            <div className="flex flex-wrap gap-1">
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void make(1)}>Ulang dengan variasi</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={share}>Bagikan ke klien</button>
            </div>
            {shown.job.drift?.drifted && <button type="button" className="btn btn-secondary btn-sm" onClick={() => void make(1)}>Bentuk bergeser. Ulang otomatis</button>}
          </>
        )}
      </div>
    </div>
  );
}
