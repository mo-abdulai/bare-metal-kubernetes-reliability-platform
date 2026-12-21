from pathlib import Path
from textwrap import dedent

import pytest

METADATA = dedent(
    """
    crashloopbackoff:
      title: "CrashLoopBackOff"
      expected_state: "Pod enters CrashLoopBackOff"
      runbook: "crashloopbackoff"
      mode: "automatic"
    slow:
      title: "Slow scenario"
      expected_state: "Takes a while"
      runbook: "slow"
      mode: "automatic"
    argocd-drift:
      title: "Argo CD Drift Detection"
      expected_state: "Manual drift"
      runbook: "argocd-out-of-sync"
      mode: "manual-only"
    """
)

# Fake scripts stand in for the real ones so tests never touch a cluster.
FAKE_INCIDENT = dedent(
    """\
    #!/usr/bin/env bash
    if [[ "$1" == "slow" ]]; then
      echo "starting slow"
      sleep 30
    fi
    if [[ -t 1 ]]; then echo "tty=yes"; else echo "tty=no"; fi
    echo "incident $*"
    """
)

FAKE_CLEANUP = dedent(
    """\
    #!/usr/bin/env bash
    echo "cleanup $1" >&2
    exit 3
    """
)

FAKE_STATUS = dedent(
    """\
    #!/usr/bin/env bash
    echo "status $1"
    """
)


@pytest.fixture
def scripts_dir(tmp_path: Path) -> Path:
    (tmp_path / "scenarios").mkdir()
    (tmp_path / "scenarios" / "metadata.yaml").write_text(METADATA)
    (tmp_path / "incident.sh").write_text(FAKE_INCIDENT)
    (tmp_path / "cleanup.sh").write_text(FAKE_CLEANUP)
    (tmp_path / "status.sh").write_text(FAKE_STATUS)
    return tmp_path
