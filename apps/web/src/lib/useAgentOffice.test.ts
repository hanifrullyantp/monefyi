import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildAgentOfficeViewModel,
  changeOrgAutonomySafe,
  normalizePausedAgents,
} from '../services/agentOfficeService';
import { hqAgentToCoreAgent } from './dashboard/futuristicAdapter';
import { resolveOrgDisplayName } from '../hooks/useAgentOffice';
import {
  mapKantorAgenTabToView,
  resolveDashboardView,
} from './dashboard/dashboardView';

describe('Unified Agent Office & Safe Governance (Fase C1)', () => {
  it('memetakan pausedAgents dari server ke AgentNodeStatus tanpa merusak default []', () => {
    const emptyVm = buildAgentOfficeViewModel({
      orgId: 'org-1',
      killSwitch: false,
      defaultAutonomy: 'L1',
      policies: [],
      tasks: [],
      inbox: [],
      actions: [],
      reports: [],
      weeklyBriefs: [],
      reversibleActions: [],
      usageLogs: [],
    });
    expect(emptyVm.pausedAgents).toEqual([]);
    expect(emptyVm.agents.every((a) => a.paused === false)).toBe(true);
    expect(emptyVm.dailyReport.status).toBe('perlu_data');
    expect(emptyVm.weeklyBrief.status).toBe('perlu_data');
    expect(emptyVm.aiUsage.status).toBe('perlu_data');

    const pausedVm = buildAgentOfficeViewModel({
      orgId: 'org-1',
      killSwitch: false,
      defaultAutonomy: 'L1',
      pausedAgents: ['finance', 'hr'],
      policies: [],
      tasks: [
        {
          id: 't1',
          sop_id: 'catat_biaya',
          assigned_agent: 'finance',
          status: 'running',
          priority: 50,
          payload: null,
          evidence_refs: [],
          last_error: null,
          created_at: '2026-12-07T00:00:00Z',
          updated_at: '2026-12-07T00:00:00Z',
        },
      ],
      inbox: [],
      actions: [],
      reports: [],
      weeklyBriefs: [],
      reversibleActions: [],
      usageLogs: [],
    });

    expect(pausedVm.pausedAgents).toEqual(['finance', 'hr']);
    const fin = pausedVm.agents.find((a) => a.id === 'finance');
    const proj = pausedVm.agents.find((a) => a.id === 'project');
    expect(fin?.paused).toBe(true);
    expect(fin?.state).toBe('idle');
    expect(proj?.paused).toBe(false);
  });

  it('menormalkan pausedAgents dengan mengabaikan id ilegal dan duplikat', () => {
    expect(normalizePausedAgents(['FINANCE', 'unknown', 'finance', 'cs'])).toEqual([
      'finance',
      'cs',
    ]);
  });

  it('memetakan ID agen HQ ke ID agen backend kanonikal', () => {
    expect(hqAgentToCoreAgent('gm')).toBe('manager');
    expect(hqAgentToCoreAgent('proyek')).toBe('project');
    expect(hqAgentToCoreAgent('keuangan')).toBe('finance');
    expect(hqAgentToCoreAgent('hrd')).toBe('hr');
    expect(hqAgentToCoreAgent('cs')).toBe('cs');
  });

  it('menolak fallback palsu Intero Studio pada Demo Mode dan tenant kosong', () => {
    expect(resolveOrgDisplayName(true, 'Intero')).toBe('Demo Workspace (Simulasi)');
    expect(resolveOrgDisplayName(true, null)).toBe('Demo Workspace (Simulasi)');
    expect(resolveOrgDisplayName(false, null)).toBe('Organisasi Anda');
    expect(resolveOrgDisplayName(false, 'Intero')).toBe('Intero');
  });

  it('mengunci otonomi L3 di UI/client-service tanpa menyentuh server', async () => {
    const res = await changeOrgAutonomySafe({
      orgId: '072144fe-05e4-45c4-9138-61a62cdb18f8',
      currentAutonomy: 'L1',
      targetAutonomy: 'L3',
    });
    expect(res.ok).toBe(false);
    expect(res.mode).toBe('blocked');
    expect(res.appliedLevel).toBe('L1');
  });

  it('mengizinkan demote langsung L1 -> L0 tanpa gerbang promosi', async () => {
    let updatedLevel = '';
    const res = await changeOrgAutonomySafe({
      orgId: 'org-real',
      currentAutonomy: 'L1',
      targetAutonomy: 'L0',
      upsertFn: async (_id, level) => {
        updatedLevel = level;
        return { error: null };
      },
    });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('demoted');
    expect(res.appliedLevel).toBe('L0');
    expect(updatedLevel).toBe('L0');
  });

  it('menolak promosi L1 -> L2 bila RPC planner_agent_evaluate_autonomy_transition memblokir', async () => {
    const res = await changeOrgAutonomySafe({
      orgId: 'org-real',
      currentAutonomy: 'L1',
      targetAutonomy: 'L2',
      rpcFn: async () => ({
        data: { ok: false, blocked: true, block_reason: 'sampel_shadow_kurang_dari_30' },
        error: null,
      }),
    });
    expect(res.ok).toBe(false);
    expect(res.mode).toBe('blocked');
    expect(res.appliedLevel).toBe('L1');
    expect(res.error).toContain('sampel_shadow_kurang_dari_30');
  });

  it('mengizinkan promosi L1 -> L2 bila RPC mengembalikan ok=true & blocked=false', async () => {
    let saved = '';
    const res = await changeOrgAutonomySafe({
      orgId: 'org-real',
      currentAutonomy: 'L1',
      targetAutonomy: 'L2',
      rpcFn: async () => ({
        data: { ok: true, blocked: false, current_level: 'L2' },
        error: null,
      }),
      upsertFn: async (_id, level) => {
        saved = level;
        return { error: null };
      },
    });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('promoted');
    expect(res.appliedLevel).toBe('L2');
    expect(saved).toBe('L2');
  });

  it('memetakan view dashboard dan redirect /app/kantor-agen secara deterministik', () => {
    expect(resolveDashboardView(null)).toBe('ringkasan');
    expect(resolveDashboardView('chat')).toBe('chat');
    expect(resolveDashboardView('office')).toBe('monitor');
    expect(resolveDashboardView('monitor')).toBe('monitor');
    expect(resolveDashboardView('models')).toBe('model');
    expect(resolveDashboardView('settings')).toBe('model');
    expect(resolveDashboardView('undo')).toBe('audit');
    expect(resolveDashboardView('audit')).toBe('audit');

    expect(mapKantorAgenTabToView(null)).toBe('chat');
    expect(mapKantorAgenTabToView('chat')).toBe('chat');
    expect(mapKantorAgenTabToView('monitor')).toBe('monitor');
    expect(mapKantorAgenTabToView('office')).toBe('monitor');
    expect(mapKantorAgenTabToView('settings')).toBe('model');
    expect(mapKantorAgenTabToView('models')).toBe('model');
    expect(mapKantorAgenTabToView('audit')).toBe('audit');
  });

  it('menjaga loadData di useAgentOffice tetap stabil tanpa onNotify/array di deps dan punya guard in-flight (regresi FND-001)', () => {
    const hookSrc = readFileSync(resolve(__dirname, '../hooks/useAgentOffice.ts'), 'utf8');
    const depsMatch = hookSrc.match(/finally\s*\{[\s\S]*?loadInFlightRef\.current\s*=\s*false;[\s\S]*?\},\s*\[([^\]]*)\]/);
    expect(depsMatch).not.toBeNull();
    const depsList = depsMatch?.[1] ?? '';
    expect(depsList).not.toContain('onNotify');
    expect(depsList).not.toContain('projects');
    expect(depsList).not.toContain('todos');
    expect(depsList).not.toContain('transactions');
    expect(hookSrc).toContain('if (loadInFlightRef.current) return;');

    const workspaceSrc = readFileSync(resolve(__dirname, '../components/chat/FroyekChatWorkspace.tsx'), 'utf8');
    const quickBarSrc = readFileSync(resolve(__dirname, '../components/chat/FroyekQuickChatBar.tsx'), 'utf8');
    expect(workspaceSrc).toContain('handleAgentNotify');
    expect(quickBarSrc).toContain('handleQuickBarNotify');
  });
});
