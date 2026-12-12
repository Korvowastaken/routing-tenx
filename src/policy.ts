// The policy: loads policy.yaml and prices.yaml, and turns engine advice into a decision.
// Engines only suggest. Every rule that can overrule them lives here, and every outcome
// carries the id of the rule that decided it plus one plain sentence saying why.

import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { CacheLedger, estimateForTier, paybackCalls, priceMultiplier } from "./cost.ts";
import type { Advice, CallEstimate, Decision, DecisionEconomics, Effort, Features, Policy, PriceSheet, RouterState, Tier } from "./types.ts";
import { EFFORTS } from "./types.ts";

export function loadPolicy(path: string): Policy {
  const p = parse(readFileSync(path, "utf8")) as Policy;
  validatePolicy(p);
  return p;
}

export function loadPrices(path: string): PriceSheet {
  return parse(readFileSync(path, "utf8")) as PriceSheet;
}

export function validatePolicy(p: Policy): void {
  const names = new Set(p.tiers.map((t) => t.name));
  if (p.tiers.length < 2) throw new Error("policy: need at least two tiers");
  if (!names.has(p.startTier)) throw new Error(`policy: startTier "${p.startTier}" is not a tier`);
  for (const f of p.floors) if (!names.has(f.minTier)) throw new Error(`policy: floor tier "${f.minTier}" is not a tier`);
  const c = p.engineConfidence;
  if (!c || !(c.stepDown >= 0 && c.stepDown <= 1) || !(c.stepUp >= 0 && c.stepUp <= 1))
    throw new Error("policy: engineConfidence needs stepDown and stepUp between 0 and 1");
  if (c.stepUpStrong !== undefined && !(c.stepUpStrong >= c.stepUp && c.stepUpStrong <= 1))
    throw new Error("policy: engineConfidence.stepUpStrong must be between stepUp and 1");
  if (p.delegate) for (const [k, v] of Object.entries(p.delegate.byKind))
    if (!names.has(v.tier)) throw new Error(`policy: delegate.byKind.${k} tier "${v.tier}" is not a tier`);
}

export const rank = (p: Policy, tier: string | null | undefined) => p.tiers.findIndex((t) => t.name === tier);
const tierOf = (p: Policy, name: string): Tier => p.tiers[Math.max(0, rank(p, name))];

/** Highest floor triggered by the paths the agent has touched, or null. */
export function floorFor(p: Policy, paths: string[], ignoreCase = false): string | null {
  const key = (path: string) => ignoreCase ? path.toLowerCase() : path;
  let best: string | null = null;
  for (const f of p.floors) {
    const hit = paths.some((path) => f.paths.some((fp) => key(`/${path}`).includes(key(`/${fp}`))));
    if (hit && (best === null || rank(p, f.minTier) > rank(p, best))) best = f.minTier;
  }
  return best;
}

export interface DecideInput {
  features: Features;
  advice: Advice;
  state: RouterState | undefined; // undefined on the first call
  guardFloorTier?: RouterState["floorTier"];
  spentUsd?: number; // current spend, including any engine usage for this decision
  policy: Policy;
  prices: PriceSheet;
  ledger: CacheLedger;
  nowMs: number;
  expectedOutputTokens?: number;
}

export interface DecideOutput {
  decision: Decision;
  state: RouterState;
}

export function initialState(p: Policy): RouterState {
  return { tier: p.startTier, floorTier: null, effort: "medium", callsSinceSwitch: 0, quietCalls: 0, switches: 0, spentUsd: 0 };
}

/** Summed probability of the tiers above (dir +1) or below (dir -1) rank `have`. Engines without
 * per-tier probabilities count their confidence for the tier they picked and nothing else. */
function cheapestSureTier(p: Policy, probs: Record<string, number>, have: number, bar: number): Tier {
  let sum = 0;
  for (let r = 0; r < have; r++) {
    sum += probs[p.tiers[r].name] ?? 0;
    if (sum >= bar) return p.tiers[r];
  }
  return p.tiers[have - 1];
}

