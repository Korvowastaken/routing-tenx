# Pi coding agent: research notes for a model-routing extension

Date: 2026-12-07. Research only: nothing from Pi or any package was installed or run on this machine.

## How to read these notes

**Version.** Every fact applies to **Pi 1.8.0** (`@earendil-works/pi-coding-agent@1.8.0`, git tag `v1.8.0` = `867444aa64f64a5dd69efe74a620530fa5fd37ea`, released 2026-12-03) unless it says otherwise. I also checked `main` at `1174d0a` (2026-12-07T12:14Z). Its `[Unreleased]` changelog entries are about codemode and `temperature`, and none of them affects routing or extension events.

**Tags.**
- VERIFIED-IN-SOURCE: I read the code that does it.
- FROM-DOCS: Pi's own docs or CHANGELOG say so, but I did not trace the code.
- INFERRED: my reading of the code or docs, not stated outright anywhere.
- VENDOR CLAIM: a third party's description (npm or README text) that I did not check.

**Sources.** Paths are relative to the repo root. To open one on GitHub, prefix it with `https://github.com/earendil-works/pi/blob/v1.8.0/` and add `#L<a>-L<b>`. Local read-only copies:
- Repo at v1.8.0: `C:/Users/Komputa/AppData/Local/Temp/claude/6cf6065e91e8d4ed/5cfa8079-a454-4a66-a040-5be567500c16/scratchpad/pi-src/pi-v1.8.0/`
- `@earendil-works/pi-ai@1.8.0` npm tarball, which holds the generated model catalog that git does not: `.../scratchpad/pi-src/npm-pi-ai-1.8.0/package/`
- `pi-jev-router@0.5.0` npm tarball: `.../scratchpad/pi-src/npm-pi-jev-router-0.5.0/package/`
- `main` changelogs: `.../scratchpad/pi-src/main-changelog/`

**Short names.** CA = `packages/coding-agent`, AI = `packages/ai`, AG = `packages/agent`.

---

## Q1. Versions, repo, companion packages, recent breaking changes

### Versions and repo

- **Latest version of `@earendil-works/pi-coding-agent`:** 1.8.0, published 2026-12-03T12:40:45.354Z. VERIFIED (`npm view`).
  - dist-tag `legacy-node20` = 0.74.2.
  - First version under this name: 0.74.0 on 2026-05-07.
  - MIT license. Author Mario Zechner. Maintainers: mitsuhiko, badlogic, rwachtler.
  - bin `pi` → `dist/bundle/cli.js`. `engines.node >= 22.19.0`.
- **Repo:** https://github.com/earendil-works/pi (`repository.directory = packages/coding-agent`). VERIFIED.
  - `github.com/badlogic/pi-mono` redirects there.
  - About 126k stars. Last push 2026-12-07T12:22Z.
  - Recent releases: v1.8.0 (12-03), v1.7.0 (11-27), v1.6.1 (11-25), v1.6.0 (11-20), v1.5.2 (11-10).
- **Old package names:** `@mariozechner/*` stops at 0.73.1 and is deprecated ("please use @earendil-works/... instead going forward"). VERIFIED (`npm view`).
  - Extensions that still import `@mariozechner/*` keep working because Pi maps the old names to the same modules (CA `docs/extensions.md:155-170`). FROM-DOCS.

### Companion packages

All at 1.8.0 and published 2026-12-03. VERIFIED (`npm view`).

| Package | Role |
|---|---|
| `@earendil-works/pi-ai` | Providers, `transformMessages`, model catalog |
| `@earendil-works/pi-agent-core` | `Agent` class and agent loop |
| `@earendil-works/pi-tui` | Terminal UI |
| `@earendil-works/pi-mcp` | MCP support (package created 2026-09-29) |
| `@earendil-works/pi-codemode` | Codemode (created 2026-09-29) |
| `@earendil-works/pi-schema` | Tool argument schemas (created 2026-11-02) |

The CLI also depends on `jiti@2.7.0` and `typebox@1.3.27`.

### Breaking or extension-relevant changes, roughly the last 3 months

Source: CA `CHANGELOG.md`. FROM-DOCS (CHANGELOG).

| Version | Line | Change |
|---|---|---|
| **1.8.0** (12-03) | 13-17 | **Breaking:** `getShellConfig()` uses `commandTransport: "env"` for Git Bash on Windows (`SHELL_COMMAND_ENV_VAR`). |
| | | **Breaking:** `SessionManager.open(path)` without `sessionDir` now creates `/new`, `/fork` and `/clone` sessions in the default directory. |
| | | **Breaking:** `openrouter-images` was renamed to `openrouter-chat-images`. |
| | 23 | Added `pi.appendUsage()`. |
| | 26-27 | More decision models (Jev 1.14, Gemini Decision 1, GPT-6 Luna Decision, Baseten). |
| | 58 | Fixed Claude thinking signatures over OpenRouter and Bifrost. |
| **1.7.0** (11-27) | 81 | **Breaking:** install telemetry removed. |
| | 87 | Added `--agent-dir`. |
| **1.6.1** (11-25) | 122 | **Breaking:** `showCacheMissNotices` replaced by `notices.cacheMisses`, `notices.cacheWarming`, `notices.compactionCosts` and `notices.reasoningDrops`. |
| | 127 | Added `blockedKind` for dialogs. |
| | 136 | `after_provider_response` now also fires for 4xx/5xx responses and for each retried attempt. |
| **1.6.0** (11-20) | 185 | **Breaking:** `render()` returns `readonly string[]`. |
| | 201 | Anthropic message threads are on by default for any `api.anthropic.com` base URL. |
| | 225 | RPC no longer runs `session_start` twice. |
| | 228 | `--mode json` no longer drops events from `session_start` handlers. |
| | 229 | The model-restore fallback is reported in every mode. |
| **1.5.1** (11-09) | 285-288 | **Breaking:** OpenAI-compatible requests no longer send `"tools": []`. |
| | 279-280 | Idle cache warming. Anthropic message threads. |
| **1.5.0** (11-02) | 399-401 | **Breaking:** tool argument validation moved to pi-schema. Pi-ai no longer re-exports TypeBox (AI `CHANGELOG.md:194-221`). |
| **1.3.0** (10-15) | 570 | "**Clean model switching**: thinking from a previous model is dropped instead of being shown to the new model as text." |
| **1.2.0** (10-12) | 619-624 | **Breaking:** `before_agent_start` also fires for `pi.sendMessage(..., {triggerTurn:true})` runs, and `BeforeAgentStartEvent` became a union on `messageType`. |
| | | **Breaking:** the session counts as busy while a run starts, so `pi.sendUserMessage` then requires `deliverAs`. |
| **1.0.3** (10-05) | 756 | Provider `azure-openai-responses` renamed to `azure`. |
| **0.99.0** (09-29) | 939-940 | "**Virtual models** — Extensions can route each request to a different physical model." Classifier models. |
| **0.87.1** (09-22) | 1015 | Claude Opus 5.5, GPT-6 Sol, GPT-6 Luna. |
| **0.87.0** (09-21) | 1043-1049 | **Breaking:** `shouldStopAfterTurn` removed (use `finishTurn`). |
| | | **Breaking:** `ContextEditEntry` added to `SessionEntry`. |
| | | **Breaking:** SessionManager is now canonical for provider context. |
| | | **Breaking:** `TurnEndEvent` gains boundary fields, and `ExtensionRunner.emit()` no longer takes `turn_end` (use `emitBoundary`). |
| | | **Breaking:** runs requested from `agent_settled` are deferred. |

Related changes in the other packages' changelogs:
- AG `CHANGELOG.md:29` (1.5.0): `AgentTool` takes any JSON Schema.
- AG `CHANGELOG.md:69` (1.0.0): the experimental harness was removed.
- AI `CHANGELOG.md:534` (0.86.0): provider stream functions receive a normalized `TranscriptContext`, so system prompt and tools come from system messages.

---

## Q2. Extension API surface

### Export shape

VERIFIED. Source: CA `docs/extensions.md:186-213`.

```ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
export default function (pi: ExtensionAPI) { /* or async */ }
```

- The factory may be async. Pi awaits it before `session_start`.
- Extensions are loaded with jiti, so TypeScript runs without a build step.
- Don't start background resources inside the factory (`docs/extensions.md:252-256`). Start them in `session_start` and stop them in `session_shutdown`.
- Extensions run in the Pi process with your OS permissions (`docs/extensions.md:7`).

### Loading

FROM-DOCS: CA `docs/extensions.md:115-153`, `docs/packages.md`, `docs/cli.md:198-201`, `docs/security.md:40-82`.

- **Global:** `~/.pi/agent/extensions/*.ts|*.js`, `~/.pi/agent/extensions/*/index.ts`, or `~/.pi/agent/extensions/*/package.json` with `pi.extensions`. Discovery goes one level deep.
- **Project:** `.pi/extensions/...`. Loaded only after **project trust**.
  - In print, JSON and RPC modes there is no trust prompt. Project resources are skipped unless one of these applies: `--approve` (`-a`), a saved decision in `~/.pi/agent/trust.json`, `defaultProjectTrust: "always"`, or a `project_trust` extension that answers yes (`docs/security.md:75-82`).
