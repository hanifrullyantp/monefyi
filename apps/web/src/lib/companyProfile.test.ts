import { describe, expect, it } from 'vitest';
import { SOP_CATALOG } from '@agent-core/sopData';
import { runSopLoop } from '@agent-core/loop';
import {
  PLATFORM_LOCKS,
  buildContextPack,
  emptyProfile,
  estimateTokens,
  parametersFromProfile,
  type CompanyProfile,
} from '@agent-core/profile';
import {
  applyBootstrapAnswer,
  checkProfilePrerequisites,
  createVersionedProfileSnapshot,
  inferProfileFromOrgData,
  nextProfileQuestion,
} from '@agent-core/profileBootstrap';
import {
  WIZARD_QUESTIONS,
  approveProfileUpdate,
  previewWizard,
  proposeProfileUpdate,
  rollbackProfile,
} from '@agent-core/profileWizard';
import type { SopDefinition } from '@agent-core/sopSchema';

const catat = SOP_CATALOG.find((sop) => sop.id === 'catat_biaya')!;
const mintaUpdate = SOP_CATALOG.find((sop) => sop.id === 'minta_update_progres_lapangan')!;

function withPolicy(profile: CompanyProfile, key: string, domain: string, value: number, min = 0, max = 100_000_000_000): CompanyProfile {
  return { ...profile, policies: [...profile.policies, { key, domain, value, min, max }] };
}

