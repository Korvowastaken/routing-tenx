import { describe, expect, it } from "vitest";
import { extractFeatures, type PiMessage } from "../src/features.ts";
import { policy } from "./helpers.ts";

let n = 0;
const call = (name: string, args: Record<string, unknown>): PiMessage[] => {
  const id = `c${n++}`;
  return [{ role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }], usage: { input: 10, output: 20, cacheRead: 1000, cacheWrite: 0 } }];
};
const result = (name: string, id: string, text: string, isError = false): PiMessage =>
  ({ role: "toolResult", toolName: name, toolCallId: id, isError, content: [{ type: "text", text }] });

describe("run signals", () => {
  it("counts failing test runs in a row", () => {
    n = 0;
    const msgs: PiMessage[] = [{ role: "user", content: "Fix it" }];
    for (let i = 0; i < 2; i++) {
      msgs.push(...call("bash", { command: "pytest tests/" }));
      msgs.push(result("bash", `c${i}`, "1 failed, 3 passed", true));
    }
    const f = extractFeatures(msgs, policy);
    expect(f.signals.failingTestRuns).toBe(2);
    expect(f.signals.failedCommandsInRow).toBe(2);
    expect(f.firing).toContain("failing-tests");
    expect(f.callIndex).toBe(2);
    expect(f.prefixTokens).toBe(1010);
  });
  it("sees same-file edits and touched paths", () => {
    n = 0;
    const msgs: PiMessage[] = [{ role: "user", content: "Fix it" }];
    for (let i = 0; i < 3; i++) {
      msgs.push(...call("edit", { path: "src/payments/charge.py" }));
      msgs.push(result("edit", `c${i}`, "ok"));
    }
    const f = extractFeatures(msgs, policy);
    expect(f.signals.maxSameFileEdits).toBe(3);
    expect(f.pathsTouched).toContain("src/payments/charge.py");
    expect(f.signals.callsWithoutProgress).toBe(0);
    expect(f.editsSincePassingTests).toBe(3);
    msgs.push(...call("bash", { command: "pytest -q" }), result("bash", "c3", "5 passed"));
    expect(extractFeatures(msgs, policy).editsSincePassingTests).toBe(0);
  });
  it.each([
    "sed -i 's/old/new/' a.py",
    "cat > a.py <<'EOF'\nnew contents\nEOF",
    "printf '%s' new | tee a.py",
    `python3 -c "open('a.py', 'w').write('new')"`,
    "git apply changes.diff",
    "patch -p1 < changes.diff",
  ])("tracks a bash edit until tests pass: %s", (command) => {
    n = 0;
    const edited = [...call("bash", { command }), result("bash", "c0", "ok")];
    expect(extractFeatures(edited, policy).editsSincePassingTests).toBe(1);
    const tested = [...edited, ...call("bash", { command: "pytest" }), result("bash", "c1", "5 passed")];
    expect(extractFeatures(tested, policy).editsSincePassingTests).toBe(0);
  });
  it.each([
    "grep -n 'sed -i > file | tee file' a.py",
    "cat a.py",
    "sed 's/old/new/' a.py",
    `python -c "open('a.py', 'r').read()"`,
    "git apply --check changes.diff",
    "patch --dry-run -p1 < changes.diff",
    "cat a.py 2>&1",
  ])("does not treat read-only bash as an edit: %s", (command) => {
    n = 0;
    const messages = [...call("bash", { command }), result("bash", "c0", "ok")];
    expect(extractFeatures(messages, policy).editsSincePassingTests).toBe(0);
  });
  it("keeps the last step and its result for the engine", () => {
    n = 0;
    const msgs: PiMessage[] = [{ role: "user", content: "Fix it" }];
    msgs.push(...call("read", { path: "a.py" }), result("read", "c0", "def f(): pass"));
    msgs.push(...call("bash", { command: "pytest" }), result("bash", "c1", "x".repeat(2000) + " 1 failed"));
    const r = extractFeatures(msgs, policy).recent;
    expect(r.lastAction).toBe('bash({"command":"pytest"})');
    expect(r.earlierAction).toBe('read({"path":"a.py"})');
    expect(r.lastResult!.endsWith("1 failed")).toBe(true);
    expect(r.lastResult!.length).toBeLessThan(900);
  });
  it("first call has no prefix", () => {
    const f = extractFeatures([{ role: "user", content: "hello" }], policy);
    expect(f.callIndex).toBe(0);
    expect(f.prefixTokens).toBe(0);
    expect(f.taskText).toBe("hello");
  });
  it("takes the median time of the last model's recent calls", () => {
    const a = (model: string, s: number): PiMessage => ({ role: "assistant", provider: "p", model, durationMs: s * 1000, content: [] });
    const f = extractFeatures([{ role: "user", content: "x" }, a("big", 200), a("small", 10), a("small", 30), a("small", 20)], policy);
    expect(f.medianLatencySec).toBe(20);
    expect(extractFeatures([{ role: "user", content: "x" }], policy).medianLatencySec).toBe(null);
  });
});