- **CLI:** `-e/--extension <path|npm:...|git:...|builtin:name>`, repeatable. `-ne/--no-extensions` turns off discovered extensions, but explicit `-e` still loads (`docs/cli.md:198-201`).
  - `-e npm:`/`git:` packages are cached under `~/.pi/agent/tmp/extensions/` (`docs/packages.md:25-31`).
- **settings.json:**
  - `"packages": ["npm:@foo/bar@1.0.0", "git:github.com/user/repo@v1", {source, extensions:[globs], skills:[], ...}]`
  - `"extensions": [paths]`
  - `builtin:<name>` entries
- **`pi install npm:<pkg>|git:<repo>|<path>`:** writes to `~/.pi/agent/settings.json`, or to `.pi/settings.json` with `-l`. `pi update --extensions`, `pi remove`, `pi config`.
- **Package manifest** (`docs/packages.md:61-78`):
  ```json
  {"name":"my-pkg","keywords":["pi-package"],
   "pi":{"extensions":["./src/extension.ts"],"skills":["./skills"],"prompts":["./prompts/*.md"],"themes":["./themes/*.json"]}}
  ```
  - The `pi-package` keyword lists the package in the gallery at https://pi.dev/packages.
  - Runtime deps go in `dependencies`.
  - Host packages (`pi-ai`, `pi-agent-core`, `pi-coding-agent`, `pi-tui`, `typebox`) go in `peerDependencies` with `"*"`, never in `dependencies` (`docs/packages.md:100-116`).
- **Reload:** `/reload` reloads extensions.

### Events, payloads, and whether a handler can change things

The full list is in CA `src/core/extensions/types.ts:1647-1719` (`on()` overloads). VERIFIED.

How handlers combine (`docs/extensions.md:412-425`, FROM-DOCS):
- **Notification:** return value ignored.
- **In-place mutation:** `before_provider_headers.headers`, `before_agent_start.systemPromptOptions`, `tool_call.input`.
- **Chained transform:** `input`, `context`, `context_with_system`, `message_end`, `tool_result`, `before_provider_request`.
- **Gate:** handled input, blocked tool call, cancelled session operation, handled `user_bash`.
- **Actionable boundary:** `turn_end`, `agent_before_settle`.
- **Last override wins:** `cache_warming_decision`.

| Event | Payload (types.ts) | Can modify or block? |
|---|---|---|
| `session_start` | `reason`: startup, reload, new, resume or fork (782-856) | No (notification) |
| `session_shutdown` | `reason`: quit, reload, new, resume or fork | No. Use it for cleanup. |
| `session_before_switch` / `session_before_fork` | | Can cancel |
| `session_before_compact` | `preparation`, `branchEntries`, `customInstructions`, `reason` (manual / threshold / overflow), `willRetry`, `signal` | Can cancel, or return `{compaction:{summary, firstKeptEntryId, tokensBefore, usage?, details?}}` (`docs/compaction.md:297-331`) |
| `session_compact` | `compactionEntry`, `fromExtension`, `reason`, `willRetry` | No |
| `session_compact_failed` | `reason`, `errorMessage`, `aborted`, `willRetry`, `fromExtension` | No |
| `session_before_tree` / `session_tree` | tree preparation | Before: cancel or custom summary |
| `context` | `messages`: deep copy, no system messages (`docs/extensions.md:815-827`) | Chained: return `{messages}` |
| `context_with_system` | `messages` including system | Chained |
| `before_provider_headers` | `headers` (938-941) | Mutate in place |
| **`before_provider_request`** | `{type, payload: unknown}`, **no model field** (928-931) | Chained: returning anything except `undefined` replaces the payload (runner.ts 1381-1410) |
| `after_provider_response` | `{status, headers}` (947-951). Fires before the stream is consumed, including for 4xx/5xx and retries. | No |
| `provider_stream_event` | `{provider, api, model, data}`, each raw parsed stream event (954-959) | No |
| `before_agent_start` | `messageType` user or custom, `prompt`/`images` or `message`, `systemPrompt`, `systemPromptOptions` | Return `{message, systemPrompt}`. `systemPromptOptions` can be mutated (`docs/extensions.md:615-659`). |
| `agent_start` / `agent_end` | `{}` / `{messages}` (990-998) | No. `agent_end` is **not** the final idle signal; use `agent_settled`. |
| `agent_before_settle` / `agent_settled` | | Before-settle is actionable |
| `turn_start` | `{turnIndex, timestamp}` (1088-1102) | No |
| **`turn_end`** | `turnIndex`, `message`, `toolResults`, `messageEntryId`, `toolResultEntryIds`, plus boundary state | Return `entries` (custom, custom_message, context_edit, compaction) and `continue: true` (`docs/extensions.md:715-750`) |
| `message_start` / `message_update` / **`message_end`** | `message` | `message_end` is chained: return `{message}` with the same role (`docs/extensions.md:752-786`; the example rewrites `usage.cost.total`) |
| `tool_execution_start` / `_update` / `_end` | `_end` includes `durationMs` (1145-1155) | No |
| **`tool_call`** | `event.input` is mutable | Return `{block, reason, terminate}`. A handler that throws blocks the tool (fail-safe; `docs/extensions.md:973-1013`, 3280). |
| **`tool_result`** | | Chained partial patches (`docs/extensions.md:1040-1074`) |
| **`model_select`** | `model`, `previousModel`, `source` ("set" or "cycle"; the type also has "restore", which is never emitted; 1161-1176) | No |
| **`thinking_level_select`** | `level`, `previousLevel` | No. It is fired with `void` and not awaited (agent-session.ts 2851-2855). |
| `input` | user text | Transform, or handle it (gate) |
| `user_bash` | `!` commands | Can intercept |
| `cache_warming_decision` | | Last override wins |
| Others | `project_trust`, `resources_discover`, `session_info_changed`, `mcp_servers_change`, `ui_prompt_start` / `ui_prompt_end` | |

**Order per request** (`docs/extensions.md:311-407`): `context` → `context_with_system` → `before_provider_headers` → `before_provider_request` → `after_provider_response` → `provider_stream_event` plus `message_*`.

**Order per tool call:** `tool_execution_start` → `tool_call` → `tool_execution_update` → `tool_result` → `tool_execution_end`.

**Thinking-level changes:** only `thinking_level_select` (an extension event) and `thinking_level_changed` (in the JSON/RPC event stream). Both are notification-only.

### APIs and signatures

FROM-DOCS (`docs/extensions.md`). Where marked VERIFIED, I also checked types.ts or agent-session.ts.

**Model and thinking level**
- `pi.setModel(model): Promise<boolean>` (1957-1969; types.ts 1847-1864). It returns false when the provider has no configured auth (agent-session.ts 3651-3655). VERIFIED. Side effects are covered in Q3.
- `pi.getThinkingLevel()` and `pi.setThinkingLevel(level)` (1971-1980). The level is clamped to the model. VERIFIED (agent-session.ts 2834-2857).

**Commands and tools**
- `pi.registerCommand(name, {description, getArgumentCompletions?, handler(args, ctx)})` (1754-1787). Duplicate names get `:1`, `:2` suffixes.
- `pi.registerTool(definition)` (1582-1625).

**Session entries and usage**
- `pi.appendEntry(customType, data?)` (1683-1699): a custom entry that is **not** part of the LLM context. Rebuild state in `session_start` from `ctx.sessionManager.getEntries()`.
- `pi.appendUsage({kind, provider, model, usage, note?})` (1701-1716, new in 1.8.0): counted in footer cost, session stats and `/session`. Not in context.

**Messages**
- `pi.sendMessage(message, {deliverAs: "steer" (default) | "followUp" | "nextTurn", triggerTurn?})` (1627-1649).
- `pi.sendUserMessage(content, options?)` (1651-1681).

**Process**
- `pi.exec(command, args, {signal, timeout, cwd, maxBuffer})` → `{stdout, stderr, code, killed, truncated}` (1914-1923).

**Providers and routing**
- `pi.registerProvider(name, config)` (1991-2115), including a custom `streamSimple`. `pi.unregisterProvider`.
- `pi.registerVirtualModel(model)` / `pi.unregisterVirtualModel(provider, id)` (2132-2134; `docs/virtual-models.md`).

**Others:** `pi.registerFlag`, `pi.registerShortcut`, `pi.events` (event bus), `pi.getActiveTools` / `pi.setActiveTools`, `pi.getSettings`, `pi.setSessionName`, `pi.setLabel`.

**`ctx.ui`** (2832-3026)
- `notify(msg, "info"|"warning"|"error")`
- `setStatus(key, text|undefined)`: footer status
- `setWidget(key, lines|factory|undefined, {placement:"aboveEditor"|"belowEditor"})`
- Dialogs: `select`, `confirm`, `input`, `editor`, with `{timeout, signal, blockedKind}`
- Others: `setTitle`, `setFooter`, `setHeader`, `setWorkingMessage`, `custom()`

**`ctx` properties**
- `ctx.mode` is "tui", "rpc", "json" or "print".
- `ctx.hasUI` is true in TUI and RPC and false in print and JSON (1171-1177, 3287-3296).
- `ctx.model`, `ctx.thinkingLevel`, `ctx.scopedModels`.
- `ctx.signal`, `ctx.isIdle()`, `ctx.abort()`, `ctx.hasPendingMessages()`, `ctx.shutdown()`, `ctx.getContextUsage()`, `ctx.getSystemPrompt()`.
- `ctx.compact()` **aborts the current run first** (agent-session.ts 2986-2990). VERIFIED.

