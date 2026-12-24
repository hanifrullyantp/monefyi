import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Box, Check, ChevronRight, LayoutGrid, Send } from 'lucide-react';
import type { Estimation } from '../../../types/estimator';
import { loadEstimation } from '../../../services/estimatorService';
import { loadOrCreateDeal, createStudioHandoff } from '../../../services/manager/dealMemoryService';
import { routeEstimatorIntent, type EstimatorIntent } from '../../../services/manager/estimatorIntentRouter';
import { applyStudioResult, isBoundStudioRenderMessage, type StudioRenderBinding, type StudioResult } from '../../../services/manager/studioResultService';
import { managerEventSchema } from '../../../services/manager/managerContract';
import { useAppStore } from '../../../store/appStore';
import { createManagerEstimation, extractManagerBrief } from '../../../services/manager/managerEstimatorService';
import { buildConceptSvg as buildConceptSvgFromSpec } from '../../../services/manager/conceptSvgBuilder';

type ConceptTab = 'front' | 'plan' | 'sketch';
type MobileTab = 'brief' | 'concept' | 'price';
const READ_ONLY_STATUSES = new Set(['accepted', 'closing', 'converted', 'proses', 'finishing', 'selesai']);
const intentOptions: Array<{ value: EstimatorIntent; label: string; prompt: string }> = [
  { value: 'quick_quote', label: 'Penawaran cepat', prompt: 'Buat penawaran cepat untuk kitchen set' },
  { value: 'design_first', label: 'Desain dahulu', prompt: 'Buat desain kitchen set minimalis' },
  { value: 'revise_existing', label: 'Revisi estimasi', prompt: 'Revisi estimasi yang sudah ada' },
  { value: 'full_rab', label: 'RAB lengkap', prompt: 'Hitung RAB rumah lengkap' },
];

export function isReadOnlyEstimationStatus(status: string | undefined): boolean {
  return status !== undefined && READ_ONLY_STATUSES.has(status);
}

export function canGenerate3D(input: { hasEstimation: boolean; readOnly: boolean; hasUnpricedItems: boolean; hasPendingChanges: boolean; approved: boolean }): boolean {
  return input.hasEstimation && !input.readOnly && !input.hasUnpricedItems && (!input.hasPendingChanges || input.approved);
}

export function buildStudioHandoffLaunchUrl(targetOrigin: string | null | undefined, code: string | null | undefined): string {
  if (!targetOrigin || !code) throw new Error('Studio handoff tidak valid. Muat ulang estimasi lalu coba lagi.');
  const url = new URL(targetOrigin);
  url.searchParams.set('bridge', '1');
  url.hash = `handoff=${encodeURIComponent(code)}`;
  return url.toString();
}

export function buildConceptSvg(tab: ConceptTab, title: string): string {
  const kind = tab === 'front' ? 'house' : tab === 'plan' ? 'kitchen' : 'wardrobe';
  return buildConceptSvgFromSpec({ kind, title }, tab === 'sketch' ? 'front' : tab);
}

export function validateManagerEstimationInput(input: {
  orgId?: string;
  userId?: string;
  command: string;
  wizardValues: Record<string, string>;
}): { brief?: ReturnType<typeof extractManagerBrief>; message?: string } {
  if (!input.orgId || !input.command.trim()) return { message: 'Isi kebutuhan klien terlebih dahulu.' };
  const completedCommand = `${input.command} ${Object.entries(input.wizardValues).filter(([, value]) => value.trim()).map(([field, value]) => `${field}: ${value}`).join(', ')}`.trim();
  const completedBrief = extractManagerBrief(completedCommand);
  if (completedBrief.fields.length) return { message: `Lengkapi: ${completedBrief.fields.join(', ')}.` };
  if (completedBrief.intent === 'full_rab') return { brief: completedBrief, message: 'RAB lengkap membutuhkan data proyek dan item RAB terverifikasi. Lengkapi melalui alur RAB.' };
  if (!input.userId) return { message: 'Sesi pengguna tidak valid. Masuk kembali sebelum membuat estimasi.' };
  return { brief: completedBrief };
}

