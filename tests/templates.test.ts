import { describe, expect, it } from "vitest";
import { TEMPLATES, templateById, templatesForPlan } from "../src/lib/templates";

describe("workspace templates", () => {
  it("RoK carries the full 1–20 trading-post ladder", () => {
    const rok = templateById("rok");
    expect(rok).toBeDefined();
    expect(rok!.levels.map((l) => l.level)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    const level17 = rok!.levels.find((l) => l.level === 17);
    expect(level17?.maxCargoValue).toBe(2_000_000);
    expect(level17?.taxRateBps).toBe(2350);
    expect(level17?.notes).toContain("470,000");
  });

  it("every template has unique, ascending level numbers", () => {
    for (const template of TEMPLATES) {
      const levels = template.levels.map((l) => l.level);
      expect(new Set(levels).size).toBe(levels.length);
      expect(levels).toEqual([...levels].sort((a, b) => a - b));
    }
  });

  it("RoK levels are self-documenting", () => {
    const rok = templateById("rok")!;
    expect(rok.levels.every((l) => Boolean(l.notes))).toBe(true);
  });

  it("RoK stays available to mid and premium plans only", () => {
    expect(templatesForPlan("basic").some((t) => t.id === "rok")).toBe(false);
    expect(templatesForPlan("mid").some((t) => t.id === "rok")).toBe(true);
    expect(templatesForPlan("premium").some((t) => t.id === "rok")).toBe(true);
  });
});