**`ctx.modelRegistry`** (1216-1228): `getProvider`, `getProviderAuth`, `find(provider, id)`, `getAvailable`, `streamSimple`, `complete`, `findOfType("classifier", provider, id)`, `classify(model, {state, questions}, {signal})`, `generateImages`.

**`ctx.sessionManager`** (read-only; 1203-1214): `getCwd`, `getSessionDir`, `getSessionId`, `getSessionFile`, `getSessionName`, `getHeader`, `getEntries`, `getEntry`, `getBranch`, `getTree`, `getLeafId`, `getLeafEntry`, `getLabel`, `buildContextEntries`, `buildSessionProjection`.

**Command context** (handlers only; 1320-1565): adds `waitForIdle`, `newSession`, `fork`, `navigateTree`, `switchSession`, `reload`.

---

## Q3. Changing the model in the middle of a run

### Answer

**Yes.** A `pi.setModel()` or `pi.setThinkingLevel()` call made during a run takes effect on the **next provider request in the same run**. The loop re-reads the model and level before every request instead of fixing them at run start. VERIFIED-IN-SOURCE.

### Trace

1. `Agent.createLoopConfig()` copies `model: this._state.model` and reasoning into the loop config at run start (AG `src/agent.ts:476-515`).
2. **However**, the loop calls `config.prepareRequest(...)` before **every** request, including the first. It replaces `config.model` and `config.reasoning` with whatever the hook returns (AG `src/agent-loop.ts:228-248`):

   ```ts
   const requestUpdate = await config.prepareRequest?.({ context: currentContext, model: config.model, thinkingLevel: config.reasoning ?? "off" }, signal);
   if (requestUpdate) { currentContext = requestUpdate.context ?? currentContext;
     config = { ...config, model: requestUpdate.model ?? config.model, reasoning: requestUpdate.thinkingLevel === undefined ? config.reasoning : requestUpdate.thinkingLevel === "off" ? undefined : requestUpdate.thinkingLevel }; }
   ```

   The hook contract in AG `src/types.ts:266-271`: "Called immediately before every conversational provider request, including the first ... The returned context, model, and thinking level replace the runtime values for this and later requests in the run."
3. AgentSession installs `prepareRequest` (CA `src/core/agent-session.ts:874-931`). It always returns the live session state:

   ```ts
   const model = previous?.model ?? this.agent.state.model;
   const thinkingLevel = previous?.thinkingLevel ?? this.agent.state.thinkingLevel;
   if (!isVirtualModel(model)) return { ...previous, context, model, thinkingLevel };
   ```

   (lines 899-901). For a virtual model it calls the router instead (909-929).
4. Between turns, `prepareNextTurnWithContext` also returns `model: this.agent.state.model` and `thinkingLevel: this.agent.state.thinkingLevel` (agent-session.ts 1006-1017; agent-loop 194-209).
5. `AgentSession.setModel()` (agent-session.ts 2706-2727) does the following:
   - checks auth, and throws if it is missing
   - sets `this.agent.state.model = model`
   - calls `sessionManager.appendModelChange(provider, id)`
   - calls `setThinkingLevel(_getThinkingLevelForModelSwitch(model))`
   - awaits `_emitModelSelect(model, previous, "set")`

   `agent.state.model` is a plain field with no "busy" guard, so the next `prepareRequest` picks it up.

### Where the call happens

| Called from | Effect |
|---|---|
| `tool_result` or `turn_end` | The next request in the run uses the new model. VERIFIED. |
| `before_provider_request` | That hook runs inside the provider call through `onPayload` (sdk.ts 374-378), after `prepareRequest` has already chosen the model and the payload is built. **The current request stays on the old model; the next one uses the new model.** INFERRED from the call order. The handler can still rewrite the current payload, but only within the same provider and API: it cannot change provider, endpoint or auth, and there is no model field in the event. |
| `turn_end` returning `continue: true` | Starts another turn, which uses the new model. FROM-DOCS (`docs/extensions.md:715-750`). |

### What `model_select` fires on

- `/model`, Ctrl+P cycling (`source: "cycle"`) and `pi.setModel()` (`source: "set"`). VERIFIED.
  - "Restoring a session does not fire it" (`docs/extensions.md:933-952`).
  - The type includes `"restore"`, but nothing emits it (types.ts 1161-1176).
  - `_emitModelSelect` skips the event if the model is unchanged (`modelsAreEqual`, 2687-2699).
  - Virtual-model routing does **not** fire `model_select`, because the selection stays the virtual model.
- `thinking_level_select` fires only when the clamped level actually changes.

### Persistence

- **setModel:** yes. A `model_change` entry is appended to the session JSONL right away (agent-session.ts 2715). VERIFIED. Resuming the session restores the model (`docs/extensions.md:1957-1969`). The extension wrapper never sets `persist`, so global defaults are not changed.
- **Thinking level:** a `thinking_level_change` entry is appended when the level changes (2848-2849). VERIFIED.
- **On resume or tree navigation,** `_recordModelSelection` (agent-session.ts 697-706) re-records the live selection on the branch when the branch implies another one. The code comment notes that responses name physical models. VERIFIED.

### Side effects to plan around

1. **setModel resets the thinking level.**
   - `_getThinkingLevelForModelSwitch` picks, in order: per-model setting (`modelThinkingLevels`), then the global `defaultThinkingLevel` *if set*, then the current level, then `"medium"`.
   - The result is clamped to the new model (agent-session.ts `_getThinkingLevelForModelSwitch`).
   - Fix: call `pi.setThinkingLevel()` **after** `pi.setModel()`. VERIFIED.
2. **Every switch writes session entries** (`model_change`, `thinking_level_change`) and fires `model_select`. A per-request router built on setModel fills the session with entries and changes what the user sees as "selected". Virtual models keep selection (the virtual model) apart from dispatch (each assistant message records the physical `provider`, `model`, `thinkingLevel`; `docs/virtual-models.md`). FROM-DOCS.
3. **Prompt caches are per model.** A switch costs a cold prefix on the new model. `docs/virtual-models.md` says: "Returning `previous` for `continuation` and `failed` for `retry` keeps prompt caches and thinking signatures valid. Switching models between turns is allowed but loses the prompt cache." FROM-DOCS.
4. **Cache warming** runs only for the selected model, not for routed or redirected requests (sdk.ts 359-373). VERIFIED.

### Proposed empirical test

Run this in a disposable container or VM, never on this machine.

1. **Setup.** Use a throwaway agent dir and session dir:
   ```sh
   pi --mode json --agent-dir /tmp/agent --session-dir /tmp/sess -e ./switch-test.ts --model <A>:low "<prompt>"
   ```
   - The prompt must force at least two tool calls, for example: "Use the read tool on README.md, then ls, then answer in one line."
   - To avoid credentials and cost entirely, have the test extension register two fake providers with `pi.registerProvider(..., {streamSimple})` that emit a scripted tool call and then text. The pi-ai faux provider in AI `README.md:1570` is SDK-only. Otherwise use two cheap real models.
2. **The test extension** (sketch; written, not run):
   ```ts
   import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
   import { appendFileSync } from "node:fs";
   const LOG = process.env.SWITCH_LOG ?? "switch.jsonl";
   const log = (o: object) => appendFileSync(LOG, JSON.stringify({ t: Date.now(), ...o }) + "\n");
   export default function (pi: ExtensionAPI) {
     let done = false;
     const at = process.env.SWITCH_AT ?? "tool_result";      // tool_result | turn_end | before_provider_request
     const [prov, ...rest] = (process.env.SWITCH_TO ?? "provB/modelB").split("/");
     const sw = async (ctx: any) => {
       if (done) return; done = true;
       const m = ctx.modelRegistry.find(prov, rest.join("/"));
       const ok = m ? await pi.setModel(m) : false;
       pi.setThinkingLevel((process.env.SWITCH_LEVEL ?? "high") as any);
       log({ ev: "switch", at, ok, ctxModel: ctx.model?.id, level: pi.getThinkingLevel() });
     };
     pi.on("before_provider_request", async (e, ctx) => {
       const p: any = e.payload;
       log({ ev: "bpr", payloadModel: p?.model, effort: p?.output_config ?? p?.reasoning ?? p?.thinking, ctxModel: ctx.model?.id });
       if (at === "before_provider_request") await sw(ctx);
     });
     pi.on("tool_result", async (_e, ctx) => { if (at === "tool_result") await sw(ctx); });
     pi.on("turn_end", async (_e, ctx) => { if (at === "turn_end") await sw(ctx); });
     pi.on("message_end", (e) => { const m: any = e.message; if (m.role === "assistant")
       log({ ev: "msg", provider: m.provider, model: m.model, thinkingLevel: m.thinkingLevel, usage: m.usage,
             ts: m.timestamp, durationMs: m.durationMs, stop: m.stopReason, diagnostics: m.diagnostics }); });
     pi.on("model_select", (e) => log({ ev: "model_select", to: e.model.id, from: e.previousModel?.id, source: e.source }));
     pi.on("thinking_level_select", (e) => log({ ev: "thinking_select", level: e.level, prev: e.previousLevel }));
   }
   ```
