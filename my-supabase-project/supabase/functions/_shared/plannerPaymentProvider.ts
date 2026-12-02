export type PlannerPaymentProvider = "midtrans" | "mayar" | "lynk";

const PROVIDERS: PlannerPaymentProvider[] = ["midtrans", "mayar", "lynk"];

/** Active checkout provider for Planner / Estimator (env overrides CMS default; Midtrans is primary default). */
export function resolvePlannerPaymentProvider(
  platformSettings?: Record<string, unknown> | null,
): PlannerPaymentProvider {
  const fromEnv = (Deno.env.get("PLANNER_PAYMENT_PROVIDER") ?? "").trim().toLowerCase();
  if (PROVIDERS.includes(fromEnv as PlannerPaymentProvider)) {
    return fromEnv as PlannerPaymentProvider;
  }
  const fromSettings = String(platformSettings?.planner_payment_provider ?? "").trim().toLowerCase();
  if (PROVIDERS.includes(fromSettings as PlannerPaymentProvider)) {
    return fromSettings as PlannerPaymentProvider;
  }
  return "midtrans";
}