function pAround(p: Policy, a: Advice, have: number, dir: 1 | -1): number {
  if (a.tierProbs) {
    let sum = 0;
    for (const [t, pr] of Object.entries(a.tierProbs)) {
      const r = rank(p, t);
      if (r >= 0 && (dir > 0 ? r > have : r < have)) sum += pr;
    }
    return sum;
  }
  const r = rank(p, a.tier);
  return r >= 0 && (dir > 0 ? r > have : r < have) ? a.confidence : 0;
}

function lowerEffort(e: Effort): Effort {
  return EFFORTS[Math.max(EFFORTS.indexOf(e) - 1, EFFORTS.indexOf("low"))];
}

function raiseEffort(e: Effort): Effort {
  return EFFORTS[Math.min(EFFORTS.indexOf(e) + 1, EFFORTS.indexOf("high"))];
}

export function decide(x: DecideInput): DecideOutput {
  const { features: f, advice, policy: p, prices, ledger, nowMs } = x;
  const first = x.state === undefined;
  const s = x.state ?? initialState(p);
  const spentUsd = x.spentUsd ?? s.spentUsd;
  const cur = tierOf(p, s.tier);
  // Output of the next call: the session's recent median, or 300 tokens before any call has answered
  // (an 800-token guess ran 3-4x above the output of the tuning runs).
  const est = { prefixTokens: f.prefixTokens, newTokens: f.newTokensEstimate, expectedOutputTokens: x.expectedOutputTokens ?? f.recentOutputTokens ?? 300 };
  const estimate = (t: Tier) => estimateForTier(t, prices, ledger, nowMs, est);
  // Steady state: the cost of a later call once this tier's cache is warm on the whole prefix.
  const steady = (t: Tier) => {
    const pr = prices.models[t.prices];
    const m = priceMultiplier(pr, est.prefixTokens + est.newTokens) / 1e6;
    return (f.prefixTokens * pr.cacheRead + f.newTokensEstimate * pr.cacheWrite + est.expectedOutputTokens * pr.output) * m;
  };

  const stay = first ? null : estimate(cur);
  const candidates: CallEstimate[] = p.tiers.filter((t) => t.name !== cur.name || first).map(estimate);
  const floorTier = [s.floorTier ?? null, floorFor(p, f.pathsTouched), x.guardFloorTier ?? null]
    .reduce<string | null>((highest, floor) => rank(p, floor) > rank(p, highest) ? floor : highest, null);

  let tier = cur.name;
  let effort: Effort = s.effort;
  let rule = "stay";
  let why = "Nothing calls for a change, so the model stays put and its cache stays warm.";
  const economics: DecisionEconomics = {
    premiumUsd: null,
    steadySavingPerCallUsd: null,
    paybackCalls: null,
    paybackLimit: null,
    decidedBy: null,
  };

  const want = rank(p, advice.tier);
  const have = rank(p, cur.name);
  const bars = p.engineConfidence;
  // Probability the engine gives to tiers above and below the current one.
  // Moving up on the engine's word needs a hard step: with tier probabilities, only the strongest
  // tier's share counts. (Jev gives routine steps some weight even on reading steps; counting them
  // would move up from the cheapest tier far more often for no gain.)
  const top = p.tiers.length - 1;
  const probAbove = advice.tierProbs ? (have < top ? advice.tierProbs[p.tiers[top].name] ?? 0 : 0) : pAround(p, advice, have, +1);
  const probBelow = pAround(p, advice, have, -1);
  const signalsUp = f.firing.length >= p.stepUp.signalsNeeded;
  // The wait between switches only applies once a switch has happened.
  const tooSoon = s.switches > 0 && s.callsSinceSwitch < p.noSwitch.minCallsBetweenSwitches;
  const engineUp = probAbove >= bars.stepUp;
  // Graded step-up: a hard share between stepUp and stepUpStrong moves one tier up (cheap to the
  // middle tier); at stepUpStrong or above it goes to the strongest tier. Without stepUpStrong, or
  // for engines without tier probabilities, the engine's word goes to the tier it named.
  const sureHard = bars.stepUpStrong === undefined || probAbove >= bars.stepUpStrong;
  const engineTarget = advice.tierProbs ? p.tiers[sureHard ? top : Math.min(have + 1, top)].name : advice.tier;
  const slow = f.medianLatencySec !== null && f.medianLatencySec > p.latencyTargetSeconds;
  const upReason = [
    engineUp ? `the ${advice.engine} engine gives ${advice.tierProbs ? p.tiers[top].name : "a stronger tier"} ${probAbove.toFixed(2)} (bar ${bars.stepUp}${advice.tierProbs && bars.stepUpStrong !== undefined ? `; ${bars.stepUpStrong} to go straight to ${p.tiers[top].name}` : ""})` : "",
    signalsUp ? `run signals fire (${f.firing.join(", ")})` : "",
  ].filter(Boolean).join(" and ");

  if (spentUsd >= p.costCeilingPerTask) {
    tier = floorTier ?? p.tiers[0].name;
    rule = "cost-ceiling";
    economics.decidedBy = "ceiling";
    why = `Task spend of $${spentUsd.toFixed(2)} reached the $${p.costCeilingPerTask} ceiling, so use ${tier}, the cheapest tier allowed.`;
  } else if (first) {
    const trusted = want >= 0 && (want < rank(p, p.startTier) ? advice.confidence >= bars.stepDown
      : want > rank(p, p.startTier) ? advice.confidence >= bars.stepUp : false);
    tier = trusted ? advice.tier : p.startTier;
    effort = trusted ? advice.effort : "medium";
    rule = trusted ? "start-engine" : "start-default";
    if (trusted) economics.decidedBy = "quality-bar";
    why = trusted
      ? `First call: the ${advice.engine} engine picked ${tier} (${advice.confidence.toFixed(2)} confidence).`
      : `First call: start on ${tier}, the policy's start tier.`;
  } else if (s.switches >= p.noSwitch.maxSwitchesPerTask) {
    rule = "no-switch-max";
    economics.decidedBy = "cap";
    why = `Already switched ${s.switches} times on this task, the most the policy allows.`;
  } else if ((engineUp && have < p.tiers.length - 1) || signalsUp) {
    const pr = prices.models[cur.prices];
    const atTop = have === p.tiers.length - 1;
    // A sure hard step goes to the top; a likely one, or run signals alone, go one tier up.
    const target = engineUp ? engineTarget : p.tiers[Math.min(have + 1, top)].name;
    if (p.stepUp.effortFirst && pr.effortChangeKeepsCache && EFFORTS.indexOf(s.effort) < EFFORTS.indexOf("high")) {
      effort = raiseEffort(s.effort);
      rule = "step-up-effort";
      economics.decidedBy = "quality-bar";
      why = `Moving up is called for (${upReason}): think harder on the same model first, which keeps the cache.`;
    } else if (atTop) {
      rule = "stay-at-top";
      why = `Moving up is called for (${upReason}), but this is already the strongest tier.`;
    } else if (tooSoon) {
      rule = "no-switch-too-soon";
      why = `Moving up is called for (${upReason}), but the last switch was only ${s.callsSinceSwitch} call(s) ago; the policy waits ${p.noSwitch.minCallsBetweenSwitches}.`;
    } else {
      tier = target;
      effort = advice.effort;
      rule = "step-up-model";
      economics.decidedBy = "quality-bar";
      why = `Move up to ${tier}: ${upReason}.`;
    }
  } else if (want < have && probBelow < bars.stepDown) {
    rule = "low-confidence";
    economics.decidedBy = "quality-bar";
    why = `The ${advice.engine} engine leans to ${advice.tier} (${probBelow.toFixed(2)}), below the ${bars.stepDown} bar for moving down, so the model stays.`;
  } else if (want < have) {
    // The cheapest tier the engine is sure enough of: the share of that tier and every tier below it
    // must clear the step-down bar. (Mechanical 0.6 + routine 0.3 lands on the middle tier, not the cheapest.)
    const target = advice.tierProbs ? cheapestSureTier(p, advice.tierProbs, have, bars.stepDown) : tierOf(p, advice.tier);
    const cand = estimate(target);
    const premium = cand.usd - (stay?.usd ?? 0);
    const saving = steady(cur) - steady(target);
    const payback = paybackCalls(premium, saving);
    economics.premiumUsd = premium;
    economics.steadySavingPerCallUsd = saving;
    economics.paybackCalls = Number.isFinite(payback) ? payback : null;
    economics.paybackLimit = p.stepDown.paybackCalls;
    if (p.stepDown.notMidFix && f.editsSincePassingTests > 0) {
      rule = "step-down-mid-fix";
      why = `A fix is in progress (${f.editsSincePassingTests} edit(s) since the last clean test run), so the model that started it finishes it.`;
    } else if (s.quietCalls < p.stepDown.quietCalls) {
      rule = "step-down-not-quiet";
      why = `Only ${s.quietCalls} quiet call(s) in a row; the policy wants ${p.stepDown.quietCalls} before moving down.`;
    } else if (tooSoon) {
      rule = "no-switch-too-soon";
      why = `Switched only ${s.callsSinceSwitch} call(s) ago; the policy waits ${p.noSwitch.minCallsBetweenSwitches}.`;
    } else if (payback > p.stepDown.paybackCalls) {
      rule = "step-down-no-payback";
      economics.decidedBy = "price";
      why = `Moving to ${target.name} costs $${premium.toFixed(4)} up front (cold cache) and would take ${payback === Infinity ? "forever" : payback} calls to pay back; the limit is ${p.stepDown.paybackCalls}.`;
    } else {
      tier = target.name;
      effort = advice.effort;
      rule = "step-down";
      economics.decidedBy = "price";
      why = `Quiet for ${s.quietCalls} calls and the switch pays back in ${payback} call(s): move down to ${tier}.`;
    }
  } else if (slow && EFFORTS.indexOf(s.effort) > EFFORTS.indexOf("low") && prices.models[cur.prices].effortChangeKeepsCache) {
    effort = lowerEffort(s.effort);
    rule = "latency-effort-down";
    why = `Calls on ${cur.name} take ${f.medianLatencySec!.toFixed(0)} s (median of the last 5), over the ${p.latencyTargetSeconds} s target, and nothing calls for a stronger model: lower effort to ${effort}, which keeps the cache.`;
  } else if (advice.effort !== s.effort && advice.confidence >= bars.stepDown
    && (EFFORTS.indexOf(advice.effort) > EFFORTS.indexOf(s.effort) ? !slow : s.quietCalls >= p.stepDown.quietCalls)) {
    effort = advice.effort;
    rule = "effort-only";
    economics.decidedBy = "quality-bar";
    why = `Same tier, effort ${s.effort} → ${effort} as the ${advice.engine} engine suggests.`;
  }

  if (floorTier !== null && rank(p, tier) < rank(p, floorTier)) {
    tier = floorTier;
    rule = "floor";
    economics.decidedBy = "floor";
    const protectedPaths = f.pathsTouched.filter((path) => p.floors.some((floor) =>
      floor.minTier === floorTier && floor.paths.some((prefix) => `/${path}`.includes(`/${prefix}`))));
    why = protectedPaths.length
      ? `A tool call named a protected path (${protectedPaths.join(", ")}): ${floorTier} is the lowest tier allowed.`
      : `A protected path triggered a floor in this task, so ${floorTier} is the lowest tier allowed.`;
  }

  const switched = !first && tier !== cur.name;
  const toTier = tierOf(p, tier);
  const state: RouterState = {
    tier,
    floorTier,
    effort,
    callsSinceSwitch: switched ? 0 : s.callsSinceSwitch + (first ? 0 : 1),
    quietCalls: f.firing.length === 0 ? s.quietCalls + 1 : 0,
    switches: s.switches + (switched ? 1 : 0),
    spentUsd,
  };
  const { taskText: _t, ...features } = f;
  const decision: Decision = {
    id: `${nowMs.toString(36)}-${f.callIndex}`,
    at: new Date(nowMs).toISOString(),
    callIndex: f.callIndex,
    from: first ? null : { tier: cur.name, model: cur.model, effort: s.effort },
    to: { tier, model: toTier.model, effort },
    switched,
    effortChanged: !first && effort !== s.effort,
    rule,
    why,
    advice,
    floorTier,
    estimates: { stay, candidates },
    economics,
    features,
  };
  return { decision, state };
}