3. **Expected results, if the trace above is right:**
   - **`tool_result` and `turn_end` variants:**
     - the first `bpr` shows model A
     - then a `switch` line and a `model_select` (source "set")
     - the next `bpr` shows model B
     - the second assistant `message_end` has provider/model B and the new `thinkingLevel`
     - the session JSONL has `model_change` and `thinking_level_change` entries between the first assistant/tool entries and the second assistant entry
   - **`before_provider_request` variant:** the request that triggered the switch still goes to A; the next one goes to B.
   - **If switching between Claude and another provider:** the second request to the new model has no thinking blocks from the old model (Q4). On Claude 5.5 models, `diagnostics` may show `anthropic_input_transformations`.
4. **Check the session file.**
   - `ls /tmp/sess`, then confirm the entry order.
   - Resume with `--session <id>` and confirm the last selected model is restored without a `model_select` event.
5. **Repeat as a virtual model.**
   - Register a virtual model whose `route()` returns A for `reason === "user"` and B after the first tool result.
   - Confirm `model_select` does not fire, no `model_change` entries are written, and each assistant message records the physical model.
   - Confirm `pi.virtual-model-state` custom entries hold the router state.
6. **Payload notes.**
   - Google requests carry the model in the URL, not the body, so check `message_end.model` for Gemini.
   - Anthropic message threads (on by default for `api.anthropic.com`) and Codex WebSocket may send only the new part of the conversation, so don't assume `payload.messages` is complete.

---

## Q4. Context handling across models

**The assignment's claim holds, with nuances.** Pi drops another model's thinking blocks after a switch. It does not convert them to text. Source: AI `src/api/transform-messages.ts`. VERIFIED-IN-SOURCE.

### Same model

`isSameModel` means the same provider, API and model id (122-125). Assistant messages from the same model are kept as they are, including signed or redacted reasoning.

### Thinking rule

Lines 128-137:

```ts
if (block.type === "thinking") {
  // Thinking from another model is dropped. Signatures and encrypted reasoning are
  // only valid for the model that produced them, and sending readable thinking as
  // plain text makes the new model treat it as part of the visible reply.
  if (!isSameModel) return [];
  // Keep redacted and signed blocks even if the thinking text is empty
  // (OpenAI encrypted reasoning); they are needed for replay.
  if (block.redacted || block.thinkingSignature) return block;
  if (!block.thinking || block.thinking.trim() === "") return [];
  return block; }
```

What this means:
- Redacted thinking, Anthropic thinking signatures and OpenAI encrypted reasoning (`thinkingSignature`) are **dropped** when the model differs.
- They are **kept** for the same model, even when the text is empty.
- The rule works per message. If routing goes A → B → A, A's own earlier thinking is replayed to A again (INFERRED from `isSameModel` being checked per message).

### Other blocks

- **Text from another model** is rebuilt as plain `{type:"text", text}` (140-146).
- **Tool calls from another model** lose `thoughtSignature` (Gemini), and their IDs go through the target API's `normalizeToolCallId` (152-163). Tool-result IDs are remapped to match (110-117).
  - Anthropic normalisation: characters outside `[a-zA-Z0-9_-]` become `_`, and the ID is cut to 64 characters (AI `src/api/anthropic-messages.ts:1486-1488`).
- **Orphaned tool calls** get a synthetic error result, "No result provided" (179-207).
- **Errored or aborted assistant messages** are skipped (216-224).
- **Images**, when the target model has no image input, become the text placeholders "(image omitted: model does not support images)" or "(tool image omitted: ...)" (12-13, 62-84).

### Who calls it

`transformMessages` is called by these adapters (VERIFIED):
- `anthropic-messages.ts:1321`
- `bedrock-converse-stream.ts:1036`
- `google-shared.ts:255`
- `mistral-conversations.ts:145`
- `openai-completions.ts:1146`
- `openai-responses-shared.ts:253`

The pi-ai README says the same (AI `README.md:1657-1697`, "Cross-Provider Handoffs"). FROM-DOCS.

### Anthropic unsigned thinking, same model

Pi sends unsigned thinking as plain text unless `compat.allowEmptySignature` is set. Redacted blocks become `redacted_thinking`, and signed blocks are replayed with their signature (anthropic-messages.ts 1595-1628). VERIFIED.

### Anthropic "preserved thinking" checks (Claude Opus 5.5, Sonnet 5.5, Haiku 5.5)

**Pi handles this.** VERIFIED-IN-SOURCE.

**When it applies.** `supportsClaudeMidConvoEffort` (AI `src/catalog/families/anthropic.ts:14-21`) matches opus-5, opus-5.5, sonnet-5.5, haiku-5.5, and fable/mythos 5.1 and 5.2.

**Betas.** `getBetaFeatures` adds `mid-conversation-output-config-2026-07-01` and **`thinking-binding-controls-2026-08-01`** when `supportsMidConvoEffort` is true (anthropic-messages.ts 208-214, 1254-1296). A custom `anthropic-beta` header overrides the list, and `null` sends no betas.

**Request params** (1430-1441):

```ts
params.thinking = { type: "adaptive", display: options?.thinkingDisplay ?? "summarized",
                    block_binding: { prefix_mismatch_behavior: "drop_block" } };
params.output_config = { effort: "low" };
```

The per-turn effort is not in that top-level param. It goes in inserted system-message markers `{role:"system", content:[], output_config:{effort}}` (`insertThinkingLevelMessages`, 1717-1731), so effort changes don't break the cached prefix.

**Diagnostics.** Anthropic's `input_transformations`, read from `message_start` and `message_delta` events (842-843, 975-976), are stored on the assistant message as a diagnostic (1039-1051):

```js
{type: "anthropic_input_transformations", details: {transformations: [{type, path, reason}]}}
```

- The TUI can show a "reasoning dropped" notice when `notices.reasoningDrops` is on. It is off by default (CA `src/core/settings-defaults.ts:59`; CA `src/modes/interactive/interactive-mode.ts:537-575`, which matches `thinking_dropped`).
- An extension can read `message.diagnostics` in `message_end`.

**Bedrock.**
- Opus 4.6 and Sonnet 4.6 reject `block_binding` (AI `src/api/bedrock-converse-stream.ts:848-849`).
- Bedrock Claude Opus 5.5 sends `block_binding` and the binding beta (`bedrock-thinking-payload.test.ts:151`).

**Other hosts.** OpenCode Go/Zen now send `drop_block` (AI `CHANGELOG.md:179`; `src/catalog/providers/opencode.ts:157-158`).

**Tests:** `anthropic-mid-conversation-effort.test.ts`, `anthropic-thinking-binding-e2e.test.ts`.

**Mixed Claude/other-model histories (unresolved).** INFERRED: Pi has no special logic for a Claude request whose earlier assistant turns came from another model and so carry no signed thinking. It relies on `transformMessages` dropping them and on `drop_block`. I did not run this, so whether Anthropic accepts every such history is UNRESOLVED.

---

## Q5. Reasoning effort mapping

**Thinking levels:** off, minimal, low, medium, high, xhigh, max (AG `src/types.ts:349`). VERIFIED.

**Default:** `"medium"` (CA `src/core/defaults.ts:3`; `docs/settings.md:15-24` `defaultThinkingLevel`). VERIFIED.

**Per model:** yes. Each `Model` can have a `thinkingLevelMap`: a string is the provider value, `null` hides the level, and xhigh and max are opt-in (CA `docs/models-configuration.md:37`).
- `getSupportedThinkingLevels` and `clampThinkingLevel` live in AI `src/models.ts:1318-1350`. The clamp moves up to the next supported level first, then down.
- The `modelThinkingLevels` setting sets a default level per model.
- VERIFIED.

### Anthropic

AI `src/api/anthropic-messages.ts`. VERIFIED.
- **Effort mapping** (`mapThinkingLevelToEffort`, 1066-1089): use the model's `thinkingLevelMap` if set. Otherwise minimal and low → `low`, medium → `medium`, high → `high`, anything else → `high`.
- **Claude 5.5 levels:** minimal is null; low, medium, high, xhigh and max are allowed (`CLAUDE_55_THINKING_LEVELS`, AI `src/catalog/families/anthropic.ts:136-143`).
  - Opus 5.5 and Sonnet 5.5 cannot turn thinking off. Off and minimal are unavailable (`cannotTurnThinkingOff`, 113-127; catalog JSON).
  - The 1.6.1 CHANGELOG line 162 fixed an HTTP 400 from Sonnet 5.5 with thinking "off" on some hosts.
- **Mid-conversation-effort models:** adaptive thinking, `block_binding`, a constant top-level `output_config.effort = "low"`, and per-turn effort markers (Q4).
- **Other adaptive models** (`forceAdaptiveThinking`): `thinking:{type:"adaptive", display}` plus `output_config.effort` (1446-1451).
- **Older models:** `thinking:{type:"enabled", budget_tokens, display}` (1453-1458).
  - Budgets come from the `thinkingBudgets` setting or `DEFAULT_THINKING_BUDGETS`: minimal 1024, low 2048, medium 8192, high 16384.
  - `clampReasoning` maps xhigh and max to high (AI `src/api/simple-options.ts`).
- **Off:** `thinking:{type:"disabled"}` (1426-1429).

