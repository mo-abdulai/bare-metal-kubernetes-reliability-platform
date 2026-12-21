<!-- category: OpsPulse Application -->
<!-- signals: API unavailable, opspulse-api, 5xx, backend connectivity failure -->
<!-- last_updated: 2026-12-09 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh api-unavailable -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh api-unavailable -->
<!-- expected_signals: API Deployment at 0 replicas, Service with no endpoints, API_HEALTH_FAILED client logs -->
# Runbook: API Unavailable

## Purpose

Investigate OpsPulse API unavailability or degraded backend responses.

## Symptoms

- Frontend shows backend unavailable or degraded sections.
- `/health` or `/ready` fails.
- Prometheus target is down or 5xx rate increases.
- Loki contains FastAPI upstream failure logs.

## Impact

OpsPulse may lose live Kubernetes, metrics, logging, or event visibility.

## Initial Checks

- Confirm API Deployment, Pods, Service, and endpoints.
- Check whether Prometheus, Loki, or Kubernetes API dependency is unavailable.

## Diagnostic Commands

```bash
sudo k3s kubectl get deployment opspulse-api -n opspulse
sudo k3s kubectl get pods -n opspulse -l app=opspulse-api -o wide
sudo k3s kubectl get endpoints opspulse-api -n opspulse
sudo k3s kubectl logs -n opspulse deploy/opspulse-api --tail=100
```

## Likely Causes

- API Pods unavailable or NotReady.
- Internal service dependency unavailable.
- RBAC or configuration issue.
- Bad image rollout.

## Remediation

- Restore API replicas to the intended count.
- Roll back a bad image or configuration.
- Correct missing RBAC only after confirming the failing API path.

## Verification

```bash
sudo k3s kubectl rollout status deployment/opspulse-api -n opspulse
sudo k3s kubectl exec -n opspulse deploy/opspulse-api -- python -c 'import urllib.request; print(urllib.request.urlopen("http://127.0.0.1:8000/ready").status)'
```

## Escalation

Escalate if API failure hides concurrent cluster, metrics, or logging issues.

## Prevention

- Keep API endpoint tests and RBAC validation current.
- Avoid mutable tags during deployment.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh api-unavailable
```

Expected observations:

- Deployment `opspulse-chaos-api` shows `0/0`: the API was scaled to zero.
- `kubectl get endpoints opspulse-chaos-api -n opspulse-chaos` has no addresses.
- Pod `opspulse-chaos-api-client` (standing in for the frontend) logs `API_HEALTH_FAILED` every 5 seconds.

Practice:

- Work from the symptom (client logs) back to the cause: Service, then endpoints, then Deployment.
- Restore the API with `kubectl scale deployment opspulse-chaos-api -n opspulse-chaos --replicas=1`.
- Verify recovery: the client logs switch to `API_HEALTH_OK` and the endpoints list a Pod IP.

Cleanup:

```bash
./scripts/incidents/cleanup.sh api-unavailable
```
