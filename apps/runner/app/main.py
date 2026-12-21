import json
import logging
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.executor import RunConflictError, RunManager
from app.logging_config import configure_logging
from app.scenarios import (
    RunAction,
    ScenarioNotRunnableError,
    UnknownScenarioError,
    build_command,
    ScenarioCatalog,
)

configure_logging()
logger = logging.getLogger(__name__)
settings = get_settings()

_KEEPALIVE_SECONDS = 15.0


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.scenarios = ScenarioCatalog(settings.incident_scripts_dir)
    app.state.runs = RunManager(
        cwd=settings.incident_scripts_dir,
        timeout_seconds=settings.run_timeout_seconds,
        max_output_bytes=settings.max_output_bytes,
        max_history=settings.max_run_history,
    )
    logger.info(
        "OpsPulse Runner startup environment=%s enabled=%s scenarios=%d token_required=%s",
        settings.environment,
        settings.runner_enabled,
        len(app.state.scenarios.get()),
        bool(settings.runner_token),
    )
    yield
    await app.state.runs.shutdown()


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Runs allow-listed incident reproduction scripts and streams their output.",
    lifespan=lifespan,
)


class RunRequest(BaseModel):
    scenario: str = Field(min_length=1, max_length=64)
    action: RunAction


def require_token(x_runner_token: str | None = Header(default=None)) -> None:
    if not settings.runner_token:
        return
    if not x_runner_token or not secrets.compare_digest(x_runner_token, settings.runner_token):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing or invalid runner token.")


def _manager(request: Request) -> RunManager:
    return request.app.state.runs


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": settings.service_name}


@app.get("/ready")
def ready() -> dict:
    return {"status": "ready", "service": settings.service_name}


@app.get("/scenarios", dependencies=[Depends(require_token)])
def list_scenarios(request: Request) -> dict:
    scenarios = request.app.state.scenarios.get()
    return {
        "enabled": settings.runner_enabled,
        "actions": [action.value for action in RunAction],
        "scenarios": [
            {
                "id": scenario.id,
                "title": scenario.title,
                "runbook": scenario.runbook,
                "mode": scenario.mode,
                "expectedState": scenario.expected_state,
                "runnable": scenario.runnable,
            }
            for scenario in scenarios.values()
        ],
    }


@app.post("/runs", status_code=status.HTTP_202_ACCEPTED, dependencies=[Depends(require_token)])
async def create_run(body: RunRequest, request: Request) -> dict:
    if not settings.runner_enabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="The runner is disabled. Set RUNNER_ENABLED=true to allow runs.")

    try:
        command = build_command(settings.incident_scripts_dir, request.app.state.scenarios.get(), body.scenario, body.action)
    except UnknownScenarioError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown scenario.") from None
    except ScenarioNotRunnableError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This scenario is manual-only; only its guide (dry-run) can be shown.") from None

    try:
        run = await _manager(request).start(body.scenario, body.action, command)
    except RunConflictError as exc:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": "Another run is in progress.", "activeRunId": exc.active_run_id},
        )
    return run.summary()


@app.get("/runs", dependencies=[Depends(require_token)])
def list_runs(request: Request) -> dict:
    manager = _manager(request)
    active = manager.active
    return {"activeRunId": active.id if active else None, "runs": [run.summary() for run in manager.history()]}


@app.get("/runs/{run_id}", dependencies=[Depends(require_token)])
def get_run(run_id: str, request: Request) -> dict:
    run = _manager(request).get(run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run not found.")
    return run.summary()


def _sse(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


@app.get("/runs/{run_id}/stream", dependencies=[Depends(require_token)])
async def stream_run(run_id: str, request: Request) -> StreamingResponse:
    run = _manager(request).get(run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run not found.")

    async def events() -> AsyncIterator[str]:
        sent = 0
        yield _sse("start", run.summary())
        while True:
            while sent < len(run.chunks):
                yield _sse("output", {"data": run.chunks[sent]})
                sent += 1
            if run.done:
                yield _sse("end", run.summary())
                return
            if await request.is_disconnected():
                return
            before = len(run.chunks)
            await run.wait_for_change(_KEEPALIVE_SECONDS)
            if len(run.chunks) == before and not run.done:
                yield ": keepalive\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
