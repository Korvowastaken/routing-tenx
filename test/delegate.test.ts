import { describe, expect, it } from "vitest";
import { childArgs, pathsInSpec, routeDelegate } from "../src/delegate.ts";
import { policy } from "./helpers.ts";

const on = { off: false, done: 0 };

describe("delegate routing", () => {
  it("routes each kind to the tier the policy names", () => {
    expect(routeDelegate(policy, "search", "Find where parse() is defined.", [], on)).toMatchObject({ ok: true, tier: "cheap", effort: "low", rule: "delegate-kind" });
    expect(routeDelegate(policy, "review", "Check this diff.", [], on)).toMatchObject({ ok: true, tier: "strong", rule: "delegate-kind" });
  });
  it("lifts a sub-task that names a protected path to the floor", () => {
    const r = routeDelegate(policy, "edit", "Rename the helper in src/payments/charge.py", [], on);
    expect(r).toMatchObject({ ok: true, tier: "strong", rule: "delegate-floor" });
    expect(routeDelegate(policy, "search", "Explain it", ["app/auth/login.py"], on).tier).toBe("strong");
  });
  it("uses the pinned model when the router is off", () => {
    expect(routeDelegate(policy, "search", "x", [], { off: true, done: 0 })).toMatchObject({ model: policy.pinnedModel, rule: "delegate-off" });
  });
  it("refuses past the per-task limit", () => {
    expect(routeDelegate(policy, "search", "x", [], { off: false, done: policy.delegate.maxPerTask })).toMatchObject({ ok: false, rule: "delegate-limit" });
  });
  it("gives read-only kinds no edit or shell tools", () => {
    const r = routeDelegate(policy, "search", "x", [], on);
    const args = childArgs(r, "search", "x");
    expect(args).toContain("--no-extensions");
    expect(args[args.indexOf("--tools") + 1]).toBe("read,grep,find,ls");
    expect(childArgs(routeDelegate(policy, "edit", "x", [], on), "edit", "x")).not.toContain("--tools");
  });
  it("finds paths in a spec", () => {
    expect(pathsInSpec("edit src/a/b.py and lib/c.ts, not README")).toEqual(["src/a/b.py", "lib/c.ts"]);
  });
});
