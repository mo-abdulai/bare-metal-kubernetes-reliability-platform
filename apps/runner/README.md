# OpsPulse Runner

A small FastAPI service that runs the incident reproduction scripts in
[`scripts/incidents/`](../../scripts/incidents/) and streams their output to the
runbook page in OpsPulse, where it is shown in an in-browser terminal.

It is separate from `opspulse-api` on purpose: the API stays read-only, and only
this service holds write access to the cluster, limited to the `opspulse-chaos`
namespace.

## How it works

```
Browser (runbook page, xterm.js)
  │  POST /api/runner/runs {scenario, action}      ← Next.js route handlers (server side)
  │  GET  /api/runner/runs/<id>/stream (SSE)
  ▼
opspulse-runner (this service, 1 replica)
  │  builds the command from an allowlist, runs it in a pseudo-terminal
  ▼
scripts/incidents/*.sh  →  kubectl (service account token)  →  opspulse-chaos
```

- The browser only sends a scenario id and an action. Scenario ids come from
  `scripts/incidents/scenarios/metadata.yaml`; only `mode: automatic` scenarios
  are runnable. The command line is built in [`app/scenarios.py`](app/scenarios.py).
- Actions map to fixed commands:

  | Action      | Command                                   |
  | ----------- | ----------------------------------------- |
  | `dry-run`   | `incident.sh <scenario> --dry-run`        |
  | `reproduce` | `incident.sh <scenario> --yes`            |
  | `status`    | `status.sh <scenario>`                    |
  | `cleanup`   | `cleanup.sh <scenario>`                   |

- One run at a time. A second request gets `409` with the active run id, and the
  UI attaches to that run instead.
- Runs are killed after `RUN_TIMEOUT_SECONDS` (default 300). Output is capped at
  `MAX_OUTPUT_BYTES`. The last `MAX_RUN_HISTORY` runs are kept in memory.
- Every run start and finish is logged to stdout, so it appears in Loki.

## Configuration

| Variable               | Default                | Purpose                                                        |
| ---------------------- | ---------------------- | -------------------------------------------------------------- |
| `RUNNER_ENABLED`       | `false`                | Must be `true` for runs to be accepted.                        |
| `RUNNER_TOKEN`         | empty                  | Optional shared secret required in `X-Runner-Token`.            |
| `INCIDENT_SCRIPTS_DIR` | `<repo>/scripts/incidents` | Where the scripts live.                                    |
| `OPSPULSE_KUBECTL`     | auto-detected          | Passed through to the scripts (`kubectl` in the container).    |
| `RUN_TIMEOUT_SECONDS`  | `300`                  | Per-run timeout.                                               |

The web app needs `OPSPULSE_RUNNER_URL` (and `OPSPULSE_RUNNER_TOKEN` if a token is
set). Without `OPSPULSE_RUNNER_URL` the runbook page shows no terminal panel.

## Local development

```bash
make setup-runner
make test-runner
make start          # starts API, runner (port 8001, RUNNER_ENABLED=true) and web
```

Locally the scripts reach the cluster through `OPSPULSE_KUBECTL` from the
Makefile (by default `ssh mo-abdulai@homepi.local sudo k3s kubectl`).

## Deployment

Build and push the arm64 image from the repository root:

```bash
IMAGE_REPO=nurud43 RUNNER_IMAGE_TAG=v0.1.0 make docker-push-runner
```

Argo CD deploys it from [`gitops/apps/opspulse/base/runner/`](../../gitops/apps/opspulse/base/runner/):

- `rbac.yaml`: ServiceAccount; write access only in `opspulse-chaos`; read nodes;
  `get`/`patch` on the `opspulse-chaos` namespace only; `list services` in
  `kube-system` for `kubectl cluster-info`.
- `networkpolicy.yaml`: only `opspulse-web` pods may call the runner.
- `configmap.yaml`: set `RUNNER_ENABLED: "false"` to switch runs off.

Optional token (created by hand so it never lands in Git):

```bash
kubectl create secret generic opspulse-runner-token -n opspulse --from-literal=token="$(openssl rand -hex 24)"
kubectl rollout restart deployment/opspulse-runner deployment/opspulse-web -n opspulse
```

Verify the permissions after the first sync:

```bash
SA=system:serviceaccount:opspulse:opspulse-runner
kubectl auth can-i create deployments -n opspulse-chaos --as=$SA   # yes
kubectl auth can-i delete pods -n opspulse --as=$SA                # no
kubectl auth can-i list nodes --as=$SA                             # yes
```
