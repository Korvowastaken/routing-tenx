// Session features and run signals, read from the conversation Pi is about to send.
// Pure functions over plain message objects; no Pi imports.

import type { Features, Policy } from "./types.ts";

// Minimal views of Pi's message shapes (pi-ai src/types.ts, v1.8.0).
interface ToolCallBlock { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> }
interface TextBlock { type: "text"; text: string }
type Block = ToolCallBlock | TextBlock | { type: string; [k: string]: unknown };
export interface PiMessage {
  role: string; // "user" | "assistant" | "toolResult" | "system" | custom
  content?: string | Block[];
  toolName?: string;
  toolCallId?: string;
  isError?: boolean;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  provider?: string;
  model?: string;
  durationMs?: number; // how long the model call took (assistant messages)
}

const TEST_COMMAND = /\b(pytest|py\.test|tox|nox|unittest|npm (run )?test|pnpm test|yarn test|go test|cargo test|mvn test|gradle test|jest|vitest|make test)\b/;
const TEST_FAILED = /(\b\d+ (failed|errors?)\b|^FAILED |\bFAILURES\b|AssertionError|Traceback \(most recent call last\))/m;
const TEST_PASSED = /\b\d+ passed\b/;
const EDIT_TOOLS = new Set(["edit", "write"]);
const PATH_TOOLS = new Set(["read", "edit", "write", "ls", "find", "grep"]);

