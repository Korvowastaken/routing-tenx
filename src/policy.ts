// The policy: loads policy.yaml and prices.yaml, and turns engine advice into a decision.
// Engines only suggest. Every rule that can overrule them lives here, and every outcome
// carries the id of the rule that decided it plus one plain sentence saying why.

import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { CacheLedger, estimateForTier, paybackCalls } from "./cost.ts";
import type { Advice, CallEstimate, Decision, Effort, Features, Policy, PriceSheet, RouterState, Tier } from "./types.ts";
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
}

const rank = (p: Policy, tier: string) => p.tiers.findIndex((t) => t.name === tier);
const tierOf = (p: Policy, name: string): Tier => p.tiers[Math.max(0, rank(p, name))];

/** Highest floor triggered by the paths the agent has touched, or null. */
export function floorFor(p: Policy, paths: string[]): string | null {
  let best: string | null = null;
  for (const f of p.floors) {
    const hit = paths.some((path) => f.paths.some((fp) => `/${path}`.includes(`/${fp}`)));
    if (hit && (best === null || rank(p, f.minTier) > rank(p, best))) best = f.minTier;
  }
  return best;
}

export interface DecideInput {
  features: Features;
  advice: Advice;
  state: RouterState | undefined; // undefined on the first call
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
  return { tier: p.startTier, effort: "medium", callsSinceSwitch: 0, quietCalls: 0, switches: 0, spentUsd: 0 };
}

function raiseEffort(e: Effort): Effort {
  return EFFORTS[Math.min(EFFORTS.indexOf(e) + 1, EFFORTS.indexOf("high"))];
}

