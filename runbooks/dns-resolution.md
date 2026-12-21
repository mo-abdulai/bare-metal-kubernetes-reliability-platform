<!-- category: Networking -->
<!-- signals: DNSConfigForming, DNS resolution, CoreDNS -->
<!-- last_updated: 2026-12-08 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh dns-resolution -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh dns-resolution -->
<!-- expected_signals: DNS_LOOKUP_FAILED logs, readiness probe failure, Ready false -->
# Runbook: DNS Resolution

## Purpose

Investigate Kubernetes DNS or Pod DNS configuration issues.

## Symptoms

- Events show `DNSConfigForming`.
- Service DNS names fail from Pods.
- CoreDNS errors appear.

## Impact

Workloads may fail to reach internal services such as `opspulse-api`, Prometheus, or Loki.

## Initial Checks

- Check CoreDNS health.
- Confirm Pod DNS events and nameserver limits.

## Diagnostic Commands

```bash
sudo k3s kubectl get pods -n kube-system -l k8s-app=kube-dns
sudo k3s kubectl logs -n kube-system deploy/coredns --tail=100
sudo k3s kubectl get events -A --sort-by=.lastTimestamp
```

## Likely Causes

- Host resolver configuration has too many nameservers.
- CoreDNS Pod unavailable.
- Network path to cluster DNS is broken.

## Remediation

- Restore CoreDNS health first.
- Reduce host resolver nameserver count if Pod DNS config exceeds Kubernetes limits.

## Verification

```bash
sudo k3s kubectl run dns-test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc
```

## Escalation

Escalate if DNS breaks service discovery for OpsPulse or monitoring.

## Prevention

- Keep host resolver configuration simple on cluster nodes.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh dns-resolution
```

Expected observations:

- Pod `opspulse-chaos-dns-resolution` is `Running` but not Ready.
- Container logs repeat `DNS_LOOKUP_FAILED kubernetes.default.svc.cluster.local`.
- Readiness probe failure events appear for the Pod.
- CoreDNS Pods in `kube-system` remain healthy, so the fault is in the Pod's DNS configuration.

Practice:

- Read `/etc/resolv.conf` inside the Pod with `kubectl exec` and compare the nameserver with the `kube-dns` Service IP.
- Inspect the Pod's `dnsPolicy` and `dnsConfig`.
- Explain why `dnsPolicy: None` bypasses cluster DNS, and what `ClusterFirst` would do instead.

Cleanup:

```bash
./scripts/incidents/cleanup.sh dns-resolution
```
