import featureTreeRaw from '@froyek-feature-tree';
import systemIndexRaw from '@froyek-system-index';

export type FeatureLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4';

export interface FeatureEvidence {
  kind: string;
  path: string;
  status: string;
}

export interface FeatureNode {
  id: string;
  level: FeatureLevel;
  name: string;
  score?: number;
  rawScore?: number;
  capReason?: string | null;
  mvpTarget?: string;
  checks?: string[];
  codePaths?: string[];
  docPaths?: string[];
  blockers?: Array<{ id: string; severity: string; title: string }>;
  evidence?: FeatureEvidence[];
  children?: FeatureNode[];
}

export interface FeatureTreeSource {
  title: string;
  score: number;
  domains: FeatureNode[];
}

export interface SystemIndexModule {
  id: string;
  code: string;
  name: string;
  roots?: string[];
  counts?: Record<string, number>;
  paths?: { files?: string[]; documents?: string[]; tests?: string[]; connections?: string[] };
}

export interface SystemIndexSource {
  schemaVersion: number;
  generatedBy: string;
  evidencePolicy?: Record<string, string>;
  exclusions?: string[];
  counts?: Record<string, number>;
  modules: SystemIndexModule[];
  relations?: Array<{ id: string; from: string; to: string }>;
}

export const READINESS_LAYERS = ['frontend', 'backend', 'database', 'systemInfra', 'testing'] as const;
export type ReadinessLayer = typeof READINESS_LAYERS[number];

export const READINESS_LAYER_LABELS: Record<ReadinessLayer, string> = {
  frontend: 'Frontend',
  backend: 'Backend',
  database: 'Database',
  systemInfra: 'System / Infra',
  testing: 'Testing',
};

export const FEATURE_TREE = featureTreeRaw as FeatureTreeSource;
export const SYSTEM_INDEX = systemIndexRaw as unknown as SystemIndexSource;

export const FEATURE_NODES = flattenFeatureTree(FEATURE_TREE.domains);

export function flattenFeatureTree(nodes: FeatureNode[]): FeatureNode[] {
  const result: FeatureNode[] = [];
  const visit = (node: FeatureNode) => {
    result.push(node);
    node.children?.forEach(visit);
  };
  nodes.forEach(visit);
  return result;
}

export function featureCounts(): Record<FeatureLevel, number> {
  return {
    L0: FEATURE_NODES.filter((node) => node.level === 'L0').length,
    L1: FEATURE_NODES.filter((node) => node.level === 'L1').length,
    L2: FEATURE_NODES.filter((node) => node.level === 'L2').length,
    L3: FEATURE_NODES.filter((node) => node.level === 'L3').length,
    L4: FEATURE_NODES.filter((node) => node.level === 'L4').length,
  };
}

export function moduleForFeature(node: FeatureNode): SystemIndexModule | undefined {
  const code = node.id.slice(0, 2);
  return SYSTEM_INDEX.modules.find((module) => module.code === code);
}
