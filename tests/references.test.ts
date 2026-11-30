import { describe, expect, it } from "vitest";
import { formatSaleReference, nextSaleReference } from "../src/lib/references";

describe("references", () => {
  it("formats zero-padded references", () => {
    expect(formatSaleReference(7)).toBe("SL-0007");
  });

  it("picks one past the highest existing", () => {
    expect(nextSaleReference(["SL-0001", "SL-0003", "SL-0002"])).toBe("SL-0004");
  });

  it("ignores non-matching references", () => {
    expect(nextSaleReference(["legacy-1", "SL-0009"])).toBe("SL-0010");
  });

  it("starts at 1 when empty", () => {
    expect(nextSaleReference([])).toBe("SL-0001");
  });
});