export function ManagerCommandBar({ onOpen }: { onOpen: (command: string) => void }) {
  const [command, setCommand] = useState('');
  const chips = ['Kitchen set 3 m, dua susun, sink', 'Lemari 2.4 m dengan laci', 'Kanopi 6 × 3 m'];
  return <div className="mt-3 rounded-2xl bg-[#123b30] p-4 text-white"><label htmlFor="estimator-manager-command" className="block text-xs font-bold uppercase tracking-widest text-emerald-200">Manager workspace</label><div className="mt-2 flex gap-2"><input id="estimator-manager-command" value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && command.trim()) onOpen(command.trim()); }} placeholder="Ketik kebutuhan klien..." className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2 text-sm text-slate-900"/><button type="button" onClick={() => onOpen(command.trim())} disabled={!command.trim()} className="rounded-xl bg-emerald-300 px-3 py-2 text-sm font-bold text-[#123b30] disabled:opacity-50">Mulai</button></div><div className="mt-2 flex flex-wrap gap-1.5">{chips.map((chip) => <button key={chip} type="button" onClick={() => onOpen(chip)} className="rounded-full border border-emerald-100/30 px-2.5 py-1 text-[11px] font-semibold">{chip}</button>)}</div></div>;
}

export interface ManagerWorkspaceProps {
  estimation?: Estimation;
  onGenerate3D?: (estimation: Estimation) => void;
  bridgeSession?: StudioRenderBinding;
}

