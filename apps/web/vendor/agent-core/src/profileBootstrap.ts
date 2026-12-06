import { structuredError, type StructuredError } from '../../packages/domain/src/errors.ts';
import {
  POLICY_BOUNDS,
  emptyProfile,
  isValidHour,
  isValidTimezone,
  parametersFromProfile,
  policyProblems,
  type BusinessKind,
  type CompanyProfile,
  type Policy,
  type ProfilePatch,
  type ProfileProposal,
  type WorkDay,
} from './profileCore.ts';
import {
  applyPatch,
  applyWizardAnswer,
  approveProfileUpdate,
  proposeProfileUpdate,
} from './profileWizard.ts';
import type { SopDefinition } from './sopSchema.ts';

export type OrgSignals = {
  timezone?: string | null;
  projectNames?: string[];
  costAmounts?: number[];
  projectLeads?: Array<{ projectLabel: string; personLabel: string }>;
  units?: string[];
  workDays?: WorkDay[];
  workStart?: string;
  workEnd?: string;
  existingProfile?: CompanyProfile | null;
};

export type ProfileQuestion = {
  id: string;
  policyKey?: string;
  prompt: string;
  kind: 'choice' | 'number' | 'text' | 'pairs';
  options?: string[];
  reason: string;
};

export type ExtendedProfilePatch = ProfilePatch & {
  projectLeads?: CompanyProfile['projectLeads'];
  workDays?: WorkDay[];
  workStart?: string;
  workEnd?: string;
  businessKind?: BusinessKind;
  units?: string[];
};

const INTERIOR_PATTERN = /\b(interior|kitchen|kabinet|furnitur|furniture|backdrop|wardrobe|lemari|custom)\b/i;
const KONSTRUKSI_PATTERN = /\b(bangun|konstruksi|rumah|ruko|renovasi|sipil|struktur|gudang|rab|proyek)\b/i;

export const BOOTSTRAP_QUESTION_BANK: Record<string, ProfileQuestion> = {
  jam_tanya_progres: {
    id: 'jam_tanya_progres',
    policyKey: 'jam_tanya_progres',
    prompt: 'Jam berapa agen menanyakan progres lapangan ke tim tiap hari kerja? (0-23, contoh: 16)',
    kind: 'number',
    reason: 'Menentukan jadwal otomatis penagihan update progres harian ke tim lapangan.',
  },
  batas_balasan_menit: {
    id: 'batas_balasan_menit',
    policyKey: 'batas_balasan_menit',
    prompt: 'Berapa menit batas waktu tunggu balasan lapangan sebelum pengingat/eskalasi? (15-1440, contoh: 120)',
    kind: 'number',
    reason: 'Menetapkan batas SLA tindak lanjut pekerja sebelum agen mengingatkan atau melapor ke pemilik.',
  },
  project_leads: {
    id: 'project_leads',
    prompt: 'Siapa penanggung jawab lapangan untuk tiap proyek aktif? Format per baris: Nama Proyek = Nama PIC',
    kind: 'pairs',
    reason: 'Agen wajib tahu siapa yang dihubungi untuk setiap proyek tanpa salah kirim.',
  },
  ambang_biaya: {
    id: 'ambang_biaya',
    policyKey: 'ambang_konfirmasi_rupiah',
    prompt: 'Di atas berapa rupiah pengeluaran proyek wajib konfirmasi pemilik? (contoh: 2500000)',
    kind: 'number',
    reason: 'Menjaga kontrol pengeluaran proyek agar transaksi besar selalu melalui persetujuan pemilik.',
  },
  dp_minimum: {
    id: 'dp_minimum',
    policyKey: 'dp_minimum_persen',
    prompt: 'Berapa DP minimum pembayaran klien dalam persen? (0-100)',
    kind: 'number',
    reason: 'Memastikan penerimaan pembayaran klien sesuai aturan uang muka usaha Anda.',
  },
  batas_bayar: {
    id: 'batas_bayar',
    policyKey: 'batas_bayar_rupiah',
    prompt: 'Berapa batas nominal pembayaran hutang supplier sebelum butuh konfirmasi pemilik?',
    kind: 'number',
    reason: 'Menentukan ambang konfirmasi pembayaran hutang ke supplier/vendor.',
  },
  batas_pinjaman: {
    id: 'batas_pinjaman',
    policyKey: 'batas_pinjaman_rupiah',
    prompt: 'Berapa batas pinjaman/kasbon internal dalam rupiah?',
    kind: 'number',
    reason: 'Membatasi pengajuan kasbon/pinjaman internal sesuai kebijakan perusahaan.',
  },
  zona_waktu: {
    id: 'zona_waktu',
    prompt: 'Zona waktu utama operasional usaha Anda?',
    kind: 'choice',
    options: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'],
    reason: 'Menyelaraskan jadwal cron harian, jam tenang, dan cap waktu laporan.',
  },
  hari_kerja: {
    id: 'hari_kerja',
    prompt: 'Hari kerja operasional? Contoh: senin, selasa, rabu, kamis, jumat, sabtu',
    kind: 'text',
    reason: 'Agen hanya menagih laporan rutin di hari kerja aktif.',
  },
  jam_mulai: {
    id: 'jam_mulai',
    prompt: 'Jam mulai kerja operasional? Format HH:MM (contoh: 08:00)',
    kind: 'text',
    reason: 'Menghindari notifikasi di luar jam kerja operasional.',
  },
  jam_selesai: {
    id: 'jam_selesai',
    prompt: 'Jam selesai kerja operasional? Format HH:MM (contoh: 17:00)',
    kind: 'text',
    reason: 'Menandai batas awal jam tenang tim lapangan.',
  },
  jenis_usaha: {
    id: 'jenis_usaha',
    prompt: 'Bidang utama usaha Anda?',
    kind: 'choice',
    options: ['interior', 'konstruksi', 'campuran'],
    reason: 'Menyesuaikan istilah satuan dan pengelompokan risiko proyek.',
  },
  nama_unit: {
    id: 'nama_unit',
    prompt: 'Apa nama unit atau divisi usaha utama Anda?',
    kind: 'text',
    reason: 'Melabeli unit pelaksana di ringkasan keuangan dan keputusan pemilik.',
  },
};

