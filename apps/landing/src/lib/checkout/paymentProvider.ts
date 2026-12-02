export type PlannerPaymentProvider = "midtrans" | "mayar" | "lynk";

const PROVIDERS: PlannerPaymentProvider[] = ["midtrans", "mayar", "lynk"];

export function resolvePaymentProvider(
  cmsOverride?: string | null,
): PlannerPaymentProvider {
  const fromCms = String(cmsOverride ?? "").trim().toLowerCase();
  if (PROVIDERS.includes(fromCms as PlannerPaymentProvider)) {
    return fromCms as PlannerPaymentProvider;
  }
  const fromEnv = (process.env.NEXT_PUBLIC_PLANNER_PAYMENT_PROVIDER ?? "").trim().toLowerCase();
  if (PROVIDERS.includes(fromEnv as PlannerPaymentProvider)) {
    return fromEnv as PlannerPaymentProvider;
  }
  return "midtrans";
}
