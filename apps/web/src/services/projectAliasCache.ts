import { loadAliases } from './commandAliasService';

const PROJECT_ALIAS_CACHE_TTL_MS = 5 * 60 * 1000;
const PROJECT_ALIAS_EMPTY_TTL_MS = 30 * 1000;
const PROJECT_ALIAS_TIMEOUT_MS = 1200;

export type AliasEntityList = Awaited<ReturnType<typeof loadAliases>>;

const projectAliasCache = new Map<string, { aliases: AliasEntityList; expiresAt: number }>();
const projectAliasInFlight = new Map<string, { epoch: number; promise: Promise<AliasEntityList> }>();
const projectAliasEpoch = new Map<string, number>();

export async function loadAliasesCached(orgId: string): Promise<AliasEntityList> {
  const cached = projectAliasCache.get(orgId);
  if (cached && cached.expiresAt > Date.now()) return cached.aliases;
  const inflight = projectAliasInFlight.get(orgId);
  if (inflight) return inflight.promise;
  const epoch = (projectAliasEpoch.get(orgId) ?? 0) + 1;
  projectAliasEpoch.set(orgId, epoch);
  const pending = (async (): Promise<AliasEntityList> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const aliases = await Promise.race([
        loadAliases(orgId),
        new Promise<AliasEntityList>((resolve) => {
          timer = setTimeout(() => resolve([]), PROJECT_ALIAS_TIMEOUT_MS);
        }),
      ]);
      if ((projectAliasEpoch.get(orgId) ?? 0) === epoch) {
        projectAliasCache.set(orgId, {
          aliases,
          expiresAt: Date.now() + (aliases.length > 0 ? PROJECT_ALIAS_CACHE_TTL_MS : PROJECT_ALIAS_EMPTY_TTL_MS),
        });
      }
      return aliases;
    } catch {
      if ((projectAliasEpoch.get(orgId) ?? 0) === epoch) {
        projectAliasCache.set(orgId, { aliases: [], expiresAt: Date.now() + PROJECT_ALIAS_EMPTY_TTL_MS });
      }
      return [];
    } finally {
      if (timer) clearTimeout(timer);
      if (projectAliasInFlight.get(orgId)?.epoch === epoch) {
        projectAliasInFlight.delete(orgId);
      }
    }
  })();
  projectAliasInFlight.set(orgId, { epoch, promise: pending });
  return pending;
}

export function invalidateProjectAliasCache(orgId?: string): void {
  if (orgId) {
    projectAliasCache.delete(orgId);
    projectAliasInFlight.delete(orgId);
    projectAliasEpoch.set(orgId, (projectAliasEpoch.get(orgId) ?? 0) + 1);
    return;
  }
  projectAliasCache.clear();
  projectAliasInFlight.clear();
  for (const key of Array.from(projectAliasEpoch.keys())) {
    projectAliasEpoch.set(key, (projectAliasEpoch.get(key) ?? 0) + 1);
  }
}
