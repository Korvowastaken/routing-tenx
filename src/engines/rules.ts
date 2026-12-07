// Engine 1: no LLM. Hand-written rules over session features.
import type { Advice, Engine, Features, Policy } from "../types.ts";

export const rulesEngine: Engine = {
  name: "rules",
  async suggest(f: Features, policy: Policy): Promise<Advice> {
    const cheapest = policy.tiers[0].name;
    const strongest = policy.tiers[policy.tiers.length - 1].name;
    const base = { engine: "rules" };

    if (f.callIndex === 0) {
      return { ...base, tier: policy.startTier, effort: "medium", confidence: 0.9,
        rationale: "First call: read the task and plan on the start tier." };
    }
    if (f.firing.length >= 2) {
      return { ...base, tier: strongest, effort: "high", confidence: 0.9,
        rationale: `Two or more run signals firing (${f.firing.join(", ")}): the work has got hard.` };
    }
    if (f.firing.length === 1) {
      return { ...base, tier: strongest, effort: "medium", confidence: 0.6,
        rationale: `One run signal firing (${f.firing[0]}): watch, but not yet enough to move.` };
    }
    if (f.callIndex >= 3) {
      return { ...base, tier: cheapest, effort: "medium", confidence: 0.85,
        rationale: "No run signals after planning: routine steps can run on the cheap tier." };
    }
    return { ...base, tier: policy.startTier, effort: "medium", confidence: 0.7,
      rationale: "Early in the task: stay on the start tier." };
  },
};
