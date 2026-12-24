import { ESTIMATION_UPDATED_EVENT } from '../estimatorService';
import { uploadEstimationImage, type ImageSlot } from '../estimationImageService';
import { supabase } from '../../lib/supabase';
import { isTrustedFroyekOrigin } from '../froyek3dBridge';
import { managerEventSchema } from './managerContract';

export const DEFAULT_STUDIO_DRIFT_THRESHOLD = 0.35;
export const MAX_STUDIO_DRIFT_THRESHOLD = 0.35;

export interface StudioResult {
  requestId?: string;
  eventId?: string;
  imageDataUrl: string;
  driftScore: number;
  verified: boolean;
  slot?: ImageSlot;
  caption?: string;
}

export interface StudioApproval {
  approved: boolean;
  approvedBy?: string | null;
  driftThreshold?: number;
}

interface EstimationRow {
  id: string;
  org_id: string;
  image_1_url?: string | null;
  image_2_url?: string | null;
  image_3_url?: string | null;
}

interface QueryBuilder extends PromiseLike<{ error: { message?: string } | null }> {
  select(columns: string): QueryBuilder;
  eq(column: string, value: unknown): QueryBuilder;
  maybeSingle(): Promise<{ data: EstimationRow | null; error: { message?: string } | null }>;
  update(values: Record<string, unknown>): QueryBuilder;
}

export interface StudioResultClient {
  from(table: string): QueryBuilder;
}

export interface ApplyStudioResultOptions {
  client?: StudioResultClient;
  upload?: typeof uploadEstimationImage;
  emit?: (estimationId: string) => void;
  driftThreshold?: number;
}

export interface StudioRenderBinding {
  session: { nonce: string; getState: () => { status: string; connectedOrigin: string | null } };
  dealId: string;
  getSource: () => Window | null;
}

export function isBoundStudioRenderMessage(event: MessageEvent, binding?: StudioRenderBinding): boolean {
  if (!binding) return false;
  const state = binding.session.getState();
  const source = binding.getSource();
  if (!source || event.source !== source || state.status !== 'connected' || !state.connectedOrigin || !isTrustedFroyekOrigin(event.origin) || event.origin !== state.connectedOrigin) return false;
  const parsed = managerEventSchema.safeParse(event.data);
  return Boolean(parsed.success && parsed.data.event.kind === 'render_ready' && parsed.data.nonce === binding.session.nonce && parsed.data.dealId === binding.dealId);
}

export interface ApplyStudioResultResponse {
  storagePath: string;
  slot: ImageSlot;
  duplicate: boolean;
}

const processedResults = new Set<string>();
const reservedResults = new Set<string>();

function resultKey(orgId: string, estimationId: string, result: StudioResult): string {
  return `${orgId}:${estimationId}:${result.eventId || result.requestId || result.imageDataUrl.slice(0, 128)}`;
}

function dataUrlToFile(dataUrl: string, fileName: string): File {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error('Hasil Studio harus berupa data URL gambar yang valid.');
  const binary = atob(match[2]);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const mime = match[1];
  return new File([bytes], fileName, { type: mime });
}

function firstEmptySlot(row: EstimationRow): ImageSlot | null {
  for (const slot of [1, 2, 3] as const) if (!row[`image_${slot}_url`]) return slot;
  return null;
}

function errorOrThrow(error: { message?: string } | null): void {
  if (error) throw new Error(error.message || 'Gagal menyimpan hasil Studio.');
}

export async function applyStudioResult(
  orgId: string,
  estimationId: string,
  result: StudioResult,
  approval: StudioApproval,
  options?: ApplyStudioResultOptions,
): Promise<ApplyStudioResultResponse> {
  if (!orgId || !estimationId) throw new Error('Organisasi dan estimasi wajib dipilih.');
  if (!approval.approved) throw new Error('Persetujuan pemilik wajib diberikan sebelum menyimpan hasil Studio.');
  const requestedThreshold = options?.driftThreshold ?? approval.driftThreshold ?? DEFAULT_STUDIO_DRIFT_THRESHOLD;
  if (!Number.isFinite(requestedThreshold) || requestedThreshold < 0 || requestedThreshold > MAX_STUDIO_DRIFT_THRESHOLD) {
    throw new Error('Ambang drift harus finite dan tidak boleh melebihi 0.35.');
  }
  const threshold = requestedThreshold;
  if (!result.verified) throw new Error('Hasil Studio belum terverifikasi.');
  if (!Number.isFinite(result.driftScore) || result.driftScore > threshold) throw new Error('Drift hasil Studio melewati ambang aman.');

  const key = resultKey(orgId, estimationId, result);
  if (processedResults.has(key) || reservedResults.has(key)) return { storagePath: '', slot: result.slot || 1, duplicate: true };
  reservedResults.add(key);

  try {
  const client = options?.client ?? (supabase as unknown as StudioResultClient);
  const loaded = await client.from('planner_estimations').select('id,org_id,image_1_url,image_2_url,image_3_url').eq('id', estimationId).eq('org_id', orgId).maybeSingle();
  errorOrThrow(loaded.error);
  if (!loaded.data || loaded.data.org_id !== orgId) throw new Error('Estimasi tidak ditemukan pada organisasi aktif.');

  const slot = result.slot ?? firstEmptySlot(loaded.data);
  if (!slot) throw new Error('Semua slot gambar estimasi sudah terisi. Pilih slot kosong atau hapus gambar lama.');
  if (result.slot && loaded.data[`image_${result.slot}_url`]) throw new Error(`Slot gambar ${result.slot} sudah terisi dan tidak boleh ditimpa.`);

  const file = dataUrlToFile(result.imageDataUrl, `studio-${estimationId}-${slot}.png`);
  const upload = options?.upload ?? uploadEstimationImage;
  const storagePath = await upload(orgId, estimationId, slot, file);
  const update = client.from('planner_estimations').update({
    [`image_${slot}_url`]: storagePath,
    [`image_${slot}_caption`]: result.caption || 'Hasil render Studio 3D terverifikasi',
    updated_at: new Date().toISOString(),
  }).eq('id', estimationId).eq('org_id', orgId);
  const updateResult = await update;
  errorOrThrow(updateResult.error);
  processedResults.add(key);
  (options?.emit ?? ((id) => { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ESTIMATION_UPDATED_EVENT, { detail: { estimationId: id } })); }))(estimationId);
  return { storagePath, slot, duplicate: false };
  } catch (error) {
    reservedResults.delete(key);
    throw error;
  }
}

export function resetStudioResultDedupeForTests(): void {
  processedResults.clear();
  reservedResults.clear();
}