describe('profil perusahaan', () => {
  it('wizard punya 12 sampai 15 pertanyaan dan jawaban terstruktur', () => {
    expect(WIZARD_QUESTIONS.length).toBeGreaterThanOrEqual(12);
    expect(WIZARD_QUESTIONS.length).toBeLessThanOrEqual(15);
    const profile = previewWizard({
      zona_waktu: 'Asia/Makassar',
      ambang_biaya: '2500000',
      istilah_lokal: 'sak = zak',
      catatan: 'tukang borongan dibayar mingguan',
    });
    expect('version' in profile).toBe(true);
    if (!('version' in profile)) return;
    expect(profile.timezone).toBe('Asia/Makassar');
    expect(profile.policies.find((item) => item.key === 'ambang_konfirmasi_rupiah')?.value).toBe(2_500_000);
    expect(profile.glossary).toEqual([{ term: 'sak', mapsTo: 'satuan', value: 'zak' }]);
    expect(profile.notes[0]?.status).toBe('usulan');
  });

  it('kebijakan menimpa bawaan SOP di dalam batas', () => {
    const profile = withPolicy(emptyProfile(), 'ambang_konfirmasi_rupiah', 'keuangan_proyek', 2_500_000);
    const resolved = parametersFromProfile(catat, profile);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.parameters.ambang_konfirmasi_rupiah).toBe(2_500_000);
  });

  it('kebijakan di luar batas ditolak dan tidak diisi tebakan', () => {
    const profile = withPolicy(emptyProfile(), 'ambang_konfirmasi_rupiah', 'keuangan_proyek', 100_000_000_001);
    const resolved = parametersFromProfile(catat, profile);
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.error.code).toBe('parameter_di_luar_batas');
  });

  it('parameter wajib yang kosong ditanyakan ke pemilik', () => {
    const sop = {
      ...catat,
      parameters: [{ key: 'dp_minimum_persen', type: 'integer' as const, min: 0, max: 100, required: true, defaultValue: null }],
    } satisfies SopDefinition;
    const resolved = parametersFromProfile(sop, emptyProfile());
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.error.code).toBe('parameter_kosong');
    expect(resolved.questions).toEqual(['Tanyakan ke pemilik: dp_minimum_persen']);
    expect(resolved.error.fix_hint).toContain('jangan mengisi sendiri');
  });

  it('diskon di atas margin dan kunci platform dilaporkan', () => {
    const clash = withPolicy(
      withPolicy(emptyProfile(), 'batas_diskon_persen', 'keuangan', 30, 0, 100),
      'margin_target_persen',
      'keuangan',
      20,
      0,
      100,
    );
    const conflict = parametersFromProfile(catat, clash);
    expect(conflict.ok).toBe(false);
    if (conflict.ok) return;
    expect(conflict.error.code).toBe('kebijakan_bentrok');

    const locked = withPolicy(emptyProfile(), 'jurnal_seimbang', 'semua', 0);
    const safety = parametersFromProfile(catat, locked);
    expect(safety.ok).toBe(false);
    if (safety.ok) return;
    expect(safety.error.code).toBe('keselamatan_platform');
    expect(PLATFORM_LOCKS.jurnal_boleh_diubah).toBe(false);
  });

  it('paket konteks mengikuti anggaran tier dan domain SOP', () => {
    const profile = emptyProfile();
    profile.notes = [{ domain: 'keuangan_proyek', text: 'x'.repeat(4000), status: 'disetujui', reviewedAt: '2026-11-04' }];
    profile.policies = [{ key: 'batas_pinjaman_rupiah', domain: 'keuangan', value: 5_000_000, min: 0, max: 100_000_000_000 }];
    const low = buildContextPack({ profile, sop: catat, role: 'worker', tier: 'rendah' });
    const high = buildContextPack({ profile, sop: catat, role: 'worker', tier: 'tinggi' });
    expect(low.tokens).toBeLessThanOrEqual(low.tokenBudget);
    expect(low.body.notes).toBeUndefined();
    expect(high.body.notes).toBeTruthy();
    expect(low.body.version).toBe(1);
    expect(low.body.sopId).toBe('catat_biaya');
    expect(JSON.stringify(low.body.policies)).not.toContain('batas_pinjaman_rupiah');
    expect(estimateTokens(low.body)).toBe(low.tokens);
  });

  it('usulan butuh bukti, persetujuan pemilik, dan rollback menambah versi', () => {
    const base = emptyProfile();
    const proposed = proposeProfileUpdate(base, {
      policies: [{ key: 'dp_minimum_persen', domain: 'keuangan_proyek', value: 40, min: 0, max: 100 }],
    }, 'Tiga proyek terakhir minta DP 40 persen', 'manager');
    expect(proposed.ok).toBe(true);
    if (!proposed.ok) return;
    expect(proposed.proposal.diff.some((item) => item.path === 'policies')).toBe(true);
    const manager = approveProfileUpdate(base, proposed.proposal, 'manager');
    expect(manager.ok).toBe(false);
    const owner = approveProfileUpdate(base, proposed.proposal, 'owner');
    expect(owner.ok).toBe(true);
    if (!owner.ok) return;
    expect(owner.profile.version).toBe(2);
    expect(owner.profile.policies[0]?.value).toBe(40);
    const restored = rollbackProfile(owner.profile, [base, owner.profile], 1, 'owner');
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.profile.version).toBe(3);
    expect(restored.profile.policies).toEqual([]);
    expect(proposeProfileUpdate(base, {}, '', 'manager').ok).toBe(false);
    expect(proposeProfileUpdate(base, {}, 'bukti', 'worker').ok).toBe(false);
  });

  it('A3: profil kosong memblokir SOP sebelum memanggil executor dan bertanya 1 hal per giliran', async () => {
    let executorCalls = 0;
    const blocked = await runSopLoop({
      runId: 'run-a3-empty-1',
      sop: mintaUpdate,
      role: 'manager',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 1_000_000,
      profile: null,
      enforceProfile: true,
      now: Date.now(),
      executor: async () => {
        executorCalls += 1;
        return { outcome: 'success' };
      },
    });

    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.error.code).toBe('profil_belum_lengkap');
    expect(blocked.nextQuestion?.id).toBe('jam_tanya_progres');
    expect(executorCalls).toBe(0);
  });

  it('A3: menjawab 1 pertanyaan per giliran dan menaikkan versi 1 -> 2 membuka blokir SOP', async () => {
    const base = emptyProfile();
    const q1 = nextProfileQuestion(base, mintaUpdate);
    expect(q1?.id).toBe('jam_tanya_progres');

    const a1 = applyBootstrapAnswer(base, 'jam_tanya_progres', '16');
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;

    const q2 = nextProfileQuestion(a1.profile, mintaUpdate);
    expect(q2?.id).toBe('batas_balasan_menit');

    const a2 = applyBootstrapAnswer(a1.profile, 'batas_balasan_menit', '120');
    expect(a2.ok).toBe(true);
    if (!a2.ok) return;

    const q3 = nextProfileQuestion(a2.profile, mintaUpdate);
    expect(q3?.id).toBe('project_leads');

    const a3 = applyBootstrapAnswer(a2.profile, 'project_leads', 'Rumah Pak Budi = Mandor Agus');
    expect(a3.ok).toBe(true);
    if (!a3.ok) return;

    const prereqCheck = checkProfilePrerequisites(mintaUpdate, a3.profile);
    expect(prereqCheck.ok).toBe(true);

    const snapshot = createVersionedProfileSnapshot(
      base,
      {
        policies: a3.profile.policies,
        projectLeads: a3.profile.projectLeads,
      },
      'Pemilik menetapkan jadwal tanya progres jam 16 dan SLA 120 menit.',
      'owner',
    );
    expect(snapshot.ok).toBe(true);
    if (!snapshot.ok) return;
    expect(snapshot.profile.version).toBe(2);

    let executorCalls = 0;
    const unblocked = await runSopLoop({
      runId: 'run-a3-unblocked-1',
      sop: mintaUpdate,
      role: 'manager',
      autonomy: 'L1',
      killSwitch: false,
      planType: 'pro',
      usedRuns: 0,
      usedTokens: 0,
      approvalLimitRupiah: 1_000_000,
      profile: snapshot.profile,
      enforceProfile: true,
      stepArgs: {
        tanya_lapangan: { channel: 'telegram' },
        terima_jawaban: { stage: 'mulai' },
        siapkan_progres: {
          project_id: 'prj-1',
          work_item_id: 'wi-1',
          stage: 'mulai',
        },
        simpan_progres: {
          prepare_token: 'tok-1',
          idempotency_key: 'idem-1',
        },
      },
      now: Date.now(),
      executor: async () => {
        executorCalls += 1;
        return { outcome: 'success', evidenceRefs: [{ table: 'planner_work_items', id: 'wi-1' }] };
      },
    });

    expect(unblocked.ok).toBe(true);
    if (!unblocked.ok) return;
    expect(unblocked.status).toBe('awaiting_approval');
    expect(executorCalls).toBe(3);
  });

  it('A3: auto-infer mengisi sinyal nyata dan melewati bidang yang sudah diketahui', () => {
    const inferred = inferProfileFromOrgData({
      timezone: 'Asia/Makassar',
      projectNames: ['Kitchen Set Pak Andi', 'Kabinet Dapur Villa'],
      costAmounts: [1_200_000, 2_800_000, 4_000_000],
      projectLeads: [{ projectLabel: 'Kitchen Set Pak Andi', personLabel: 'Mandor Dedi' }],
    });

    expect(inferred.profile.timezone).toBe('Asia/Makassar');
    expect(inferred.profile.businessKind).toBe('interior');
    expect(inferred.profile.policies.find((p) => p.key === 'ambang_konfirmasi_rupiah')?.value).toBe(3_000_000);
    expect(inferred.missingQuestionIds).not.toContain('ambang_biaya');
    expect(inferred.missingQuestionIds).not.toContain('project_leads');
    expect(nextProfileQuestion(inferred.profile)?.id).toBe('jam_tanya_progres');

    const preserved = inferProfileFromOrgData({
      timezone: 'Asia/Jayapura',
      projectNames: ['Renovasi Gudang'],
      costAmounts: [500_000],
      existingProfile: {
        ...inferred.profile,
        policies: [
          {
            key: 'ambang_konfirmasi_rupiah',
            domain: 'keuangan_proyek',
            value: 5_000_000,
            min: 0,
            max: 100_000_000_000,
          },
        ],
      },
    });
    expect(preserved.profile.timezone).toBe('Asia/Makassar');
    expect(preserved.profile.policies.find((p) => p.key === 'ambang_konfirmasi_rupiah')?.value).toBe(5_000_000);
  });

  it('A3: createVersionedProfileSnapshot menolak non-owner, bukti kosong, dan kunci platform', () => {
    const base = emptyProfile();
    const asManager = createVersionedProfileSnapshot(
      base,
      { timezone: 'Asia/Makassar' },
      'Butuh WITA',
      'manager',
    );
    expect(asManager.ok).toBe(false);
    if (!asManager.ok) expect(asManager.error.code).toBe('di_luar_wewenang');

    const emptyEv = createVersionedProfileSnapshot(base, { timezone: 'Asia/Makassar' }, '   ', 'owner');
    expect(emptyEv.ok).toBe(false);
    if (!emptyEv.ok) expect(emptyEv.error.code).toBe('bukti_kosong');

    const lockAttempt = createVersionedProfileSnapshot(
      base,
      {
        policies: [{ key: 'jurnal_seimbang', domain: 'semua', value: 0, min: 0, max: 1 }],
      },
      'Uji override kunci platform',
      'owner',
    );
    expect(lockAttempt.ok).toBe(false);
    if (!lockAttempt.ok) expect(lockAttempt.error.code).toBe('keselamatan_platform');
  });
});
