from pathlib import Path

import pytest

from app.scenarios import (
    RunAction,
    ScenarioNotRunnableError,
    UnknownScenarioError,
    build_command,
    load_scenarios,
)

REAL_SCRIPTS_DIR = Path(__file__).resolve().parents[3] / "scripts" / "incidents"


def test_loads_scenarios_from_metadata(scripts_dir: Path) -> None:
    scenarios = load_scenarios(scripts_dir)

    assert set(scenarios) == {"crashloopbackoff", "slow", "argocd-drift"}
    assert scenarios["crashloopbackoff"].runnable is True
    assert scenarios["argocd-drift"].runnable is False
    assert scenarios["argocd-drift"].runbook == "argocd-out-of-sync"


@pytest.mark.parametrize(
    ("action", "expected_tail"),
    [
        (RunAction.DRY_RUN, ["incident.sh", "crashloopbackoff", "--dry-run"]),
        (RunAction.REPRODUCE, ["incident.sh", "crashloopbackoff", "--yes"]),
        (RunAction.STATUS, ["status.sh", "crashloopbackoff"]),
        (RunAction.CLEANUP, ["cleanup.sh", "crashloopbackoff"]),
    ],
)
def test_builds_fixed_commands(scripts_dir: Path, action: RunAction, expected_tail: list[str]) -> None:
    command = build_command(scripts_dir, load_scenarios(scripts_dir), "crashloopbackoff", action)

    assert command[0] == "bash"
    assert Path(command[1]).name == expected_tail[0]
    assert Path(command[1]).parent == scripts_dir
    assert command[2:] == expected_tail[1:]


@pytest.mark.parametrize("scenario", ["unknown", "crashloopbackoff; rm -rf /", "../etc/passwd", "--all"])
def test_rejects_unknown_scenarios(scripts_dir: Path, scenario: str) -> None:
    with pytest.raises(UnknownScenarioError):
        build_command(scripts_dir, load_scenarios(scripts_dir), scenario, RunAction.REPRODUCE)


@pytest.mark.parametrize("action", [RunAction.REPRODUCE, RunAction.STATUS, RunAction.CLEANUP])
def test_rejects_changing_actions_for_manual_only_scenarios(scripts_dir: Path, action: RunAction) -> None:
    with pytest.raises(ScenarioNotRunnableError):
        build_command(scripts_dir, load_scenarios(scripts_dir), "argocd-drift", action)


def test_manual_only_scenarios_can_show_their_guide(scripts_dir: Path) -> None:
    command = build_command(scripts_dir, load_scenarios(scripts_dir), "argocd-drift", RunAction.DRY_RUN)

    assert command[2:] == ["argocd-drift", "--dry-run"]


def test_real_metadata_is_loadable() -> None:
    scenarios = load_scenarios(REAL_SCRIPTS_DIR)

    assert "crashloopbackoff" in scenarios
    assert scenarios["crashloopbackoff"].runnable is True
    assert scenarios["argocd-drift"].runnable is False
    for scenario in scenarios.values():
        assert (REAL_SCRIPTS_DIR.parents[1] / "runbooks" / f"{scenario.runbook}.md").is_file()
