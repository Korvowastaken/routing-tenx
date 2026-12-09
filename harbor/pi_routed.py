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

Configs A and B use this class too, with route_enabled=false, so all three share the same
install, settings and login path and differ only in the model.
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

REPO = Path(__file__).resolve().parent.parent
REMOTE_EXT = "/installed-agent/routed-harness"
SHIP = ["src", "package.json", "policy.yaml", "prices.yaml"]


class PiRoutedOptions(PiOptions):
    route_enabled: bool = True
    route_engine: str = "jev"
    route_off: bool = False
    route_delegate: bool = True
    auth_file: str | None = None
    pi_settings: dict[str, Any] = Field(default_factory=lambda: {"cacheWarming": "off"})


class PiRouted(Pi):
    options_model = PiRoutedOptions
    options: PiRoutedOptions

    @staticmethod
    @override
    def name() -> str:
        return "pi-routed"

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

        if not self.options.route_enabled:
            return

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
