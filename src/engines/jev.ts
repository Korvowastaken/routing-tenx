// Engine 2: hosted decision model (Jev by TypeSafe AI), called through Pi's
// ctx.modelRegistry.classify(). The answer is advice only; the policy applies its bars and floors after.
//
// Which classifier: JEV_PROVIDER / JEV_MODEL env vars or route.json, default
// openrouter / typesafe/jev-1.14 (one OpenRouter key covers it). With a TypeSafe key
// use JEV_PROVIDER=typesafe JEV_MODEL=jev-latest.
//
// The question (version "v9" in scripts/jev-replay): Jev predicts what kind of step the agent
// takes next (mechanical, routine or hard) from the agent's last action and its result. Asking
// "cheap or strong?" directly left Jev at about 0.6 confidence on every call; this wording
// averaged 0.89 on 54 replayed steps, including a run it was not tuned on.
// With two tiers, mechanical and routine steps go to the cheapest tier and hard steps to the strongest.
// With three or more, routine steps go to the tier just below the strongest.
//
// The issue text is left out on purpose: with it, Jev leaned on the issue and confidence dropped.
// (The instructions still mention "the task"; they are kept word for word as tested.)
// Injection: the last tool result can carry text from the repository, so it could try to steer
// Jev. The policy's bars, signals, floors and switch limits still apply to whatever Jev says.

import type { Advice, Engine, Features, Policy } from "../types.ts";

// The slice of Pi's ExtensionContext this engine needs.
export interface ClassifierHost {
  modelRegistry: {
    findOfType(type: "classifier", provider: string, id: string): unknown;
    classify(model: unknown, input: unknown, opts?: { signal?: AbortSignal }): Promise<any>;
  };
}

export interface JevConfig { provider?: string; model?: string }

export class JevUnavailableError extends Error {
  override name = "JevUnavailableError";
}

export const JEV_INSTRUCTIONS =
  "A coding agent is fixing a bug in a repository, one step at a time. You see the task, the agent's last action and what it returned. " +
  "Predict what the agent will most likely do NEXT and classify that next step. Weigh the last action and its result more than the task text. " +
  "Typical rhythm: the agent first looks around (mechanical); once it has read the relevant code but not yet changed it, the next step is " +
  "deciding and writing the fix (hard); after a fix, running tests and small follow-ups are mechanical or routine; after a test run fails for " +
  "a reason other than a missing tool or path, the next step is hard.";

export const JEV_CRITERIA = {
  mechanical: "Look-around or bookkeeping: listing files, reading or searching code, checking the environment, running a known command, or re-running tests after a change. Little judgment needed; a mistake is cheap to notice and redo.",
  routine: "A small, clearly specified edit or straightforward fix whose location and approach are already known from earlier steps, or a simple follow-up such as adding a test that mirrors the fix.",
  hard: "Real judgment: working out the root cause, choosing where and how to change the code, designing a non-obvious fix, or recovering from repeated failures, failing tests or confusing errors.",
};

function isStepProbabilities(value: unknown): value is Record<string, number> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const entries: [string, unknown][] = Object.entries(value);
  let total = 0;
  if (entries.length !== Object.keys(JEV_CRITERIA).length) return false;
  for (const [step, p] of entries) {
    if (!Object.hasOwn(JEV_CRITERIA, step) || typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) return false;
    total += p;
  }
  return Math.abs(total - 1) <= 0.001;
}

/** What Jev sees for one decision. */
export function jevState(f: Features) {
  return {
    call_number: f.callIndex,
    last_action: f.recent.lastAction,
    last_result: f.recent.lastResult,
    earlier_action: f.recent.earlierAction,
    agent_note: f.recent.agentNote,
  };
}

/**
 * Folds step-type probabilities into tier probabilities: mechanical to the cheapest tier, hard to the
 * strongest, routine to the tier below the strongest (the cheapest tier when there are only two).
 */
export function tierProbsFrom(stepProbs: Record<string, number>, policy: Policy): Record<string, number> {
  const n = policy.tiers.length;
  const cheapest = policy.tiers[0].name;
  const strongest = policy.tiers[n - 1].name;
  const middle = n >= 3 ? policy.tiers[n - 2].name : cheapest;
  const out: Record<string, number> = Object.fromEntries(policy.tiers.map((t) => [t.name, 0]));
  for (const [step, p] of Object.entries(stepProbs)) {
    const t = step === "hard" ? strongest : step === "routine" ? middle : cheapest;
    out[t] += p;
  }
  return out;
}

export function makeJevEngine(
  getHost: () => ClassifierHost | undefined,
  onUsage?: (provider: string, model: string, u: any) => void,
  cfg: JevConfig = {},
): Engine {
  return {
    name: "jev",
    async suggest(f: Features, policy: Policy): Promise<Advice> {
      const host = getHost();
      if (!host) throw new JevUnavailableError("Jev has no classifier host.");
      const provider = process.env.JEV_PROVIDER ?? cfg.provider ?? "openrouter";
      const id = process.env.JEV_MODEL ?? cfg.model ?? "typesafe/jev-1.14";
      const jev = host.modelRegistry.findOfType("classifier", provider, id);
      if (!jev) throw new JevUnavailableError(`Jev model ${provider}/${id} was not found.`);

      const result = await host.modelRegistry.classify(jev, {
        state: jevState(f),
        questions: { step: { type: "choice", instructions: JEV_INSTRUCTIONS, criteria: JEV_CRITERIA } },
      });
      if (result?.usage) onUsage?.(provider, id, result.usage);
      if (result?.stopReason !== "stop") throw new JevUnavailableError("Jev did not return a completed classification.");
      const answer = result.answers?.step;
      const stepProbs: unknown = answer?.probabilities;
      if (answer?.type !== "choice" || !isStepProbabilities(stepProbs)) {
        throw new JevUnavailableError("Jev returned missing or invalid step probabilities.");
      }
      const tierProbs = tierProbsFrom(stepProbs, policy);
      const [tier, p] = Object.entries(tierProbs).sort((a, b) => b[1] - a[1])[0];
      const steps = Object.entries(stepProbs).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ");
      return { engine: "jev", tier, effort: "medium", confidence: p, tierProbs,
        rationale: `Jev expects the next step to be: ${steps}.` };
    },
  };
}
