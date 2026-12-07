import { describe, expect, it } from "vitest";
import { CacheLedger, estimateCall, paybackCalls, priceMultiplier } from "../src/cost.ts";
import { prices } from "./helpers.ts";

const sol = prices.models["gpt-6.2-sol"];

describe("cache ledger", () => {
  it("is warm inside the TTL and cold after it", () => {
    const l = new CacheLedger();
    l.record("a/b", 1_000, { input: 100, cacheRead: 900, cacheWrite: 0, output: 50 });
    expect(l.warmTokens("a/b", 300, 1_000 + 299_000)).toBe(1_000);
    expect(l.warmTokens("a/b", 300, 1_000 + 300_000)).toBe(0);
  });
  it("clears everything after a compaction", () => {
    const l = new CacheLedger();
    l.record("a/b", 0, { input: 10, cacheRead: 0, cacheWrite: 0, output: 0 });
    l.clearAll();
    expect(l.warmTokens("a/b", 300, 1)).toBe(0);
  });
  it("round-trips through JSON", () => {
    const l = new CacheLedger();
    l.record("a/b", 5, { input: 1, cacheRead: 2, cacheWrite: 3, output: 4 });
    expect(CacheLedger.fromJSON(JSON.parse(JSON.stringify(l.toJSON()))).get("a/b")).toEqual({ lastRequestStartMs: 5, cachedTokens: 6 });
  });
});

describe("call estimates", () => {
  it("a cold cache costs more than a warm one", () => {
    const x = { prefixTokens: 50_000, newTokens: 1_000, expectedOutputTokens: 500 };
    const warm = estimateCall(sol, { ...x, warmTokens: 50_000 });
    const cold = estimateCall(sol, { ...x, warmTokens: 0 });
    expect(cold.usd).toBeGreaterThan(warm.usd * 5);
    expect(warm.cacheRead).toBeCloseTo((50_000 * sol.cacheRead) / 1e6);
  });
  it("applies long-context multipliers", () => {
    expect(priceMultiplier(sol, 100_000)).toBe(1);
    expect(priceMultiplier(sol, 300_000)).toBe(2);
  });
  it("payback", () => {
    expect(paybackCalls(0, 1)).toBe(0);
    expect(paybackCalls(1, 0)).toBe(Infinity);
    expect(paybackCalls(1, 0.3)).toBe(4);
  });
});
