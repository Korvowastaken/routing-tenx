# Harbor research notes: Pi on SWE-rebench, plain and with a routing extension

Compiled 2026-12-07. This was research only. I installed and ran nothing: no Harbor, no Pi, no Docker. I read a shallow clone of the Harbor repo, the npm tarballs of Pi and pi-ai, a Harbor client wheel, a sample SWE-rebench task, and the public PyPI, npm and Harbor Hub APIs.

## 0. Snapshot, sources and tags

| Item | Version read | Source |
|---|---|---|
| Harbor (PyPI `harbor`) | 0.28.0 | Clone of `harbor-framework/harbor`, branch `main`, commit `88861296dea0a2271f063ccf2fb219b94c2fe284` (2026-12-04). `pyproject.toml` says 0.28.0. |
| Pi | `@earendil-works/pi-coding-agent` 1.8.0, the npm `latest` tag | `npm pack` |
| pi-ai | `@earendil-works/pi-ai` 1.8.0, a Pi dependency | `npm pack` |
| Harbor API client | `harbor_framework_client` 0.6.0 | wheel from `pip download --no-deps` |
| Dataset | `swe-rebench/swe-rebench-leaderboard`, revision 2 (v1.0.1, tag `latest`) | Harbor Hub API |

Local copies (all under `C:/Users/Komputa/AppData/Local/Temp/claude/6cf6065e91e8d4ed/5cfa8079-a454-4a66-a040-5be567500c16/scratchpad/harbor-src/`):
- `harbor/`: the Harbor clone.
- `pi-pkg/extracted/package/`: Pi 1.8.0.
- `pi-ai-pkg/extracted/package/`: pi-ai 1.8.0.
- `client-pkg/`: the API client.
- `task-sample/extracted/`: the task `BerriAI__litellm-14715`.
- `hub-data/`: Hub API responses (manifests and catalog).

How to read the citations:
- **Harbor paths** are relative to the repo root. Permalink pattern: `https://github.com/harbor-framework/harbor/blob/88861296dea0a2271f063ccf2fb219b94c2fe284/<path>#L<a>-L<b>`. `pi.py` means `src/harbor/agents/installed/pi.py`.
- **Pi paths** are relative to the Pi package root, e.g. `pi:docs/cli.md`.
- **Line numbers** with "~" are approximate to within a few lines.

Tags:
- **VERIFIED-IN-SOURCE**: read in code at the versions above. This also covers live primary data read directly: PyPI JSON, the npm registry and the Harbor Hub API.
- **FROM-DOCS**: stated in official docs and not checked in code. These are Harbor's `docs-mintlify/` at the same commit and Pi's bundled `docs/`. The published site is docs.harborframework.com, which is built from `docs-mintlify/`; I did not fetch it.
- **INFERRED**: my own conclusion.

The repo moved from `laude-institute/harbor` to `harbor-framework/harbor`, and GitHub redirects the old URL. `src/harbor/constants.py` still points the legacy registry at the laude-institute `registry.json`. The Hub is `https://hub.harborframework.com`. VERIFIED-IN-SOURCE.

---

## Q1. Current release, install, OS and Docker

| Fact | Version | Source | Tag |
|---|---|---|---|
| The PyPI name is `harbor`. The latest stable release is **0.28.0**, uploaded 2026-12-03T22:09:05Z. Earlier releases: 0.27.0 (2026-11-21) and 0.26.0 (2026-11-13). Daily dev builds also exist, e.g. `0.28.1.dev202612060729`. | 0.28.0 | https://pypi.org/pypi/harbor/json | VERIFIED-IN-SOURCE |
| The GitHub release v0.28.0 was published 2026-12-04T01:14:34Z. | 0.28.0 | https://github.com/harbor-framework/harbor/releases/tag/v0.28.0 | VERIFIED-IN-SOURCE |
| `requires-python = ">=3.12"`. The console script is `harbor = "harbor.cli.main:app"`. | 0.28.0 | `pyproject.toml:1-8` and `[project.scripts]` | VERIFIED-IN-SOURCE |
| Install with `uv tool install harbor` or `pip install harbor`. Nightly: `uv tool install --prerelease explicit 'harbor>=0.dev0'`. Cloud sandboxes need extras, e.g. `uv tool install "harbor[daytona]"`. | 0.28.0 | `docs-mintlify/getting-started/installation.mdx` | FROM-DOCS |
| The available extras include daytona, e2b, modal, runloop and cloud. The `smol` extra is Linux/macOS only. | 0.28.0 | `pyproject.toml` optional-dependencies | VERIFIED-IN-SOURCE |
| To pin: `uv tool install harbor==0.28.0`. | 0.28.0 | (standard uv/pip syntax) | INFERRED |
| Supported OS: PyPI lists no OS classifiers. The code has Windows-host paths: ProactorEventLoop on win32 (`src/harbor/cli/utils.py:~150-163`), CRLF line-ending fixes for uploads from Windows (`src/harbor/environments/docker/docker_unix.py:~181-195`), and Windows containers only on a Windows host (`docker.py:~950-965`). CI runs the non-runtime tests on ubuntu-26.04 and windows-2025, but the runtime (Docker) tests on Linux only. | 0.28.0 | `.github/workflows/pytest.yml` | VERIFIED-IN-SOURCE |
| Recommended host: x86_64 Linux, or WSL2 with Docker. macOS and native Windows probably work but are less tested end to end. | 0.28.0 | (from the CI matrix above) | INFERRED |
| Docker requirements: the default backend is `docker`. Preflight needs `docker` on PATH and a successful `docker info`; otherwise it exits with "Docker is not installed..." or "Docker daemon is not running". | 0.28.0 | `src/harbor/environments/docker/docker.py:184-202` | VERIFIED-IN-SOURCE |
| Environments are driven through docker compose (`_run_docker_compose_command`). With `--delete`, which is the default (`EnvironmentConfig.delete = True`), teardown runs `down --rmi local --volumes --remove-orphans`. | 0.28.0 | `docker.py:~748-765`, `docker.py:~1250-1258`, `src/harbor/models/trial/config.py:223` | VERIFIED-IN-SOURCE |
| So you need the Docker Compose v2 plugin, which Docker Desktop includes. `--rmi local` removes only the per-task built image, not the pulled `swerebench/...` base image, so prune base images yourself on big runs. | 0.28.0 | (from the teardown code above) | INFERRED |
| SWE-rebench task images are x86_64-only: `FROM swerebench/sweb.eval.x86_64.*`. On ARM hosts they run under emulation, if at all. | dataset rev 2 | sample `environment/Dockerfile` | VERIFIED-IN-SOURCE (image name); INFERRED (emulation impact) |

---

## Q2. Harbor's built-in Pi adapter (Harbor 0.28.0)

### 2.1 Identity, options and capabilities

**Class and name.**
- The adapter is `class Pi(BaseInstalledAgent)` in `src/harbor/agents/installed/pi.py:123`.
- `name()` returns `"pi"` (`pi.py:194-197`), from `AgentName.PI = "pi"` in `src/harbor/models/agent/name.py:38`.
- On the CLI you select it with `-a pi`.
- VERIFIED-IN-SOURCE.

**Capabilities** (`pi.py:124-131`): base_url, reasoning_effort, atif, resume, skills and mcp_servers. VERIFIED-IN-SOURCE.

**Options.** These come from `PiOptions(InstalledAgentOptions)` (`pi.py:94-120`) and `InstalledAgentOptions` (`src/harbor/agents/options.py:50-90`). Set them with `--ak key=value` or under `kwargs:` in a YAML config.

| Option | Meaning |
|---|---|
| `version` | npm version of Pi to install. Without it, Harbor installs `@latest`. |
| `skip_install` | Skip the install step. |
| `prompt_template_path` | Template for the task prompt. |
| `config` | Agent config. |
| `reasoning_effort` (alias `thinking`) | One of `off, minimal, low, medium, high, xhigh, max`. Rendered as `--thinking <level>` through a `Cli("--thinking")` annotation. `--effort <level>` on the CLI sets the same thing. |
| `model_api` | The Pi API type for custom endpoints. |
| `max_turns` | Needs Pi >= 0.35.0. Implemented with a generated extension at `/tmp/harbor-pi-agent/max-turns.ts`. |
| `max_output_tokens`, `context_window` | For custom endpoints. Added in v0.27.0 (`docs-mintlify/changelog.mdx:~59-62`). |

