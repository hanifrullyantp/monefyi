import { randomUUID } from 'node:crypto';
import * as lzStringNs from 'lz-string';
import { ensureHouseSceneV1, parseHouseSceneV1, type HouseSceneV1 } from '../architecture/contract';

const lzStringLib =
  (lzStringNs as unknown as { default?: { compressToEncodedURIComponent: (s: string) => string } }).default ??
  (lzStringNs as unknown as { compressToEncodedURIComponent: (s: string) => string });

export interface McpAuthUser {
  userId: string;
  email?: string;
  scopes: string[];
  supabaseAccessToken?: string;
}

export interface DesignRecord {
  id: string;
  userId: string;
  projectName: string;
  location: string;
  revision: number;
  scoresTotal: number;
  buildingAreaM2: number;
  floors: number;
  roomCount: number;
  scene: HouseSceneV1;
  createdAt: string;
  updatedAt: string;
}

export type DesignLookupResult =
  | { status: 'ok'; record: DesignRecord }
  | { status: 'not_found' }
  | { status: 'forbidden' };

export interface DesignStore {
  createDesign(
    user: McpAuthUser,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignRecord>;
  getDesign(user: McpAuthUser, designId: string): Promise<DesignLookupResult>;
  updateDesign(
    user: McpAuthUser,
    designId: string,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignLookupResult>;
  listDesigns(user: McpAuthUser, limit?: number): Promise<DesignRecord[]>;
}

/**
 * Menghasilkan URL langsung ke Froyek 3D Studio Viewer.
 * Menyertakan `?design=<id>` untuk penelusuran cloud dan `#arch=<lz>` agar langsung terbuka
 * dalam 1 klik di browser tanpa bergantung pada sesi login tab berbeda.
 */
export function buildDirectViewerUrl(baseUrl: string, designId: string, scene: HouseSceneV1): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const canonical = ensureHouseSceneV1({
    ...scene,
    meta: {
      ...scene.meta,
      projectId: designId,
    },
  });
  const encoded = lzStringLib.compressToEncodedURIComponent(JSON.stringify(canonical));
  return `${cleanBase}/?design=${encodeURIComponent(designId)}#arch=${encoded}`;
}

/**
 * Penyimpanan in-memory terisolasi ketat per `userId` (dipakai untuk dev lokal & tes E2E otomatis,
 * atau fallback saat env Supabase server belum disetel).
 */
export class InMemoryDesignStore implements DesignStore {
  private readonly records = new Map<string, DesignRecord>();

