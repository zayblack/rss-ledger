import { describe, expect, it } from "vitest";
import { planSale } from "../src/lib/calc";

const level = {
  level: 1,
  maxCargoValue: 1000,
  taxRateBps: 1000,
  flatFee: 0,
  minTax: 0,
};

describe("calc.planSale", () => {
  it("packs a single trip", () => {
    const result = planSale(
      [{ resourceId: "a", name: "A", quantity: 2, unitPrice: 100 }],
      level,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.trips).toHaveLength(1);
      expect(result.plan.gross).toBe(200);
      expect(result.plan.tax).toBe(20);
      expect(result.plan.net).toBe(180);
    }
  });

  it("splits into multiple trips when needed", () => {
    const result = planSale(
      [{ resourceId: "a", name: "A", quantity: 5, unitPrice: 300 }],
      level,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.trips.length).toBeGreaterThan(1);
    }
  });

  it("rejects a unit price above the cargo cap", () => {
    const result = planSale(
      [{ resourceId: "a", name: "A", quantity: 1, unitPrice: 2000 }],
      level,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects empty input", () => {
    const result = planSale([], level);
    expect(result.ok).toBe(false);
  });
});