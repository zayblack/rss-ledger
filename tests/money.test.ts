import { describe, expect, it } from "vitest";
import {
  BPS,
  floorBps,
  parseAmountInput,
  parsePercentInput,
  roundBps,
  toNumber,
} from "../src/lib/money";

describe("money", () => {
  it("parses whole amounts", () => {
    expect(parseAmountInput("2,000,000")).toBe(2000000);
    expect(parseAmountInput("  42 ")).toBe(42);
    expect(parseAmountInput("1.5")).toBeNull();
    expect(parseAmountInput("-1")).toBeNull();
    expect(parseAmountInput("")).toBeNull();
  });

  it("parses percentages into bps", () => {
    expect(parsePercentInput("23.5")).toBe(2350);
    expect(parsePercentInput("23.5%")).toBe(2350);
    expect(parsePercentInput("100")).toBe(BPS);
    expect(parsePercentInput("100.01")).toBeNull();
    expect(parsePercentInput("-1")).toBeNull();
  });

  it("floors supplier shares", () => {
    expect(floorBps(1000, 3333)).toBe(333);
    expect(floorBps(0, 5000)).toBe(0);
  });

  it("rounds tax half-up", () => {
    expect(roundBps(1000, 2350)).toBe(235);
    expect(roundBps(3, 3333)).toBe(1);
  });

  it("converts bigint to number", () => {
    expect(toNumber(42n)).toBe(42);
    expect(toNumber(null)).toBe(0);
  });
});
