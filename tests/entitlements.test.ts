import { describe, expect, it } from "vitest";
import {
  canUse,
  entitlementsFor,
  nextPlan,
  planLabel,
  PLAN_FEATURES,
  PLAN_LIMITS,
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
});
