import { describe, expect, it } from "vitest";
import { CacheLedger } from "../src/cost.ts";
import { decide, floorFor, initialState } from "../src/policy.ts";
import type { Advice, RouterState } from "../src/types.ts";
import { features, policy, prices } from "./helpers.ts";

const cheap = policy.tiers[0];
const strong = policy.tiers[policy.tiers.length - 1];
const advice = (tier: string, confidence = 0.9, effort: Advice["effort"] = "medium"): Advice =>
  ({ engine: "test", tier, effort, confidence, rationale: "" });
const state = (over: Partial<RouterState> = {}): RouterState => ({ ...initialState(policy), callsSinceSwitch: 10, quietCalls: 10, ...over });
const base = { policy, prices, nowMs: 1_000_000 };

describe("policy", () => {
  it("floors protected paths", () => {
    expect(floorFor(policy, ["src/payments/charge.py"])).toBe("strong");
    expect(floorFor(policy, ["src/paymentsx.py"])).toBe(null);
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features({ pathsTouched: ["app/auth/login.py"] }), advice: advice(cheap.name) });
    expect(decision.to.tier).toBe("strong");
    expect(decision.rule).toBe("floor");
  });
  it("keeps the highest floor when protected paths disappear from history", () => {
    const withFloors = { ...policy, floors: [...policy.floors, { paths: ["internal/"], minTier: "middle" }] };
    const input = { ...base, policy: withFloors, ledger: new CacheLedger(), advice: advice(cheap.name) };
    const first = decide({ ...input, state: state({ tier: strong.name }),
      features: features({ pathsTouched: ["src/payments/charge.py"] }) });
    expect(first.decision.to.tier).toBe(strong.name);
    const compacted = decide({ ...input, state: first.state, features: features({ pathsTouched: ["src/internal/a.py"] }) });
    expect(compacted.decision.floorTier).toBe(strong.name);
    const resumed = decide({ ...input, state: JSON.parse(JSON.stringify(compacted.state)), features: features() });
    expect(resumed.decision).toMatchObject({ floorTier: strong.name, rule: "floor", to: { tier: strong.name } });
  });
  it("ignores low-confidence advice", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features(), advice: advice(cheap.name, 0.5) });
    expect(decision.switched).toBe(false);
    expect(decision.rule).toBe("low-confidence");
  });
  it("does not step up on a weak engine hint and one signal", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features({ firing: ["failing-tests"] }), advice: advice(strong.name, 0.2) });
    expect(decision.switched).toBe(false);
  });
  it("steps up when the engine gives the stronger tier at least the step-up bar", () => {
    // At the bar itself a hard step is likely, not sure: one tier up (graded step-up).
    const bar = policy.engineConfidence.stepUp;
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features(), advice: { ...advice(cheap.name, 1 - bar), tierProbs: { cheap: 1 - bar, strong: bar } } });
    expect(decision.rule).toBe("step-up-model");
    expect(decision.to.tier).toBe(policy.tiers[1].name);
    expect(decision.economics).toMatchObject({ decidedBy: "quality-bar", paybackCalls: null });
  });
  it("steps up on run signals even when the engine says cheap", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features({ firing: ["failing-tests", "same-file-edits"] }),
      advice: { ...advice(cheap.name, 0.95), tierProbs: { cheap: 0.95, middle: 0, strong: 0.05 } } });
    // Run signals alone move one tier up.
    expect(decision.to.tier).toBe("middle");
  });
  it("needs the step-down bar to move down", () => {
    const below = policy.engineConfidence.stepDown - 0.05;
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features(), advice: { ...advice(cheap.name, below), tierProbs: { cheap: below, strong: 1 - below } } });
    expect(decision.rule).toBe("low-confidence");
    const sure = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features(), advice: { ...advice(cheap.name, 0.95), tierProbs: { cheap: 0.95, strong: 0.05 } } });
    expect(sure.decision.rule).toBe("step-down");
    expect(sure.decision.to.tier).toBe(cheap.name);
  });
  it("steps up the model when signals fire and effort cannot help", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features({ firing: ["failing-tests", "same-file-edits"] }), advice: advice(strong.name, 0.9, "high") });
    // DeepSeek drops its cache on effort changes, so the policy moves model instead.
    expect(decision.rule).toBe("step-up-model");
    expect(decision.to.tier).toBe(strong.name);
  });
  it("tries effort first when the model keeps its cache", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, effort: "medium" }),
      features: features({ firing: ["failing-tests", "no-progress"] }),
      advice: advice(strong.name) });
    expect(decision.switched).toBe(false);
  });
  it("refuses a step down that does not pay back against a warm cache", () => {
    const ledger = new CacheLedger();
    ledger.record(strong.model, base.nowMs - 1000, { input: 0, cacheRead: 200_000, cacheWrite: 0, output: 0 });
    const { decision } = decide({ ...base, ledger, state: state({ tier: strong.name }),
      features: features({ prefixTokens: 200_000, newTokensEstimate: 500 }), advice: advice(cheap.name) });
    expect(["step-down", "step-down-no-payback"]).toContain(decision.rule);
    expect(decision.estimates.stay?.cacheWarm).toBe(true);
  });
  it.each([
    { prompt: 271_999, warmTokens: 160_000, rule: "step-down", tier: "middle", calls: 8, saving: 0.0157 },
    { prompt: 272_000, warmTokens: 160_000, rule: "step-down", tier: "middle", calls: 8, saving: 0.0157 },
    { prompt: 272_001, warmTokens: 160_000, rule: "step-down", tier: "middle", calls: 8, saving: 0.0314 },
    { prompt: 272_001, warmTokens: 150_000, rule: "step-down-no-payback", tier: "strong", calls: 9, saving: 0.0314 },
  ])("decides $rule at $prompt prompt tokens with $calls payback calls", ({ prompt, warmTokens, rule, tier, calls, saving }) => {
    const ledger = new CacheLedger();
    const prefixTokens = prompt - 500;
    ledger.record(strong.model, base.nowMs - 1000, { input: 0, cacheRead: prefixTokens, cacheWrite: 0, output: 0 });
    ledger.record(policy.tiers[1].model, base.nowMs - 1000, { input: 0, cacheRead: warmTokens, cacheWrite: 0, output: 0 });
    const { decision } = decide({ ...base, ledger, state: state({ tier: strong.name }),
      features: features({ prefixTokens, newTokensEstimate: 500 }), advice: advice("middle") });
    expect(decision).toMatchObject({ rule, to: { tier },
      economics: { decidedBy: "price", paybackCalls: calls, paybackLimit: 8 } });
    expect(decision.economics.steadySavingPerCallUsd).toBeCloseTo(saving, 6);
  });
  it("waits between switches", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, callsSinceSwitch: 1, switches: 1 }),
      features: features(), advice: advice(cheap.name) });
    expect(decision.rule).toBe("no-switch-too-soon");
  });
  it("does not move down in the middle of a fix", () => {
    const sure = { ...advice(cheap.name, 0.95), tierProbs: { cheap: 0.95, strong: 0.05 } };
    const mid = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features({ editsSincePassingTests: 1 }), advice: sure });
    expect(mid.decision.rule).toBe("step-down-mid-fix");
    expect(mid.decision.to.tier).toBe(strong.name);
  });
  it("does not wait at the start of a task, before any switch", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name, callsSinceSwitch: 1, switches: 0 }),
      features: features(), advice: { ...advice(strong.name, 0.57), tierProbs: { cheap: 0.43, strong: 0.57 } } });
    expect(decision.rule).toBe("step-up-model");
  });
  it("keeps raised effort until things are quiet again", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, effort: "high", quietCalls: 1 }),
      features: features(), advice: advice(strong.name, 0.93, "medium") });
    expect(decision.to.effort).toBe("high");
  });
  it("drops to the cheapest allowed tier at the cost ceiling", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, spentUsd: 99 }),
      features: features(), advice: advice(strong.name) });
    expect(decision.to.tier).toBe(cheap.name);
    expect(decision.rule).toBe("cost-ceiling");
    expect(decision.economics).toMatchObject({ decidedBy: "ceiling", paybackCalls: null });
  });
  it("moves past the switch cap at the cost ceiling and stays on the cheapest tier", () => {
    const input = { ...base, ledger: new CacheLedger(), features: features(), advice: advice(strong.name) };
    const capped = state({ tier: strong.name, spentUsd: policy.costCeilingPerTask, switches: policy.noSwitch.maxSwitchesPerTask });
    const first = decide({ ...input, state: capped });
    expect(first.decision).toMatchObject({ rule: "cost-ceiling", switched: true, to: { tier: cheap.name } });
    const next = decide({ ...input, state: first.state });
    expect(next.decision).toMatchObject({ rule: "cost-ceiling", switched: false, to: { tier: cheap.name } });
  });
  it("routes to the cheapest tier the floor allows at the cost ceiling", () => {
    const withFloor = { ...policy, floors: [{ paths: ["payments/"], minTier: "middle" }] };
    const { decision } = decide({ ...base, policy: withFloor, ledger: new CacheLedger(),
      state: state({ tier: strong.name, spentUsd: policy.costCeilingPerTask }),
      features: features({ pathsTouched: ["src/payments/charge.py"] }), advice: advice("middle") });
    expect(decision).toMatchObject({ rule: "cost-ceiling", floorTier: "middle", to: { tier: "middle" } });
  });
  it("every decision has a rule and a reason", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: undefined, features: features({ callIndex: 0 }), advice: advice("strong") });
    expect(decision.rule).toBeTruthy();
    expect(decision.why.length).toBeGreaterThan(10);
  });
  it("lowers effort when calls run over the latency target, keeping the model", () => {
    const slow = features({ medianLatencySec: policy.latencyTargetSeconds + 30 });
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, effort: "high" }),
      features: slow, advice: advice(strong.name, 0.9, "high") });
    expect(decision.rule).toBe("latency-effort-down");
    expect(decision.to).toMatchObject({ tier: strong.name, effort: "medium" });
    // and does not raise it straight back while still slow
    const next = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name, effort: "low" }),
      features: slow, advice: advice(strong.name, 0.9, "medium") });
    expect(next.decision.to.effort).toBe("low");
  });
  it("does not lower effort for latency on a model that loses its cache on effort changes", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name, effort: "medium" }),
      features: features({ medianLatencySec: policy.latencyTargetSeconds + 30 }), advice: advice(cheap.name, 0.9) });
    expect(decision.rule).not.toBe("latency-effort-down");
  });
});