- Undeclared keys fail with "Unknown option", because the options model uses `extra="forbid"` (`src/harbor/agents/base.py:251-311`). VERIFIED-IN-SOURCE.
- The CHANGELOG notes that `thinking` is still accepted as an alias (`CHANGELOG.md:65`). FROM-DOCS.

### 2.2 Install (`pi.py:263-282`), VERIFIED-IN-SOURCE

```python
await self.ensure_system_dependencies(environment, ("curl",))
version_spec = f"@{install_version}" if install_version else "@latest"
package_name = self._package_name()
...
await self.exec_as_agent(
    environment,
    command=(
        "set -euo pipefail; "
        f"{nvm_node_install_snippet()} && "
        f"npm install -g --ignore-scripts {package_name}{version_spec}"
        f"{mcp_install} && "
        "pi --version"
    ),
)
```

**Node.** `nvm_node_install_snippet()` (`src/harbor/agents/installed/node_install.py:1-26`):
- curls the nvm v0.40.2 installer, then runs `nvm install 22 && nvm alias default 22`;
- needs `curl` and a glibc distro (not Alpine).

VERIFIED-IN-SOURCE.

**Package name** (`pi.py:46-66`, `pi.py:208-215`). VERIFIED-IN-SOURCE.
- `@earendil-works/pi-coding-agent` is the current name.
- Versions below 0.74.0 install `@mariozechner/pi-coding-agent` instead.
- The npm registry shows the `@mariozechner` 0.73.1 package as deprecated, and the `legacy-node20` tag points to 0.74.2.

**Node version for Pi 1.8.0.** Pi 1.8.0 declares `engines.node >=22.19.0` (`pi:package.json`). `nvm install 22` installs the newest 22.x, which satisfies that. INFERRED.

**Pin the version.** Without `--ak version=...`, every trial runs `npm install -g ...@latest`, so a Pi release during a long job would split it across versions. INFERRED from the code above.

**Install timing.** The install runs as the agent user inside the task container. The default agent-setup timeout is 360 s (`src/harbor/agents/base.py:65`, `DEFAULT_SETUP_TIMEOUT_SEC = 360.0`). VERIFIED-IN-SOURCE.

**Network.** The install needs network access from the container to raw.githubusercontent.com, nodejs.org and registry.npmjs.org. INFERRED from the commands.

### 2.3 The exact command (`pi.py:545-583`), VERIFIED-IN-SOURCE

```python
f'{instruction_shell_var}="${instruction_env_var}"; '
f"unset {instruction_env_var}; "
f". ~/.nvm/nvm.sh; "
f"mkdir -p {shlex.quote(str(session_dir))} && "
"{ status=$(exec 3>&1; { "
f"{prompt_pipe}"
f"{pi_env_prefix}pi --print --mode json "
f"--session-dir {shlex.quote(str(session_dir))} "
f"{resume_flag}"
f"{model_args}"
f"{extension_args}"
f"{cli_flags}"
f"{prompt_arg}"
'3>&- 2>&1; echo "$?" >&3; } | '
f"node -e {shlex.quote(_PI_LOG_FILTER)} 3>&- > {log_path}"
") || status=$?; "
'if [ "$status" != 0 ]; then '
f"tail -c 8192 {log_path} >&2; "
'exit "${status:-1}"; fi; }'
```

How the pieces are filled in:
- `session_dir = /logs/agent/pi/sessions` and `log_path = /logs/agent/pi.txt` (`pi.py:149-151`).
- The instruction travels in an environment variable and is piped to stdin (`printf "%s" "$var" | pi ...`) for Pi >= 0.47.0. Older versions get it as an argument. This keeps the instruction out of argv (`pi.py:545-555`).
- `_PI_LOG_FILTER` is a small node script that drops the `message_update` and `tool_execution_update` JSON lines (`pi.py:70-82`).

**Expanded example** for `-m anthropic/claude-sonnet-4-5 --effort medium`:

```
printf "%s" "$INSTR" | pi --print --mode json --session-dir /logs/agent/pi/sessions \
  --provider anthropic --model claude-sonnet-4-5 --thinking medium 2>&1 | node -e <filter> > /logs/agent/pi.txt
```

The unit tests assert `--print`, `--mode json`, `--session-dir /logs/agent/pi/sessions`, `--provider anthropic` and `--model claude-sonnet-4-5` (`tests/unit/agents/installed/test_pi.py:122-164`). VERIFIED-IN-SOURCE.

**Pi 1.8.0 still accepts these flags.** FROM-DOCS: `pi:docs/cli.md:43-73` covers `--print`, `--mode json`, `--provider`, `--model provider/id[:thinking]` and `--thinking`; `pi:docs/cli.md:88-110` covers `--session-dir`; `pi:docs/cli.md:192-200` covers `-e/--extension`.

### 2.4 How `--model` is mapped (`pi.py:476-527`; `src/harbor/agents/agent_auth_resolution.py:306-341`), VERIFIED-IN-SOURCE

```python
provider, model_id = self._parse_model_name(self.model_name)
access = self.model_connection
provider = access.provider or provider
...
provider_arg = (
    ""
    if provider is None or (self.skip_model_parsing and models_json is None)
    else f"--provider {shlex.quote(provider)} "
)
model_args = f"{provider_arg}--model {shlex.quote(model_id)} "
```

**Normal case.** `parse_model_name` calls LiteLLM `get_llm_provider(model=...)`.
- `anthropic/claude-sonnet-4-5` becomes `--provider anthropic --model claude-sonnet-4-5`.
- Aliases are normalised (`agent_auth_resolution.py:306-318`). For example, `bedrock/...` becomes `--provider amazon-bedrock` (test_pi.py:122-164).

**Unresolvable names.** If LiteLLM cannot resolve the name, Harbor returns `(None, name)` and passes only `--model <name>`.
- Example: `-m haiku` becomes `--model haiku` (test_pi.py:285-302).
- `agents/factory.py:~212-222` logs a warning and passes the name through unchanged.

**`--sm` (`--skip-model-parsing-and-provider-mapping`).**
- `parse_model_name` returns `("harbor-skip-parsing", name)` (`agent_auth_resolution.py:332-333`).
- No `--provider` is sent, and the whole string goes to `--model`.
- So `-m router/auto --sm` becomes `pi --model router/auto`, which Pi parses as provider `router`, id `auto` (`pi:docs/cli.md`). That is how you select a virtual model registered by an extension.
- The pass-through is VERIFIED-IN-SOURCE. Pi's interpretation is FROM-DOCS.

**Custom endpoint** (`--base-url URL`, or an `OPENAI_BASE_URL` / `OPENAI_API_BASE` in the host env).
- Harbor writes `models.json` with provider `harbor-endpoint` under `/tmp/harbor-pi-agent` and sets `PI_CODING_AGENT_DIR` to that directory (`pi.py:297-322`, `pi.py:495-508`).
- It needs `--ak model_api=<openai-completions|openai-responses|anthropic-messages|...>` unless the API format can be inferred. Otherwise it fails with "Pi custom endpoints require the model_api agent argument".
- With `--sm`, keep `OPENAI_BASE_URL` / `OPENAI_API_BASE` out of the host env. Pi's fallback base-URL names would otherwise switch it into custom-endpoint mode. INFERRED from `agent_auth_resolution.py:~700-750`.

### 2.5 Environment variables and keys forwarded, VERIFIED-IN-SOURCE

**The provider's key** (`agent_auth_resolution.py:56-304`, `agent_auth_resolution.py:582-836`). `resolve_model_connection` looks the key up in the host environment and forwards it into Pi's env under the provider's own variable name. The PROVIDERS table includes:

| Provider | Variables |
|---|---|
| anthropic | `ANTHROPIC_API_KEY` (base URL: `ANTHROPIC_BASE_URL`) |
| openai | `OPENAI_API_KEY` |
| openrouter | `OPENROUTER_API_KEY` |
| gemini | `GOOGLE_API_KEY` / `GEMINI_API_KEY` |
| amazon-bedrock | `AWS_BEARER_TOKEN_BEDROCK` plus `AWS_*` |

**Pi's own fallbacks.** If the provider has no key, Harbor falls back to Pi's agent-level names: `OPENAI_API_KEY` for the key and `OPENAI_BASE_URL` / `OPENAI_API_BASE` for the base URL (`pi.py:132-147`, MODEL_CONNECTION).