### OpenAI Responses

AI `src/api/openai-responses.ts`. VERIFIED.
- **Request** (388-406): `reasoning:{effort: thinkingLevelMap[level] ?? level, summary:"auto"}` plus `include:["reasoning.encrypted_content"]`.
- **Off:** `{effort: thinkingLevelMap.off ?? "none"}`.
- **Models with `supportsMidConvoEffort`** (GPT-6 with an API key): level changes go in as `configuration_update` input items, and the top-level effort stays `"medium"` (`CONFIGURATION_UPDATE_REQUEST_EFFORT`, line 38; 104-118). This does not apply with Sign in with ChatGPT.

### Google

AI `src/api/google-shared.ts`, `google-generative-ai.ts:323-354, 415-425`. VERIFIED.
- **Gemini 3.x pro/flash, Gemini 4+, the flash-latest aliases and gemma-4:** `thinkingConfig:{includeThoughts:true, thinkingLevel}` (`usesGoogleThinkingLevel` 77-90; `resolveGoogleThinkingLevel` 51-70).
- **Gemini 2.5:** `thinkingBudget` from a per-model table (107-149):

  | Model | minimal / low / medium / high |
  |---|---|
  | 2.5-pro | 128 / 2048 / 8192 / 32768 |
  | 2.5-flash | 128 / 2048 / 8192 / 24576 |
  | flash-lite | 512 / 2048 / 8192 / 24576 |
  | anything else | -1 (dynamic) |

  xhigh uses the high budget.
- **Off:** `thinkingBudget: 0`, or the lowest supported level (155-164).

---

## Q6. Prompt caching

### Anthropic

AI `src/api/anthropic-messages.ts`. VERIFIED.

**Breakpoints:**
1. **System prompt block(s)** (1375-1400). With an OAuth token there are two blocks, "You are Claude Code, Anthropic's official CLI for Claude." and then the system text, and each gets `cache_control`.
2. **The last tool definition** (`convertTools`, 1825: `cache_control` when `index === tools.length - 1`).
   - Only when `compat.supportsCacheControlOnTools` is true, which is the default.
   - With native tool changes (`inline-tools-2026-09-15`), the breakpoint sits on the last *initial* tool, followed by a fixed `__pi_deferred_placeholder__` tool (1413-1418, 216-227).
3. **The last block of the last user or system message** (1682-1708).

