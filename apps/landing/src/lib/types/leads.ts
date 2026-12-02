// Tipe data untuk CRM & leads

export type LeadStatus =
  | "new"
  | "contacted"
  | "survey_scheduled"
  | "survey_done"
  | "proposal_sent"
  | "negotiating"
  | "won"
  | "lost"
  | "abandoned_checkout"
  | "pending_payment"
  | "free_active"
  | "free_draft";

export type LeadSource =
  | "checkout"
  | "whatsapp"
  | "instagram"
  | "referral"
  | "website"
  | "facebook"
  | "tiktok"
  | "other";

export interface LeadActivity {
  id: string;
  type: "note" | "call" | "whatsapp" | "email" | "meeting" | "status_change";
  content: string;
  timestamp: string;
  by?: string;
}

export interface LeadEmailLog {
  id: string;
  resendId?: string;
  type: "payment_confirmation" | "account_access" | "password_reset" | "followup";
  subject: string;
  to: string;
  status: "sent" | "delivered" | "failed" | "simulated";
  sentAt: string;
  error?: string;
}

export interface EstimatorUserActivity {
  usedEstimations: number;
  maxEstimations: number;
  hasCreatedProject?: boolean;
  hasExportedPdf?: boolean;
  lastActiveAt?: string;
  activityLevel: "not_started" | "trying" | "quota_exhausted";
}

export type OnboardingHealthStatus =
  | "struggling_no_account"
  | "struggling_never_logged_in"
  | "logged_in_no_usage"
  | "active_user"
  | "free_quota_exhausted"
  | "unpaid";

export interface LeadUserTelemetry {
  existsInAuth: boolean;
  hasEverLoggedIn: boolean;
  emailConfirmed?: boolean;
  lastSignInAt?: string | null;
  lastActiveAt?: string | null;
  authCreatedAt?: string | null;
  orgName?: string | null;
  orgPlanType?: string | null;
  subTier?: string | null;
  subVariant?: string | null;
  subProvider?: string | null;
  subStatus?: string | null;
  estimationsCount: number;
  projectsCount: number;
  sentViaWaCount: number;
  acceptedCount: number;
  totalEstValue: number;
  lastEstAt?: string | null;
  teamMembersCount: number;
  onboardingStatus: OnboardingHealthStatus;
  onboardingLabel: string;
  needsAttention: boolean;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  source: LeadSource;
  status: LeadStatus;
  projectType: string;
  estimatedValue?: number;
  notes?: string;
  surveyDate?: string;
  surveyTime?: string;
  activities: LeadActivity[];
  createdAt: string;
  updatedAt: string;
  assignedTo?: string;
  tags?: string[];
  // Conversational Checkout metadata
  sessionId?: string;
  checkoutStep?: number;
  planTier?: "free" | "standard" | "pro";
  bumpTaken?: boolean;
  paymentMethod?: string;
  amount?: number;
  paymentId?: string;
  productId?: string;
  paymentName?: string;
  verifiedViaMidtrans?: boolean;
  verifiedViaMayar?: boolean;
  verifiedViaLynk?: boolean;
  paymentProvider?: "midtrans" | "mayar" | "lynk" | "free" | "manual" | string;
  lynkRef?: string | null;
  lynkStatus?: string | null;
  // Resend Email Logs
  emails?: LeadEmailLog[];
  // Estimator in-app usage activity
  estimatorActivity?: EstimatorUserActivity;
  // Telemetry login auth, organisasi, RAB & proyek
  userTelemetry?: LeadUserTelemetry | null;
}

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "Lead Baru",
  contacted: "Sudah Dihubungi",
  survey_scheduled: "Survei Dijadwalkan",
  survey_done: "Survei Selesai",
  proposal_sent: "Penawaran Terkirim",
  negotiating: "Negosiasi",
  won: "Deal / Paid",
  lost: "Tidak Jadi",
  abandoned_checkout: "Checkout Tertunda",
  pending_payment: "Menunggu Pembayaran",
  free_active: "Member Free (3 Estimasi)",
  free_draft: "Draft Pendaftaran Free",
};

export const LEAD_STATUS_COLORS: Record<LeadStatus, string> = {
  new: "bg-blue-100 text-blue-700",
  contacted: "bg-purple-100 text-purple-700",
  survey_scheduled: "bg-amber-100 text-amber-700",
  survey_done: "bg-orange-100 text-orange-700",
  proposal_sent: "bg-indigo-100 text-indigo-700",
  negotiating: "bg-yellow-100 text-yellow-700",
  won: "bg-emerald-100 text-emerald-700",
  lost: "bg-red-100 text-red-700",
  abandoned_checkout: "bg-rose-100 text-rose-700",
  pending_payment: "bg-amber-100 text-amber-800",
  free_active: "bg-teal-100 text-teal-800",
  free_draft: "bg-slate-100 text-slate-700",
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  checkout: "Checkout Form",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  referral: "Referral",
  website: "Website",
  facebook: "Facebook",
  tiktok: "TikTok",
  other: "Lainnya",
};
