<!-- category: Resource Pressure -->
<!-- signals: high cpu, CPU pressure -->
<!-- last_updated: 2026-12-09 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh high-cpu -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh high-cpu -->
<!-- expected_signals: CPU usage at the container limit, CFS throttling, CPU_BURN_STARTED log -->
# Runbook: High CPU

## Purpose

Investigate elevated CPU usage on nodes or workloads.

## Symptoms

- Prometheus reports high CPU usage.
- API latency or workload readiness degrades.

## Impact

Sustained CPU pressure can delay probes, scheduling, and request handling.

## Initial Checks

- Identify the node and workload consuming CPU.
- Check whether the spike aligns with deployment or validation tests.

## Diagnostic Commands

```bash
sudo k3s kubectl top nodes
sudo k3s kubectl top pods -A --sort-by=cpu
sudo k3s kubectl get events -A --sort-by=.lastTimestamp
```

## Likely Causes

- Expensive request path.
- Excessive logging or scraping.
- Build/test workload running on a cluster node.

## Remediation

- Stop nonessential test workloads.
- Scale or roll back the offending workload.
- Tune scrape/log volume if observability components are causing pressure.

## Verification

```bash
sudo k3s kubectl top nodes
sudo k3s kubectl top pods -A --sort-by=cpu
```

## Escalation

Escalate if control-plane responsiveness degrades.

## Prevention

- Use conservative resource requests and limits.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh high-cpu
```

Expected observations:

- Pod `opspulse-chaos-high-cpu-*` is `Running` and Ready; nothing looks broken in `kubectl get pods`.
- `kubectl top pods -n opspulse-chaos` shows it using about `250m`, exactly its CPU limit.
- In Prometheus, `rate(container_cpu_cfs_throttled_periods_total{namespace="opspulse-chaos"}[5m])` is above zero.
- Node CPU rises slightly, but the limit stops the loop from starving other workloads.

Practice:

- Find the top CPU consumer with `kubectl top pods -A --sort-by=cpu`.
- Compare its usage with its requests and limits, and explain throttling versus node pressure.
- Remediate by scaling it down: `kubectl scale deployment opspulse-chaos-high-cpu -n opspulse-chaos --replicas=0`, then confirm with `kubectl top`.

Cleanup:

```bash
./scripts/incidents/cleanup.sh high-cpu
```
