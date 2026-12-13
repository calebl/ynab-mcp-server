export interface PlanIdInput { planId?: string; budgetId?: string; }

/**
 * The name of the setting, passed as if it were its value: `YNAB_PLAN_ID`,
 * `$YNAB_PLAN_ID`, `${YNAB_PLAN_ID}`, `<YNAB_PLAN_ID>` and the like. Small
 * models copy it from the "defaults to YNAB_PLAN_ID" in the tool schemas.
 */
const SETTING_NAME = /^[\s$<{("'`]*(YNAB_PLAN_ID|YNAB_BUDGET_ID)[\s}>)"'`]*$/i;

/** True when a plan id is only the name of the default-plan setting. */
export function isPlanIdPlaceholder(value: string | undefined): boolean {
  return value !== undefined && SETTING_NAME.test(value);
}

/**
 * Resolve the canonical plan identifier with legacy compatibility.
 *
 * A planId (or budgetId) that is just the name of the YNAB_PLAN_ID setting is
 * read as "the configured default plan" when one is configured, since it can
 * mean nothing else; with none configured it is refused with a clear message
 * instead of reaching YNAB as an id that does not exist.
 */
export function resolvePlanId(input: PlanIdInput = {}): string {
  const placeholder = [input.planId, input.budgetId].find(isPlanIdPlaceholder);
  const given = [input.planId, input.budgetId].find((value) => value && !isPlanIdPlaceholder(value)) || "";
  const fallback = configuredPlanId() || "";
  if (!given && placeholder) {
    if (!fallback) {
      throw new Error(
        `planId "${placeholder}" is the name of a setting, not a plan id, and YNAB_PLAN_ID is not set. ` +
        "Call ynab_list_plans and pass one of its ids as planId."
      );
    }
    console.error(`planId "${placeholder}" names the default-plan setting; using the configured default plan.`);
    return fallback;
  }
  const planId = given || fallback;
  if (!planId) throw new Error("No plan ID provided. Please provide planId or set the YNAB_PLAN_ID environment variable.");
  return planId;
}

/** The configured default plan, as `resolvePlanId` falls back to it. */
export function configuredPlanId(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.YNAB_PLAN_ID || env.YNAB_BUDGET_ID || undefined;
}

/**
 * Explains a configured plan the token cannot see, or returns null when the
 * plan is among `plans`. A stale or mistyped YNAB_PLAN_ID otherwise surfaces
 * only as YNAB's bare "Resource not found" on every call that relies on it.
 */
export function describeMissingPlan(planId: string, plans: Array<{ id: string; name: string }>): string | null {
  if (plans.some((plan) => plan.id === planId)) return null;
  const visible = plans.length
    ? plans.map((plan) => `"${plan.name}" (${plan.id})`).join(", ")
    : "none";
  return `The configured plan ${planId} (YNAB_PLAN_ID) is not one of the plans this YNAB token can access. ` +
    `Plans it can access: ${visible}. Set YNAB_PLAN_ID to one of these, or pass planId.`;
}