**Other forwarding rules.**
- `ANTHROPIC_OAUTH_TOKEN` is forwarded when the provider is anthropic (`pi.py:490-493`).
- `--api-key-name VAR` picks a different host variable (`agent_auth_resolution.py:~678-683`).
- Nothing else from the host env reaches Pi. Other variables must be passed with `--ae KEY=VALUE`; see Q3.

**Checking the mapping.** `harbor agent auth pi --json` prints the provider-to-env mapping (`docs-mintlify/agents/custom-agents.mdx`). FROM-DOCS.

### 2.6 What it logs, and whether it fills tokens and cost

**Files inside the container** (`/logs/agent`, which becomes `<trial>/agent/` on the host):
- `pi.txt`: the filtered `--mode json` event stream.
- `pi/sessions/<timestamp>_<id>.jsonl`: Pi's session file.
- Harbor also writes `trajectory.json` (ATIF-v1.7) into the host-side agent log directory after the run.

Sources: `pi.py:149-151`, `pi.py:585-626`, `pi.py:1117-1143`. VERIFIED-IN-SOURCE.

**Usage accounting** (`pi.py:585-626`), VERIFIED-IN-SOURCE:

```python
loaded = self._load_trajectory()
if loaded is not None:
    trajectory, accounting_metrics = loaded
    trajectory_path.write_text(format_trajectory_json(trajectory.to_json_dict()))
    context.n_input_tokens = sum(metrics.prompt_tokens or 0 for metrics in accounting_metrics)
    context.n_output_tokens = sum(metrics.completion_tokens or 0 for metrics in accounting_metrics)
    context.n_cache_tokens = sum(metrics.cached_tokens or 0 for metrics in accounting_metrics)
    costs = [metrics.cost_usd for metrics in accounting_metrics if metrics.cost_usd is not None]
    context.cost_usd = sum(costs) if costs else None
    return
self._populate_context_from_output(context)   # fallback: message_end events in pi.txt (pi.py:1158-1189)
```

**Which entries are counted** (`pi.py:666-691`). Only these session entries count:
- `compaction` and `branch_summary` entries (their `usage`);
- `message` entries whose role is `assistant` or `toolResult` (their `message.usage`).

**Pi `usage` entries are not counted.** These are cache-warming refreshes (`kind: "cache_warm"`) and anything an extension records with `pi.appendUsage`. Pi itself counts them toward session cost (`pi:docs/session-format.md:113-121`, `pi:docs/extensions.md:1701-1716`). VERIFIED-IN-SOURCE (Harbor side); FROM-DOCS (Pi side).

**Per-call conversion** (`pi.py:795-837`). VERIFIED-IN-SOURCE.
- `prompt_tokens = input + cacheRead + cacheWrite`
- `completion_tokens = output`
- `cached_tokens = cacheRead`
- `cost_usd = usage.cost.total` if > 0, else None
- `extra = {cache_write_tokens, reasoning_tokens, pi_total_tokens}`

**Where the cost comes from.** It is Pi's own price table (Pi's `usage.cost`). Harbor does not price tokens itself. VERIFIED-IN-SOURCE.

**ATIF steps** (`pi.py:1033-1055`). VERIFIED-IN-SOURCE.
- `step.timestamp` is the session entry's timestamp.
- `step.extra` holds provider, api, response_id, response_model and stop_reason.
- `step.model_name` comes from the latest `model_change` entry, which is the selected model. With a virtual router that is the virtual model, not the physical one.

**Per-model breakdown.** `model_usage` in the trial `result.json` is backfilled from `trajectory.json` (`src/harbor/trial/trial.py:~1196-1215`). VERIFIED-IN-SOURCE.

---

## Q3. Customising the adapter

### 3.1 Mechanisms

**`--ak key=value`** (also `--agent-kwarg`) becomes the adapter's options (`src/harbor/cli/jobs.py:~682`).
- Values are parsed as JSON first, then as `True`/`False`; anything else stays a string (`src/harbor/cli/utils.py:167-200`).
- So `version=1.8.0` stays a string, but `version=1.8` would become a float. Write `--ak 'version="1.8"'` for that case.
- VERIFIED-IN-SOURCE.

**Custom class: `-a module.path:ClassName`.**
- A name containing `:` is treated as an import path (`src/harbor/agents/factory.py:274-343`).
- It is loaded with plain `importlib.import_module` (`src/harbor/utils/import_path.py:9-27`).
- `--agent-import-path` still exists but is hidden and deprecated (`cli/jobs.py:606-630`). VERIFIED-IN-SOURCE.
- The docs say the module "must be importable from the Harbor process" (`docs-mintlify/agents/custom-agents.mdx`). FROM-DOCS.
- With `uv tool install harbor`, the tool venv does not see your directory. Use `PYTHONPATH=$PWD harbor run ...`, or `uv tool install harbor --with-editable ./my_agent_pkg`. INFERRED.

**Hooks on `BaseInstalledAgent`** (`src/harbor/agents/installed/base.py`):
- `install()` is abstract and is skipped when `skip_install` is set.
- `configure()` runs after install, even when install is skipped. It is the documented place for per-trial uploads.
- `setup()` creates `/installed-agent` as root (`base.py:1161-1214`).
- `build_cli_flags()` returns the flag string that Pi's command inserts (`base.py:901-903`). By default it renders the option fields that carry a `Cli(...)` annotation (`options.py:16-47`, `options.py:135-152`).
- `exec_as_root` and `exec_as_agent` are at `base.py:1104-1128`.
- `populate_context_post_run()` is at `agents/base.py:739-745`.
- Pi does not override `configure()`.
- VERIFIED-IN-SOURCE.

**Copying files.** VERIFIED-IN-SOURCE.
- `await environment.upload_file(source_path, target_path)` and `await environment.upload_dir(source_dir, target_dir)` (`src/harbor/environments/base.py:1192-1230`).
- `download_file` and `download_dir` sit alongside them.
- Precedent: `openhands_sdk.py:286-297` uploads a runner script to `/installed-agent` in `configure()`.

**Extra Pi CLI flags.** Override `build_cli_flags()`, or add fields with `Cli("--flag")` to a subclass of `PiOptions`.
- Harbor's own `-e` is `--env`, the sandbox type, not Pi's `-e/--extension`. The adapter has to add `--extension`.
- VERIFIED-IN-SOURCE.

**Extra environment variables.**
- `--ae KEY=VALUE` (`--agent-env`) is merged into the agent's install and run steps only (`environments/base.py:649-690`, `scoped_exec_env`; `trial.py:714-816`).
- Values may contain `${VAR}` or `${VAR:-default}`; these are expanded from the host env when the agent is created (`src/harbor/utils/env.py:162-192`, `factory.py:274-343`).
- `--ve` is the verifier's equivalent. `--ek` and `--env-file` cover the environment.
- VERIFIED-IN-SOURCE.
- Keep sandbox-provider keys such as `DAYTONA_API_KEY` in the Harbor process only (`docs-mintlify/jobs/environment-variables.mdx`). FROM-DOCS.

**New `--ak` keys need a new options model.** Subclass `PiOptions` and set `options_model` on the class. Pi binds its options with `options_model = PiOptions` and `options: PiOptions` (`pi.py:153-154`). VERIFIED-IN-SOURCE.

**Renaming the agent.** Overriding `name()` is safe. It changes `agent_info.name`, the job's `evals` key (`agent__model__dataset`, `src/harbor/models/job/result.py:65`) and the ATIF agent name. It does not change install behaviour. `AgentInfo.name` is a plain `str` (`models/trial/result.py:76-80`). VERIFIED-IN-SOURCE.

### 3.2 Pi-side facts the extension depends on (Pi 1.8.0)

**Loading.** FROM-DOCS (`pi:docs/cli.md:192-200`, `pi:docs/extensions.md:122-150`).
- `-e/--extension <path>` loads a `.ts`/`.js` file or a directory, and is repeatable.
- A directory needs an `index.ts`/`index.js`, or a `package.json` with a `pi.extensions` field.
- `-ne` turns off discovered, configured and built-in extensions, but explicit `-e` paths still load.
- TypeScript is loaded through jiti, so the extension needs no build step. INFERRED from Pi's deps and the examples.

