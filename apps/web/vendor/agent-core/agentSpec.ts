import { TOOLS, toolsFor } from './registry.ts';
import type { Autonomy } from './runtime.ts';
import type { SopDefinition } from './sopSchema.ts';

export type AgentId = 'manager' | 'project' | 'finance' | 'hr' | 'purchasing' | 'cs';

export type AgentSpec = {
  id: AgentId;
  name: string;
  roleLabel: string;
  domain: 'orkestrasi' | 'proyek' | 'keuangan' | 'sdm' | 'purchasing' | 'cs';
  defaultAutonomy: Autonomy;
  maxToolsPerRole: 8;
  canMessageTo: readonly (AgentId | 'owner')[];
  allowedTools: readonly string[];
  ownedSops: readonly string[];
};

const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

function allowedNamesFor(agentId: AgentId): string[] {
  return toolsFor(agentId, 'owner').map((t) => t.name);
}

export const AGENT_SPECS: readonly AgentSpec[] = [
  {
    id: 'manager',
    name: 'General Manager',
    roleLabel: 'Orkestrator & Penasihat Pemilik',
    domain: 'orkestrasi',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['project', 'finance', 'hr', 'purchasing', 'cs', 'owner'],
    allowedTools: allowedNamesFor('manager'),
    ownedSops: ['tinjau_proyek_berisiko'],
  },
  {
    id: 'project',
    name: 'Project Manager',
    roleLabel: 'Spesialis Proyek & Lapangan',
    domain: 'proyek',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['manager', 'owner'],
    allowedTools: allowedNamesFor('project'),
    ownedSops: [
      'update_progres_pekerjaan',
      'minta_update_progres_lapangan',
      'laporan_harian_proyek',
      'buat_proyek_dari_template',
    ],
  },
  {
    id: 'finance',
    name: 'Finance Controller',
    roleLabel: 'Spesialis Keuangan & Buku Besar',
    domain: 'keuangan',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['manager', 'owner'],
    allowedTools: allowedNamesFor('finance'),
    ownedSops: [
      'catat_biaya',
      'bayar_hutang_pihak',
      'terima_uang_klien',
      'pinjam_internal',
      'rekonsiliasi_kas',
    ],
  },
  {
    id: 'hr',
    name: 'HR & Payroll Ops',
    roleLabel: 'Spesialis SDM, Absensi & Upah',
    domain: 'sdm',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['manager', 'owner'],
    allowedTools: allowedNamesFor('hr'),
    ownedSops: [],
  },
  {
    id: 'purchasing',
    name: 'Procurement Lead',
    roleLabel: 'Spesialis Pembelian & Vendor',
    domain: 'purchasing',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['manager', 'owner'],
    allowedTools: allowedNamesFor('purchasing'),
    ownedSops: [],
  },
  {
    id: 'cs',
    name: 'Client & Status Desk',
    roleLabel: 'Spesialis Status & Layanan Klien',
    domain: 'cs',
    defaultAutonomy: 'L1',
    maxToolsPerRole: 8,
    canMessageTo: ['manager', 'owner'],
    allowedTools: allowedNamesFor('cs'),
    ownedSops: [],
  },
] as const;

export function getAgentSpec(id: AgentId): AgentSpec {
  const spec = AGENT_SPECS.find((item) => item.id === id);
  if (!spec) {
    throw new Error(`AgentSpec tidak dikenal: ${id}`);
  }
  return spec;
}

export function specForSop(sopId: string | null): AgentSpec {
  if (!sopId) return getAgentSpec('manager');
  return AGENT_SPECS.find((spec) => spec.ownedSops.includes(sopId)) ?? getAgentSpec('manager');
}

export function validateAgentSpecs(catalog: readonly SopDefinition[] = []): string[] {
  const problems: string[] = [];
  const expectedIds: AgentId[] = ['manager', 'project', 'finance', 'hr', 'purchasing', 'cs'];
  const actualIds = new Set(AGENT_SPECS.map((s) => s.id));
  for (const id of expectedIds) {
    if (!actualIds.has(id)) problems.push(`spec_hilang:${id}`);
  }

  const sopOwners = new Map<string, AgentId>();
  for (const spec of AGENT_SPECS) {
    if (spec.defaultAutonomy !== 'L1') {
      problems.push(`${spec.id}:default_autonomy_bukan_L1`);
    }
    if (spec.allowedTools.length > spec.maxToolsPerRole) {
      problems.push(`${spec.id}:tool_melebihi_8 (${spec.allowedTools.length})`);
    }
    for (const toolName of spec.allowedTools) {
      if (!TOOL_NAMES.has(toolName)) {
        problems.push(`${spec.id}:tool_tidak_terdaftar:${toolName}`);
      }
      const def = TOOLS.find((t) => t.name === toolName);
      if (def && !def.specialists.includes(spec.id)) {
        problems.push(`${spec.id}:tool_bukan_milik_spesialis:${toolName}`);
      }
    }
    if (spec.id !== 'manager') {
      for (const target of spec.canMessageTo) {
        if (target !== 'manager' && target !== 'owner') {
          problems.push(`${spec.id}:pesan_langsung_ke_spesialis:${target}`);
        }
      }
    }
    for (const sopId of spec.ownedSops) {
      if (sopOwners.has(sopId)) {
        problems.push(`sop_ganda:${sopId}`);
      }
      sopOwners.set(sopId, spec.id);
    }
  }

  for (const sop of catalog) {
    if (!sopOwners.has(sop.id)) {
      problems.push(`sop_tanpa_spesialis:${sop.id}`);
    }
  }
  return problems;
}
