<!-- category: Resource Pressure -->
<!-- signals: high memory, memory pressure -->
<!-- last_updated: 2026-12-09 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh high-memory -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh high-memory -->
<!-- expected_signals: Working set near the memory limit, no OOMKilled, MEMORY_BALLAST_ALLOCATED log -->
# Runbook: High Memory

## Purpose

Investigate elevated node or workload memory usage.

## Symptoms

- Prometheus reports high memory usage.
- Pods are evicted or OOMKilled.
- `workpi` approaches memory pressure.

## Impact

High memory can cause restarts, scheduling failures, or node instability.

## Initial Checks

- Compare node and Pod memory usage.
- Identify recent rollouts or new workloads.

## Diagnostic Commands

```bash
sudo k3s kubectl top nodes
sudo k3s kubectl top pods -A --sort-by=memory
sudo k3s kubectl get events -A --sort-by=.lastTimestamp
```

## Likely Causes

- Workload memory leak.
- Resource limits too low or too high for node capacity.
- Too many Pods on `workpi`.

## Remediation

- Reduce or reschedule nonessential workloads.
- Roll back recent workload changes.
- Tune requests and limits conservatively.

## Verification

```bash
sudo k3s kubectl top nodes
sudo k3s kubectl get pods -A
```

## Escalation

Escalate if high memory threatens `homepi` control-plane stability.

## Prevention

- Keep heavyweight components on `homepi`.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh high-memory
```

Expected observations:

- Pod `opspulse-chaos-high-memory-*` is `Running` with `0` restarts.
- `kubectl top pods -n opspulse-chaos` shows about `96-100Mi` against a `128Mi` limit.
- In Prometheus, `container_memory_working_set_bytes` divided by the limit is about 75%.
- There is no OOMKilled event yet: this is the warning stage before the `oomkilled` scenario.

Practice:

- Find the top memory consumer with `kubectl top pods -A --sort-by=memory`.
- Work out how much headroom is left before the container would be OOMKilled.
- Explain why memory in a `medium: Memory` emptyDir counts against the container's limit.

Cleanup:

```bash
./scripts/incidents/cleanup.sh high-memory
```