**Hooks** (`pi:docs/extensions.md:715-786`, `pi:docs/extensions.md:846-931`). FROM-DOCS.
- `before_provider_request` fires right before each request is sent and may replace the payload.
- `after_provider_response` fires for each HTTP response, including retries and 4xx/5xx. On success it fires before the stream body is consumed. It does not fire on WebSocket transports.
- `provider_stream_event` fires for each raw stream event.
- `message_end` carries the final message.
- `turn_start` and `turn_end` mark turns.

**Virtual models** (`pi:docs/virtual-models.md:3-27`, `pi:docs/virtual-models.md:55-112`). FROM-DOCS.
- Register with `pi.registerVirtualModel({ provider, id, name, ..., route(request, ctx) })`.
- `route()` runs before every request and returns `{ model, thinkingLevel }`.
- The selection is recorded in `model_change` entries. Each assistant message names the physical provider and model.
- Example router: `pi:examples/extensions/jev-router.ts`.

**Usage records.** `pi.appendUsage({kind, provider, model, usage, note})` records usage that the messages do not carry, such as a router's classifier call (`pi:docs/extensions.md:1701-1716`). FROM-DOCS. Harbor ignores these records (Q2.6).

**Pi environment variables** (`pi:docs/environment-variables.md:81-88`). FROM-DOCS.
- `PI_CODING_AGENT_DIR` overrides the config directory (default `~/.pi/agent`).
- `PI_OFFLINE` turns off startup requests to pi.dev, both the version check and the model-catalog refresh.
- `PI_CACHE_RETENTION=long` turns on extended prompt caching.

**Settings** (`pi:docs/settings.md:24-26`). FROM-DOCS.
- `cacheWarming` is `"off" | "streaming" | "idle"`, default `"idle"`.
- It is a global setting only, read from `settings.json` in the agent dir.
- Warming can fire during active runs; its usage counts toward Pi's session totals.

### 3.3 Subclass sketch: install a local extension and point Pi at it

The sketch below is INFERRED; it is built only on the VERIFIED-IN-SOURCE hooks above and has not been run.

```python
# pi_ext_agent.py  (Harbor 0.28.0, Pi 1.8.0). Run with: -a pi_ext_agent:PiWithExtensions
import json
import shlex
from pathlib import Path
from typing import Any, override

from pydantic import Field

from harbor.agents.installed.pi import Pi, PiOptions
from harbor.environments.base import BaseEnvironment

REMOTE_EXT_ROOT = "/installed-agent/pi-extensions"


class PiExtOptions(PiOptions):
    # Host-side paths. No Cli(...) annotation, so they are not rendered as Pi flags.
    extension_paths: list[str] = Field(default_factory=list)
    # Optional: written to ~/.pi/agent/settings.json, e.g. --ak 'pi_settings={"cacheWarming":"off"}'
    # (--ak values are JSON-decoded, so this arrives as a dict)
    pi_settings: dict[str, Any] | None = None


class PiWithExtensions(Pi):
    options_model = PiExtOptions
    options: PiExtOptions

    @staticmethod
    @override
    def name() -> str:
        return "pi-ext"  # optional; keeps result keys distinct from the stock "pi"

    def _remote_paths(self) -> list[str]:
        return [f"{REMOTE_EXT_ROOT}/{Path(p).name}" for p in self.options.extension_paths]

    @override
    async def configure(self, environment: BaseEnvironment) -> None:
        await super().configure(environment)
        await self.exec_as_root(environment, command=f"mkdir -p {REMOTE_EXT_ROOT}")
        for host_path, remote in zip(self.options.extension_paths, self._remote_paths()):
            p = Path(host_path).expanduser().resolve()
            if p.is_dir():
                await environment.upload_dir(p, remote)
            else:
                await environment.upload_file(p, remote)
        await self.exec_as_root(environment, command=f"chmod -R a+rX {REMOTE_EXT_ROOT}")
        if self.options.pi_settings:
            await self.exec_as_agent(
                environment,
                command="mkdir -p ~/.pi/agent && printf '%s' "
                + shlex.quote(json.dumps(self.options.pi_settings))
                + " > ~/.pi/agent/settings.json",
            )
        # If an extension has npm dependencies, install them here, e.g.:
        # await self.exec_as_agent(environment, command=f". ~/.nvm/nvm.sh; cd {REMOTE_EXT_ROOT}/<dir> && npm ci --omit=dev")

    @override
    def build_cli_flags(self) -> str:
        flags = super().build_cli_flags()  # keeps --thinking etc.
        ext = " ".join(f"--extension {shlex.quote(r)}" for r in self._remote_paths())
        return " ".join(part for part in (flags, ext) if part)
```

