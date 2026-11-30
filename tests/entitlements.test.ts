import { describe, expect, it } from "vitest";
import {
  activePlan,
  canCreateWorkspace,
  canUse,
  entitlementsFor,
  higherPlan,
  isReadOnly,
  nextPlan,
  planLabel,
  PLAN_FEATURES,
  PLAN_LIMITS,
  WORKSPACE_LIMITS,
  workspaceAccess,
  workspaceLimit,
} from "../src/lib/entitlements";

describe("entitlements", () => {
  it("defaults unknown plans to basic", () => {
    const ent = entitlementsFor("enterprise");
    expect(ent.plan).toBe("basic");
    expect(ent.limits.resources).toBe(PLAN_LIMITS.basic.resources);
  });

  it("basic cannot export csv", () => {
    expect(canUse("basic", "csvExport")).toBe(false);
    expect(canUse("mid", "csvExport")).toBe(true);
  });

  it("premium has unlimited sales", () => {
    expect(Number.isFinite(entitlementsFor("premium").limits.salesPerMonth)).toBe(false);
  });

  it("next plan steps up", () => {
    expect(nextPlan("basic")).toBe("mid");
    expect(nextPlan("mid")).toBe("premium");
    expect(nextPlan("premium")).toBeNull();
    expect(planLabel("basic")).toBe("Basic");
  });

  it("feature matrix matches plans", () => {
    expect(PLAN_FEATURES.basic.advancedReports).toBe(false);
    expect(PLAN_FEATURES.premium.advancedReports).toBe(true);
  });

  it("workspace limits are 1 / 3 / 6 and purchased slots add on top", () => {
    expect(WORKSPACE_LIMITS).toEqual({ basic: 1, mid: 3, premium: 6 });
    expect(workspaceLimit("premium")).toBe(6);
    expect(workspaceLimit("premium", 2)).toBe(8);
    expect(canCreateWorkspace("premium", 5)).toBe(true);
    expect(canCreateWorkspace("premium", 6)).toBe(false);
    expect(canCreateWorkspace("mid", 2)).toBe(true);
    expect(canCreateWorkspace("mid", 3)).toBe(false);
  });

  it("the higher plan wins for invited collaborators", () => {
    expect(higherPlan("basic", "premium")).toBe("premium");
    expect(higherPlan("mid", "basic")).toBe("mid");
    expect(higherPlan("premium", "mid")).toBe("premium");
  });

  it("an expired paid plan is treated as basic", () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60_000);
    expect(activePlan("premium", past)).toBe("basic");
    expect(activePlan("mid", past)).toBe("basic");
    expect(activePlan("premium", future)).toBe("premium");
    expect(activePlan("basic", past)).toBe("basic");
  });

  it("locks only owned workspaces beyond the account limit", () => {
    const membership = (tenantId: string, createdAt: number, role = "owner") => ({
      tenantId,
      role,
      createdAt: new Date(createdAt),
    });
    const rows = [
      membership("a", 1),
      membership("b", 2),
      membership("c", 3),
      membership("collab", 4, "manager"),
    ];
    expect(workspaceAccess(rows, "basic", 0).lockedTenantIds).toEqual(["b", "c"]);
    expect(workspaceAccess(rows, "mid", 0).lockedTenantIds).toEqual([]);
    expect(workspaceAccess(rows, "basic", 2).lockedTenantIds).toEqual([]);
    expect(workspaceAccess(rows, "basic", 0).allowedTenantIds).toEqual(["a"]);
  });

  it("lapsed paid plans are read-only, basic never is", () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 60_000);
    expect(isReadOnly("mid", "active", past)).toBe(true);
    expect(isReadOnly("premium", "past_due", future)).toBe(true);
    expect(isReadOnly("premium", "canceled", future)).toBe(true);
    expect(isReadOnly("premium", "active", future)).toBe(false);
    expect(isReadOnly("basic", "past_due", past)).toBe(false);
  });
});
