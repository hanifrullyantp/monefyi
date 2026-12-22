import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '../../../..');
const serviceSrc = readFileSync(
  path.join(repoRoot, 'apps/web/src/services/chatWorkspaceService.ts'),
  'utf8',
);
const rlsMigration = readFileSync(
  path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261208210000_g1_chat_sessions_and_blocks.sql'),
  'utf8',
);
const scopeGuardMigration = readFileSync(
  path.join(repoRoot, 'my-supabase-project/supabase/migrations/20261222120000_chat_workspace_scope_guard.sql'),
  'utf8',
);

describe('chat workspace — sinkronisasi lokal ke DB aman lintas organisasi', () => {
  it('setiap upsert sesi/pesan memakai konflik eksplisit pada id', () => {
    const upsertCalls = serviceSrc.match(/\.upsert\(/g) ?? [];
    const onConflictCalls = serviceSrc.match(/onConflict: 'id'/g) ?? [];
    expect(upsertCalls.length).toBeGreaterThanOrEqual(6);
    expect(onConflictCalls.length).toBe(upsertCalls.length);
  });

  it('org_id selalu berasal dari sesi/pesan/parameter aktif, bukan payload bebas', () => {
    expect(serviceSrc).toContain('org_id: session.orgId');
    expect(serviceSrc).toContain('org_id: msg.orgId');
    expect(serviceSrc).toContain('org_id: orgId');
    expect(serviceSrc).toContain('msg.orgId === orgId');
    expect(serviceSrc).toContain('session.orgId === orgId');
    expect(serviceSrc).toContain('msg.userId === userId');
    expect(serviceSrc).toContain('session.userId === userId');
  });

  it('RLS chat mensyaratkan anggota org + pemilik user pada USING dan WITH CHECK', () => {
    const policyBlocks = rlsMigration.split('CREATE POLICY').slice(1);
    expect(policyBlocks.length).toBeGreaterThanOrEqual(2);
    for (const block of policyBlocks) {
      expect(block).toContain("public.is_org_member(org_id, 'worker'::text)");
      expect(block).toContain('WITH CHECK');
      expect(block).toContain('user_id = auth.uid()');
    }
    expect(rlsMigration).toContain('REVOKE ALL ON public.planner_agent_chat_sessions FROM PUBLIC, anon');
    expect(rlsMigration).toContain('REVOKE ALL ON public.planner_agent_chat_messages FROM PUBLIC, anon');
  });

  it('migrasi guard menolak perubahan org_id/user_id pada UPDATE (anti timpa lintas org)', () => {
    expect(scopeGuardMigration).toContain('CREATE OR REPLACE FUNCTION public.planner_guard_chat_scope');
    expect(scopeGuardMigration).toContain('chat_scope_tidak_boleh_diubah');
    expect(scopeGuardMigration).toContain("ERRCODE = '42501'");
    expect(scopeGuardMigration).toContain('SET search_path = public, pg_temp');
    expect(scopeGuardMigration).toContain('BEFORE UPDATE ON public.planner_agent_chat_sessions');
    expect(scopeGuardMigration).toContain('BEFORE UPDATE ON public.planner_agent_chat_messages');
    expect(scopeGuardMigration).toContain('DROP TRIGGER IF EXISTS');
  });
});
