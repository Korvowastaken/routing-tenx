import { join } from "node:path";
import { loadPolicy, loadPrices } from "../src/policy.ts";
import type { Features } from "../src/types.ts";

export const policy = loadPolicy(join(import.meta.dirname, "..", "policy.yaml"));
export const prices = loadPrices(join(import.meta.dirname, "..", "prices.yaml"));

export function features(over: Partial<Features> = {}): Features {
  return {
    callIndex: 5, prefixTokens: 40_000, newTokensEstimate: 2_000, pathsTouched: [],
    signals: { failedCommandsInRow: 0, failingTestRuns: 0, maxSameFileEdits: 0, callsWithoutProgress: 0 },
    firing: [], editsSincePassingTests: 0, medianLatencySec: null, recentOutputTokens: null, taskText: "Fix the bug.",
    recent: { lastAction: null, lastResult: null, earlierAction: null, agentNote: null }, ...over,
  };
}
