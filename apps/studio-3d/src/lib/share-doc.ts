export type ShareMode = 'view' | 'edit';

export interface ShareEnvelope {
  app: '3d-intero';
  version: 2;
  role: 'doc' | 'link';
  mode: ShareMode;
  project: unknown;
  docId: string;
  cloudId: string | null;
  ownerId: string | null;
}

export interface ShareRow { name: string; payload: unknown }

export interface ShareRepo {
  get(id: string): Promise<ShareRow | null>;
  put(id: string, row: ShareRow): Promise<void>;
}

export interface ProjectRepo {
  read(ownerId: string, id: string): Promise<unknown | null>;
  save(ownerId: string, id: string, name: string, project: unknown): Promise<void>;
}

export interface PublicShare {
  mode: ShareMode;
  project: unknown;
  docId: string;
  cloudId: string | null;
}

const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

export function isShareId(id: string): boolean {
  return ID_RE.test(id);
}

export function projectNameOf(project: unknown): string {
  if (!project || typeof project !== 'object') return 'Proyek';
  const row = project as { projectName?: unknown; name?: unknown; meta?: { nama?: unknown } };
  const name = row.projectName || row.name || row.meta?.nama;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 200) : 'Proyek';
}

export function validProject(project: unknown): boolean {
  if (!project || typeof project !== 'object') return false;
  const row = project as { cabinets?: unknown; items?: unknown; walls?: unknown; room?: { walls?: unknown }; projectName?: unknown; name?: unknown; meta?: { nama?: unknown } };
  const hasItems = Array.isArray(row.cabinets) || Array.isArray(row.items);
  const hasWalls = Array.isArray(row.walls) || (row.room && Array.isArray((row.room as { walls?: unknown }).walls));
  const hasName = typeof row.projectName === 'string' || typeof row.name === 'string' || typeof row.meta?.nama === 'string';
  return Boolean(hasItems && hasWalls && hasName);
}

export function readEnvelope(payload: unknown, rowId: string): ShareEnvelope | null {
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { /* ignore */ }
  }
  if (!payload || typeof payload !== 'object') return null;

  // If payload is already a direct project (without wrapper)
  if (validProject(payload) && !('role' in payload) && !('project' in payload)) {
    return {
      app: '3d-intero',
      version: 2,
      role: 'doc',
      mode: 'view',
      project: payload,
      docId: rowId,
      cloudId: null,
      ownerId: null,
    };
  }

  const row = payload as Partial<ShareEnvelope> & { version?: number };
  if (!row.project || !validProject(row.project)) return null;
  const mode: ShareMode = row.mode === 'edit' ? 'edit' : 'view';
  const docId = typeof row.docId === 'string' && isShareId(row.docId) ? row.docId : rowId;
  return {
    app: '3d-intero',
    version: 2,
    role: row.role === 'link' ? 'link' : 'doc',
    mode,
    project: row.project,
    docId,
    cloudId: typeof row.cloudId === 'string' && row.cloudId ? row.cloudId.slice(0, 80) : null,
    ownerId: typeof row.ownerId === 'string' && row.ownerId ? row.ownerId.slice(0, 80) : null,
  };
}

function envelope(input: {
  role: 'doc' | 'link';
  mode: ShareMode;
  project: unknown;
  docId: string;
  cloudId: string | null;
  ownerId: string | null;
}): ShareEnvelope {
  return { app: '3d-intero', version: 2, ...input };
}

export function toPublicShare(envelopeValue: ShareEnvelope, project: unknown): { app: '3d-intero'; version: 2; mode: ShareMode; project: unknown; docId: string; cloudId: string | null } {
  return {
    app: '3d-intero',
    version: 2,
    mode: envelopeValue.mode,
    project,
    docId: envelopeValue.docId,
    cloudId: envelopeValue.cloudId,
  };
}

async function liveProject(projects: ProjectRepo, source: ShareEnvelope): Promise<unknown> {
  if (!source.cloudId || !source.ownerId) return source.project;
  try {
    const live = await projects.read(source.ownerId, source.cloudId);
    return live && validProject(live) ? live : source.project;
  } catch {
    return source.project;
  }
}

