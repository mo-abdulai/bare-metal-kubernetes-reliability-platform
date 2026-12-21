<!-- category: Workload Availability -->
<!-- signals: DeploymentUnavailable, unavailable replicas, readiness failure -->
<!-- last_updated: 2026-12-08 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh deployment-unavailable -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh deployment-unavailable -->
<!-- expected_signals: 0/2 available replicas, ProgressDeadlineExceeded, readiness probe failure, not-ready endpoints -->
# Runbook: Deployment Unavailable

## Purpose

Investigate a Deployment with fewer available replicas than desired.

## Symptoms

- Desired replicas exceed available replicas.
- Prometheus reports deployment availability issues.
- Pods are Pending, CrashLoopBackOff, ImagePullBackOff, or NotReady.

## Impact

The workload may be degraded or unavailable depending on replica count and service routing.

## Initial Checks

- Confirm desired and available replica counts.
- Identify whether the issue is image pull, scheduling, startup, or readiness.

## Diagnostic Commands

```bash
sudo k3s kubectl get deployment -n <namespace> <deployment>
sudo k3s kubectl describe deployment -n <namespace> <deployment>
sudo k3s kubectl get pods -n <namespace> -l app=<app> -o wide
sudo k3s kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

## Likely Causes

- Bad image tag or pull issue.
- Failing readiness or liveness probe.
- Insufficient node resources.
- Selector or label mismatch.

## Remediation

- Restore a known-good image or configuration.
- Correct probe path or service dependency.
- Scale back only as part of a controlled recovery plan.

## Verification

```bash
sudo k3s kubectl rollout status deployment/<deployment> -n <namespace>
sudo k3s kubectl get endpoints -n <namespace>
```

## Escalation

Escalate if the unavailable Deployment is `opspulse-api`, `opspulse-web`, Prometheus, Loki, or Grafana.

## Prevention

- Keep deployment checks in validation docs.
- Avoid reusing mutable tags during critical rollouts.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh deployment-unavailable
```

Expected observations:

- Deployment `opspulse-chaos-deployment-unavailable` shows `0/2` ready and available.
- Deployment condition `Progressing=False` with reason `ProgressDeadlineExceeded`.
- Pods are `Running` but not Ready; events show readiness probe connection refused on port 8080.
- The Service's endpoints list both Pods under `notReadyAddresses`, so it routes no traffic.

Practice:

- Start at the Deployment conditions, then work down to Pods and events.
- Compare the container port with the readiness probe port.
- Explain why the Pods are Running but the Deployment is still unavailable.

Cleanup:

```bash
./scripts/incidents/cleanup.sh deployment-unavailable
```
