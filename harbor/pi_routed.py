"""Harbor agent: stock Pi plus the routed-harness extension.

Harbor 0.28.0, Pi 1.8.0. Run from the repo root:

    PYTHONPATH=$PWD/harbor harbor run -a pi_routed:PiRouted -m router/auto --sm \
        --ak version=1.8.0 --ak auth_file=~/.pi-harbor/auth.json ...

Options (--ak):
  route_engine    rules | jev                 (default rules)
  route_off       true to route every call to the pinned model
  route_delegate  false to hide the delegate tool (the second routing level)
  auth_file       host path of a Pi auth.json holding subscription logins (Codex, OpenRouter).
                  Copied into the container only; never into runs/ or traces/.
  pi_settings     JSON for ~/.pi/agent/settings.json (default turns cache warming off)
  block_hosts     host names pointed at 0.0.0.0 in the container's /etc/hosts (default: code
                  hosts and package indexes, see BLOCKED_HOSTS); [] turns the block off

Configs A and B use this class too, with route_enabled=false, so all three share the same
install, settings, login path and host block, and differ only in the model.

Why the block: the task containers reach the internet (the model APIs need it), and in practice
runs a model fetched the maintainers' own fix for the task from GitHub or PyPI (a merged pull
request's .diff, a later release). That scores the lookup, not the agent. The block goes in
after Pi and the extension are installed, and is lifted when the agent finishes, before the
hidden tests run (some tests download from GitHub themselves). It also blocks GitHub links the
task text gives. It is a hosts-file block, not a network policy: the agent runs as root and could
undo it, and an HTTP proxy (Docker Desktop provides one) gets around it. The results script lists
every command that names these hosts or sets a proxy (KNOWN_GAPS.md).
"""

import json
import shlex
import shutil
import tempfile
from pathlib import Path
from typing import Any, override

from pydantic import Field

from harbor.agents.installed.pi import Pi, PiOptions
from harbor.environments.base import BaseEnvironment
from harbor.models.agent.context import AgentContext

REPO = Path(__file__).resolve().parent.parent
REMOTE_EXT = "/installed-agent/routed-harness"
SHIP = ["src", "package.json", "policy.yaml", "prices.yaml"]
# Where an upstream fix can be read: code hosts, package indexes, and the dataset itself.
BLOCKED_HOSTS = [
    "github.com", "www.github.com", "api.github.com", "codeload.github.com", "gist.github.com",
    "raw.githubusercontent.com", "objects.githubusercontent.com", "gist.githubusercontent.com",
    "uploads.github.com", "gitlab.com", "www.gitlab.com", "bitbucket.org", "www.bitbucket.org",
    "pypi.org", "www.pypi.org", "test.pypi.org", "files.pythonhosted.org", "pypi.python.org",
    "huggingface.co", "www.huggingface.co", "cdn-lfs.huggingface.co", "cdn-lfs-us-1.huggingface.co",
    "sourcegraph.com", "codeberg.org", "swe-rebench.com", "www.swe-rebench.com",
]
# Node 22 from nodejs.org into ~/.node; the stub nvm.sh puts it on PATH wherever Harbor sources nvm.
NODE_DIRECT = (
    "set -euo pipefail; D=https://nodejs.org/dist/latest-v22.x; "
    "T=$(curl -fsSL --retry 3 $D/SHASUMS256.txt | grep -o 'node-v22[^ ]*-linux-x64.tar.gz' | head -1); "
    'mkdir -p "$HOME/.node" "$HOME/.nvm"; '
    'curl -fsSL --retry 3 "$D/$T" | tar -xz -C "$HOME/.node" --strip-components=1; '
    """echo 'export PATH="$HOME/.node/bin:$PATH"' > "$HOME/.nvm/nvm.sh"; """
    '. "$HOME/.nvm/nvm.sh"; node --version; npm -v'
)


class PiRoutedOptions(PiOptions):
    route_enabled: bool = True
    route_engine: str = "jev"
    route_off: bool = False
    route_delegate: bool = True
    auth_file: str | None = None
    pi_settings: dict[str, Any] = Field(default_factory=lambda: {"cacheWarming": "off"})
    block_hosts: list[str] = Field(default_factory=lambda: list(BLOCKED_HOSTS))