export function ManagerWorkspace({ estimation: suppliedEstimation, onGenerate3D, bridgeSession }: ManagerWorkspaceProps = {}) {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const tenant = useAppStore((state) => state.tenant);
  const demo = useAppStore((state) => state.isDemoMode || state.tenant?.id === 'demo');
  const [command, setCommand] = useState(() => new URLSearchParams(location.search).get('q') ?? '');
  const [estimation, setEstimation] = useState<Estimation | undefined>(suppliedEstimation);
  const [intent, setIntent] = useState<EstimatorIntent>('quick_quote');
  const [conceptTab, setConceptTab] = useState<ConceptTab>('front');
  const [mobileTab, setMobileTab] = useState<MobileTab>('brief');
  const [pendingChanges, setPendingChanges] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const [message, setMessage] = useState('');
  const [studioResult, setStudioResult] = useState<StudioResult | null>(null);
  const [studioResultApproved, setStudioResultApproved] = useState(false);
  const [activeBridgeSession, setActiveBridgeSession] = useState<StudioRenderBinding | undefined>(bridgeSession);
  const [wizardValues, setWizardValues] = useState<Record<string, string>>({});
  const readOnly = isReadOnlyEstimationStatus(estimation?.status);
  const unpriced = (estimation?.items ?? []).filter((item) => item.included && (!(Number(item.selling_price_per_unit) > 0) || !(Number(item.total_selling) > 0)));
  const total = Number(estimation?.total_selling_price ?? 0);
  const formattedTotal = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(total);
  const intentDecision = useMemo(() => routeEstimatorIntent(command || intentOptions.find((option) => option.value === intent)?.prompt || ''), [command, intent]);
  const managerBrief = useMemo(() => extractManagerBrief(command), [command]);

  useEffect(() => { if (!suppliedEstimation && id) void loadSelectedEstimation(); }, [id, tenant?.id, demo]);

  useEffect(() => {
    const onStudioMessage = (event: MessageEvent) => {
      if (!isBoundStudioRenderMessage(event, activeBridgeSession)) return;
      const parsed = managerEventSchema.safeParse(event.data);
      if (!parsed.success || parsed.data.event.kind !== 'render_ready') return;
      setStudioResult({
        requestId: parsed.data.requestId,
        imageDataUrl: parsed.data.event.imageDataUrl,
        driftScore: parsed.data.event.driftScore,
        verified: parsed.data.event.driftScore <= 0.1,
      });
      setStudioResultApproved(false);
    };
    if (typeof window === 'undefined') return undefined;
    window.addEventListener('message', onStudioMessage);
    return () => window.removeEventListener('message', onStudioMessage);
  }, [activeBridgeSession]);

  useEffect(() => { setActiveBridgeSession(bridgeSession); }, [bridgeSession]);

  async function loadSelectedEstimation() {
    if (!id) { await prepareEstimation(); return; }
    if (!tenant?.id || demo) return;
    setEstimation((await loadEstimation(id)) ?? undefined);
  }

  async function prepareEstimation() {
    const userId = useAppStore.getState().user?.id;
    if (!userId) { setMessage('Sesi pengguna tidak valid. Masuk kembali sebelum membuat estimasi.'); return; }
    const validation = validateManagerEstimationInput({ orgId: tenant?.id, userId, command, wizardValues });
    if (validation.message || !validation.brief) { setMessage(validation.message ?? 'Estimasi gagal disiapkan.'); return; }
    try {
      const result = await createManagerEstimation({ orgId: tenant!.id, userId, brief: validation.brief });
      navigate(`/app/estimator/manager/${result.estimation.id}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Estimasi gagal disiapkan.'); }
  }

  async function generate3D() {
    if (!canGenerate3D({ hasEstimation: Boolean(estimation), readOnly, hasUnpricedItems: unpriced.length > 0, hasPendingChanges: pendingChanges.length > 0, approved }) || !estimation) return;
    try {
      if (onGenerate3D) onGenerate3D(estimation);
      else if (tenant?.id) {
        const deal = await loadOrCreateDeal(tenant.id, estimation.id);
        if (deal.demo) throw new Error('Studio handoff tidak tersedia dalam mode demo.');
        const handoff = await createStudioHandoff(tenant.id, deal.envelope.dealId);
        if (!handoff.code || !handoff.targetOrigin) throw new Error('Studio handoff tidak valid. Muat ulang estimasi lalu coba lagi.');
        const launchUrl = buildStudioHandoffLaunchUrl(handoff.targetOrigin, handoff.code);
        const studioWindow = window.open(launchUrl, '_blank');
        if (!studioWindow) throw new Error('Studio 3D tidak dapat dibuka. Izinkan popup lalu coba lagi.');
        if (bridgeSession) setActiveBridgeSession({ ...bridgeSession, getSource: () => studioWindow });
      }
      else throw new Error('Pilih organisasi aktif sebelum membuka Studio 3D.');
      setMessage('Persetujuan tercatat. Handoff Studio 3D berhasil dimulai.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Handoff Studio 3D gagal.'); }
  }

  async function saveStudioResult() {
    if (!studioResult || !estimation || !tenant?.id) return;
    try {
      await applyStudioResult(tenant.id, estimation.id, studioResult, { approved: studioResultApproved });
      setMessage('Hasil Studio tersimpan ke slot gambar estimasi.');
      setStudioResult(null);
      setStudioResultApproved(false);
      await loadSelectedEstimation();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Hasil Studio gagal disimpan.');
    }
  }

  const conceptKind = /lemari|wardrobe/.test(`${command} ${estimation?.title ?? ''}`.toLowerCase()) ? 'wardrobe' : /kanopi/.test(command.toLowerCase()) ? 'canopy' : /pagar/.test(command.toLowerCase()) ? 'fence' : /rumah|bangunan/.test(command.toLowerCase()) ? 'house' : 'kitchen';
  const svg = buildConceptSvgFromSpec({ kind: conceptKind, widthM: managerBrief.dimensions.widthM, depthM: managerBrief.dimensions.depthM, heightM: managerBrief.dimensions.heightM, title: estimation?.title || command || 'Konsep awal' }, conceptTab === 'sketch' ? 'front' : conceptTab);
  const statusLabel = readOnly ? 'Read-only · estimasi diterima / dikonversi' : 'Draft Manager · perubahan perlu persetujuan';
  const panel = (tab: MobileTab, label: string, children: ReactNode) => <section id={`manager-panel-${tab}`} role="tabpanel" aria-labelledby={`manager-tab-${tab}`} className={`${mobileTab === tab ? '' : 'hidden'} rounded-3xl border border-[#dce4dc] bg-white p-5 md:block md:p-6`} aria-label={label}>{children}</section>;

  return <main className="mx-auto min-h-screen max-w-7xl bg-[#f4f5ef] px-4 pb-8 pt-4 text-[#15352d] md:px-7 md:pt-7" data-testid="manager-workspace">
    <header className="mb-5 flex items-center justify-between gap-3"><button type="button" onClick={() => navigate('/app/estimator')} className="inline-flex items-center gap-2 rounded-xl border border-[#d7dfd9] bg-white px-3 py-2 text-sm font-semibold"><ArrowLeft className="h-4 w-4"/>Estimasi</button><span className="rounded-full bg-[#dce9df] px-3 py-1.5 text-xs font-bold">{statusLabel}</span></header>
     <div className="mb-5"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#668176]">Froyek · ruang keputusan</p><h1 className="mt-1 text-2xl font-black md:text-4xl">Manager Workspace</h1><p className="mt-2 text-sm text-[#526b60]">Brief, konsep, lalu tinjau harga sebelum membuka Studio 3D.</p>{studioResult && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm"><span className="font-bold">Render Studio siap ditinjau</span><label className="inline-flex items-center gap-2"><input type="checkbox" checked={studioResultApproved} onChange={(event) => setStudioResultApproved(event.target.checked)} /> Saya menyetujui hasil ini</label><button type="button" disabled={!studioResultApproved} onClick={() => void saveStudioResult()} className="rounded-lg bg-[#164735] px-3 py-2 font-bold text-white disabled:opacity-50">Simpan hasil</button><button type="button" onClick={() => { setStudioResult(null); setStudioResultApproved(false); }} className="rounded-lg border border-[#b7c8bb] bg-white px-3 py-2 font-bold">Abaikan</button></div>}</div>
    <nav className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-[#e1e8e1] p-1 md:hidden" aria-label="Bagian workspace" role="tablist">{(['brief', 'concept', 'price'] as const).map((tab) => <button key={tab} id={`manager-tab-${tab}`} role="tab" type="button" aria-selected={mobileTab === tab} aria-controls={`manager-panel-${tab}`} tabIndex={mobileTab === tab ? 0 : -1} onClick={() => setMobileTab(tab)} className={`rounded-lg px-2 py-2 text-xs font-bold capitalize ${mobileTab === tab ? 'bg-white shadow-sm' : 'text-[#60776c]'}`}>{tab === 'brief' ? 'Brief' : tab === 'concept' ? 'Konsep' : 'Harga'}</button>)}</nav>
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.05fr)_minmax(340px,.95fr)]"><div>{panel('brief', 'Brief dan perintah', <><div className="mb-4 flex items-center gap-2"><LayoutGrid className="h-5 w-5"/><h2 className="text-lg font-extrabold">Mulai dari perintah</h2></div><div className="grid grid-cols-2 gap-2">{intentOptions.map((option) => <button key={option.value} type="button" aria-pressed={intent === option.value} onClick={() => { setIntent(option.value); setCommand(option.prompt); setApproved(false); }} className="rounded-xl border px-3 py-2.5 text-left text-sm font-bold">{option.label}</button>)}</div><label className="mt-4 block text-xs font-bold uppercase tracking-wider" htmlFor="manager-command">Ceritakan kebutuhan</label><textarea id="manager-command" value={command} onChange={(event) => { setCommand(event.target.value); setApproved(false); }} rows={4} className="mt-2 w-full rounded-xl border p-3 text-sm" placeholder="Contoh: kitchen set minimalis warna kayu, ukuran 3 meter"/><div className="mt-3 rounded-xl bg-[#f1f5f0] p-3 text-sm"><span className="font-bold">Intent: </span>{intentDecision.intent.replace(/_/g, ' ')}<p className="mt-1 text-xs">{intentDecision.reason}</p></div><button type="button" onClick={() => { setPendingChanges(command.trim() ? [command.trim()] : ['Lengkapi brief proyek']); setApproved(false); void loadSelectedEstimation(); }} className="mt-4 w-full rounded-xl bg-[#164735] px-4 py-3 text-sm font-extrabold text-white">Siapkan konsep &amp; estimasi</button>{estimation && <div className="mt-4 border-t pt-4"><p className="text-xs font-bold uppercase tracking-wider">Estimasi aktif</p><p className="mt-1 font-extrabold">{estimation.title}</p></div>}</>)}</div><div className="md:space-y-4">{panel('concept', 'Pratinjau konsep', <><div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-wider">Skema awal · bukan render final</p><h2 className="text-lg font-extrabold">Konsep deterministik</h2></div><Box className="h-5 w-5"/></div><div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Tampilan konsep">{(['front', 'plan', 'sketch'] as const).map((tab) => <button key={tab} role="tab" aria-selected={conceptTab === tab} type="button" onClick={() => { setConceptTab(tab); setApproved(false); }} className="rounded-lg px-2 py-2 text-xs font-bold">{tab === 'front' ? 'Tampak' : tab === 'plan' ? 'Denah' : 'Sketsa'}</button>)}</div><div className="mx-auto mt-3 max-w-sm overflow-hidden" dangerouslySetInnerHTML={{ __html: svg }}/></>)}{panel('price', 'Ringkasan harga', <><p className="text-xs font-bold uppercase tracking-wider">Harga dari estimasi tersimpan</p><h2 className="mt-1 text-lg font-extrabold">Ringkasan penawaran</h2><p className="mt-3 text-3xl font-black">{formattedTotal}</p>{unpriced.length > 0 && <div id="manager-price-alert" role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"><strong>Pengiriman diblokir.</strong> Item tanpa harga: {unpriced.map((item) => item.name).join(', ')}</div>}<div className="mt-4 border-t pt-4">{pendingChanges.length > 0 && <div className="mb-3 rounded-xl bg-[#f1f5f0] p-3 text-sm" role="status" data-testid="pending-changes"><p className="font-bold">Perubahan menunggu persetujuan</p>{pendingChanges.map((change) => <p key={change}>• {change}</p>)}</div>}<button type="button" data-testid="generate-3d" disabled={!canGenerate3D({ hasEstimation: Boolean(estimation), readOnly, hasUnpricedItems: unpriced.length > 0, hasPendingChanges: pendingChanges.length > 0, approved })} onClick={() => void generate3D()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#174b37] px-4 py-3 text-sm font-extrabold text-white"><Send className="h-4 w-4"/>Generate 3D</button>{pendingChanges.length > 0 && !readOnly && <button type="button" data-testid="approve-changes" aria-label="Setujui perubahan yang menunggu" onClick={() => { setApproved(true); setMessage('Perubahan disetujui. Generate 3D siap dijalankan.'); }} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold"><Check className="h-4 w-4"/>Saya setujui perubahan ini</button>}{readOnly && <p className="mt-2 text-xs">Perubahan harga dan desain dinonaktifkan untuk estimasi ini.</p>}{message && <p role="status" className="mt-3 text-sm">{message}</p>}</div></>)}</div></div>
  </main>;
}

export default ManagerWorkspace;
