<!-- category: GitOps -->
<!-- signals: rollback, bad deployment, Git revert -->
<!-- last_updated: 2026-12-09 -->
<!-- reproducible: true -->
<!-- reproduction_command: ./scripts/incidents/incident.sh deployment-rollback -->
<!-- cleanup_command: ./scripts/incidents/cleanup.sh deployment-rollback -->
<!-- expected_signals: New ReplicaSet Pod in ErrImagePull, old ReplicaSet still serving, stalled rollout -->
# Runbook: Deployment Rollback

## Purpose

Roll back an unwanted deployment using Git as the source of truth.

## Symptoms

- A new image or configuration causes degraded health.
- Argo CD reports a failed or degraded Application.
- Kubernetes rollout stalls or Pods fail readiness.

## Impact

The affected workload may be unavailable or running reduced capacity until Git desired state is restored.

## Initial Checks

- Identify the Git revision that introduced the unwanted change.
- Confirm the currently running image and previous known-good image.
- Confirm Argo CD is reconciling the expected branch.

## Diagnostic Commands

```bash
git log --oneline -- gitops/apps/opspulse/overlays/bare-metal/kustomization.yaml
sudo k3s kubectl get application opspulse -n argocd -o yaml
sudo k3s kubectl rollout history deployment/opspulse-web -n opspulse
sudo k3s kubectl get deployment opspulse-web -n opspulse -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```

## Likely Causes

- Bad image tag.
- Manifest change that changed probes, resources, labels, or service selectors incorrectly.
- Configuration change that broke startup or readiness.

## Remediation

- Revert the Git commit or restore the previous image tag in Git.
- Commit and push the rollback.
- Let Argo CD reconcile the rollback.
- Do not use `kubectl rollout undo` as the primary rollback path for GitOps-owned workloads.

## Verification

```bash
sudo k3s kubectl get application opspulse -n argocd -o jsonpath='{.status.sync.status}{" "}{.status.health.status}{"\n"}'
sudo k3s kubectl rollout status deployment/opspulse-web -n opspulse
sudo k3s kubectl get pods -n opspulse -o wide
```

## Escalation

Escalate if the Git rollback is pushed but Argo CD cannot sync or the previous version does not become healthy.

## Prevention

- Use explicit image tags.
- Keep deployment changes small and reviewable.
- Validate rollback during Phase 9 GitOps exercises.

## Reproduction / Validation

This incident can be safely reproduced using the OpsPulse incident framework.

Reproduction commands are intended only for the dedicated OpsPulse test namespace and must not be applied directly to production workloads.

```bash
./scripts/incidents/incident.sh deployment-rollback
```

Expected observations:

- `kubectl rollout history` shows revision 1 (v1, known good) and revision 2 (v2, bad release).
- Two ReplicaSets exist: the old one has `1/1` ready; the new one's Pod is in `ErrImagePull` or `ImagePullBackOff`.
- The Deployment still reports `1` available because `maxUnavailable: 0` keeps v1 running.
- `kubectl rollout status` does not complete and eventually reports the progress deadline.

Practice:

- Find the bad change: compare the image in each ReplicaSet with `kubectl get rs -o wide`.
- Roll back with `kubectl rollout undo deployment/opspulse-chaos-deployment-rollback -n opspulse-chaos` and watch the bad Pod go away.
- Explain why, for GitOps-owned workloads such as `opspulse-web`, you would revert in Git instead: Argo CD would undo a manual `rollout undo`.

Cleanup:

```bash
./scripts/incidents/cleanup.sh deployment-rollback
```