export function decide(x: DecideInput): DecideOutput {
  const { features: f, advice, policy: p, prices, ledger, nowMs } = x;
  const first = x.state === undefined;
  const s = x.state ?? initialState(p);
  const cur = tierOf(p, s.tier);
  const est = { prefixTokens: f.prefixTokens, newTokens: f.newTokensEstimate, expectedOutputTokens: x.expectedOutputTokens ?? 800 };
  const estimate = (t: Tier) => estimateForTier(t, prices, ledger, nowMs, est);
  // Steady state: the cost of a later call once this tier's cache is warm on the whole prefix.
  const steady = (t: Tier) => {
    const pr = prices.models[t.prices];
    const m = 1e-6;
    return (f.prefixTokens * pr.cacheRead + f.newTokensEstimate * pr.cacheWrite + est.expectedOutputTokens * pr.output) * m;
  };

  const stay = first ? null : estimate(cur);
  const candidates: CallEstimate[] = p.tiers.filter((t) => t.name !== cur.name || first).map(estimate);
  const floorTier = floorFor(p, f.pathsTouched);

  let tier = cur.name;
  let effort: Effort = s.effort;
  let rule = "stay";
  let why = "Nothing calls for a change, so the model stays put and its cache stays warm.";

  const trusted = advice.confidence >= p.minEngineConfidence;
  const want = rank(p, advice.tier);
  const have = rank(p, cur.name);
  const signalsUp = f.firing.length >= p.stepUp.signalsNeeded;

  if (first) {
    tier = trusted && want >= 0 ? advice.tier : p.startTier;
    effort = trusted ? advice.effort : "medium";
    rule = trusted ? "start-engine" : "start-default";
    why = trusted
      ? `First call: the ${advice.engine} engine picked ${tier} (${advice.confidence.toFixed(2)} confidence).`
      : `First call: start on ${tier}, the policy's start tier.`;
  } else if (!trusted) {
    rule = "low-confidence";
    why = `The ${advice.engine} engine's advice (${advice.tier}, ${advice.confidence.toFixed(2)}) is below the ${p.minEngineConfidence} confidence bar, so it is ignored.`;
  } else if (s.switches >= p.noSwitch.maxSwitchesPerTask) {
    rule = "no-switch-max";
    why = `Already switched ${s.switches} times on this task, the most the policy allows.`;
  } else if (want > have) {
    const pr = prices.models[cur.prices];
    if (!signalsUp) {
      rule = "step-up-needs-signals";
      why = `The engine wants ${advice.tier}, but only ${f.firing.length} run signal(s) fire and ${p.stepUp.signalsNeeded} are needed.`;
    } else if (p.stepUp.effortFirst && pr.effortChangeKeepsCache && EFFORTS.indexOf(s.effort) < EFFORTS.indexOf("high")) {
      effort = raiseEffort(s.effort);
      rule = "step-up-effort";
      why = `Run signals (${f.firing.join(", ")}) fire: think harder on the same model first, which keeps the cache.`;
    } else if (s.callsSinceSwitch < p.noSwitch.minCallsBetweenSwitches) {
      rule = "no-switch-too-soon";
      why = `Switched only ${s.callsSinceSwitch} call(s) ago; the policy waits ${p.noSwitch.minCallsBetweenSwitches}.`;
    } else {
      tier = advice.tier;
      effort = advice.effort;
      rule = "step-up-model";
      why = `Run signals (${f.firing.join(", ")}) still fire after raising effort: move up to ${tier}.`;
    }
  } else if (want < have) {
    const target = tierOf(p, advice.tier);
    const cand = estimate(target);
    const premium = cand.usd - (stay?.usd ?? 0);
    const saving = steady(cur) - steady(target);
    const payback = paybackCalls(premium, saving);
    if (s.quietCalls < p.stepDown.quietCalls) {
      rule = "step-down-not-quiet";
      why = `Only ${s.quietCalls} quiet call(s) in a row; the policy wants ${p.stepDown.quietCalls} before moving down.`;
    } else if (s.callsSinceSwitch < p.noSwitch.minCallsBetweenSwitches) {
      rule = "no-switch-too-soon";
      why = `Switched only ${s.callsSinceSwitch} call(s) ago; the policy waits ${p.noSwitch.minCallsBetweenSwitches}.`;
    } else if (payback > p.stepDown.paybackCalls) {
      rule = "step-down-no-payback";
      why = `Moving to ${target.name} costs $${premium.toFixed(4)} up front (cold cache) and would take ${payback === Infinity ? "forever" : payback} calls to pay back; the limit is ${p.stepDown.paybackCalls}.`;
    } else {
      tier = target.name;
      effort = advice.effort;
      rule = "step-down";
      why = `Quiet for ${s.quietCalls} calls and the switch pays back in ${payback} call(s): move down to ${tier}.`;
    }
  } else if (advice.effort !== s.effort) {
    effort = advice.effort;
    rule = "effort-only";
    why = `Same tier, effort ${s.effort} → ${effort} as the ${advice.engine} engine suggests.`;
  }

  // Hard limits apply last and win over everything above.
  if (s.spentUsd >= p.costCeilingPerTask) {
    const cheapestOk = p.tiers.find((t) => floorTier === null || rank(p, t.name) >= rank(p, floorTier))!;
    if (tier !== cheapestOk.name) {
      tier = cheapestOk.name;
      rule = "cost-ceiling";
      why = `Spent $${s.spentUsd.toFixed(2)} of the $${p.costCeilingPerTask} ceiling: drop to the cheapest tier allowed here.`;
    }
  }
  if (floorTier !== null && rank(p, tier) < rank(p, floorTier)) {
    tier = floorTier;
    rule = "floor";
    why = `The agent touched a protected path (${f.pathsTouched.filter((x) => p.floors.some((fl) => fl.paths.some((fp) => `/${x}`.includes(`/${fp}`)))).join(", ")}): ${floorTier} is the lowest tier allowed.`;
  }

  const switched = !first && tier !== cur.name;
  const toTier = tierOf(p, tier);
  const state: RouterState = {
    tier,
    effort,
    callsSinceSwitch: switched ? 0 : s.callsSinceSwitch + (first ? 0 : 1),
    quietCalls: f.firing.length === 0 ? s.quietCalls + 1 : 0,
    switches: s.switches + (switched ? 1 : 0),
    spentUsd: s.spentUsd,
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
    features,
  };
  return { decision, state };
}
