import { upsertAlias } from './commandAliasService';
import { recordCorrection } from './commandMemoryService';
import { invalidateProjectAliasCache } from './projectAliasCache';
import type { ProjectResolution } from '../lib/batchProjectDetector';

async function upsertAliasAndInvalidate(entry: Parameters<typeof upsertAlias>[0]): Promise<void> {
  await upsertAlias(entry);
  invalidateProjectAliasCache(entry.orgId);
}

export async function learnFromProjectResolution(
  mentionedName: string,
  resolution: ProjectResolution,
  tenantId: string,
  userId: string,
): Promise<void> {
  if (!tenantId || !mentionedName) return;

  switch (resolution.action) {
    case 'map_existing':
      if (resolution.addAsAlias && resolution.projectId) {
        await upsertAliasAndInvalidate({
          orgId: tenantId,
          userId,
          alias: mentionedName,
          label: resolution.projectName || mentionedName,
          entityType: 'project',
          entityId: resolution.projectId,
          entityName: resolution.projectName,
        }).catch(() => {});
      }
      break;

    case 'created_new':
      if (resolution.projectId) {
        await upsertAliasAndInvalidate({
          orgId: tenantId,
          userId,
          alias: mentionedName,
          label: resolution.projectName || mentionedName,
          entityType: 'project',
          entityId: resolution.projectId,
          entityName: resolution.projectName,
        }).catch(() => {});
      }
      break;

    case 'mark_operational':
    case 'org_operational':
      await upsertAliasAndInvalidate({
        orgId: tenantId,
        userId,
        alias: mentionedName,
        label: resolution.orgLabel || 'org_operational',
        entityType: 'other',
        entityName: resolution.whatIsThis || resolution.action,
      }).catch(() => {});
      break;

    case 'ignore':

    case 'not_project_keyword':
      if (resolution.recontextText) {
        await recordCorrection({
          orgId: tenantId,
          userId,
          rawInput: resolution.recontextText,
          intent: 'record_cost_batch',
          params: { note: 'recontext', keyword: mentionedName },
          source: 'user',
        }).catch(() => {});
      }
      await upsertAliasAndInvalidate({
        orgId: tenantId,
        userId,
        alias: mentionedName,
        label: 'not_project_keyword',
        entityType: 'other',
        entityName: resolution.whatIsThis || 'phrase_fragment',
      }).catch(() => {});
      break;

    case 'assign_anyway':
      if (resolution.addAsAlias && resolution.projectId) {
        await upsertAliasAndInvalidate({
          orgId: tenantId,
          userId,
          alias: mentionedName,
          label: resolution.projectName || mentionedName,
          entityType: 'project',
          entityId: resolution.projectId,
          entityName: resolution.projectName,
        }).catch(() => {});
      }
      break;
  }
}
