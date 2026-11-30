/**
 * Entitlements — tier-aware feature gating.
 *
 * Plans: basic (free) | mid | premium
 * Enforcement happens in server actions via requireFeature / requireLimit.
 * UI should mirror these checks but never be the sole gate.
 *
 * Only features that are actually implemented belong here. Keeping the list
 * honest matters: the billing page renders it as a promise.
 */

export type Plan = "basic" | "mid" | "premium";

export const PLANS: Plan[] = ["basic", "mid", "premium"];

export function isPlan(value: string): value is Plan {
  return PLANS.includes(value as Plan);
}

export function planRank(plan: string): number {
  return PLANS.indexOf(entitlementsFor(plan).plan);
}

/**
 * The higher of two plans. Used so an invited collaborator keeps the tier of
 * the workspace they are working in, even if their own account is basic.
 */
export function higherPlan(a: string, b: string): Plan {
  return planRank(a) >= planRank(b) ? entitlementsFor(a).plan : entitlementsFor(b).plan;
}

/** A paid plan past its expiry is treated as basic. */
export function activePlan(plan: string, expiresAt?: Date | null): Plan {
  const safe = entitlementsFor(plan).plan;
  if (safe !== "basic" && expiresAt && expiresAt.getTime() < Date.now()) return "basic";
  return safe;
}

export type Feature = "advancedReports" | "csvExport" | "lowStockAlerts";

export type LimitKey = "resources" | "suppliers" | "salesPerMonth";

export const WORKSPACE_LIMITS: Record<Plan, number> = {
  basic: 1,
  mid: 3,
  premium: 6,
};

export function workspaceLimit(plan: string, extra: number = 0): number {
  const base = WORKSPACE_LIMITS[entitlementsFor(plan).plan];
  return base + (Number.isFinite(extra) ? extra : 0);
}

export function canCreateWorkspace(plan: string, ownedCount: number, extra: number = 0): boolean {
  return ownedCount < workspaceLimit(plan, extra);
}

type WorkspaceMembership = { tenantId: string; role: string; createdAt?: Date };

/**
 * Partition a user's memberships into usable and over-limit owned workspaces.
 * The oldest owned workspaces stay usable; anything beyond the account limit is
 * locked until the user upgrades or deletes it. Collaborators are never locked.
 */
export function workspaceAccess(
  memberships: WorkspaceMembership[],
  plan: string,
  extra: number = 0,
): { limit: number; allowedTenantIds: string[]; lockedTenantIds: string[] } {
  const limit = workspaceLimit(plan, extra);
  const owned = memberships
    .filter((m) => m.role === "owner")
    .slice()
    .sort((a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0));
  return {
    limit,
    allowedTenantIds: owned.slice(0, limit).map((m) => m.tenantId),
    lockedTenantIds: owned.slice(limit).map((m) => m.tenantId),
  };
}

/** A paid account with no current subscription is read-only until it renews. */
export function isReadOnly(plan: string, status: string, expiresAt: Date | null): boolean {
  const safe = entitlementsFor(plan).plan;
  if (safe === "basic") return false;
  if (["past_due", "canceled", "expired"].includes(status)) return true;
  return Boolean(expiresAt && expiresAt.getTime() < Date.now());
}

export const READ_ONLY_MESSAGE =
  "Your subscription has lapsed. Your data is read-only until you renew your plan.";

export const PLAN_LIMITS: Record<Plan, Record<LimitKey, number>> = {
  basic: { resources: 4, suppliers: 3, salesPerMonth: 20 },
  mid: { resources: 20, suppliers: 20, salesPerMonth: Infinity },
  premium: { resources: Infinity, suppliers: Infinity, salesPerMonth: Infinity },
};

export const PLAN_FEATURES: Record<Plan, Record<Feature, boolean>> = {
  basic: {
    advancedReports: false,
    csvExport: false,
    lowStockAlerts: false,
  },
  mid: {
    advancedReports: true,
    csvExport: true,
    lowStockAlerts: true,
  },
  premium: {
    advancedReports: true,
    csvExport: true,
    lowStockAlerts: true,
  },
};

/** Human-readable labels for the billing page. */
export const FEATURE_LABELS: Record<Feature, string> = {
  advancedReports: "Advanced reports",
  csvExport: "CSV exports",
  lowStockAlerts: "Low-stock alerts",
};

export const FEATURE_DESCRIPTIONS: Record<Feature, string> = {
  advancedReports: "Profit by resource, supplier profitability, and tax by level.",
  csvExport: "Download suppliers, reports, and ledger data as CSV.",
  lowStockAlerts: "In-app alerts when a resource drops below its threshold.",
};

export type TenantEntitlements = {
  plan: Plan;
  limits: Record<LimitKey, number>;
  features: Record<Feature, boolean>;
};

export function entitlementsFor(plan: string): TenantEntitlements {
  const safePlan: Plan = isPlan(plan) ? plan : "basic";
  return {
    plan: safePlan,
    limits: PLAN_LIMITS[safePlan],
    features: PLAN_FEATURES[safePlan],
  };
}

export function canUse(plan: string, feature: Feature): boolean {
  return entitlementsFor(plan).features[feature];
}

export function withinLimit(plan: string, key: LimitKey, current: number): boolean {
  const limit = entitlementsFor(plan).limits[key];
  return current < limit;
}

export class EntitlementError extends Error {
  code: "feature_locked" | "limit_reached";
  feature?: Feature;
  limitKey?: LimitKey;
  plan: Plan;
  constructor(
    code: "feature_locked" | "limit_reached",
    plan: Plan,
    opts?: { feature?: Feature; limitKey?: LimitKey; message?: string },
  ) {
    super(
      opts?.message ?? (code === "feature_locked" ? "Upgrade required." : "Plan limit reached."),
    );
    this.code = code;
    this.plan = plan;
    this.feature = opts?.feature;
    this.limitKey = opts?.limitKey;
  }
}

export function requireFeature(plan: string, feature: Feature): void {
  if (!canUse(plan, feature)) {
    throw new EntitlementError("feature_locked", entitlementsFor(plan).plan, {
      feature,
      message: `This feature requires a higher plan. Upgrade to unlock ${FEATURE_LABELS[feature]}.`,
    });
  }
}

export function requireLimit(plan: string, key: LimitKey, current: number): void {
  if (!withinLimit(plan, key, current)) {
    throw new EntitlementError("limit_reached", entitlementsFor(plan).plan, {
      limitKey: key,
      message: `You've reached the ${key} limit for your plan. Upgrade to continue.`,
    });
  }
}

/** Human-readable plan name. */
export function planLabel(plan: string): string {
  const p = entitlementsFor(plan).plan;
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** Next tier up, or null if already premium. */
export function nextPlan(plan: string): Plan | null {
  const p = entitlementsFor(plan).plan;
  if (p === "basic") return "mid";
  if (p === "mid") return "premium";
  return null;
}
