import { describe, expect, it } from "vitest";
import { JevUnavailableError, makeJevEngine, tierProbsFrom } from "../src/engines/jev.ts";
import { features, policy } from "./helpers.ts";

describe("jev engine", () => {
  it("folds step types into tiers", () => {
    const t = tierProbsFrom({ mechanical: 0.6, routine: 0.3, hard: 0.1 }, policy);
    expect(t.cheap).toBeCloseTo(0.6);
    expect(t.middle).toBeCloseTo(0.3);
    expect(t.strong).toBeCloseTo(0.1);
    const two = tierProbsFrom({ mechanical: 0.6, routine: 0.3, hard: 0.1 }, { ...policy, tiers: [policy.tiers[0], policy.tiers[2]] });
    expect(two.cheap).toBeCloseTo(0.9);
  });
  it("asks about the next step without the issue text and reports tier probabilities", async () => {
    let sent: any;
    const host = {
      modelRegistry: {
        findOfType: () => ({ id: "jev" }),
        classify: async (_m: unknown, input: any) => {
          sent = input;
          return { stopReason: "stop", usage: { input: 1 },
            answers: { step: { type: "choice", choice: "hard", probabilities: { mechanical: 0.2, routine: 0.1, hard: 0.7 } } } };
        },
      },
    };
    const used: unknown[] = [];
    const engine = makeJevEngine(() => host, (_p, _m, u) => used.push(u));
    const a = await engine.suggest(features({ taskText: "SECRET ISSUE TEXT",
      recent: { lastAction: "read(x)", lastResult: "code", earlierAction: null, agentNote: null } }), policy);
    expect(a.tier).toBe("strong");
    expect(a.confidence).toBeCloseTo(0.7);
    expect(a.tierProbs?.cheap).toBeCloseTo(0.2);
    expect(a.tierProbs?.middle).toBeCloseTo(0.1);
    expect(JSON.stringify(sent.state)).not.toContain("SECRET");
    expect(sent.state.last_action).toBe("read(x)");
    expect(used).toHaveLength(1);
  });
  it("reports Jev unavailable when the classifier host is missing", async () => {
    const engine = makeJevEngine(() => undefined);
    await expect(engine.suggest(features(), policy)).rejects.toThrow(JevUnavailableError);
  });
});