class PiRouted(Pi):
    options_model = PiRoutedOptions
    options: PiRoutedOptions

    @staticmethod
    @override
    def name() -> str:
        return "pi-routed"

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        # Pi's install clones nvm from GitHub. In the held-out run the clone broke mid-download
        # ("curl 92 HTTP/2 stream ... CANCEL") on 2 of 7 trials, failing them before any model ran.
        # On 12 Dec GitHub ran at ~13 KB/s while nodejs.org was fast, so first install Node 22 (the
        # version nvm would pick) straight from nodejs.org, with a stub nvm.sh (adds it to PATH) for Harbor's
        # ". ~/.nvm/nvm.sh;" calls. If that fails: HTTP/1.1 for git, and Harbor's nvm install up to
        # 5 times, 30 s apart. Same for A, B and Best.
        await self.ensure_system_dependencies(environment, ("curl",))
        pi = f"{self._package_name()}@{self._version or 'latest'}"
        try:
            await self.exec_as_agent(
                environment, command=f"{NODE_DIRECT} && npm install -g --ignore-scripts {pi} && pi --version"
            )
            return
        except RuntimeError:
            await self.exec_as_agent(environment, command='rm -rf "$HOME/.nvm" || true')
        await self.exec_as_root(
            environment, command="git config --system http.version HTTP/1.1 2>/dev/null || true"
        )
        for attempt in range(5):
            try:
                await super().install(environment)
                return
            except RuntimeError:
                if attempt == 4:
                    raise
                await self.exec_as_agent(environment, command='rm -rf "$HOME/.nvm" || true; sleep 30')

    @override
    async def configure(self, environment: BaseEnvironment) -> None:
        await super().configure(environment)

        # Settings and subscription logins go in the agent user's Pi dir.
        await self.exec_as_agent(
            environment,
            command="mkdir -p ~/.pi/agent && printf '%s' "
            + shlex.quote(json.dumps(self.options.pi_settings))
            + " > ~/.pi/agent/settings.json",
        )
        if self.options.auth_file:
            src = Path(self.options.auth_file).expanduser().resolve()
            await environment.upload_file(src, "/tmp/pi-auth.json")
            await self.exec_as_root(environment, command="chmod a+r /tmp/pi-auth.json")
            await self.exec_as_agent(
                environment,
                command="install -m 600 /tmp/pi-auth.json ~/.pi/agent/auth.json",
            )
            await self.exec_as_root(environment, command="rm -f /tmp/pi-auth.json")

        if self.options.route_enabled:
            await self._install_extension(environment)
        await self._block_hosts(environment)

    @override
    async def run(self, instruction: str, environment: BaseEnvironment, context: AgentContext) -> None:
        try:
            await super().run(instruction, environment, context)
        finally:
            await self._unblock_hosts(environment)

    async def _unblock_hosts(self, environment: BaseEnvironment) -> None:
        # The block is for the agent only. Some hidden tests download from GitHub themselves
        # (fusesoc's test_export), so lift it before the verifier runs. Rewrite in place:
        # Docker bind-mounts /etc/hosts, so sed -i can't replace the file.
        try:
            await self.exec_as_root(
                environment,
                command="h=$(sed '/# routed-harness: no upstream fixes/,$d' /etc/hosts) "
                "&& printf '%s\\n' \"$h\" > /etc/hosts",
            )
        except Exception:  # noqa: BLE001 - never turn a finished agent run into an error
            pass

    async def _block_hosts(self, environment: BaseEnvironment) -> None:
        hosts = [h for h in self.options.block_hosts if h]
        if not hosts:
            return
        lines = "".join(f"0.0.0.0 {h}\n:: {h}\n" for h in hosts)
        await self.exec_as_root(
            environment,
            command="printf '%s' " + shlex.quote("# routed-harness: no upstream fixes\n" + lines) + " >> /etc/hosts",
        )
        # Fail the setup rather than run a trial that can still read the fix.
        await self.exec_as_root(
            environment,
            command="getent hosts github.com | grep -q '0.0.0.0\\|^::' "
            "|| { echo 'host block did not take' >&2; exit 1; }",
        )

    async def _install_extension(self, environment: BaseEnvironment) -> None:
        # Ship only what the extension needs (no node_modules, no research notes).
        with tempfile.TemporaryDirectory() as tmp:
            stage = Path(tmp) / "routed-harness"
            stage.mkdir()
            (stage / "route.json").write_text(
                json.dumps(
                    {
                        "engine": self.options.route_engine,
                        "off": self.options.route_off,
                        "delegate": self.options.route_delegate,
                        "traceDir": "/logs/agent/route",
                    }
                )
            )
            for item in SHIP:
                p = REPO / item
                if p.is_dir():
                    shutil.copytree(p, stage / item)
                else:
                    shutil.copy2(p, stage / item)
            await self.exec_as_root(environment, command=f"mkdir -p {REMOTE_EXT}")
            await environment.upload_dir(stage, REMOTE_EXT)
        await self.exec_as_root(environment, command=f"chmod -R a+rwX {REMOTE_EXT}")
        await self.exec_as_agent(
            environment,
            command=f". ~/.nvm/nvm.sh; cd {REMOTE_EXT} && npm install --omit=dev --legacy-peer-deps --ignore-scripts --no-audit --no-fund",
        )

    @override
    def build_cli_flags(self) -> str:
        flags = super().build_cli_flags()
        if not self.options.route_enabled:
            return flags
        return " ".join(part for part in (flags, f"--extension {REMOTE_EXT}") if part)