const CORE_20_QUESTION_ORDER = [
  'ambang_biaya',
  'project_leads',
  'jam_tanya_progres',
  'batas_balasan_menit',
  'nama_unit',
] as const;

const POLICY_KEY_TO_QUESTION_ID: Record<string, string> = {
  jam_tanya_progres: 'jam_tanya_progres',
  batas_balasan_menit: 'batas_balasan_menit',
  ambang_konfirmasi_rupiah: 'ambang_biaya',
  dp_minimum_persen: 'dp_minimum',
  batas_bayar_rupiah: 'batas_bayar',
  batas_pinjaman_rupiah: 'batas_pinjaman',
};

function cloneProfile(source: CompanyProfile): CompanyProfile {
  return {
    ...source,
    workDays: [...source.workDays],
    units: [...source.units],
    roles: source.roles.map((r) => ({ ...r })),
    policies: source.policies.map((p) => ({ ...p })),
    glossary: source.glossary.map((g) => ({ ...g })),
    notes: source.notes.map((n) => ({ ...n })),
    projectLeads: source.projectLeads.map((l) => ({ ...l })),
  };
}

function hasPolicy(profile: CompanyProfile | null | undefined, key: string): boolean {
  return Boolean(profile?.policies.some((p) => p.key === key));
}

function isQuestionSatisfied(profile: CompanyProfile | null | undefined, questionId: string): boolean {
  if (!profile) return false;
  if (questionId === 'project_leads') return profile.projectLeads.length > 0;
  if (questionId === 'nama_unit') return profile.units.length > 0;
  const q = BOOTSTRAP_QUESTION_BANK[questionId];
  if (q?.policyKey) return hasPolicy(profile, q.policyKey);
  return true;
}

function inferBusinessKindFromNames(projectNames: string[]): BusinessKind | null {
  let hasInterior = false;
  let hasKonstruksi = false;
  for (const name of projectNames) {
    const clean = name.trim();
    if (!clean) continue;
    if (INTERIOR_PATTERN.test(clean)) hasInterior = true;
    if (KONSTRUKSI_PATTERN.test(clean)) hasKonstruksi = true;
  }
  if (hasInterior && hasKonstruksi) return 'campuran';
  if (hasInterior) return 'interior';
  if (hasKonstruksi) return 'konstruksi';
  return null;
}

function inferConfirmThreshold(costAmounts: number[]): number | null {
  const valid = costAmounts
    .filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  const median = valid.length % 2 === 1 ? valid[mid] : Math.round((valid[mid - 1] + valid[mid]) / 2);
  const rounded = Math.ceil(median / 500_000) * 500_000;
  return Math.max(500_000, Math.min(10_000_000, rounded));
}

