"""Scenario catalogue and the allowlist of commands the runner may execute.

The browser only ever sends a scenario id and an action name. Both are checked
against this module, and the command line is built here, never from user input.
"""

from dataclasses import dataclass
from enum import Enum
from pathlib import Path

import yaml


class RunAction(str, Enum):
    DRY_RUN = "dry-run"
    REPRODUCE = "reproduce"
    STATUS = "status"
    CLEANUP = "cleanup"


AUTOMATIC_MODE = "automatic"


@dataclass(frozen=True)
class Scenario:
    id: str
    title: str
    runbook: str
    mode: str
    expected_state: str

    @property
    def runnable(self) -> bool:
        return self.mode == AUTOMATIC_MODE

    def allows(self, action: "RunAction") -> bool:
        # Manual-only scenarios may only show their guide; incident.sh makes no changes for them.
        return self.runnable or action is RunAction.DRY_RUN


class UnknownScenarioError(LookupError):
    pass


class ScenarioNotRunnableError(ValueError):
    pass


def load_scenarios(scripts_dir: Path) -> dict[str, Scenario]:
    metadata_file = scripts_dir / "scenarios" / "metadata.yaml"
    raw = yaml.safe_load(metadata_file.read_text()) or {}
    scenarios: dict[str, Scenario] = {}
    for scenario_id, fields in raw.items():
        if not isinstance(fields, dict):
            continue
        scenarios[str(scenario_id)] = Scenario(
            id=str(scenario_id),
            title=str(fields.get("title", scenario_id)),
            runbook=str(fields.get("runbook", "")),
            mode=str(fields.get("mode", "")),
            expected_state=str(fields.get("expected_state", "")),
        )
    return scenarios


class ScenarioCatalog:
    """Scenario list that re-reads metadata.yaml whenever the file changes.

    New scenarios therefore show up without restarting the runner.
    """

    def __init__(self, scripts_dir: Path) -> None:
        self._metadata_file = scripts_dir / "scenarios" / "metadata.yaml"
        self._scripts_dir = scripts_dir
        self._mtime_ns: int | None = None
        self._scenarios: dict[str, Scenario] = {}

    def get(self) -> dict[str, Scenario]:
        mtime_ns = self._metadata_file.stat().st_mtime_ns
        if mtime_ns != self._mtime_ns:
            self._scenarios = load_scenarios(self._scripts_dir)
            self._mtime_ns = mtime_ns
        return self._scenarios


def build_command(scripts_dir: Path, scenarios: dict[str, Scenario], scenario_id: str, action: RunAction) -> list[str]:
    scenario = scenarios.get(scenario_id)
    if scenario is None:
        raise UnknownScenarioError(scenario_id)
    if not scenario.allows(action):
        raise ScenarioNotRunnableError(scenario_id)

    incident = str(scripts_dir / "incident.sh")
    commands: dict[RunAction, list[str]] = {
        RunAction.DRY_RUN: ["bash", incident, scenario.id, "--dry-run"],
        RunAction.REPRODUCE: ["bash", incident, scenario.id, "--yes"],
        RunAction.STATUS: ["bash", str(scripts_dir / "status.sh"), scenario.id],
        RunAction.CLEANUP: ["bash", str(scripts_dir / "cleanup.sh"), scenario.id],
    }
    return commands[action]
