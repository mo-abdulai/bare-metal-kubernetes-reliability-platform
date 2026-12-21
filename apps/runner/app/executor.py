"""Runs one incident script at a time and buffers its output for streaming.

Each script runs attached to a pseudo-terminal so the scripts' `[[ -t 1 ]]`
colour detection turns on and output is line-buffered, exactly as it would be
in an interactive shell.
"""

import asyncio
import codecs
import logging
import os
import pty
import signal
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from app.scenarios import RunAction

logger = logging.getLogger(__name__)

RunStatus = Literal["running", "succeeded", "failed", "timed_out"]

_KILL_GRACE_SECONDS = 5
_READ_CHUNK_BYTES = 4096


class RunConflictError(RuntimeError):
    def __init__(self, active_run_id: str) -> None:
        super().__init__(active_run_id)
        self.active_run_id = active_run_id


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class Run:
    id: str
    scenario: str
    action: RunAction
    command: list[str]
    max_output_bytes: int
    status: RunStatus = "running"
    started_at: str = field(default_factory=_now)
    finished_at: str | None = None
    exit_code: int | None = None
    truncated: bool = False
    chunks: list[str] = field(default_factory=list)
    _size: int = 0
    _changed: asyncio.Event = field(default_factory=asyncio.Event)

    @property
    def done(self) -> bool:
        return self.status != "running"

    def append(self, text: str) -> None:
        if not text:
            return
        if self._size >= self.max_output_bytes:
            if not self.truncated:
                self.truncated = True
                self.chunks.append("\r\n[opspulse-runner] Output limit reached; further output is discarded.\r\n")
                self._notify()
            return
        self.chunks.append(text)
        self._size += len(text)
        self._notify()

    def finish(self, status: RunStatus, exit_code: int | None) -> None:
        self.status = status
        self.exit_code = exit_code
        self.finished_at = _now()
        self._notify()

    def _notify(self) -> None:
        # Wake everyone waiting on the current event, then hand out a fresh one.
        self._changed.set()
        self._changed = asyncio.Event()

    async def wait_for_change(self, timeout: float) -> None:
        event = self._changed
        try:
            await asyncio.wait_for(event.wait(), timeout)
        except asyncio.TimeoutError:
            pass

    def summary(self) -> dict:
        return {
            "id": self.id,
            "scenario": self.scenario,
            "action": self.action.value,
            "status": self.status,
            "startedAt": self.started_at,
            "finishedAt": self.finished_at,
            "exitCode": self.exit_code,
            "truncated": self.truncated,
        }


class RunManager:
    def __init__(self, *, cwd: Path, timeout_seconds: int, max_output_bytes: int, max_history: int) -> None:
        self._cwd = cwd
        self._timeout_seconds = timeout_seconds
        self._max_output_bytes = max_output_bytes
        self._max_history = max_history
        self._runs: OrderedDict[str, Run] = OrderedDict()
        self._active: Run | None = None
        self._lock = asyncio.Lock()
        self._tasks: set[asyncio.Task] = set()
        self._process: asyncio.subprocess.Process | None = None

    @property
    def active(self) -> Run | None:
        return self._active if self._active and not self._active.done else None

    def get(self, run_id: str) -> Run | None:
        return self._runs.get(run_id)

    def history(self) -> list[Run]:
        return list(reversed(self._runs.values()))

    async def start(self, scenario: str, action: RunAction, command: list[str]) -> Run:
        async with self._lock:
            if self.active is not None:
                raise RunConflictError(self.active.id)
            run = Run(
                id=uuid.uuid4().hex[:12],
                scenario=scenario,
                action=action,
                command=command,
                max_output_bytes=self._max_output_bytes,
            )
            self._runs[run.id] = run
            while len(self._runs) > self._max_history:
                self._runs.popitem(last=False)
            self._active = run

        task = asyncio.create_task(self._execute(run))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return run

    async def shutdown(self) -> None:
        """Stop the active script (if any) and wait for it to be recorded as finished."""
        process = self._process
        if process is not None and process.returncode is None:
            if self._active is not None:
                self._active.append("\r\n[opspulse-runner] Runner is shutting down; stopping the script.\r\n")
            await self._terminate(process)
        await self.wait_idle()

    async def wait_idle(self) -> None:
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)

    async def _execute(self, run: Run) -> None:
        logger.info("run started run_id=%s scenario=%s action=%s", run.id, run.scenario, run.action.value)
        run.append(f"\x1b[2m$ {' '.join(run.command[1:])}\x1b[0m\r\n")
        try:
            status, exit_code = await self._run_in_pty(run)
        except Exception as exc:  # noqa: BLE001 - surface any launch failure to the viewer
            logger.exception("run crashed run_id=%s", run.id)
            run.append(f"\r\n[opspulse-runner] Failed to run command: {exc.__class__.__name__}: {exc}\r\n")
            status, exit_code = "failed", None
        run.finish(status, exit_code)
        logger.info(
            "run finished run_id=%s scenario=%s action=%s status=%s exit_code=%s",
            run.id,
            run.scenario,
            run.action.value,
            status,
            exit_code,
        )

    async def _run_in_pty(self, run: Run) -> tuple[RunStatus, int | None]:
        loop = asyncio.get_running_loop()
        master_fd, slave_fd = pty.openpty()
        env = {**os.environ, "TERM": "xterm-256color"}
        env.pop("NO_COLOR", None)

        try:
            process = await asyncio.create_subprocess_exec(
                *run.command,
                stdin=asyncio.subprocess.DEVNULL,
                stdout=slave_fd,
                stderr=slave_fd,
                cwd=self._cwd,
                env=env,
                start_new_session=True,
            )
        except Exception:
            os.close(master_fd)
            os.close(slave_fd)
            raise
        os.close(slave_fd)
        self._process = process

        decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        eof: asyncio.Future[None] = loop.create_future()

        def on_readable() -> None:
            try:
                data = os.read(master_fd, _READ_CHUNK_BYTES)
            except OSError:
                data = b""
            if data:
                run.append(decoder.decode(data))
                return
            loop.remove_reader(master_fd)
            run.append(decoder.decode(b"", final=True))
            if not eof.done():
                eof.set_result(None)

        loop.add_reader(master_fd, on_readable)
        status: RunStatus
        try:
            try:
                await asyncio.wait_for(process.wait(), self._timeout_seconds)
            except asyncio.TimeoutError:
                run.append(f"\r\n[opspulse-runner] Timed out after {self._timeout_seconds}s; stopping the script.\r\n")
                await self._terminate(process)
                status = "timed_out"
            else:
                status = "succeeded" if process.returncode == 0 else "failed"
            # Drain whatever is still buffered in the pty after the process exits.
            try:
                await asyncio.wait_for(eof, 2)
            except asyncio.TimeoutError:
                pass
        finally:
            loop.remove_reader(master_fd)
            os.close(master_fd)
            self._process = None

        return status, process.returncode

    async def _terminate(self, process: asyncio.subprocess.Process) -> None:
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(process.pid, sig)
            except ProcessLookupError:
                return
            try:
                await asyncio.wait_for(process.wait(), _KILL_GRACE_SECONDS)
                return
            except asyncio.TimeoutError:
                continue