Notes on the sketch:
- If you use a custom endpoint or MCP servers, Harbor sets `PI_CODING_AGENT_DIR=/tmp/harbor-pi-agent` (`pi.py:495-508`). In that case write `settings.json` there instead. VERIFIED-IN-SOURCE (the env prefix); INFERRED (the settings location follows from Pi's docs).
- Do not write traces into `/logs/agent/pi/sessions/`. Harbor reads the newest `*.jsonl` in that directory as the session file (`pi.py:585-626`). VERIFIED-IN-SOURCE.

### 3.4 Minimal tracing extension (per-call latency, physical model, usage)

Also INFERRED, built on the FROM-DOCS Pi APIs above and the `pi:examples/extensions/provider-payload.ts` pattern.

```ts
// pi-trace/index.ts
import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const out = process.env.PI_TRACE_PATH ?? "/logs/agent/pi-trace.jsonl";
  const write = (rec: Record<string, unknown>) =>
    appendFileSync(out, JSON.stringify({ t_ms: Date.now(), ...rec }) + "\n"); // sync append: survives kill/timeout
  let call = 0, reqAt = 0, firstRespAt = 0;

  pi.on("before_provider_request", () => {
    call += 1; reqAt = Date.now(); firstRespAt = 0;
    write({ ev: "request", call });
  });
  pi.on("after_provider_response", (e) => {
    if (!firstRespAt) firstRespAt = Date.now();
    write({ ev: "response", call, status: e.status });
  });
  pi.on("message_end", (e) => {
    const m: any = e.message;
    if (m.role !== "assistant") return;
    write({
      ev: "call_end", call,
      provider: m.provider, model: m.model, response_model: m.responseModel,
      stop_reason: m.stopReason, usage: m.usage,
      ttfb_ms: firstRespAt && reqAt ? firstRespAt - reqAt : null, // time to response headers
      total_ms: Date.now() - m.timestamp,                         // message object created -> message_end
    });
  });
}
```

- Load it in both arms so latency is measured the same way: plain = trace only; routed = trace plus router.
- The router extension can add its own records (route decision, classifier latency and cost) to the same file.
- If the router calls a classifier model, record that call with `pi.appendUsage` and in the trace. Harbor's `cost_usd` will not include it either way.

---

## Q4. SWE-rebench in Harbor

### 4.1 Datasets on the Harbor Hub (live API, 2026-12-07)

**API details.**
- Base URL: `https://api.harborframework.com/functions/v1/api` (client `harbor_client/validation.py:28`).
- Header: `Harbor-API-Version: 2026-12-03`.
- Endpoints:
  - `/v1/packages/{org}/{name}/versions/{ref}/manifest`
  - `/v1/packages/{org}/{name}/versions`
  - `/v1/packages/versions?type=dataset`
- Public datasets need no auth.
- VERIFIED-IN-SOURCE.

**Main dataset: `swe-rebench/swe-rebench-leaderboard`.** VERIFIED-IN-SOURCE (API manifest and versions).

| Revision | Version | Content hash | Notes |
|---|---|---|---|
| 1 | v1.0.0 | `c90d77...` | Published 2026-06-25. |
| 2 | v1.0.1 | `ebe7444e313a0d8db94fa541139826eaebe2b0abcd4900c6f73e750494910dca` | Tag `latest`. |

- Revision 2 contains **860 tasks** from **421 repositories**, all Python.
- Page: https://hub.harborframework.com/datasets/swe-rebench/swe-rebench-leaderboard/latest. The page is JavaScript-rendered, so I verified its data through the API instead.
- API manifest: https://api.harborframework.com/functions/v1/api/v1/packages/swe-rebench/swe-rebench-leaderboard/versions/latest/manifest

**Version refs.** VERIFIED-IN-SOURCE (`src/harbor/models/package/version_ref.py:49-72`; checked against the live API).
- Refs can be `latest`, a revision number (`2`), a tag or `sha256:<digest>`.
- A semver string is not a ref: `@1.0.1` is parsed as a tag and returns 404.
- Pin with `@2` or `@sha256:...`.

**Other SWE-rebench datasets on the Hub,** all in a personal org (VERIFIED-IN-SOURCE, API catalog):
- `ibragim-badertdinov/swe-rebench-07-2026`: 111 tasks, multi-language, v4.0.0 `latest`, 1 CPU / 4 GB / 10 GB.
- `ibragim-badertdinov/swe-rebench-v2.1-rl`: 21,272 tasks.
- `ibragim-badertdinov/hard12`.
- Assorted openthoughts "tasktrove" sets and a withmartian Clojure set.
- The in-repo legacy registry and adapters have no SWE-rebench entry. VERIFIED-IN-SOURCE (grep of `registry.json` and the adapters).

**Upstream.**
- Paper: arXiv 2505.20411.
- Hugging Face: `nebius/SWE-rebench` and `nebius/SWE-rebench-leaderboard`.
- Leaderboard: swe-rebench.com.
- Each `task.toml` records its source, e.g. `source = "nebius/SWE-rebench-leaderboard::test/BerriAI__litellm-14715"`. VERIFIED-IN-SOURCE (sample task).

### 4.2 Task ids and selecting a list

**Id format.**
- Ids look like `swe-rebench/<owner>__<repo>-<n>`, e.g. `swe-rebench/BerriAI__litellm-14715`.
- `PackageTaskId.get_name()` returns `org/name` (`src/harbor/models/task/id.py:64-65`).
- Trial directory names are `<task-name[:32]>__<7 random chars>` (`src/harbor/models/trial/config.py:603-606`).
- VERIFIED-IN-SOURCE.

**Filters** (`cli/jobs.py:1228-1266`; `src/harbor/models/job/config.py:125-158`). VERIFIED-IN-SOURCE.
- `-i/--include-task-name <glob>` and `-x/--exclude-task-name <glob>` are both repeatable. They use `fnmatch` against the task name.
- With `-d` the name includes the org prefix, so write `-i 'swe-rebench/BerriAI__litellm-14715'` or `-i '*BerriAI__litellm-14715'`.
- `-l/--n-tasks N` keeps the first N tasks after filtering.
- `-t/--task org/name[@ref]` runs a single registry task.

**Dataset spec.** `-d org/name@ref` becomes `{name, ref: ref or "latest", task_names, exclude_task_names, n_tasks}` (`cli/jobs.py:2008-2024`). In YAML: `datasets: [{name: ..., ref: "2", task_names: [...]}]`. VERIFIED-IN-SOURCE.

**Local copies.**
- `harbor dataset download swe-rebench/swe-rebench-leaderboard@2 -o ./tasks` exports tasks as `<dir>/<dataset-name>/<task-name>/` (`src/harbor/cli/datasets.py:218-300`). VERIFIED-IN-SOURCE (options).
- Then `harbor run -p ./tasks/<dataset-name> ...`.
- Local task names are directory names without the org prefix (`LocalTaskId.get_name()`, `id.py:48-49`). VERIFIED-IN-SOURCE.

### 4.3 Verification, resources and images

**Verification** (sample `tests/test.sh`). VERIFIED-IN-SOURCE (one task inspected; the pattern is presumably uniform, INFERRED). In order:
1. Write `0` to `/logs/verifier/reward.txt`.
2. Check out the test files at the base commit and apply the test patch.
3. Activate the conda `testbed`.
4. Run `pytest ... -rA ... || true`.
5. Restore the test files.
6. Run `/tests/parser.py` with `tests/config.json` (repo, instance_id, base_commit, patch, ...).
7. Write `1` if the parser exits 0.

The reward is binary.

**Reading the reward.** Harbor reads `reward.json` if present, else `reward.txt`, which becomes `{"reward": float}`. If neither exists it raises `RewardFileNotFoundError` (`src/harbor/verifier/verifier.py:69-120`, `verifier.py:198-320`). VERIFIED-IN-SOURCE.

**Verifier mode.** A task with no separate verifier environment runs in SHARED mode: the verifier uses the same container after the agent (`src/harbor/models/task/verifier_mode.py:15-31`). VERIFIED-IN-SOURCE.
- The docs label "Separate verifier" as the default (`docs-mintlify/jobs/environment-variables.mdx`), which conflicts with the code. FROM-DOCS vs code.

**Resources and timeouts, all 860 tasks (rev 2).** VERIFIED-IN-SOURCE (manifest scan).

| Task group | CPU | RAM | Disk | Agent timeout | Verifier timeout |
|---|---|---|---|---|---|
| 850 tasks | 1 | 8 GB | 16 GB | 3000 s | 3000 s |
| 10 tasks | 2 | 16 GB | 16 GB | 3000 s | 3000 s; 6000 s for 4 of them |

The environment build timeout is 1800 s for every task.

**Images.**
- `environment/Dockerfile` is `FROM swerebench/sweb.eval.x86_64.<owner>_1776_<repo>-<n>:latest`. It then installs uv 0.7.13 and runs `mkdir -p /logs`.
- Compressed sizes on Docker Hub, from a sample of 14 real tasks: median about 1.7 GB, range 1.3 to 10.6 GB.
- VERIFIED-IN-SOURCE (Docker Hub API for the sample).
- Uncompressed sizes were not measured. Expect several hundred GB of base images for a full run unless you prune between batches. INFERRED.

**Runtime per task.** Not found in any source. The hard ceiling is about 3000 s agent + 3000 s verifier + 1800 s build + 360 s agent setup. UNRESOLVED.

**Known issues found.**
- The `-i` filters need the org prefix (Q4.2).
- `@1.0.1` returns 404.
- Images are amd64 only and large.
- Pi's in-container install needs network access and must finish within 360 s.
- Harbor drops trials with invalid rewards from the mean (Q7).
- I found no SWE-rebench-specific bug reports in the repo or docs. GitHub issues were not reviewed exhaustively.

---

## Q5. Execution options (Harbor 0.28.0)

**Concurrency.** VERIFIED-IN-SOURCE.
- `-n/--n-concurrent` defaults to 4 (`JobConfig.n_concurrent_trials = 4`, `models/job/config.py:503-600`; `cli/jobs.py:552`).
- `--n-concurrent-agents` caps concurrency per agent, local runs only (`cli/jobs.py:567-573`).
- `-k/--n-samples` sets the attempts per task, used for pass@k.

**Timeouts.** VERIFIED-IN-SOURCE.
- Each task's `task.toml` sets the base timeouts.
- `--timeout-multiplier` scales everything. Phase-specific multipliers override it: `--agent-timeout-multiplier`, `--verifier-timeout-multiplier`, `--agent-setup-timeout-multiplier` and `--environment-build-timeout-multiplier` (`cli/jobs.py:483-531`).
- YAML also accepts `agents[].override_timeout_sec`, `override_setup_timeout_sec` and `max_timeout_sec` (`models/trial/config.py:66-168`).
- The effective timeout is `min(base, max) * multiplier` (`trial/trial.py:696-705`, `trial.py:1740-1780`).
- An agent timeout raises `AgentTimeoutError`. Under the default policy that trial is still graded on its final repo state and the reward counts.

**Retries.** VERIFIED-IN-SOURCE (`cli/jobs.py:577-605`; `models/job/config.py:298-328`; `trial/queue.py:~190-210`).
- `-r/--max-retries` defaults to 0.
- `--retry-include` and `--retry-exclude` filter by exception type.
- Backoff is exponential: multiplier 1, minimum 1 s, maximum 60 s.
- A retried trial's directory is deleted with `shutil.rmtree` and the trial re-runs under the same name.
- The job totals still include the spend of retired attempts (`models/job/result.py:176-183`, `retire_attempt`).

**Error policy** (`src/harbor/models/trial/error_policy.py:33-126`). VERIFIED-IN-SOURCE.

| Policy | Error types |
|---|---|
| Retried; not graded | Infrastructure errors such as EnvironmentStartTimeoutError, SandboxBuildFailedError, AgentSetupTimeoutError, HealthcheckError and the out-of-memory errors |
| Retried; graded; reward invalid | ApiError, ApiRateLimitError, ApiInternalServerError, ApiOverloadedError, ApiConnectionClosedError, ApiResponseStalledError, UnknownApiError, NetworkConnectionError, ApiUsageLimitError and LiteLLM errors |
| Not retried; graded; reward invalid | UnsupportedModelParametersError, VerifierTimeoutError, RewardFileNotFoundError and others |
| Not retried; not graded | AgentAuthenticationError, ModelNotFoundError, CancelledError and others |
| Not retried; graded; reward valid | NonZeroAgentExitCodeError, AgentTimeoutError, ContextWindowExceededError, OutputTokenExceededError, AgentSafetyRefusalError |
| Unknown types | Retried; graded; reward valid |

- Harbor maps agent output to these error types with regexes, e.g. `rate.?limit` becomes ApiRateLimitError (`installed/base.py:503-645`). VERIFIED-IN-SOURCE.
- `override_error_policy` in a job config can change `should_retry`, `should_grade` and `has_valid_reward` for any exception type (`docs-mintlify/jobs/error-classification.mdx:48-64`, `docs-mintlify/jobs/configs.mdx:121-123`). FROM-DOCS.

**Sandbox backends: `-e/--env <type>`** (`src/harbor/models/environment_type.py:4-42`). VERIFIED-IN-SOURCE. The types are: docker (default), podman, apple-container, singularity, kata, sbx, daytona, e2b, modal, runloop, langsmith, ec2, gke, ack, openshift, novita, islo, tensorlake, cwsandbox, use-computer, cua-cloud, blaxel, opensandbox, beam, skypilot, hf-sandbox, hyperbrowser, vercel, runta, prime, mosaic, smol, sail, kernel, snowflake, boxd, superserve and aca-sandbox.

**Cloud backends** (`docs-mintlify/sandboxes/pre-integrated-sandboxes.mdx`). FROM-DOCS.
- Example: `harbor run -d ... -e daytona -n 32`.
- The docs say remote providers "free local resources and support higher concurrency".
- Each provider needs its extra installed and its key (e.g. `DAYTONA_API_KEY`) in the Harbor process env.
- Host-mounted logs work only on docker, podman, apple-container and singularity. Other backends download the logs.

**Other environment flags** (`cli/jobs.py`). VERIFIED-IN-SOURCE.
- `--force-build`, `--delete/--no-delete` and `--mounts`.
- Resource overrides: `--override-cpus`, `--override-memory-mb`, `--override-storage-mb` and `--override-gpus`.
- `--cpus` and `--memory` enforcement policies.

**Hosted jobs.** `--launch`, after `harbor auth login`, runs the job on Harbor Hub. Hosted jobs pause on cascading failures, back off on rate limits, and take secrets with `--one-off-secret NAME=VALUE` (`docs-mintlify/jobs/run-a-job.mdx:~160-185`). FROM-DOCS.

**Costs and free credits** for cloud sandboxes or Hub launches appear nowhere in the Harbor sources or docs I read. UNRESOLVED.

---

## Q6. Output layout (Harbor 0.28.0)

```
jobs/<job_name>/                       # -o/--jobs-dir (default "jobs"), --job-name (default YYYY-MM-DD__HH-MM-SS)
  config.json  lock.json  job.log  result.json
  <trial_name>/                        # <task-name[:32]>__<7 chars>
    config.json  lock.json  result.json  trial.log  exception.txt (on error)
    agent/                             # = /logs/agent in the sandbox
      pi.txt
      pi/sessions/<ts>_<id>.jsonl
      trajectory.json                  # ATIF-v1.7, written host-side by the adapter
      <anything else written under /logs/agent>, e.g. pi-trace.jsonl
    verifier/                          # = /logs/verifier
      reward.txt  test-stdout.txt ...
    artifacts/                         # /logs/artifacts and --artifact paths, manifest.json
```

Sources for the layout. VERIFIED-IN-SOURCE.
- `src/harbor/job.py:729-742` and `job.py:810-818`. The job `result.json` is written without `trial_results`.
- `src/harbor/models/trial/paths.py:11-312`. Its docstring says "results.json", but the property is `result.json`.

**Trial `result.json`** (`TrialResult`, `src/harbor/models/trial/result.py:93-191`). VERIFIED-IN-SOURCE.

| Field | Contents |
|---|---|
| `schema_version`, `id`, `task_name`, `trial_name`, `trial_uri`, `task_id`, `source`, `task_checksum`, `config` | Identity and configuration. |
| `agent_info` | `{name, version, model_info{name, provider}}`. |
| `agent_result` | AgentContext: `n_input_tokens` ("including cache"), `n_cache_tokens`, `n_output_tokens`, `cost_usd`, `model_usage`, `rollout_details`, `metadata` (`src/harbor/models/agent/context.py:21-52`). |
| `verifier_result` | `{rewards: {reward: 0 or 1}}`. |
| `verifier_environment_mode` | Shared or separate. |
| `exception_info` | `{exception_type, exception_message, exception_traceback, occurred_at, policy}`. |
| `started_at`, `finished_at` | Whole-trial timestamps. |
| `environment_setup`, `agent_setup`, `agent_execution`, `verifier` | Phase timings, each `{started_at, finished_at}` (`TimingInfo`, `result.py:21-25`, `result.py:121-126`). |
| `step_results` | Per-step results. |
| `reward_valid` | Computed, `result.py:142-144`. |

**Job `result.json`** (`models/job/result.py:15-41`, `result.py:273-287`). VERIFIED-IN-SOURCE.
- `stats` holds the progress counts.
- `stats.evals["<agent>__<model>__<dataset>"]` holds `n_trials`, `n_errors`, `metrics` (default `[{"mean": ...}]`), `pass_at_k`, `reward_stats` and `exception_stats`.
- `stats` also holds job totals: `n_input_tokens`, `n_cache_tokens`, `n_output_tokens` and `cost_usd`. These include retired attempts.

**When agent logs come back.** VERIFIED-IN-SOURCE (`trial/trial.py:818-860`, `trial.py:~1196-1215`; `trial/single_step.py`).
- On docker, podman, apple-container and singularity, `/logs/agent` is bind-mounted, so the files are on the host at once.
- Other backends call `download_dir` after the agent phase. `_sync_agent_output` runs in a `finally`, so this happens on timeouts and errors too.
- Then `populate_context_post_run` builds the trajectory and the tokens.
- Then `model_usage` is backfilled.
- `include_logs` and `exclude_logs` default to empty, which means everything is downloaded (`models/trial/config.py:150-165`).

**Where an extension should write a JSONL trace.**
- Write under `/logs/agent/`, e.g. `/logs/agent/pi-trace.jsonl`. It arrives at `<trial>/agent/pi-trace.jsonl`. VERIFIED-IN-SOURCE (the mechanism).
- Append one JSON object per line with a synchronous append. Lines written before a kill then survive. INFERRED.
- Keep the trace out of `/logs/agent/pi/sessions/`, which Harbor reads as the session (Q3.3).
- Another route is `--artifact /some/path`, which saves to `<trial>/artifacts/<path>`. The automatic `/logs/artifacts` collection is slated for removal (`docs-mintlify/jobs/artifact-collection.mdx`). FROM-DOCS.

---

## Q7. What Harbor computes itself

| Metric | Does Harbor report it? | Where | Tag |
|---|---|---|---|
| Pass/fail per trial | Yes | `verifier_result.rewards.reward` | VERIFIED-IN-SOURCE |
| Pass rate per job | Yes, as `stats.evals[k].metrics[0].mean`, with pass@k when `-k > 1` | `job.py:~1197-1234`; `src/harbor/metrics/mean.py`; `src/harbor/metrics/base.py:14-35` | VERIFIED-IN-SOURCE |
| Tokens per trial | Yes: input (cache included), cache read, output | `agent_result.*` | VERIFIED-IN-SOURCE |
| Tokens per call | Yes, in ATIF `steps[].metrics` | `trajectory.json` | VERIFIED-IN-SOURCE |
| Cost | Yes, `agent_result.cost_usd`, taken from Pi's own pricing | `pi.py:795-837` | VERIFIED-IN-SOURCE |
| Cache-hit rate | No field; compute it from tokens | (none) | VERIFIED-IN-SOURCE (absence) |
| Per-call latency | No field in ATIF `Metrics` or `Step`; a grep for latency fields found nothing relevant | `src/harbor/models/trajectories/metrics.py:8-40`, `step.py:14-86` | VERIFIED-IN-SOURCE (absence) |
| Wall-clock time | Yes: trial start/finish plus the four phase timings | `result.json` | VERIFIED-IN-SOURCE |

**How the mean is computed.**
- Only trials with `reward_valid` enter the mean, and a None reward counts as 0.
- Trials that end with, say, an `ApiError` after retries are therefore left out of the denominator.
- For a pass rate over all attempted tasks, recompute it from the trial files and count missing or invalid rewards as failures.

**Gaps in Harbor's accounting.** VERIFIED-IN-SOURCE (Harbor side).
- Pi `usage` entries (cache warming, `appendUsage`) are missing from `cost_usd` and the token counts.
- With a virtual router, ATIF `step.model_name` and `model_usage` are keyed by the virtual model. The physical model of each call is only in the session JSONL (`message.provider`, `message.model`) and in `trajectory.json` `step.extra.response_model`.

---

## Q8. Viewing, summarising, resuming and retrying (Harbor 0.28.0)

**End-of-run summary.** `harbor run` (an alias of `harbor job start`) prints result tables at the end (`cli/jobs.py:355-411`; `src/harbor/cli/main.py:~186-190`). VERIFIED-IN-SOURCE.

**`harbor view <jobs-dir>`** (e.g. `harbor view jobs`). VERIFIED-IN-SOURCE (`main.py:214-215`); FROM-DOCS (`docs-mintlify/results/view-job-results.mdx`).
- Starts a local web viewer on ports 8080-8089. `--port` overrides the port.
- Shows reward, cost, tokens, timing and the trajectory.

**`harbor analyze <trial-dir|job-dir>`** (`src/harbor/cli/analyze.py:~247-313`). VERIFIED-IN-SOURCE.
- This is an LLM judge, not a metrics summariser, and it spends tokens.
- Defaults: agent claude-code, model claude-haiku-4-5, rubrics reward_hacking and task_specification.
- Options: `--passing`, `--failing`, `-n` and `-l`.

**`harbor job summarize` was removed.** It now prints "Use 'harbor analyze <job-dir>' instead" (`cli/jobs.py:2725-2734`). VERIFIED-IN-SOURCE.

**`harbor job resume -p jobs/<job>`** (`-p/--job-path`; `-f/--filter-error-type`, repeatable, default `CancelledError`; `cli/jobs.py:2481-2723`). VERIFIED-IN-SOURCE.
- Before resuming it deletes trials that have the listed error types.
- It deletes trial directories that have no `result.json` (`job.py:~318-330`).
- It then runs whatever is missing.
- Example: `harbor job resume -p jobs/pi-plain -f ApiError -f AgentSetupTimeoutError`.

**`harbor job regrade <job-dir|hub-uuid> [-d dataset@ref | -p task-dir | -t task]`** (`cli/jobs.py:3004-3060`). VERIFIED-IN-SOURCE.
- Re-scores existing trials without re-running the agent.
- The source job is never modified.

**Hub commands.** `harbor job download <uuid>`, `harbor job share`, the `harbor hub ...` group, `--upload` and `--public/--private` (`cli/jobs.py`, `main.py:138-170`). VERIFIED-IN-SOURCE.

---

## Recipes

### (a) Plain Pi, pinned to one model, on a list of SWE-rebench task ids

```bash
# Host: x86_64 Linux or WSL2, Docker + compose v2 running, Python >= 3.12
uv tool install harbor==0.28.0
export ANTHROPIC_API_KEY=<key>      # the key for the provider in -m

harbor run \
  -d swe-rebench/swe-rebench-leaderboard@2 \
  -i 'swe-rebench/<owner>__<repo>-<n>' \
  -i 'swe-rebench/<owner2>__<repo2>-<n2>' \
  -a pi -m anthropic/<model-id> \
  --ak version=1.8.0 --effort medium \
  -n 4 -r 2 \
  -o jobs --job-name pi-plain-<date>
# Optional, identical in both arms:
#   --ae PI_OFFLINE=1               fixed bundled model catalog and prices; the model must be in Pi 1.8.0's catalog
#   --ae PI_CACHE_RETENTION=long    longer prompt caching where supported
```

For long id lists, use a YAML config (field names from `docs-mintlify/jobs/configs.mdx` and the config models; FROM-DOCS / VERIFIED-IN-SOURCE):

```yaml
# pi-plain.yaml   ->   harbor run -c pi-plain.yaml
job_name: pi-plain-<date>
jobs_dir: jobs
n_concurrent_trials: 4
retry: {max_retries: 2}
agents:
  - name: pi
    model_name: anthropic/<model-id>
    kwargs: {version: "1.8.0", reasoning_effort: medium}
datasets:
  - name: swe-rebench/swe-rebench-leaderboard
    ref: "2"
    task_names:
      - swe-rebench/<owner>__<repo>-<n>
      - swe-rebench/<owner2>__<repo2>-<n2>
```

Before a long run:
- **Smoke test:** `harbor run -t swe-rebench/BerriAI__litellm-14715 -a pi -m anthropic/<model-id> --ak version=1.8.0`.
- **Config check:** `--dry-run` validates the config without downloading tasks; `--print-config` prints it.

### (b) Custom adapter that loads an extension (router, plus the trace)

```bash
# ./pi_ext_agent.py (Q3.3), ./pi-trace/index.ts (Q3.4), ./pi-router/index.ts (your router)
export ANTHROPIC_API_KEY=<key>  OPENAI_API_KEY=<key>   # keys for every physical model the router may pick

PYTHONPATH=$PWD harbor run \
  -d swe-rebench/swe-rebench-leaderboard@2 \
  -i 'swe-rebench/<owner>__<repo>-<n>' \
  -a pi_ext_agent:PiWithExtensions \
  -m router/auto --sm \
  --ak version=1.8.0 --effort medium \
  --ak 'extension_paths=["/abs/path/pi-trace","/abs/path/pi-router"]' \
  --ak 'pi_settings={"cacheWarming":"off"}' \
  --ae ANTHROPIC_API_KEY='${ANTHROPIC_API_KEY}' \
  --ae OPENAI_API_KEY='${OPENAI_API_KEY}' \
  --ae PI_TRACE_PATH=/logs/agent/pi-trace.jsonl \
  -n 4 -r 2 -o jobs --job-name pi-router-<date>
```

Notes on (b):
- `--ak` values are JSON-decoded (`cli/utils.py:167-200`), so `extension_paths` arrives as a list and `pi_settings` as a dict. That is why the options model types them that way.
- `-m router/auto --sm` assumes the router registers a virtual model `router/auto`. If the extension routes some other way (e.g. rewriting the payload in `before_provider_request`), use a normal `-m <provider>/<model>` without `--sm`; Harbor then forwards that provider's key automatically.
- With `--sm`, Harbor forwards no provider key, which is why the keys are passed explicitly with `--ae`. INFERRED from `agent_auth_resolution.py:593-750`.
- The plain arm, measured the same way: the same command with `--ak 'extension_paths=["/abs/path/pi-trace"]'` and `-m anthropic/<model-id>` (no `--sm`).

### (c) Where each metric comes from

| Metric | Source per task (trial dir = `jobs/<job>/<trial>/`) | Tag |
|---|---|---|
| Pass (0/1) | `result.json` → `verifier_result.rewards.reward`. Treat a missing reward, or `reward_valid == false`, as a failure or an exclusion, and state which. | VERIFIED-IN-SOURCE |
| Pass rate | Recompute over trials: mean of the rewards above. Harbor's `stats.evals[k].metrics[0].mean` in the job `result.json` covers valid-reward trials only. | VERIFIED-IN-SOURCE |
| Input / output / cache tokens | `result.json` → `agent_result.n_input_tokens` (= input + cacheRead + cacheWrite), `n_cache_tokens` (= cacheRead) and `n_output_tokens`. Per call: `agent/trajectory.json` → `steps[].metrics.{prompt_tokens, completion_tokens, cached_tokens, extra.cache_write_tokens, extra.reasoning_tokens}`. | VERIFIED-IN-SOURCE |
| Cost | `agent_result.cost_usd`, which is Pi's own `usage.cost.total` summed. Add `usage` entries from `agent/pi/sessions/*.jsonl` if cache warming or `appendUsage` is on. The job's true spend including retries is the job `result.json` `stats.cost_usd`. | VERIFIED-IN-SOURCE |
| Cache-hit rate | Compute `n_cache_tokens / n_input_tokens` per task, or `cached_tokens / prompt_tokens` per call. You may also want `cacheWrite` (in `extra.cache_write_tokens`) to show cache-creation cost. | INFERRED formula |
| Per-call latency, plain Pi with no extension | Session JSONL `agent/pi/sessions/*.jsonl`: for each `{"type":"message","message":{"role":"assistant",...}}`, latency ≈ `Date.parse(entry.timestamp) − entry.message.timestamp` (ms). See the next table for why. | VERIFIED-IN-SOURCE (timestamps); INFERRED (interpretation) |
| Per-call latency, detailed (TTFB, router overhead) | The extension trace `agent/pi-trace.jsonl` (Q3.4): `ttfb_ms` (before_provider_request → first after_provider_response) and `total_ms`. | INFERRED (design on FROM-DOCS hooks) |
| Physical model per call | Session JSONL assistant `message.provider` / `message.model`, the trace, or ATIF `step.extra.response_model`. Not `step.model_name`. | VERIFIED-IN-SOURCE |
| Wall-clock time | `result.json` → `finished_at − started_at` (whole trial). Phases: `environment_setup`, `agent_setup`, `agent_execution` and `verifier`, each `{started_at, finished_at}`. Use `agent_execution` for "agent time". | VERIFIED-IN-SOURCE |

Why the session-JSONL latency formula works:

| Step | What happens | Source |
|---|---|---|
| Message creation | Each provider in pi-ai 1.8.0 creates the assistant message object with `timestamp: Date.now()` before it sends the request, including the request's retry loop. | `pi-ai:dist/api/anthropic-messages.js:462-522`; same pattern in `pi-ai:dist/api/openai-completions.js:~97` and the other providers |
| Persisting | Pi persists the message on `message_end` (`appendMessage`), stamping the entry with `new Date().toISOString()`. | `pi:dist/core/agent-session.js:827-843`; `pi:dist/bundle/chunks/chunk-F5RK6SS3.js:533` |

So the difference is the time from request start to stream end, plus any `message_end` extension handlers, because extensions run before persistence.

Post-processing sketch, run with `python -I summarize.py jobs/<job>` (INFERRED; field names VERIFIED-IN-SOURCE):

```python
import glob, json, os, sys
from datetime import datetime

def iso(s): return datetime.fromisoformat(s.replace("Z", "+00:00"))
def span(t): return (iso(t["finished_at"]) - iso(t["started_at"])).total_seconds() if t and t.get("started_at") and t.get("finished_at") else None

rows = []
for rp in sorted(glob.glob(os.path.join(sys.argv[1], "*", "result.json"))):
    r = json.load(open(rp, encoding="utf-8")); tdir = os.path.dirname(rp)
    ar = r.get("agent_result") or {}
    reward = ((r.get("verifier_result") or {}).get("rewards") or {}).get("reward")
    lat, models, extra_cost = [], {}, 0.0
    for sp in glob.glob(os.path.join(tdir, "agent", "pi", "sessions", "*.jsonl")):
        for line in open(sp, encoding="utf-8"):
            e = json.loads(line)
            m = e.get("message") or {}
            if e.get("type") == "message" and m.get("role") == "assistant":
                lat.append(iso(e["timestamp"]).timestamp() * 1000 - m["timestamp"])
                k = f'{m.get("provider")}/{m.get("model")}'; models[k] = models.get(k, 0) + 1
            elif e.get("type") == "usage":
                extra_cost += ((e.get("usage") or {}).get("cost") or {}).get("total") or 0.0
    n_in, n_cache = ar.get("n_input_tokens") or 0, ar.get("n_cache_tokens") or 0
    rows.append({
        "task": r["task_name"], "reward": reward, "reward_valid": r.get("reward_valid"),
        "error": (r.get("exception_info") or {}).get("exception_type"),
        "in": n_in, "cache": n_cache, "out": ar.get("n_output_tokens"),
        "cache_hit": n_cache / n_in if n_in else None,
        "cost": (ar.get("cost_usd") or 0.0) + extra_cost,
        "calls": len(lat), "lat_ms_median": sorted(lat)[len(lat) // 2] if lat else None,
        "models": models, "wall_s": span({"started_at": r.get("started_at"), "finished_at": r.get("finished_at")}),
        "agent_s": span(r.get("agent_execution")),
    })
print(json.dumps(rows, indent=1))
print("pass rate (missing = fail):", sum((x["reward"] or 0) for x in rows) / max(len(rows), 1))
```

Caveat on the sketch: if a trial is resumed with `--continue` (Pi's resume capability), the session file contains earlier runs too. Harbor itself counts only entries after the resume point (`pi.py` `_session_positions`).

---

## Caveats and gotchas (summary)

1. Pin Pi with `--ak version=1.8.0`. Otherwise every trial installs `@latest`. VERIFIED-IN-SOURCE.
2. With `-d`, the `-i` / `-x` globs must include `swe-rebench/` or start with `*`. VERIFIED-IN-SOURCE.
3. `@1.0.1` is not a valid ref. Use `@2`, `@latest` or `@sha256:<digest>`. VERIFIED-IN-SOURCE (live API).
4. Harbor's job mean leaves out trials with invalid rewards (API errors after retries and others). Recompute the pass rate yourself. VERIFIED-IN-SOURCE.
5. Harbor's `cost_usd` and token counts leave out Pi `usage` entries (cache warming, `appendUsage`). Set `cacheWarming: "off"` in both arms or add those entries yourself. VERIFIED-IN-SOURCE (Harbor); FROM-DOCS (Pi).
6. The cost comes from Pi's built-in price table, not from provider invoices. `PI_OFFLINE=1` freezes the catalog and prices at the Pi 1.8.0 snapshot. FROM-DOCS / INFERRED.
7. Retried attempts are deleted from disk. Their spend shows only in the job-level `stats.*`. VERIFIED-IN-SOURCE.
8. A virtual router hides the physical model in `step.model_name` and `model_usage`; the physical model is in the session JSONL. VERIFIED-IN-SOURCE (Harbor); FROM-DOCS (Pi).
9. Harbor's `-e` is the sandbox type. Pi's `-e/--extension` must come from the adapter (`build_cli_flags`). VERIFIED-IN-SOURCE.
10. Extra `--ak` keys need a subclassed options model (`extra="forbid"`). VERIFIED-IN-SOURCE.
11. Do not write the trace inside `/logs/agent/pi/sessions/`. VERIFIED-IN-SOURCE.
12. The agent-setup budget is 360 s for nvm + Node 22 + `npm install -g` per trial. On slow links, raise `--agent-setup-timeout-multiplier`. Setup timeouts are retried. VERIFIED-IN-SOURCE.
13. Images are amd64, 1.3 to 10.6 GB compressed, and the base images are not removed by `--delete`. Plan disk and pre-pull or prune. INFERRED.
14. Docs and code disagree on the default verifier mode; the code default is SHARED. VERIFIED-IN-SOURCE vs FROM-DOCS.

## Unresolved questions

1. Typical runtime and cost per task for Pi on SWE-rebench. I found no published numbers; the only bound is the timeouts.
2. Pricing and any free credits for cloud sandboxes or Harbor Hub `--launch`. Neither appears in the Harbor sources or docs.
3. Uncompressed image sizes and the total disk a full 860-task run needs. Only compressed sizes for 14 tasks were sampled.
4. Whether Pi 1.8.0 runs end to end under the Harbor 0.28.0 adapter. Not run. The unit tests pin older Pi versions (0.73.1 and 0.85.1 appear in tests and constants), though the 1.8.0 CLI flags match the command Harbor builds.
5. Whether `npm install -g --ignore-scripts` breaks any Pi 1.x dependency that needs an install script (e.g. `@silvia-odwyer/photon-node`), and whether that matters for headless runs.
6. With `--sm`, exactly which Pi fallback credentials Harbor still forwards (it may forward `OPENAI_API_KEY` through Pi's agent-level fallback). Passing every key with `--ae` side-steps this.
7. Whether Pi cache warming actually fires during one-shot `--print` runs on SWE-rebench tasks, for example during long test commands.
8. Real-world behaviour on a native Windows host. CI runs the runtime tests on Linux only.
9. Whether docs.harborframework.com matches `docs-mintlify/` at this commit. I did not fetch the site.
10. Whether newer SWE-rebench windows will be published under the official `swe-rebench` org. Only v1.0.0 and v1.0.1 (2026-06-25) are there; newer monthly snapshots are in a personal org.
11. SWE-rebench-specific open issues on GitHub were not reviewed exhaustively.
12. The `PYTHONPATH` requirement for import-path agents under `uv tool install` is inferred, not tested.