/**
 * Mengisi otomatis bagian profil yang sudah bisa disimpulkan dari data nyata organisasi
 * tanpa menimpa nilai yang sudah ditetapkan sebelumnya.
 */
export function inferProfileFromOrgData(signals: OrgSignals): {
  profile: CompanyProfile;
  inferredFields: string[];
  missingQuestionIds: string[];
} {
  const hadExisting = Boolean(signals.existingProfile);
  const profile = signals.existingProfile ? cloneProfile(signals.existingProfile) : emptyProfile();
  const inferredFields: string[] = [];

  if (!hadExisting && signals.timezone && isValidTimezone(signals.timezone)) {
    profile.timezone = signals.timezone;
    inferredFields.push('timezone');
  }

  if (!hadExisting && Array.isArray(signals.workDays) && signals.workDays.length > 0) {
    profile.workDays = [...signals.workDays];
    inferredFields.push('workDays');
  }

  if (!hadExisting && signals.workStart && signals.workEnd && isValidHour(signals.workStart) && isValidHour(signals.workEnd) && signals.workEnd > signals.workStart) {
    profile.workStart = signals.workStart;
    profile.workEnd = signals.workEnd;
    inferredFields.push('workHours');
  }

  if (!hadExisting && Array.isArray(signals.projectNames) && signals.projectNames.length > 0) {
    const inferredKind = inferBusinessKindFromNames(signals.projectNames);
    if (inferredKind) {
      profile.businessKind = inferredKind;
      inferredFields.push('businessKind');
    }
  }

  if (profile.units.length === 0 && Array.isArray(signals.units)) {
    const cleanUnits = Array.from(new Set(signals.units.map((u) => u.trim()).filter(Boolean)));
    if (cleanUnits.length > 0) {
      profile.units = cleanUnits;
      inferredFields.push('units');
    }
  }

  if (profile.projectLeads.length === 0 && Array.isArray(signals.projectLeads)) {
    const cleanLeads = signals.projectLeads
      .map((l) => ({ projectLabel: l.projectLabel.trim(), personLabel: l.personLabel.trim() }))
      .filter((l) => l.projectLabel && l.personLabel);
    if (cleanLeads.length > 0) {
      profile.projectLeads = cleanLeads;
      inferredFields.push('projectLeads');
    }
  }

  if (!hasPolicy(profile, 'ambang_konfirmasi_rupiah') && Array.isArray(signals.costAmounts)) {
    const inferredThreshold = inferConfirmThreshold(signals.costAmounts);
    if (inferredThreshold !== null) {
      const bounds = POLICY_BOUNDS.ambang_konfirmasi_rupiah;
      profile.policies.push({
        key: 'ambang_konfirmasi_rupiah',
        domain: bounds.domain,
        value: inferredThreshold,
        min: bounds.min,
        max: bounds.max,
      });
      inferredFields.push('ambang_konfirmasi_rupiah');
    }
  }

  const missingQuestionIds = CORE_20_QUESTION_ORDER.filter((id) => !isQuestionSatisfied(profile, id));
  return { profile, inferredFields, missingQuestionIds };
}

function questionForPolicyKey(key: string): ProfileQuestion {
  const mappedId = POLICY_KEY_TO_QUESTION_ID[key];
  if (mappedId && BOOTSTRAP_QUESTION_BANK[mappedId]) {
    return BOOTSTRAP_QUESTION_BANK[mappedId];
  }
  return {
    id: key,
    policyKey: key,
    prompt: `Isi nilai kebijakan ${key} sesuai aturan usaha Anda.`,
    kind: 'number',
    reason: `Parameter wajib ${key} diperlukan sebelum SOP dijalankan.`,
  };
}

/**
 * Mengembalikan maksimal SATU pertanyaan prioritas tertinggi per giliran percakapan.
 */
