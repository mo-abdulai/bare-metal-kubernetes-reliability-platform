<!-- category: Scheduling -->
<!-- signals: FailedScheduling, Pod Pending -->
<!-- last_updated: 2026-12-08 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh pod-pending -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh pod-pending -->
<!-- expected_signals: Pod Pending, FailedScheduling event, unavailable Deployment replica -->
# Runbook: Pod Pending

## Purpose

Investigate a Pod that cannot be scheduled or started.

## Symptoms

- Pod remains `Pending`.
- Events show `FailedScheduling`.
- Resources or node selectors prevent placement.

## Impact

The owning workload may have reduced or zero available replicas.

## Initial Checks

- Check scheduling events.
- Confirm node resources and node selectors.

## Diagnostic Commands

```bash
sudo k3s kubectl describe pod -n <namespace> <pod>
sudo k3s kubectl get nodes -o wide
sudo k3s kubectl top nodes
```

## Likely Causes

- Insufficient CPU or memory.
- PVC binding issue.
- Node selector cannot be satisfied.

## Remediation

- Free resources or reduce requests.
- Correct node selectors.
- Confirm PVC and StorageClass state.

## Verification

```bash
sudo k3s kubectl get pods -n <namespace> -o wide
```

## Escalation

Escalate if core monitoring or OpsPulse workloads cannot schedule.

## Prevention

- Keep requests conservative on `workpi`.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh pod-pending
```

Expected observations:

- Deployment `opspulse-chaos-pod-pending` shows `0/1` ready.
- Its Pod stays `Pending` with no node assigned.
- A `FailedScheduling` event says no node matched the Pod's node selector.
- `kubectl get nodes --show-labels` shows no node with `opspulse.io/pool=reserved-for-incident-test`.

Practice:

- Trace ownership: Deployment → ReplicaSet → Pod.
- Find the scheduling constraint in the Pod spec and compare it with the node labels.
- Decide which fix is right: remove the selector, or label a node (only on a test cluster).

Cleanup:

```bash
./scripts/incidents/cleanup.sh pod-pending
```