async function sourceOf(repo: ShareRepo, rowId: string, row: ShareEnvelope): Promise<{ id: string; env: ShareEnvelope } | null> {
  if (row.role !== 'link') return { id: row.docId || rowId, env: row };
  const doc = await repo.get(row.docId);
  const env = doc ? readEnvelope(doc.payload, row.docId) : null;
  if (!env) return null;
  return { id: row.docId, env };
}

export async function handleShareCreate(input: {
  repo: ShareRepo;
  projects: ProjectRepo;
  project: unknown;
  mode: ShareMode;
  docId: string | null;
  cloudId: string | null;
  ownerId: string | null;
  newId: () => string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!validProject(input.project)) return { status: 400, body: { error: 'Data proyek tidak valid' } };
  const requestedDoc = input.docId && isShareId(input.docId) ? await input.repo.get(input.docId) : null;
  const existing = requestedDoc ? readEnvelope(requestedDoc.payload, input.docId || '') : null;
  const resolved = existing ? await sourceOf(input.repo, input.docId || '', existing) : null;
  let cloudId = input.cloudId;
  let ownerId = input.ownerId;
  if (resolved?.env.ownerId) {
    if (ownerId && ownerId !== resolved.env.ownerId) return { status: 403, body: { error: 'Tautan ini milik akun lain' } };
    ownerId = resolved.env.ownerId;
    cloudId = resolved.env.cloudId;
  } else if (ownerId && cloudId) {
    const owned = await input.projects.read(ownerId, cloudId).catch(() => null);
    if (!owned) cloudId = null;
  } else {
    cloudId = null;
    ownerId = null;
  }
  const docId = resolved?.id || input.newId();
  const doc = envelope({
    role: 'doc',
    mode: resolved?.env.mode || input.mode,
    project: input.project,
    docId,
    cloudId,
    ownerId,
  });
  await input.repo.put(docId, { name: projectNameOf(input.project), payload: doc });
  if (ownerId && cloudId) {
    try { await input.projects.save(ownerId, cloudId, projectNameOf(input.project), input.project); } catch { /* tautan tetap tersimpan */ }
  }
  if (!resolved || resolved.env.mode === input.mode) {
    return { status: 200, body: { id: docId, docId, cloudId } };
  }
  const linkId = input.newId();
  const link = envelope({ role: 'link', mode: input.mode, project: input.project, docId, cloudId, ownerId });
  await input.repo.put(linkId, { name: projectNameOf(input.project), payload: link });
  return { status: 200, body: { id: linkId, docId, cloudId } };
}

export async function handleShareRead(repo: ShareRepo, projects: ProjectRepo, id: string): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!isShareId(id)) return { status: 400, body: { error: 'Tautan tidak valid' } };
  const row = await repo.get(id);
  const env = row ? readEnvelope(row.payload, id) : null;
  if (!row || !env) return { status: 404, body: { error: 'Not found' } };
  const source = await sourceOf(repo, id, env);
  if (!source) return { status: 404, body: { error: 'Not found' } };
  const project = await liveProject(projects, source.env);
  const visible = envelope({ ...env, project, docId: source.id, cloudId: source.env.cloudId, ownerId: null });
  return { status: 200, body: { name: projectNameOf(project), payload: toPublicShare(visible, project) } };
}

export async function handleShareUpdate(input: {
  repo: ShareRepo;
  projects: ProjectRepo;
  id: string;
  project: unknown;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!isShareId(input.id)) return { status: 400, body: { error: 'Tautan tidak valid' } };
  if (!validProject(input.project)) return { status: 400, body: { error: 'Data proyek tidak valid' } };
  const row = await input.repo.get(input.id);
  const env = row ? readEnvelope(row.payload, input.id) : null;
  if (!row || !env) return { status: 404, body: { error: 'Not found' } };
  if (env.mode !== 'edit') return { status: 403, body: { error: 'Mode lihat saja tidak bisa menyimpan.' } };
  const source = await sourceOf(input.repo, input.id, env);
  if (!source) return { status: 404, body: { error: 'Not found' } };
  const next = envelope({ ...source.env, project: input.project });
  await input.repo.put(source.id, { name: projectNameOf(input.project), payload: next });
  if (next.ownerId && next.cloudId) {
    try { await input.projects.save(next.ownerId, next.cloudId, projectNameOf(input.project), input.project); } catch { /* salinan tautan tetap baru */ }
  }
  return { status: 200, body: { ok: true, docId: source.id, cloudId: next.cloudId } };
}
