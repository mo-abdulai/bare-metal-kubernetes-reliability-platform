import asyncio
from pathlib import Path

import pytest

from app.executor import RunConflictError, RunManager
from app.scenarios import RunAction, build_command, load_scenarios


def _manager(scripts_dir: Path, **overrides) -> RunManager:
    options = {"cwd": scripts_dir, "timeout_seconds": 10, "max_output_bytes": 100_000, "max_history": 5}
    options.update(overrides)
    return RunManager(**options)


def _command(scripts_dir: Path, scenario: str, action: RunAction) -> list[str]:
    return build_command(scripts_dir, load_scenarios(scripts_dir), scenario, action)


def test_runs_script_in_a_tty_and_captures_output(scripts_dir: Path) -> None:
    async def scenario() -> None:
        manager = _manager(scripts_dir)
        run = await manager.start("crashloopbackoff", RunAction.REPRODUCE, _command(scripts_dir, "crashloopbackoff", RunAction.REPRODUCE))
        await manager.wait_idle()

        output = "".join(run.chunks)
        assert run.status == "succeeded"
        assert run.exit_code == 0
        assert "tty=yes" in output
        assert "incident crashloopbackoff --yes" in output

    asyncio.run(scenario())


def test_reports_failure_exit_code_and_stderr(scripts_dir: Path) -> None:
    async def scenario() -> None:
        manager = _manager(scripts_dir)
        run = await manager.start("crashloopbackoff", RunAction.CLEANUP, _command(scripts_dir, "crashloopbackoff", RunAction.CLEANUP))
        await manager.wait_idle()

        assert run.status == "failed"
        assert run.exit_code == 3
        assert "cleanup crashloopbackoff" in "".join(run.chunks)

    asyncio.run(scenario())


def test_refuses_a_second_run_while_one_is_active(scripts_dir: Path) -> None:
    async def scenario() -> None:
        manager = _manager(scripts_dir, timeout_seconds=1)
        first = await manager.start("slow", RunAction.REPRODUCE, _command(scripts_dir, "slow", RunAction.REPRODUCE))

        with pytest.raises(RunConflictError) as exc_info:
            await manager.start("crashloopbackoff", RunAction.STATUS, _command(scripts_dir, "crashloopbackoff", RunAction.STATUS))
        assert exc_info.value.active_run_id == first.id

        await manager.wait_idle()
        second = await manager.start("crashloopbackoff", RunAction.STATUS, _command(scripts_dir, "crashloopbackoff", RunAction.STATUS))
        await manager.wait_idle()
        assert second.status == "succeeded"

    asyncio.run(scenario())


def test_times_out_and_kills_long_runs(scripts_dir: Path) -> None:
    async def scenario() -> None:
        manager = _manager(scripts_dir, timeout_seconds=1)
        run = await manager.start("slow", RunAction.REPRODUCE, _command(scripts_dir, "slow", RunAction.REPRODUCE))
        await asyncio.wait_for(manager.wait_idle(), 10)

        output = "".join(run.chunks)
        assert run.status == "timed_out"
        assert "starting slow" in output
        assert "Timed out after 1s" in output

    asyncio.run(scenario())


def test_truncates_output_beyond_limit(scripts_dir: Path) -> None:
    async def scenario() -> None:
        manager = _manager(scripts_dir, max_output_bytes=10)
        run = await manager.start("crashloopbackoff", RunAction.REPRODUCE, _command(scripts_dir, "crashloopbackoff", RunAction.REPRODUCE))
        await manager.wait_idle()

        assert run.truncated is True
        assert "Output limit reached" in run.chunks[-1]

    asyncio.run(scenario())