// Keep quotes and escapes intact when splitting pipelines and command lists.
const SHELL_WORD_LITERAL = /\\.|'[^']*'|"(?:\\.|[^"\\])*"/g;
const SHELL_COMMAND = /(?:\\.|'[^']*'|"(?:\\.|[^"\\])*"|>&|&>|>\||[^\\'";|&\n])+/g;
const FILE_REDIRECT = /(?<![<>])>>?\|?[ \t]*(?!\/dev\/null(?:\s|$))[^<>&| \t]/;
const PYTHON_WRITE = /\bopen\s*\([^,\n]+,\s*(?:mode\s*=\s*)?(['"])(?:[wax][bt+]*|[rbt]*\+[bt]*)\1/;

function bashEdits(command: string): boolean {
  for (const [part] of command.matchAll(SHELL_COMMAND)) {
    // Quoted or escaped operators are arguments. Keep placeholders for quoted filenames.
    const shell = part.replace(SHELL_WORD_LITERAL, (literal) => /^['"]\/dev\/null['"]$/.test(literal) ? "/dev/null" : "''").trim();
    if (shell.startsWith("#")) continue;
    if (FILE_REDIRECT.test(shell)) return true;
    if (/^sed\s/.test(shell) && /\s(?:-[a-z]*i\S*|--in-place(?:=\S*)?)(?:\s|$)/.test(shell)) return true;
    if (/^tee(?:\s+-\S+)*\s+(?![-<>])\S/.test(shell)) return true;
    if (/^git\s+apply(?:\s|$)/.test(shell) && !/\s--(?:check|stat|numstat|summary)(?:\s|$)/.test(shell)) return true;
    if (/^patch(?:\s|$)/.test(shell) && !/\s--(?:dry-run|version|help)(?:\s|$)/.test(shell)) return true;
    if (/^python(?:\d+(?:\.\d+)?)?\s/.test(shell) && PYTHON_WRITE.test(part)) return true;
  }
  return false;
}

function textOf(content: PiMessage["content"]): string {
  if (typeof content === "string") return content;
  return (content ?? [])
    .filter((b): b is TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}

function toolCalls(m: PiMessage): ToolCallBlock[] {
  if (m.role !== "assistant" || typeof m.content === "string") return [];
  return (m.content ?? []).filter((b): b is ToolCallBlock => b.type === "toolCall");
}

export function toolPaths(tool: string, input: { path?: unknown; file_path?: unknown; command?: unknown }, live = false): string[] {
  if (PATH_TOOLS.has(tool)) {
    const path = input.path ?? input.file_path;
    return typeof path === "string" ? [path.replace(/\\/g, "/")] : [];
  }
  if ((tool === "bash" || (live && tool === "powershell")) && typeof input.command === "string") {
    const words = input.command.split(/[\s;|&><"']+/);
    return live ? words.filter(Boolean).map((path) => path.replace(/\\/g, "/")) : words.filter((word) => word.includes("/"));
  }
  return [];
}

/** Rough token count for text we have not yet seen usage for (about 4 characters per token). */
export function roughTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function extractFeatures(messages: PiMessage[], policy: Policy, { coldPrefix = false } = {}): Features {
  const calls = new Map<string, ToolCallBlock>();
  for (const m of messages) for (const c of toolCalls(m)) calls.set(c.id, c);

  const paths = new Set([...calls.values()].flatMap((c) => toolPaths(c.name, c.arguments)));

  // Walk tool results in order to build the run signals.
  let failedCommandsInRow = 0;
  const testRuns: boolean[] = []; // true = had failures
  const edits: string[] = [];
  let callsWithoutProgress = 0;
  let editsSincePassingTests = 0; // edits not yet followed by a clean test run: a fix in progress
  let assistantCalls = 0;
  for (const m of messages) {
    if (m.role === "assistant") {
      assistantCalls++;
      callsWithoutProgress++;
      continue;
    }
    if (m.role !== "toolResult") continue;
    const call = m.toolCallId ? calls.get(m.toolCallId) : undefined;
    const out = textOf(m.content);
    if (m.toolName === "bash") {
      const cmd = typeof call?.arguments.command === "string" ? call.arguments.command : "";
      failedCommandsInRow = m.isError ? failedCommandsInRow + 1 : 0;
      if (TEST_COMMAND.test(cmd)) {
        const failed = TEST_FAILED.test(out) || (m.isError === true && !TEST_PASSED.test(out));
        testRuns.push(failed);
        if (!failed) { callsWithoutProgress = 0; editsSincePassingTests = 0; } // a clean test run is progress
      }
      // A compound command can edit after running its tests. Wait for a separate clean run.
      if (!m.isError && bashEdits(cmd)) editsSincePassingTests++;
    }
    if (m.toolName && EDIT_TOOLS.has(m.toolName) && !m.isError) {
      const p = call?.arguments.path;
      if (typeof p === "string") edits.push(p);
      callsWithoutProgress = 0; // an edit that applied is progress
      editsSincePassingTests++;
    }
  }

  const recentEdits = edits.slice(-6);
  const counts = new Map<string, number>();
  for (const p of recentEdits) counts.set(p, (counts.get(p) ?? 0) + 1);
  const maxSameFileEdits = Math.max(0, ...counts.values());

  let failingTestRuns = 0;
  for (let i = testRuns.length - 1; i >= 0 && testRuns[i]; i--) failingTestRuns++;

  const signals = { failedCommandsInRow, failingTestRuns, maxSameFileEdits, callsWithoutProgress };
  const t = policy.signals;
  const firing: string[] = [];
  if (failedCommandsInRow >= t.failedCommandsInRow) firing.push("failed-commands");
  if (failingTestRuns >= t.failingTestRuns) firing.push("failing-tests");
  if (maxSameFileEdits >= t.sameFileEdits) firing.push("same-file-edits");
  if (callsWithoutProgress >= t.callsWithoutProgress) firing.push("no-progress");

  // Prefix size: the last assistant message's reported prompt tokens plus its output.
  // Everything after it (tool results, new user text) is new since that request.
  let prefixTokens = 0;
  let lastAssistant = -1;
  for (let i = coldPrefix ? -1 : messages.length - 1; i >= 0; i--) {
    const u = messages[i].usage;
    if (messages[i].role === "assistant" && u) {
      prefixTokens = u.input + u.cacheRead + u.cacheWrite;
      lastAssistant = i;
      break;
    }
  }
  let newTokensEstimate = 0;
  for (let i = Math.max(lastAssistant, 0); i < messages.length; i++) {
    const m = messages[i];
    newTokensEstimate += i === lastAssistant ? (m.usage?.output ?? 0) : roughTokens(textOf(m.content));
  }
  // Median time of the last 5 calls on the model that answered last, for the latency target.
  const answered = messages.filter((m) => m.role === "assistant" && typeof m.durationMs === "number");
  const lastModel = answered.at(-1) ? `${answered.at(-1)!.provider}/${answered.at(-1)!.model}` : null;
  const times = answered.filter((m) => `${m.provider}/${m.model}` === lastModel).slice(-5).map((m) => m.durationMs! / 1000).sort((a, b) => a - b);
  const medianLatencySec = times.length ? (times.length % 2 ? times[(times.length - 1) / 2] : (times[times.length / 2 - 1] + times[times.length / 2]) / 2) : null;

  // Median output of the last 10 calls: the estimate of the next call's output.
  const outs = messages.filter((m) => m.role === "assistant" && m.usage).slice(-10).map((m) => m.usage!.output).sort((a, b) => a - b);
  const recentOutputTokens = outs.length ? outs[Math.floor((outs.length - 1) / 2)] : null;

  const firstUser = messages.find((m) => m.role === "user");
  return {
    callIndex: assistantCalls,
    prefixTokens,
    newTokensEstimate,
    pathsTouched: [...paths].sort(),
    signals,
    firing,
    editsSincePassingTests,
    medianLatencySec,
    recentOutputTokens,
    taskText: firstUser ? textOf(firstUser.content) : "",
    recent: extractRecent(messages),
  };
}

/** Keeps the first `head` and last `tail` characters of long text. */
export function clip(s: string, head: number, tail: number): string | null {
  if (!s) return null;
  if (s.length <= head + tail) return s;
  return (head ? s.slice(0, head) : "") + "\n[...]\n" + (tail ? s.slice(-tail) : "");
}

/** The tool calls and text of an assistant message, the way a log would show them. */
function showAction(m: PiMessage): string {
  if (typeof m.content === "string") return m.content;
  return (m.content ?? [])
    .map((b) => b.type === "text" ? (b as TextBlock).text
      : b.type === "toolCall" ? `${(b as ToolCallBlock).name}(${JSON.stringify((b as ToolCallBlock).arguments)})` : "")
    .filter(Boolean).join("\n");
}

function agentNote(m: PiMessage): string {
  if (typeof m.content === "string") return m.content;
  return (m.content ?? [])
    .map((b) => b.type === "thinking" ? String((b as any).thinking ?? "") : b.type === "text" ? (b as TextBlock).text : "")
    .filter(Boolean).join("\n");
}

/** The last step and its results, clipped to the sizes the Jev replay was tuned with. */
export function extractRecent(messages: PiMessage[]): Features["recent"] {
  let last = -1, earlier = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== "assistant") continue;
    if (last === -1) last = i;
    else { earlier = i; break; }
  }
  if (last === -1) return { lastAction: null, lastResult: null, earlierAction: null, agentNote: null };
  const results = messages.slice(last + 1).filter((m) => m.role === "toolResult").map((m) => textOf(m.content));
  return {
    lastAction: clip(showAction(messages[last]), 400, 0),
    lastResult: clip(results.join("\n---\n"), 300, 500),
    earlierAction: earlier === -1 ? null : clip(showAction(messages[earlier]), 200, 0),
    agentNote: clip(agentNote(messages[last]), 0, 400),
  };
}