export function nextProfileQuestion(profile: CompanyProfile | null, sop?: SopDefinition | null): ProfileQuestion | null {
  if (sop) {
    for (const param of sop.parameters) {
      if (param.required && param.defaultValue == null && !hasPolicy(profile, param.key)) {
        return questionForPolicyKey(param.key);
      }
    }
    if (sop.id === 'minta_update_progres_lapangan' && (profile?.projectLeads ?? []).length === 0) {
      return BOOTSTRAP_QUESTION_BANK.project_leads;
    }
    if (profile === null) {
      const firstParam = sop.parameters.find((param) => param.required);
      if (firstParam && !hasPolicy(profile, firstParam.key)) {
        return questionForPolicyKey(firstParam.key);
      }
      return BOOTSTRAP_QUESTION_BANK.ambang_biaya;
    }
  }

  for (const questionId of CORE_20_QUESTION_ORDER) {
    if (!isQuestionSatisfied(profile, questionId)) {
      return BOOTSTRAP_QUESTION_BANK[questionId];
    }
  }

  return null;
}

function parseProjectLeadsInput(raw: string): { projectLabel: string; personLabel: string }[] | null {
  const rows = raw
    .split(/\n|;/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length === 0) return null;
  const leads: { projectLabel: string; personLabel: string }[] = [];
  for (const row of rows) {
    const parts = row.split('=');
    if (parts.length !== 2) return null;
    const projectLabel = parts[0].trim();
    const personLabel = parts[1].trim();
    if (!projectLabel || !personLabel) return null;
    leads.push({ projectLabel, personLabel });
  }
  return leads;
}

function upsertPolicyValue(profile: CompanyProfile, key: string, value: number): { ok: true; profile: CompanyProfile } | { ok: false; error: StructuredError } {
  const bounds = POLICY_BOUNDS[key];
  if (!bounds) {
    return {
      ok: false,
      error: structuredError('parameter_tidak_dikenal', `Kebijakan ${key} tidak dikenal.`, Object.keys(POLICY_BOUNDS)),
    };
  }
  if (!Number.isInteger(value) || value < bounds.min || value > bounds.max) {
    return {
      ok: false,
      error: structuredError('parameter_di_luar_batas', `${key} harus di antara ${bounds.min} dan ${bounds.max}.`, []),
    };
  }
  const nextPolicies: Policy[] = profile.policies.filter((p) => p.key !== key);
  nextPolicies.push({ key, domain: bounds.domain, value, min: bounds.min, max: bounds.max });
  const problems = policyProblems(nextPolicies);
  if (problems.length > 0) {
    return { ok: false, error: problems[0] };
  }
  return { ok: true, profile: { ...profile, policies: nextPolicies } };
}

export function applyBootstrapAnswer(
  profile: CompanyProfile,
  questionId: string,
  raw: string,
): { ok: true; profile: CompanyProfile } | { ok: false; error: StructuredError } {
  const text = raw.trim();
  if (!text) {
    return { ok: false, error: structuredError('jawaban_kosong', 'Isi jawaban terlebih dahulu.', []) };
  }

  if (questionId === 'project_leads') {
    const leads = parseProjectLeadsInput(text);
    if (!leads) {
      return {
        ok: false,
        error: structuredError('format_project_leads_salah', 'Gunakan format: Nama Proyek = Nama PIC (satu per baris).', []),
      };
    }
    return { ok: true, profile: { ...profile, projectLeads: leads } };
  }

  const bootstrapNumericMap: Record<string, string> = {
    jam_tanya_progres: 'jam_tanya_progres',
    batas_balasan_menit: 'batas_balasan_menit',
    batas_bayar: 'batas_bayar_rupiah',
  };
  const policyKey = bootstrapNumericMap[questionId];
  if (policyKey) {
    if (!/^\d+$/.test(text)) {
      return {
        ok: false,
        error: structuredError('argumen_tipe_salah', `Jawaban untuk ${questionId} harus berupa bilangan bulat positif.`, []),
      };
    }
    return upsertPolicyValue(profile, policyKey, Number(text));
  }

  return applyWizardAnswer(profile, questionId, raw);
}

/**
 * Memeriksa prasyarat profil perusahaan sebelum SOP dieksekusi.
 * Jika belum lengkap, mengembalikan error terstruktur + maksimal 1 pertanyaan berikutnya.
 */
