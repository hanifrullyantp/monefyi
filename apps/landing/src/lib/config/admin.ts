/** Admin emails — sinkron dengan LANDING_ADMIN_EMAILS di edge function. */
export const ADMIN_EMAILS: string[] = (
  process.env.NEXT_PUBLIC_LANDING_ADMIN_EMAILS ||
  "admin@asfin.app,hanif.rullyant@gmail.com"
)
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.includes(clean) || clean.includes("admin@asfin.app") || clean.includes("hanif.rullyant@gmail.com");
}

export function isTestAdminLead(lead: {
  email?: string | null;
  name?: string | null;
  phone?: string | null;
  tags?: string[] | null;
  notes?: string | null;
} | null | undefined): boolean {
  if (!lead) return false;
  const email = (lead.email || "").trim().toLowerCase();
  if (
    email &&
    (isAdminEmail(email) ||
      email.endsWith("@test.com") ||
      email.endsWith("@example.com") ||
      email.endsWith(".local") ||
      email.includes("test@") ||
      email.includes("verify") ||
      email.includes("verifikasi") ||
      email.includes("canary") ||
      email.includes("smoke"))
  ) {
    return true;
  }
  const name = (lead.name || "").trim().toLowerCase();
  if (
    name === "admin" ||
    name === "super admin" ||
    name === "hanif rullyant" ||
    name === "test" ||
    name === "test admin" ||
    name === "testing" ||
    name.startsWith("test ") ||
    name.endsWith(" test") ||
    /\b(verify|verifikasi|canary|smoke|dummy|e2e)\b/.test(name)
  ) {
    return true;
  }
  if (
    Array.isArray(lead.tags) &&
    lead.tags.some((t) => {
      if (typeof t !== "string") return false;
      const tag = t.trim().toLowerCase();
      return tag === "test" || tag === "admin_test" || tag === "verify" || tag === "canary" || tag === "smoke";
    })
  ) {
    return true;
  }
  return false;
}