**TTL** (79-107):
- Retention comes from `options.cacheRetention`, then env `PI_CACHE_RETENTION=long` → `"long"`, otherwise `"short"`.
- short → `{type:"ephemeral"}` (Anthropic's 5-minute default).
- long → `{type:"ephemeral", ttl:"1h"}` when `compat.supportsLongCacheRetention`, which defaults to true.
- `"none"` sends no `cache_control`.

**Turning on 1-hour retention.** In 1.8.0 the only user-facing switch is the env var `PI_CACHE_RETENTION=long` (CA `docs/environment-variables.md:88`); I found no settings.json key. An extension could also rewrite `ttl` in `before_provider_request` (INFERRED).

**Catalog cache lifetimes.** Anthropic models declare `promptCache {short:300, long:3600}`, used by cache warming (AI `src/catalog/providers/anthropic.ts`). VERIFIED.

### OpenAI Responses

AI `src/api/openai-responses.ts`. VERIFIED.
- `prompt_cache_key` = the session ID, cut to 64 characters (356-368; `openai-prompt-cache.ts`).
  - Not sent when retention is "none" or `compat.promptCacheKeyMode = "disabled"`.
  - Requests set `store:false`.
- Long retention (120-137):
  - Earlier models: `prompt_cache_retention:"24h"`.
  - Explicit-mode models: `prompt_cache_options:{ttl:"30m"}` or `{mode:"explicit"}`. `docs/models-configuration.md:156` says GPT-5.6+ uses `ttl:"30m"`.

### How the session ID is used

- **OpenAI Responses:** it is the `prompt_cache_key`.
- **Anthropic:**
  - **Message threads**, on by default only for `api.anthropic.com`: with a session ID, Pi sends only the new messages and continues from the previous reply. VERIFIED (`getAnthropicCompat` 229-252; AI `README.md:1519`).
  - **Session affinity:** OpenRouter gets `x-session-id`, and other hosts with `sendSessionAffinityHeaders` get `x-session-affinity`.
  - Both are used only when retention is not "none" (728-729).
- **Where the ID comes from:** the Agent gets `sessionId: sessionManager.getSessionId()` (CA `src/core/sdk.ts:403-438`).
- **Compaction summaries** use a fresh uuidv7 session ID and `cacheRetention:"none"` (CA `src/core/compaction/compaction.ts`, around 620-640). Per `docs/compaction.md:23`: "Summarization requests disable prompt-cache writes."

### Cache warming

- Setting `cacheWarming`: off, streaming or idle. Default "idle".
- It runs only when the model declares a cache lifetime and at least $0.05 would be saved (`docs/settings.md:15-24`). FROM-DOCS.
- It runs only for the selected model, not routed requests (sdk.ts 359-373). VERIFIED.
- Warm-up costs are stored as `usage` entries with kind `cache_warm` (`docs/session-format.md:97-121`).

---

## Q7. Usage and cost

### Usage shape

AI `src/types.ts:481-515`. VERIFIED.

```ts
{ input, output, cacheRead, cacheWrite, cacheWrite1h?, reasoning?, imageOutput?, totalTokens,
  cost: { input, output, cacheRead, cacheWrite, total, totalFromProvider? } }
```

### Assistant message fields

AI `src/types.ts:613-645`. VERIFIED.
- `api`, `provider`, `model`, `responseModel?`, `responseId?`, `providerThinkingLevel?`, `thinkingLevel?`, `usage`, `stopReason`, `errorMessage?`, `diagnostics?`.
- `timestamp`: request start, in ms.
- `durationMs?`: monotonic.
- There is **no time-to-first-token field**.

### Cost calculation

`calculateCost` (AI `src/models.ts:1289-1312`). VERIFIED.
- Rates are USD per million tokens.
- A tier is picked when input + cacheRead + cacheWrite exceeds `inputTokensAbove`.
- `cacheWrite1h` is charged at 2× the base input rate.
- `totalFromProvider: false` when Pi computed the total.

### Per-call usage and timing

- **`message_end`** (assistant message) carries `usage`, `timestamp` and `durationMs`. VERIFIED.
  - `turn_end.message` carries the same message.
  - In JSON mode, `message_update` events carry running `usage` (CA `docs/json.md:95`).
- **Latency (INFERRED):**
  - Time-to-headers: time of `after_provider_response` minus `message.timestamp`.
  - Time to first event: first `provider_stream_event` or first `message_update`.
  - Total: `durationMs`.
- **Tool time:** `tool_execution_end.durationMs`.

### Usage that is not on messages

- `pi.appendUsage({kind, provider, model, usage, note})` (1.8.0) adds external usage to session totals. VERIFIED from the docs and CHANGELOG.
- **`ctx.modelRegistry.classify()` usage is not added automatically.** `model-runtime.ts:850-862` just returns the provider result. A router that calls Jev should record `result.usage` with `appendUsage`. INFERRED.
  - Codemode `models.classify()` *does* add usage to the tool result (`docs/models.md:203`).
  - TypeSafe's direct `jev-latest` has no catalog price, so its tokens cost $0.

### Built-in catalog

Data from the pi-ai 1.8.0 tarball, `dist/providers/data/*.json`. VERIFIED that the entries exist. **The prices are the catalog's numbers, which it derives from models.dev; I did not check them against provider price lists.** Prices are $ per million tokens.

| Model | Input | Output | Cache read | Cache write | Notes |
|---|---|---|---|---|---|
| claude-opus-5-5 | 4 | 20 | 0.2 | 5 | 1M context, 128k output |
| claude-sonnet-5-5 | 2 | 10 | 0.1 | 2.5 | |
| claude-haiku-5-5 | 0.1 | 0.5 | 0.01 | 0.125 | Above 100k input: 0.5 / 2.5 |
| deepseek-flash | 0.3 | 1.2 | | | |
| deepseek-v4-pro | 1.32 | 3.96 | | | |

Other models in the catalog:
- **Anthropic:** also opus/sonnet-5, fable-5 / 5-1 / 5-2, and older 4.x models.
- **OpenAI:** gpt-5 to 5.4 (and mini/nano/pro), gpt-5.5 (and pro), gpt-5.6 luna/sol/terra/cyber, gpt-6 astra/luna/sol/cyber, gpt-6.1 sol/terra, gpt-6.2 astra/sol, o3, gpt-4.1, gpt-4o.
- **Google:** gemini-2.5-*, 3-flash-preview, 3.1-flash-lite, 3.1-pro-preview, 3.5 flash and flash-lite, 3.6/3.7/3.8-flash, gemini-4 argon/carbon/hydrogen/neon, gemma-4.
- Running `pi update --models` refreshes the catalog (`docs/cli.md:282`).

### Custom models and providers

`~/.pi/agent/models.json`. Schema at `https://pi.dev/schemas/models.schema.json` (CA `docs/models-configuration.md`). FROM-DOCS (the doc is generated from the TS source).

- **`providers.<id>`:**
  - `name`, `baseUrl`, `apiKey` (a literal, `"$ENV"` or `"!command"`), `api`
  - `headers`, `authHeader`, `compat`, `models[]`, `modelOverrides{}`
  - `oauth`: only `"radius"`
- **`models[]`:**
  - `id`, `name`, `api`, `baseUrl`, `reasoning`, `thinkingLevelMap`, `input`, `inputLimits`
  - `cost{input, output, cacheRead, cacheWrite, imageOutput?, tiers[{inputTokensAbove, input, output, cacheRead, cacheWrite}]}`
  - `promptCache{short, long}` in seconds
  - `contextWindow` (default 128000), `maxTokens` (default 16384)
  - `samplingParams`, `samplingParamsByThinkingLevel`, `headers`, `compat`
- **`modelOverrides`** merge object fields one field at a time (60-62).
- **Anthropic `compat` keys** (165-182): `supportsLongCacheRetention`, `sendSessionAffinityHeaders`, `supportsCacheControlOnTools`, `forceAdaptiveThinking`, `allowEmptySignature`, `supportsMidConvoEffort`, `supportsMessageThreads`, `allowedFallbackModels`.
- **Extensions** can add providers at runtime with `pi.registerProvider`.

---

## Q8. Compaction and branching

FROM-DOCS (`docs/compaction.md`), partly VERIFIED in `src/core/compaction/compaction.ts:126-130, 267-270` and agent-session.ts.

### When it triggers

- Trigger: `contextTokens > contextWindow - reserveTokens` (27-35).
- Defaults: `reserveTokens` 16384, `keepRecentTokens` 20000, `enabled` true (431-435).
- Per-model overrides: `compaction.modelOverrides["provider/id"]` (439-463).
- When Pi checks (37-39):
  - between turns inside a run (`prepareNextTurn`), after tool results are appended
  - before a new user prompt
  - on a context-overflow error or an early `stopReason:"length"`, which triggers one compact-and-retry
- Virtual models: the check uses the limits of the physical model each request is routed to. Pi compacts before sending if that model's window is too small (`docs/virtual-models.md:29`; agent-session.ts 925-928). VERIFIED.

### What it does to history

(43-81)
1. Walk back from the newest message to `keepRecentTokens` to find the cut point.
2. Summarize everything older (with the previous summary as context) into a `CompactionEntry` with `summary`, `firstKeptEntryId`, `tokensBefore`, `usage?` and `details`.
3. From then on, the LLM sees: system prompt + summary + messages from `firstKeptEntryId` on.

Details:
- Split turns are handled (100-126).
- The summary leaves out thinking, and tool results are cut to 2000 characters in the summarization input (236-291).
- The session file keeps everything; only the projection changes.

### Which model writes the summary

- The **session's current model** (`this.model`) at its current thinking level, with `cacheRetention:"none"` and a fresh session ID (compaction.ts around 620-640; agent-session.ts `_runAutoCompaction` 3315-3424).
- A virtual model routes it with `reason:"direct"` (agent-session.ts 631-671).
- "Compaction already in progress uses the model and settings captured for that operation" (461).

VERIFIED.

### Events

- `session_before_compact`: can cancel or supply a custom summary. `preparation.settings` holds the effective per-model settings.
- `session_compact`, `session_compact_failed`.
- JSON/RPC stream: `compaction_start` and `compaction_end` with `reason` and `willRetry` (CA `docs/json.md:128-159`).

### How an extension can detect or hook compaction

- Listen to the events above, or look for `compaction` entries in `ctx.sessionManager.getBranch()`.
- `turn_end` can return a `compaction` entry itself (`docs/extensions.md:715-750`).
- `ctx.compact()` aborts the current run first.
- Router state stored as virtual-model state "survives compaction". Plain `appendEntry` custom entries stay in the file, but they are not in the LLM context anyway.

### Branching

- `/tree` moves the leaf inside the same session file.
- Context is rebuilt along the path from the root to the new leaf (`docs/session-format.md:224-248`). Optionally, a `BranchSummaryEntry` of the abandoned branch is added (`docs/compaction.md:169-198`).
- `/fork` makes a new session file, with a **new session ID**, from an earlier user message.
- `/clone` copies the active branch into a new session (`docs/sessions.md:42-44`).

Consequences for routers:
- Virtual-model router state "follows the session tree", so it is read from the active branch.
- The new session ID on fork means a fresh OpenAI `prompt_cache_key` and Anthropic thread. INFERRED.
- Code that keys state by session ID must handle forks. pi-jev-router does this on purpose: "Forks choose afresh" (its README:92, 124).

---

## Q9. Sub-agents

**Path:** `packages/coding-agent/examples/extensions/subagent/`. Files: `index.ts` (1258 lines), `agents.ts`, `agents/{scout,planner,reviewer,worker}.md`, `prompts/{implement,scout-and-plan,implement-and-review}.md`, `README.md`. VERIFIED.

### How it runs

It spawns a **separate `pi` process in JSON mode**, not in-process. VERIFIED.
- Command: `getPiInvocation()` uses `process.execPath` + argv[1], the bun binary, or `pi` (index.ts 292-310).
- Args: `["--mode","json","-p","--no-session", ...]` (389), spawned with `shell:false` (498-502).
- README:7: "Each subagent runs in a separate `pi` process".

### How it passes things to the child

- **Model:** `--model <provider/id>`. It comes from the agent file's `model:` frontmatter, or else the dispatcher's `${ctx.model.provider}/${ctx.model.id}` (630-632).
- **Thinking:** `--thinking` is passed only when the agent inherits the model (391-396).
- **Tools:** `--tools <list>` from frontmatter.
- **System prompt:** written to a temp file (mode 0600) and passed with `--append-system-prompt <file>` (421-426).
- **Task:** passed as the prompt `Task: ${task}` (434).

### What context the child gets

A **fresh, isolated context**: its own system prompt plus the appended agent prompt and the task text. The parent's conversation is not passed. Chain mode feeds the previous step's output through a `{previous}` placeholder (README:97).

### How results and usage come back

- Pi reads the child's stdout JSONL and parses `message_end` lines (445-477). It adds up turns, input, output, cacheRead, cacheWrite, `cost.total` and contextTokens, and returns the final text as the tool result.
- Output is capped at 50 KB / 2,000 lines per task.
- **Usage is not added to the parent session.** README:178: "Child usage is displayed in tool details but is not added to the calling session's usage totals". The example has no `pi.appendUsage` call, even though 1.8.0 added that API for exactly this case (`docs/extensions.md:1701-1714`).

### Limitations

From README:173-180 and the code:
- Parallel mode runs at most 8 tasks, 4 at a time (38-39).
- Abort sends SIGTERM, then SIGKILL after 5 s (488-495).
- Project-local agents need `agentScope` and confirmation; confirmation only happens when `ctx.hasUI` (672).
- No shared cache with the parent. A child is a new session, so it gets a new cache key.
- Every child starts a full Pi process: extension loading, startup cost, and the child **also loads the user's global extensions**. INFERRED: the args contain no `-ne`, so a routing extension installed globally would also run inside each child.

---

## Q10. Non-interactive modes (`-p`, `--mode json`, `--mode rpc`)

### Do extensions load and do events fire?

**Yes, in all modes.** VERIFIED. Print and JSON go through `runPrintMode`, which calls `session.bindExtensions({mode: "json"|"print", commandContextActions, onError})` and then `session.prompt(...)` (CA `src/modes/print-mode.ts:96-143`). RPC is the same with an RPC UI context.

- `--mode json` subscribes before binding, so events from `session_start` handlers reach stdout (82-89). This was fixed in 1.6.0.
- In print mode, extension errors go to stderr (121-123). In RPC they arrive as `extension_error` events (`docs/json.md:190-194`).

### Do registered slash commands work?

**Yes**, for commands registered with `pi.registerCommand`.
- `AgentSession.prompt()` checks a leading `/` and runs the extension command before anything else (agent-session.ts 2207-2216, 2331-2355). So `pi -p "/mycmd args"` runs the handler and no LLM call happens.
- Skill commands and prompt templates are expanded (2277-2282).
- In RPC, the `prompt` command returns `disposition:"handled"`. Extension commands are not allowed through `steer` or `follow_up` (`docs/rpc-commands.md:31, 40, 48, 72`). FROM-DOCS.
- Built-in TUI commands (`/model`, `/tree` and so on) belong to interactive mode. RPC has its own commands for these (`set_model`, `fork`, ...). INFERRED from the RPC command list.

### `ctx.ui` without a UI

In print and JSON modes, the runner uses `noOpUIContext` (CA `src/core/extensions/runner.ts:332-363`). VERIFIED.

| Call | Result |
|---|---|
| `select()`, `input()`, `editor()` | `undefined` |
| `confirm()` | `false` |
| `notify`, `setStatus`, `setWidget`, `setTitle`, `setFooter`, ... | no-op |
| `custom()` | `undefined` |
| `setTheme()` | `{success:false, error:"UI not available"}` |

- `ctx.hasUI` is false here (runner.ts 635).
- Nothing throws. A gate that needs confirmation will see `false`, so it fails closed.
- **RPC:** `ctx.hasUI` is true.
  - Dialogs become `extension_ui_request` records, and Pi waits for an `extension_ui_response`.
  - `notify`, `setStatus`, `setWidget` and `setTitle` are sent fire-and-forget.
  - `custom()` returns `undefined`, and TUI-only methods are no-ops (`docs/rpc-extension-ui.md:1-25`). FROM-DOCS.

### Other behaviour

- `ctx.shutdown()` is a no-op in print mode (`docs/extensions.md:1259`). FROM-DOCS.
- JSON mode prints the session header first and then events. `turn_start`, `message_*`, `tool_execution_*`, `thinking_level_changed`, `compaction_*` and `auto_retry_*` appear in the stream (`docs/json.md`). FROM-DOCS. I saw no `model_changed` record in json.md's event list.

### CLI flags

`docs/cli.md`. FROM-DOCS.

**Model**
- `--model <pattern>`: exact or fuzzy. Accepts `provider/id` and an optional `:<thinking>` suffix, e.g. `--model sonnet:high`.
- `--provider <name>`: requires `--model`.
- `--thinking off|minimal|low|medium|high|xhigh|max`: overrides the suffix and is clamped.
- `--models <patterns>`: the scope for cycling.
- `--api-key`
- `--list-models [search]`

**Session**
- `-c/--continue`, `-r/--resume`
- `--session <path|id>`, `--session-id <id>` (opens it, or creates it)
- `--fork <path|id>`
- `--session-dir <dir>`: overrides `PI_CODING_AGENT_SESSION_DIR` and the `sessionDir` setting
- `--no-session`: in memory only
- `--agent-dir <dir>`: config, auth, models and default sessions; overrides `PI_CODING_AGENT_DIR`
- `-n/--name`

**Tools**
- `-t/--tools <list|+name,-name>`, `-xt/--exclude-tools`, `-nbt`, `-nt`

**Resources and prompts**
- `-e`, `-ne`, `--no-mcp`, `--skill`, `-ns`, `-nc` (no AGENTS.md or CLAUDE.md)
- `--system-prompt`, `--append-system-prompt`

**Trust and offline**
- `-a/--approve`, `-na/--no-approve`
- `--offline` (or `PI_OFFLINE=1`)

Extensions can add long flags (`pi.registerFlag`).

---

## Q11. Ecosystem

### `pi-jev-router` 0.5.0

Source: the npm tarball in `.../pi-src/npm-pi-jev-router-0.5.0/package/`. Metadata from `npm view`.

**Package facts**
- **Repo:** https://github.com/mejiasd3v/pi-jev-router. **License:** MIT. **Author:** MejiasDev.
- **Published:**
  - Created 2026-09-17. Versions 0.1.0 to 0.5.0; 0.5.0 published 2026-09-21T22:12:01Z.
  - Not updated since then, so it **predates Pi 0.99's virtual models**.
  - Published by GitHub Actions trusted publishing with an SLSA provenance attestation.
- **Requires:** Pi 0.85.1+ (README:10, 17; devDependency `@earendil-works/pi-coding-agent@0.85.1`) and Node 22.19+.
- **Dependencies:** `ai@7.0.105` (Vercel AI SDK) and `zod@4.6.5`. Peer dependencies on `pi-ai` and `pi-coding-agent` at `"*"`, optional.
- **Manifest:** `pi.extensions: ["./index.ts"]`.

All VERIFIED.

**What it does** (README:13, 122-129; VENDOR CLAIM, consistent with the code):
- Tagline: "Choose once. Stay pinned."
- On the first main request of a session, Jev chooses one model **and** one reasoning effort from a configured list. The default list is `openai-codex/gpt-5.6-luna` (max), `gpt-5.6-sol` (auto) and `gpt-6-astra` (xhigh), with Astra as the fallback (index.ts 53-72).
- That choice is **pinned for the whole session**.
- After that it only "monitors" and suggests a `/fork` to another model. It never switches by itself (README:125).
- Opt-in extras:
  - Adaptive effort for `openai-codex/gpt-6-astra` through OpenAI `configuration_update` items (README:77-96; index.ts 170-197, 475-533).
  - Automatic skill loading (README:100-112).

**How it calls Jev** (VERIFIED):
- Through the Vercel AI Gateway with the `ai` SDK: `createGateway({apiKey}).evaluationModel("typesafe-ai/jev")` and `experimental_evaluate({model, state:{messages}, questions:{route:{type:"choice", instructions, criteria}}, abortSignal, maxRetries:0})` (index.ts 17, 584-626).
- The key comes from Pi's `vercel-ai-gateway` provider auth: `ctx.modelRegistry.getProviderAuth("vercel-ai-gateway")`, filled by `/login vercel-ai-gateway` or `AI_GATEWAY_API_KEY`.
- It does **not** use `ctx.modelRegistry.classify()`.
- Limits: a 28,000-byte request budget, up to 8 chunks (2 at a time), and 5 s timeouts × 3 attempts (index.ts 24-31, 593-633).
- Cost estimate: `inputTokens × $0.042/M` (673). It is shown only in `/jev`, not added to Pi's totals (README:137).

**Code structure.** One 805-line `index.ts`, plus README, LICENSE, `package.json` and a logo. The tests (`index.test.mjs`) are not in the tarball.

**Pi hooks it uses** (VERIFIED):
- **Routing:** `pi.registerProvider("auto", {api:"jev-router", models:[{id:"jev", ...}], streamSimple: streamRouter})` (441-460). This is a **proxy provider**: the user selects `auto/jev`, and its `streamSimple` picks the target and then calls `ctx.modelRegistry.getProvider(target.provider).streamSimple(target, context, {...options, apiKey, headers, reasoning})` (688-756).
- **Payload rewrite:** it wraps `options.onPayload` rather than using the `before_provider_request` event (715-733).
- **Events:**
  - `pi.on("before_agent_start")`: skill list
  - `pi.on("context")`: skill injection
  - `pi.on("session_start")`: rebuild pins from custom entries, re-register the provider, `pi.setModel(refreshed)`
  - `pi.on("model_select")`, `pi.on("session_tree")`: status
  - `pi.on("session_shutdown")` (lines 363-435, 759-791)
- **Command:** `pi.registerCommand("jev")`.
- **Entries:** `pi.appendEntry` with `jev-pin`, `jev-route`, `jev-monitor`, `jev-suggestion`, `jev-effort` and `jev-skills`.
- **UI:** `ctx.ui.setStatus("jev-router", ...)`, `ctx.ui.notify`.
- **It does not use** `registerVirtualModel`, `pi.setModel` for routing, or the `before_provider_request` event.

### Pi's own example, `examples/extensions/jev-router.ts` (1.8.0, 113 lines)

VERIFIED.
- Registers the virtual model `jev/auto` with `pi.registerVirtualModel`.
- **Planning model:** Jev, called through `ctx.modelRegistry.findOfType("classifier","typesafe","jev-latest")` and `ctx.modelRegistry.classify(...)`, rates the first prompt. If P(complex) ≥ 0.5 it plans on `gpt-5.6-sol`; otherwise on `gpt-5.6-terra` (61-88).
- **Switch:** after the first successful `edit` or `write` in a turn, it switches once to `gpt-5.6-luna` (106-109).
- **State:** `{phase, model}` is router state.
- `direct` requests such as compaction go to Luna (100).
- Requires `TYPESAFE_API_KEY` and an OpenAI Codex login.

### Other open-source Pi routing extensions

**Method.**
- 18 queries to the npm registry search API, filtered to packages with the `pi-package` or `pi-extension` keyword and router-like text. Then `npm view time.created` for each match (about 309 packages, not all of them model routers).
- `gh search repos/code`.
- Limits: npm search is ranked and capped at 250 per query, and GitHub search found little (mostly forks of Pi). **The list is not complete.**
- Descriptions are the packages' own npm text (VENDOR CLAIM). I did not read their source.

**First published on or after 2026-12-01:**

| Package | Created | Latest | License | Link | Description |
|---|---|---|---|---|---|
| `pi-task-router` | 2026-12-03 | 0.1.2 (12-04) | MIT | https://github.com/abix5/pi-task-router | "Pick the model and thinking level for each Pi task with a classifier: /route preview, pi-task-router/auto model, subagent-ready, optional quota-aware substitute" |
| `@patrick-lindemann/pi-subagent-tiers` | 2026-12-04 | 0.1.1 (12-07) | MIT | https://github.com/patrick-lindemann/pi-subagent-tiers | "Model tiers for Pi subagents: fast, balanced and strong, chosen per orchestrator provider" |

**Older packages with a release on or after 2026-12-01** (created date in brackets):

| Package (latest) | Created | Link | Description |
|---|---|---|---|
| `pi-weighted-model-router` 0.5.20 (12-07) | 05-27 | https://github.com/eiei114/pi-weighted-model-router | Weighted model/provider pools |
| `@oisin-ee/pi-tiers` 0.48.0 (12-07) | 10-21 | https://github.com/oisin-ee/dogsled | "Sticky virtual model tiers with quota-aware recovery" |
| `proper-llm-router` 1.1.4 (12-06) | 08-22 | https://github.com/sharaf-nassar/proper-pi-extensions | "Route each Pi session's first task to an appropriate model" |
| `pi-fusion-router` 0.8.0 (12-06) | 11-15 | https://github.com/onprs/Pi-Fusion | "Multi-model dynamic router ... powered by native decision classifiers" |
| `@caph42/pi-jev-router` 4.0.0 (12-06) | 10-04 | https://github.com/Caph-dev/pi-jev-router | "Virtual model routing ... sticky adaptive and fixed strategies, cross-provider slots, per-slot thinking levels" |
| `@zhushanwen/pi-provider-aggregation` 0.2.6 (12-06) | 11-07 | https://www.npmjs.com/package/@zhushanwen/pi-provider-aggregation | One virtual model over several endpoints, routed by time window, quota or retry |
| `pi-router` 0.7.0 (12-05) | 06-14 | https://github.com/jiangge/pi-router | Failover, circuit breaker, observability |
| `pi-scheduled-router` 0.1.17 (12-05) | 06-06 | https://github.com/eiei114/pi-scheduled-router | Time-of-day model switching |
| `@tduyng/pi-prewalk` 0.0.7 (12-04) | 11-02 | https://gitlab.com/tduyng/pi-agent | "Plan on the frontier model, execute on the cheap one. The session model swaps the moment the first edit lands." |
| `@yeliu84/pi-model-router` 0.5.9 (12-03) | 04-13 | https://github.com/yeliu84/pi-model-router | Per-turn tier switching by complexity, budget and phase |
| `@anierbeck/pi-model-dynamic-router` 2.0.1 (12-03) | 06-27 | https://github.com/ANierbeck/pi-model-dynamic-router | Per-prompt classification (Laya or an LLM chain), cheapest good-enough model |
| `pi-rector` 0.2.2 (12-03) | 11-15 | https://github.com/tonyputi/pi-rector | Subscription-aware virtual models |
| `@nredd/pi-subscription-router` 0.7.0 (12-03) | 10-18 | https://github.com/nredd/pi-harness | Virtual models across subscription quotas |
| `@vasanthsaravanan/pi-subagent-cascade` 0.2.6 (12-02) | 11-27 | https://github.com/VasanthSaravanann/pi-subagent-cascade | Cheap-to-frontier sub-agent escalation, JSONL cost ledger |
| `@cloudflare/aig-pi-extension` 2026.12.4 (12-03) | | https://www.npmjs.com/package/@cloudflare/aig-pi-extension | Cloudflare AI Gateway Smart Router support |

**Other notable routers (November):**

| Package | Link |
|---|---|
| `pi-jev-model-router` 0.12.1 | https://github.com/da-vinci-noob/pi-jev-model-router |
| `pi-jev-router-pro` 0.1.3 | https://github.com/01Joseph-Hwang10/pi-jev-router-pro |
| `@smg1024/jev-router` 0.1.3 | https://github.com/smg1024/jev-router |
| `pi-multi-model-router` 0.1.0 | https://github.com/teknologist/pi-multi-model-router |
| `pi-auto-route` 1.3.3 | https://github.com/rzph/pi-auto-route |
| `pi-shift-router` 1.10.0 | https://github.com/green-dalii/pi-shift-router |
| `@alexeiled/pi-model-router` 0.25.0 | https://github.com/alexei-led/pi-model-router |
| `@ejstembler/pi-classifier-router` 1.5.1 | https://gitlab.com/ejstembler/pi-classifier-router |
| `pi-jewter` 0.3.6 | https://github.com/bobuk/pi-jewter |
| `@underactive/pi-topping-routesense` 0.2.0 | https://github.com/underactive/pi-topping-routesense |
| `@reasoning-router/pi` 0.2.2 (adaptive per-step effort) | https://github.com/robertn702/reasoning-router |
| `pi-better-model-router` 0.1.4 (price-aware) | https://github.com/1aboveio/pi-better-harness |
| `pi-auto-model` 0.9.2 | https://github.com/nickpkg/pi-auto-model |
| `pi-smart-router` 1.5.0 | https://github.com/beettlle/pi-smart-router |
| `@kdejaeger/pi-model-router` 0.6.0 | https://github.com/kdejaeger/pi-model-router |
| `pi-github-copilot-auto` 0.5.0 | https://github.com/FabriBorgobello/pi-github-copilot-auto |

Raw search lists are in `.../scratchpad/npm-search-routers2.txt`. Creation dates are in `.../scratchpad/npm-created/`.

---

## Q12. Running Pi in a container

Source: CA `docs/containerization.md` (183 lines). FROM-DOCS.

**There is no official Pi image** on a registry. The docs give a sample `Dockerfile.pi` (38-48):

```dockerfile
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash ca-certificates git ripgrep && rm -rf /var/lib/apt/lists/*
RUN npm install -g --ignore-scripts @earendil-works/pi-coding-agent
WORKDIR /workspace
ENTRYPOINT ["pi"]
```

Run it with `docker run --rm -it -e ANTHROPIC_API_KEY -v "$PWD:/workspace" -v pi-agent-home:/root/.pi/agent pi-sandbox`.
- "Do not mount the host's `~/.pi/agent` unless the container should have access to your host Pi configuration and credentials" (70).
- Exposed environment variables, read-write mounts and the network all remain risks (18-28).

**Other options:**
- **Docker Sandboxes** (`sbx run --kit "docker.io/sbx/pi-kit:latest" pi`). The proxy keeps the real credential on the host. Don't run `/login` inside the sandbox. The kit is maintained by Docker in `github.com/docker/sbx-kits-contrib/tree/main/pi`, not by Earendil (84-119).
- **NVIDIA OpenShell** (`openshell sandbox create --name pi-sandbox --from pi -- pi`; 121-151).
- **Gondolin micro-VM extension** (`examples/extensions/gondolin/`). It isolates only the built-in tools and `!` commands, and commands inherit host env vars, so it is **not a credential boundary** (153-183).

**Where extensions run.** With whole-process isolation, extensions run inside the container. With Gondolin, other extension tools run on the host (16).

**Internal evals.** The repo's own Docker image, `packages/evals/docker/Dockerfile`, runs documentation-lift evals. Each run gets a new home, agent dir and workspace, as an unprivileged UID (`packages/evals/README.md:73-90`). It is not a published runtime image. VERIFIED that the file exists.

**Useful flags for a container:**
- `--agent-dir` or `PI_CODING_AGENT_DIR` for an isolated config
- `--session-dir`
- `--offline`
- `--no-approve`, or `-a` for project resources
- 1.7.0 removed install telemetry (CHANGELOG:81)

---

## Where the assignment's assumptions differ from the source

1. **Package and repo moved.** The CLI is `@earendil-works/pi-coding-agent` from https://github.com/earendil-works/pi. The `@mariozechner/*` packages stop at 0.73.1 and are deprecated. Old import names still resolve inside extensions.
2. **Pi has native per-request routing.** Pi 0.99.0+ has **virtual models** (`pi.registerVirtualModel`, `route(request, ctx)`, router state saved on the branch, `reason` user / continuation / retry / direct) and ships `examples/extensions/jev-router.ts`. The approach the assignment names (`pi.setModel` + `model_select` + `before_provider_request`) works, but it is the older, workaround route:
   - `setModel` writes `model_change` and `thinking_level_change` entries on every switch, resets the thinking level, and changes what the user sees as the selected model.
   - Routing state is not tied to the branch.
   - Cache warming won't follow routed requests.
3. **`before_provider_request` can't switch models.** It replaces the payload of a request whose model, provider, endpoint and auth are already fixed, and the event has no model field. The docs call it "mainly useful for debugging provider serialization and cache behavior". With Anthropic message threads (on by default for api.anthropic.com) and Codex WebSocket, the payload may hold only the new part of the conversation.
4. **`model_select` does not fire on session restore** or on virtual-model routing. The `"restore"` source exists in the type but is never emitted.
5. **The sub-agent example** spawns `pi --mode json -p --no-session` child processes, not in-process agents. Child usage is **not** added to the parent session; Pi 1.8.0's `pi.appendUsage()` is the fix, but the example doesn't use it. Children also load the user's global extensions.
6. **"Pi drops another model's thinking blocks after a switch" is confirmed** for 1.3.0+ (dropped, not turned into text), including signatures and encrypted or redacted reasoning. Two nuances:
   - A model's own earlier thinking is replayed if you route back to it.
   - On Claude 5.5 models, Anthropic may additionally drop blocks server-side through `drop_block`. Pi records that as an `anthropic_input_transformations` diagnostic.
7. **`ctx.compact()` aborts the current run**, so don't call it from inside a run hook.
8. **`pi-jev-router` 0.5.0 is not a per-request router.** It pins one model and effort per session, then only suggests forks. It predates virtual models, uses a proxy-provider pattern, and calls Jev through the Vercel AI Gateway, not `ctx.modelRegistry.classify()`.

## Unresolved

- **Q3 behaviour at runtime** (expected from the trace, not observed). Running the test in a sandbox would settle it.
- **Mixed histories on Claude 5.5.** Whether Anthropic accepts every mixed history (Claude, then GPT, then Claude mid-turn with tool calls and thinking enabled) with `drop_block`. Pi has no extra handling beyond `transformMessages`.
- **Catalog prices.** Whether the catalog matches the providers' current published prices. Pi derives them from models.dev, and I did not check them against provider pricing pages.
- **Ecosystem completeness.** Whether other routing extensions exist that npm search ranking or GitHub search missed.
- **Timing fields.** No built-in time-to-first-token field exists. The `after_provider_response` / `provider_stream_event` approach is my inference, not documented as a latency API.
