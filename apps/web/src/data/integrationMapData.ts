export type IntegrationFlow = 'A' | 'B' | 'C' | 'D' | 'E';
export type IntegrationStatus = 'SIAP' | 'SEBAGIAN' | 'BELUM_RUSAK' | 'BELUM_DICEK';
export type IntegrationPriority = 'P0' | 'P1' | 'P2' | 'P3';

/**
 * Re-export tipis dari sumber kanonik `data/readiness/froyek-workspace.json`
 * (lewat `developerWorkspaceData.ts`). Jangan menambah data panah manual di sini.
 */
export {
  INTEGRATION_FLOW_META,
  INTEGRATION_ARROWS,
  computeIntegrationSummary,
  type IntegrationArrow,
  type FlowMeta,
  type IntegrationSummary,
  type IntegrationFlowSummary,
} from './developerWorkspaceData';