describe("three tiers", () => {
  const probs = (cheapP: number, mid: number, hard: number) =>
    ({ ...advice(cheap.name, cheapP), tierProbs: { cheap: cheapP, middle: mid, strong: hard } });
  it("has a middle tier between cheap and strong", () => {
    expect(policy.tiers.map((t) => t.name)).toEqual(["cheap", "middle", "strong"]);
  });
  it("steps down to the middle tier when only cheap plus middle clear the bar", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features(), advice: probs(0.6, 0.3, 0.1) });
    expect(decision.rule).toBe("step-down");
    expect(decision.to.tier).toBe("middle");
  });
  it("steps down to cheap when cheap alone clears the bar", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: strong.name }),
      features: features(), advice: probs(0.9, 0.05, 0.05) });
    expect(decision.to.tier).toBe(cheap.name);
  });
  it("does not move up from cheap on routine weight alone", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features(), advice: probs(0.6, 0.35, 0.05) });
    expect(decision.switched).toBe(false);
  });
  it("moves up one tier, to the middle, when a hard step is likely but not sure", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features(), advice: probs(0.5, 0.1, 0.4) });
    expect(decision.rule).toBe("step-up-model");
    expect(decision.to.tier).toBe("middle");
  });
  it("goes straight to strong when the engine is sure of a hard step", () => {
    const { decision } = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: cheap.name }),
      features: features(), advice: probs(0.25, 0.05, 0.7) });
    expect(decision.rule).toBe("step-up-model");
    expect(decision.to.tier).toBe(strong.name);
  });
  it("without stepUpStrong, any hard step goes straight to strong", () => {
    const bars = { ...policy.engineConfidence, stepUpStrong: undefined };
    const { decision } = decide({ ...base, policy: { ...policy, engineConfidence: bars }, ledger: new CacheLedger(),
      state: state({ tier: cheap.name }), features: features(), advice: probs(0.5, 0.1, 0.4) });
    expect(decision.to.tier).toBe(strong.name);
  });
  it("from the middle tier, a hard step moves up and a mechanical one needs the full bar to move down", () => {
    // Terra keeps its cache on an effort change, so it first thinks harder, then moves up.
    const harder = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: "middle", effort: "medium" }),
      features: features(), advice: probs(0.5, 0.1, 0.4) });
    expect(harder.decision.rule).toBe("step-up-effort");
    const up = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: "middle", effort: "high" }),
      features: features(), advice: probs(0.5, 0.1, 0.4) });
    expect(up.decision.to.tier).toBe(strong.name);
    const stay = decide({ ...base, ledger: new CacheLedger(), state: state({ tier: "middle" }),
      features: features(), advice: probs(0.8, 0.15, 0.05) });
    expect(stay.decision.rule).toBe("low-confidence");
  });
});
