import type { LeadUserTelemetry, OnboardingHealthStatus } from "@/lib/types/leads";

export interface RawUserTelemetryRow {
  existsInAuth?: boolean;
  userId?: string | null;
  emailConfirmed?: boolean;
  authCreatedAt?: string | null;
  lastSignInAt?: string | null;
  hasEverLoggedIn?: boolean;
  orgId?: string | null;
  orgName?: string | null;
  orgPlanType?: string | null;
  teamMembersCount?: number;
  subTier?: string | null;
  subVariant?: string | null;
  subProvider?: string | null;
  subStatus?: string | null;
  subAmount?: number | null;
  subUpdatedAt?: string | null;
  estimationsCount?: number;
  projectsCount?: number;
  sentViaWaCount?: number;
  acceptedCount?: number;
  totalEstValue?: number;
  lastActiveAt?: string | null;
  lastEstAt?: string | null;
}

export function normalizePhoneDigits(phone?: string | null): string {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  return `62${digits}`;
}

export function classifyOnboardingStatus(params: {
  existsInAuth: boolean;
  hasEverLoggedIn: boolean;
  estimationsCount: number;
  projectsCount: number;
  leadStatus: string;
  isFree: boolean;
}): {
  onboardingStatus: OnboardingHealthStatus;
  onboardingLabel: string;
  needsAttention: boolean;
} {
  const isActivated =
    params.leadStatus === "won" || params.leadStatus === "free_active";

  if (!isActivated) {
    return {
      onboardingStatus: "unpaid",
      onboardingLabel: "Belum Aktivasi / Bayar",
      needsAttention: false,
    };
  }

  if (!params.existsInAuth) {
    return {
      onboardingStatus: "struggling_no_account",
      onboardingLabel: "Belum Ada Akun",
      needsAttention: true,
    };
  }

  if (!params.hasEverLoggedIn) {
    return {
      onboardingStatus: "struggling_never_logged_in",
      onboardingLabel: "Belum Pernah Login",
      needsAttention: true,
    };
  }

  if (params.isFree && params.estimationsCount >= 3) {
    return {
      onboardingStatus: "free_quota_exhausted",
      onboardingLabel: "Kuota Free Habis (3/3)",
      needsAttention: false,
    };
  }

  if (params.estimationsCount === 0 && params.projectsCount === 0) {
    return {
      onboardingStatus: "logged_in_no_usage",
      onboardingLabel: "Sudah Login, 0 RAB",
      needsAttention: true,
    };
  }

  return {
    onboardingStatus: "active_user",
    onboardingLabel: "Aktif Pakai App",
    needsAttention: false,
  };
}

export function buildLeadUserTelemetry(
  raw: RawUserTelemetryRow | undefined | null,
  leadStatus: string,
  isFree: boolean,
): LeadUserTelemetry {
  const existsInAuth = Boolean(raw?.existsInAuth);
  const estimationsCount = Number(raw?.estimationsCount ?? 0) || 0;
  const projectsCount = Number(raw?.projectsCount ?? 0) || 0;
  const lastSignInAt = raw?.lastSignInAt || null;
  const lastActiveAt = raw?.lastActiveAt || lastSignInAt || null;
  const hasEverLoggedIn = Boolean(
    raw?.hasEverLoggedIn ||
      lastSignInAt ||
      lastActiveAt ||
      estimationsCount > 0 ||
      projectsCount > 0,
  );

  const classified = classifyOnboardingStatus({
    existsInAuth,
    hasEverLoggedIn,
    estimationsCount,
    projectsCount,
    leadStatus,
    isFree,
  });

  return {
    existsInAuth,
    hasEverLoggedIn,
    emailConfirmed: Boolean(raw?.emailConfirmed),
    lastSignInAt,
    lastActiveAt,
    authCreatedAt: raw?.authCreatedAt || null,
    orgName: raw?.orgName || null,
    orgPlanType: raw?.orgPlanType || null,
    subTier: raw?.subTier || null,
    subVariant: raw?.subVariant || null,
    subProvider: raw?.subProvider || null,
    subStatus: raw?.subStatus || null,
    estimationsCount,
    projectsCount,
    sentViaWaCount: Number(raw?.sentViaWaCount ?? 0) || 0,
    acceptedCount: Number(raw?.acceptedCount ?? 0) || 0,
    totalEstValue: Number(raw?.totalEstValue ?? 0) || 0,
    lastEstAt: raw?.lastEstAt || null,
    teamMembersCount: Number(raw?.teamMembersCount ?? 0) || 0,
    ...classified,
  };
}

export interface StrugglingLeadsSummary {
  totalNeedsAttention: number;
  paidStrugglingLogin: number;
  paidZeroUsage: number;
  freeStrugglingLogin: number;
  freeZeroUsage: number;
}

export function summarizeStrugglingLeads(
  leads: Array<{
    status?: string;
    planTier?: string;
    amount?: number;
    userTelemetry?: LeadUserTelemetry | null;
  }>,
): StrugglingLeadsSummary {
  let totalNeedsAttention = 0;
  let paidStrugglingLogin = 0;
  let paidZeroUsage = 0;
  let freeStrugglingLogin = 0;
  let freeZeroUsage = 0;

  for (const lead of leads) {
    const t = lead.userTelemetry;
    if (!t || !t.needsAttention) continue;
    totalNeedsAttention += 1;
    const isFree =
      lead.planTier === "free" ||
      lead.status === "free_active" ||
      Number(lead.amount || 0) === 0;
    const isLoginIssue =
      t.onboardingStatus === "struggling_no_account" ||
      t.onboardingStatus === "struggling_never_logged_in";

    if (isFree) {
      if (isLoginIssue) freeStrugglingLogin += 1;
      else if (t.onboardingStatus === "logged_in_no_usage") freeZeroUsage += 1;
    } else {
      if (isLoginIssue) paidStrugglingLogin += 1;
      else if (t.onboardingStatus === "logged_in_no_usage") paidZeroUsage += 1;
    }
  }

  return {
    totalNeedsAttention,
    paidStrugglingLogin,
    paidZeroUsage,
    freeStrugglingLogin,
    freeZeroUsage,
  };
}

