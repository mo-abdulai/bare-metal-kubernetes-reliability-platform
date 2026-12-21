import json
import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def client(scripts_dir: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setattr(main.settings, "incident_scripts_dir", scripts_dir)
    monkeypatch.setattr(main.settings, "runner_enabled", True)
    monkeypatch.setattr(main.settings, "runner_token", "")
    monkeypatch.setattr(main.settings, "run_timeout_seconds", 3)
    with TestClient(main.app) as test_client:
        yield test_client


def _read_events(client: TestClient, run_id: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    with client.stream("GET", f"/runs/{run_id}/stream") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        event_name = ""
        for line in response.iter_lines():
            if line.startswith("event: "):
                event_name = line.removeprefix("event: ")
            elif line.startswith("data: "):
                events.append((event_name, json.loads(line.removeprefix("data: "))))
    return events


def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok", "service": "opspulse-runner"}


def test_lists_scenarios(client: TestClient) -> None:
    body = client.get("/scenarios").json()

    assert body["enabled"] is True
    assert body["actions"] == ["dry-run", "reproduce", "status", "cleanup"]
    by_id = {scenario["id"]: scenario for scenario in body["scenarios"]}
    assert by_id["crashloopbackoff"]["runnable"] is True
    assert by_id["argocd-drift"]["runnable"] is False


def test_run_streams_output_and_end_event(client: TestClient) -> None:
    response = client.post("/runs", json={"scenario": "crashloopbackoff", "action": "dry-run"})
    assert response.status_code == 202
    run_id = response.json()["id"]

    events = _read_events(client, run_id)

    assert events[0][0] == "start"
    output = "".join(payload["data"] for name, payload in events if name == "output")
    assert "incident crashloopbackoff --dry-run" in output
    assert events[-1][0] == "end"
    assert events[-1][1]["status"] == "succeeded"
    assert client.get(f"/runs/{run_id}").json()["exitCode"] == 0


@pytest.mark.parametrize(
    ("payload", "expected_status"),
    [
        ({"scenario": "nope", "action": "reproduce"}, 404),
        ({"scenario": "argocd-drift", "action": "reproduce"}, 400),
        ({"scenario": "argocd-drift", "action": "cleanup"}, 400),
        ({"scenario": "crashloopbackoff", "action": "rm -rf /"}, 422),
        ({"scenario": "crashloopbackoff"}, 422),
    ],
)
def test_rejects_invalid_runs(client: TestClient, payload: dict, expected_status: int) -> None:
    assert client.post("/runs", json=payload).status_code == expected_status


def test_refuses_runs_when_disabled(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main.settings, "runner_enabled", False)

    response = client.post("/runs", json={"scenario": "crashloopbackoff", "action": "dry-run"})

    assert response.status_code == 403


def test_requires_token_when_configured(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main.settings, "runner_token", "s3cret")

    assert client.get("/health").status_code == 200
    assert client.get("/scenarios").status_code == 401
    assert client.get("/scenarios", headers={"X-Runner-Token": "wrong"}).status_code == 401
    assert client.get("/scenarios", headers={"X-Runner-Token": "s3cret"}).status_code == 200


def test_conflict_returns_active_run_id(client: TestClient) -> None:
    first = client.post("/runs", json={"scenario": "slow", "action": "reproduce"}).json()

    response = client.post("/runs", json={"scenario": "crashloopbackoff", "action": "status"})

    assert response.status_code == 409
    assert response.json()["activeRunId"] == first["id"]


def test_unknown_run_is_404(client: TestClient) -> None:
    assert client.get("/runs/missing").status_code == 404
    assert client.get("/runs/missing/stream").status_code == 404


def test_new_scenarios_appear_without_restart(client: TestClient, scripts_dir: Path) -> None:
    assert "pod-pending" not in {s["id"] for s in client.get("/scenarios").json()["scenarios"]}

    metadata = scripts_dir / "scenarios" / "metadata.yaml"
    metadata.write_text(
        metadata.read_text()
        + 'pod-pending:\n  title: "Pod Pending"\n  expected_state: "Pending"\n  runbook: "pod-pending"\n  mode: "automatic"\n'
    )
    stat = metadata.stat()
    os.utime(metadata, ns=(stat.st_atime_ns, stat.st_mtime_ns + 1_000_000_000))

    ids = {s["id"] for s in client.get("/scenarios").json()["scenarios"]}
    assert "pod-pending" in ids
    assert client.post("/runs", json={"scenario": "pod-pending", "action": "dry-run"}).status_code == 202