export function checkProfilePrerequisites(
  sop: SopDefinition,
  profile: CompanyProfile | null,
):
  | { ok: true; parameters: Record<string, number>; nextQuestion: ProfileQuestion | null }
  | { ok: false; error: StructuredError; missingKeys: string[]; nextQuestion: ProfileQuestion | null } {
  if (profile === null) {
    const missingRequired = sop.parameters
      .filter((param) => param.required && param.defaultValue == null)
      .map((param) => param.key);
    if (sop.id === 'minta_update_progres_lapangan') {
      missingRequired.push('project_leads');
    }
    const missingKeys = missingRequired.length > 0 ? missingRequired : ['profil_perusahaan'];
    return {
      ok: false,
      error: structuredError(
        'profil_belum_lengkap',
        'Profil perusahaan belum dibuat. Jawab 1 pertanyaan singkat agar agen bekerja sesuai aturan usaha Anda.',
        missingKeys,
      ),
      missingKeys,
      nextQuestion: nextProfileQuestion(null, sop),
    };
  }

  const resolved = parametersFromProfile(sop, profile);
  if (!resolved.ok) {
    const missingKeys = sop.parameters
      .filter((param) => param.required && param.defaultValue == null && !hasPolicy(profile, param.key))
      .map((param) => param.key);
    if (resolved.error.code === 'parameter_kosong') {
      return {
        ok: false,
        error: structuredError(
          'profil_belum_lengkap',
          resolved.error.fix_hint,
          missingKeys.length > 0 ? missingKeys : resolved.error.valid_options,
        ),
        missingKeys,
        nextQuestion: nextProfileQuestion(profile, sop),
      };
    }
    return {
      ok: false,
      error: resolved.error,
      missingKeys,
      nextQuestion: nextProfileQuestion(profile, sop),
    };
  }

  if (sop.id === 'minta_update_progres_lapangan' && profile.projectLeads.length === 0) {
    return {
      ok: false,
      error: structuredError(
        'profil_belum_lengkap',
        'Penanggung jawab proyek (projectLeads) belum diisi sebelum agen menagih progres lapangan.',
        ['project_leads'],
      ),
      missingKeys: ['project_leads'],
      nextQuestion: BOOTSTRAP_QUESTION_BANK.project_leads,
    };
  }

  return {
    ok: true,
    parameters: resolved.parameters,
    nextQuestion: nextProfileQuestion(profile, sop),
  };
}

/**
 * Mengusulkan & menyahkan snapshot versi profil baru secara aman (wajib bukti, batas kebijakan,
 * kunci platform, dan otorisasi pemilik).
 */
export function createVersionedProfileSnapshot(
  current: CompanyProfile,
  patch: ExtendedProfilePatch,
  evidence: string,
  role: string,
): { ok: true; profile: CompanyProfile; proposal: ProfileProposal } | { ok: false; error: StructuredError } {
  const corePatch: ProfilePatch = {
    timezone: patch.timezone,
    policies: patch.policies,
    glossary: patch.glossary,
    notes: patch.notes,
    roles: patch.roles,
  };
  const proposed = proposeProfileUpdate(current, corePatch, evidence, role);
  if (!proposed.ok) return proposed;

  const approved = approveProfileUpdate(current, proposed.proposal, role);
  if (!approved.ok) return approved;

  let next = approved.profile;
  if (patch.workStart !== undefined || patch.workEnd !== undefined) {
    const start = patch.workStart ?? next.workStart;
    const end = patch.workEnd ?? next.workEnd;
    if (!isValidHour(start) || !isValidHour(end) || end <= start) {
      return {
        ok: false,
        error: structuredError('kebijakan_bentrok', 'Jam kerja tidak valid: jam selesai harus sesudah jam mulai.', []),
      };
    }
    next = { ...next, workStart: start, workEnd: end };
  }
  if (patch.workDays !== undefined) {
    if (patch.workDays.length === 0) {
      return {
        ok: false,
        error: structuredError('jawaban_kosong', 'Minimal satu hari kerja harus dipilih.', []),
      };
    }
    next = { ...next, workDays: [...patch.workDays] };
  }
  if (patch.businessKind !== undefined) {
    next = { ...next, businessKind: patch.businessKind };
  }
  if (patch.units !== undefined) {
    next = { ...next, units: patch.units.map((u) => u.trim()).filter(Boolean) };
  }
  if (patch.projectLeads !== undefined) {
    next = {
      ...next,
      projectLeads: patch.projectLeads
        .map((l) => ({ projectLabel: l.projectLabel.trim(), personLabel: l.personLabel.trim() }))
        .filter((l) => l.projectLabel && l.personLabel),
    };
  }

  // Pastikan applyPatch tetap valid untuk konsistensi internal
  const recheck = applyPatch(next, {});
  if ('code' in recheck) return { ok: false, error: recheck };

  return {
    ok: true,
    profile: { ...recheck, version: current.version + 1 },
    proposal: proposed.proposal,
  };
}
