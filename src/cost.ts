// Switch pricing. Before any model change we estimate the next call twice: once if we
// stay on the current model, once for each candidate. The inputs are the prefix size,
// whether each model's cache is still warm, and the list prices in prices.yaml.

import type { CallEstimate, ModelPrices, PriceSheet, Tier, Usage } from "./types.ts";

export interface LedgerEntry {
  lastRequestStartMs: number; // providers time the cache from the start of the request
  cachedTokens: number; // prompt tokens the last request left in this model's cache
}

/** Per-model record of what is in each provider cache. */
export class CacheLedger {
  private entries = new Map<string, LedgerEntry>();

  record(model: string, requestStartMs: number, usage: Usage): void {
    this.entries.set(model, {
      lastRequestStartMs: requestStartMs,
      cachedTokens: usage.input + usage.cacheRead + usage.cacheWrite,
    });
  }

  /** A compaction rewrites the history, so no model's cache matches it any more. */
  clearAll(): void {
    this.entries.clear();
  }

  get(model: string): LedgerEntry | undefined {
    return this.entries.get(model);
  }

  /** Tokens still readable from `model`'s cache at `nowMs`, or 0 if the entry expired. */
  warmTokens(model: string, ttlSeconds: number, nowMs: number): number {
    const e = this.entries.get(model);
    if (!e) return 0;
    return nowMs - e.lastRequestStartMs < ttlSeconds * 1000 ? e.cachedTokens : 0;
  }

  toJSON(): Record<string, LedgerEntry> {
    return Object.fromEntries(this.entries);
  }

  static fromJSON(data: Record<string, LedgerEntry> | undefined): CacheLedger {
    const l = new CacheLedger();
    for (const [k, v] of Object.entries(data ?? {})) l.entries.set(k, v);
    return l;
  }
}

export function priceMultiplier(p: ModelPrices, promptTokens: number): number {
  let m = 1;
  for (const step of p.above ?? []) if (promptTokens > step.tokens) m = step.multiplier;
  return m;
}

export interface EstimateInput {
  prefixTokens: number;
  newTokens: number;
  expectedOutputTokens: number;
  warmTokens: number; // tokens readable from this model's cache now
}

/** List-price cost of one call. Tokens not read from cache are written to it. */
export function estimateCall(p: ModelPrices, x: EstimateInput): CallEstimate["breakdown"] & { usd: number } {
  const prompt = x.prefixTokens + x.newTokens;
  const read = Math.min(x.warmTokens, x.prefixTokens);
  const write = prompt - read;
  const m = priceMultiplier(p, prompt) / 1e6;
  const cacheRead = read * p.cacheRead * m;
  const cacheWrite = write * p.cacheWrite * m;
  const output = x.expectedOutputTokens * p.output * m;
  return { cacheRead, cacheWrite, input: 0, output, usd: cacheRead + cacheWrite + output };
}

export function estimateForTier(
  tier: Tier,
  sheet: PriceSheet,
  ledger: CacheLedger,
  nowMs: number,
  x: Omit<EstimateInput, "warmTokens">,
): CallEstimate {
  const p = sheet.models[tier.prices];
  if (!p) throw new Error(`prices.yaml has no entry "${tier.prices}" for tier ${tier.name}`);
  const warmTokens = ledger.warmTokens(tier.model, p.cacheTtlSeconds, nowMs);
  const { usd, ...breakdown } = estimateCall(p, { ...x, warmTokens });
  return { tier: tier.name, model: tier.model, cacheWarm: warmTokens > 0, usd, breakdown };
}

/** List-price cost of a call that already happened. */
export function actualCost(p: ModelPrices, u: Usage): number {
  const m = priceMultiplier(p, u.input + u.cacheRead + u.cacheWrite) / 1e6;
  return (u.input * p.input + u.cacheRead * p.cacheRead + u.cacheWrite * p.cacheWrite + u.output * p.output) * m;
}

/**
 * Calls needed for a switch to pay for itself: the one-off premium of moving divided by
 * what each later call saves. Infinity when the target is not cheaper per call.
 */
export function paybackCalls(switchPremiumUsd: number, savingPerCallUsd: number): number {
  if (switchPremiumUsd <= 0) return 0;
  if (savingPerCallUsd <= 0) return Infinity;
  return Math.ceil(switchPremiumUsd / savingPerCallUsd);
}
