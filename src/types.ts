// Shared types for the router. Nothing here depends on Pi, so every module that
// uses only these types can be unit-tested without a running agent.

export type Effort = "minimal" | "low" | "medium" | "high" | "xhigh";
export const EFFORTS: Effort[] = ["minimal", "low", "medium", "high", "xhigh"];

export interface PriceStep {
  tokens: number;
  multiplier: number;
}

export interface ModelPrices {
  provider: string;
  input: number; // USD per million tokens
  cacheRead: number;
  cacheWrite: number;
  output: number;
  cacheTtlSeconds: number;
  above?: PriceStep[];
  effortChangeKeepsCache: boolean;
}

export interface PriceSheet {
  checked: string;
  models: Record<string, ModelPrices>;
}

export interface Tier {
  name: string;
  model: string; // provider/model-id as Pi knows it
  prices: string; // key into PriceSheet.models
}

export interface Policy {
  version: string;
  tiers: Tier[]; // cheapest first
  startTier: string;
  pinnedModel: string;
  costCeilingPerTask: number;
  latencyTargetSeconds: number;
  floors: { paths: string[]; minTier: string }[];
  minEngineConfidence: number;
  stepUp: { signalsNeeded: number; effortFirst: boolean };
  stepDown: { quietCalls: number; paybackCalls: number };
  noSwitch: { minCallsBetweenSwitches: number; maxSwitchesPerTask: number };
  signals: {
    failedCommandsInRow: number;
    failingTestRuns: number;
    sameFileEdits: number;
    callsWithoutProgress: number;
  };
}

/** Token usage of one model call, as the provider reported it. */
export interface Usage {
  input: number; // uncached input
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

/** What the router knows about the session when it decides. */
export interface Features {
  callIndex: number; // 0 for the first call of the task
  prefixTokens: number; // tokens the next request will carry before new content
  newTokensEstimate: number; // tokens added since the last request (output + tool results)
  pathsTouched: string[];
  signals: {
    failedCommandsInRow: number;
    failingTestRuns: number;
    maxSameFileEdits: number;
    callsWithoutProgress: number;
  };
  firing: string[]; // names of signals over their thresholds
  taskText: string; // first user message, for engines that read it
}

export interface Advice {
  engine: string;
  tier: string;
  effort: Effort;
  confidence: number; // 0..1
  rationale: string;
}

/** An engine suggests; the policy decides. */
export interface Engine {
  name: string;
  suggest(features: Features, policy: Policy): Promise<Advice>;
}

export interface CallEstimate {
  tier: string;
  model: string;
  cacheWarm: boolean;
  usd: number; // list-price estimate of the next call's input side plus expected output
  breakdown: { cacheRead: number; cacheWrite: number; input: number; output: number };
}

export interface Decision {
  id: string;
  at: string; // ISO time
  callIndex: number;
  from: { tier: string; model: string; effort: Effort } | null;
  to: { tier: string; model: string; effort: Effort };
  switched: boolean;
  effortChanged: boolean;
  rule: string; // id of the policy rule that decided
  why: string; // one plain-English sentence
  advice: Advice;
  floorTier: string | null;
  estimates: { stay: CallEstimate | null; candidates: CallEstimate[] };
  features: Omit<Features, "taskText">;
}

/** Router state carried between calls (stored by Pi on the session branch). */
export interface RouterState {
  tier: string;
  effort: Effort;
  callsSinceSwitch: number;
  quietCalls: number;
  switches: number;
  spentUsd: number;
}