  async createDesign(
    user: McpAuthUser,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignRecord> {
    const id = `dsn_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const scene = ensureHouseSceneV1({
      ...input.scene,
      meta: {
        ...input.scene.meta,
        projectId: id,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      },
    });
    const rec: DesignRecord = {
      id,
      userId: user.userId,
      projectName: scene.meta.projectName,
      location: scene.meta.location,
      revision: 1,
      scoresTotal: input.scoresTotal,
      buildingAreaM2: input.buildingAreaM2,
      floors: scene.levels.length,
      roomCount: scene.rooms.length,
      scene,
      createdAt: now,
      updatedAt: now,
    };
    this.records.set(id, rec);
    return rec;
  }

  async getDesign(user: McpAuthUser, designId: string): Promise<DesignLookupResult> {
    const rec = this.records.get(designId);
    if (!rec) return { status: 'not_found' };
    if (rec.userId !== user.userId) return { status: 'forbidden' };
    return { status: 'ok', record: rec };
  }

  async updateDesign(
    user: McpAuthUser,
    designId: string,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignLookupResult> {
    const rec = this.records.get(designId);
    if (!rec) return { status: 'not_found' };
    if (rec.userId !== user.userId) return { status: 'forbidden' };
    const now = new Date().toISOString();
    const nextRevision = rec.revision + 1;
    const scene = ensureHouseSceneV1({
      ...input.scene,
      meta: {
        ...input.scene.meta,
        projectId: designId,
        revision: nextRevision,
        createdAt: rec.createdAt,
        updatedAt: now,
      },
    });
    const updated: DesignRecord = {
      ...rec,
      projectName: scene.meta.projectName,
      location: scene.meta.location,
      revision: nextRevision,
      scoresTotal: input.scoresTotal,
      buildingAreaM2: input.buildingAreaM2,
      floors: scene.levels.length,
      roomCount: scene.rooms.length,
      scene,
      updatedAt: now,
    };
    this.records.set(designId, updated);
    return { status: 'ok', record: updated };
  }

  async listDesigns(user: McpAuthUser, limit = 20): Promise<DesignRecord[]> {
    const max = Math.max(1, Math.min(100, limit));
    return [...this.records.values()]
      .filter((r) => r.userId === user.userId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, max);
  }
}

interface SupabaseDesignRow {
  id: string;
  user_id: string;
  project_name: string;
  location: string;
  revision: number;
  scores_total: number;
  building_area_m2: number;
  floors: number;
  room_count: number;
  scene_json: unknown;
  created_at: string;
  updated_at: string;
}

function rowToRecord(row: SupabaseDesignRow): DesignRecord {
  const scene = parseHouseSceneV1(row.scene_json);
  if (!scene) {
    throw new Error(`Data scene_json pada desain "${row.id}" tidak sesuai skema HouseSceneV1.`);
  }
  return {
    id: row.id,
    userId: row.user_id,
    projectName: row.project_name,
    location: row.location,
    revision: row.revision,
    scoresTotal: row.scores_total,
    buildingAreaM2: Number(row.building_area_m2),
    floors: row.floors,
    roomCount: row.room_count,
    scene,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Penyimpanan produksi berbasis Supabase PostgREST + Row Level Security (`(select auth.uid()) = user_id`).
 * Selalu meneruskan JWT milik pengguna sehingga RLS database menjamin isolasi penuh antar-user.
 */
export class SupabaseRlsDesignStore implements DesignStore {
  constructor(
    private readonly supabaseUrl: string,
    private readonly supabaseAnonKey: string,
    private readonly fallbackStore: InMemoryDesignStore,
  ) {}

  private headers(user: McpAuthUser): Record<string, string> | null {
    if (!user.supabaseAccessToken) return null;
    return {
      apikey: this.supabaseAnonKey,
      Authorization: `Bearer ${user.supabaseAccessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    };
  }

  async createDesign(
    user: McpAuthUser,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignRecord> {
    const hdrs = this.headers(user);
    if (!hdrs) return this.fallbackStore.createDesign(user, input);

    const id = `dsn_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    const scene = ensureHouseSceneV1({
      ...input.scene,
      meta: {
        ...input.scene.meta,
        projectId: id,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      },
    });
    const res = await fetch(`${this.supabaseUrl.replace(/\/+$/, '')}/rest/v1/studio_3d_designs`, {
      method: 'POST',
      headers: hdrs,
      body: JSON.stringify({
        id,
        user_id: user.userId,
        project_name: scene.meta.projectName,
        location: scene.meta.location,
        revision: 1,
        scores_total: input.scoresTotal,
        building_area_m2: input.buildingAreaM2,
        floors: scene.levels.length,
        room_count: scene.rooms.length,
        scene_json: scene,
      }),
    });
    if (!res.ok) {
      throw new Error(`Gagal menyimpan desain ke database (${res.status}).`);
    }
    const rows = (await res.json()) as SupabaseDesignRow[];
    return rowToRecord(rows[0]);
  }

  async getDesign(user: McpAuthUser, designId: string): Promise<DesignLookupResult> {
    const hdrs = this.headers(user);
    if (!hdrs) return this.fallbackStore.getDesign(user, designId);

    const url = `${this.supabaseUrl.replace(/\/+$/, '')}/rest/v1/studio_3d_designs?id=eq.${encodeURIComponent(designId)}&user_id=eq.${encodeURIComponent(user.userId)}&select=*`;
    const res = await fetch(url, { method: 'GET', headers: hdrs });
    if (!res.ok) return { status: 'not_found' };
    const rows = (await res.json()) as SupabaseDesignRow[];
    if (!rows.length) return { status: 'not_found' };
    if (rows[0].user_id !== user.userId) return { status: 'forbidden' };
    return { status: 'ok', record: rowToRecord(rows[0]) };
  }

  async updateDesign(
    user: McpAuthUser,
    designId: string,
    input: { scene: HouseSceneV1; scoresTotal: number; buildingAreaM2: number },
  ): Promise<DesignLookupResult> {
    const hdrs = this.headers(user);
    if (!hdrs) return this.fallbackStore.updateDesign(user, designId, input);

    const existing = await this.getDesign(user, designId);
    if (existing.status !== 'ok') return existing;

    const now = new Date().toISOString();
    const nextRevision = existing.record.revision + 1;
    const scene = ensureHouseSceneV1({
      ...input.scene,
      meta: {
        ...input.scene.meta,
        projectId: designId,
        revision: nextRevision,
        createdAt: existing.record.createdAt,
        updatedAt: now,
      },
    });

    const url = `${this.supabaseUrl.replace(/\/+$/, '')}/rest/v1/studio_3d_designs?id=eq.${encodeURIComponent(designId)}&user_id=eq.${encodeURIComponent(user.userId)}`;
    const res = await fetch(url, {
      method: 'PATCH',
      headers: hdrs,
      body: JSON.stringify({
        project_name: scene.meta.projectName,
        location: scene.meta.location,
        revision: nextRevision,
        scores_total: input.scoresTotal,
        building_area_m2: input.buildingAreaM2,
        floors: scene.levels.length,
        room_count: scene.rooms.length,
        scene_json: scene,
        updated_at: now,
      }),
    });
    if (!res.ok) return { status: 'not_found' };
    const rows = (await res.json()) as SupabaseDesignRow[];
    if (!rows.length) return { status: 'not_found' };
    return { status: 'ok', record: rowToRecord(rows[0]) };
  }

  async listDesigns(user: McpAuthUser, limit = 20): Promise<DesignRecord[]> {
    const hdrs = this.headers(user);
    if (!hdrs) return this.fallbackStore.listDesigns(user, limit);

    const max = Math.max(1, Math.min(100, limit));
    const url = `${this.supabaseUrl.replace(/\/+$/, '')}/rest/v1/studio_3d_designs?user_id=eq.${encodeURIComponent(user.userId)}&select=*&order=updated_at.desc&limit=${max}`;
    const res = await fetch(url, { method: 'GET', headers: hdrs });
    if (!res.ok) return [];
    const rows = (await res.json()) as SupabaseDesignRow[];
    return rows.filter((r) => r.user_id === user.userId).map(rowToRecord);
  }
}

const sharedInMemoryStore = new InMemoryDesignStore();

export function getDefaultDesignStore(): DesignStore {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
  if (supabaseUrl && supabaseAnonKey) {
    return new SupabaseRlsDesignStore(supabaseUrl, supabaseAnonKey, sharedInMemoryStore);
  }
  return sharedInMemoryStore;
}
