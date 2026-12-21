#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
# shellcheck source=lib/checks.sh
source "${SCRIPT_DIR}/lib/checks.sh"

YES=false
DRY_RUN=false
CLEANUP=false
LIST=false
SCENARIO=""

usage() {
  cat <<EOF
Usage:
  ./scripts/incidents/incident.sh
  ./scripts/incidents/incident.sh --list
  ./scripts/incidents/incident.sh <scenario> [--yes] [--dry-run]
  ./scripts/incidents/incident.sh --cleanup <scenario>

Examples:
  ./scripts/incidents/incident.sh crashloopbackoff
  ./scripts/incidents/incident.sh oomkilled --dry-run
  ./scripts/incidents/incident.sh service-no-endpoints --yes
EOF
}

list_scenarios() {
  printf '%-24s %-28s %-12s\n' "SCENARIO" "RUNBOOK" "MODE"
  local scenario
  for scenario in "${SCENARIOS[@]}"; do
    printf '%-24s %-28s %-12s\n' "${scenario}" "$(scenario_runbook "${scenario}")" "$(scenario_mode "${scenario}")"
  done
}

interactive_menu() {
  cat <<EOF
OpsPulse Incident Reproduction Framework

Select scenario:

1) CrashLoopBackOff
2) ImagePullBackOff
3) OOMKilled
4) Failed Health Check
5) Missing ConfigMap
6) Missing Secret
7) Service Has No Endpoints
8) Node Affinity Failure
9) Node Taint Scheduling Failure
10) Resource Quota Failure
11) Insufficient Resources
12) Unbound PVC
13) Init Container Failure
14) Runtime Error
15) Argo CD Drift Detection
16) Pod Pending
17) DNS Resolution Failure
18) Deployment Unavailable
19) High CPU
20) High Memory
21) Deployment Rollback
22) API Unavailable
23) Argo CD Degraded
24) Node NotReady

q) Quit
EOF
  printf '\nSelection: '
  read -r selection
  case "${selection}" in
    1) SCENARIO="crashloopbackoff" ;;
    2) SCENARIO="imagepullbackoff" ;;
    3) SCENARIO="oomkilled" ;;
    4) SCENARIO="failed-healthcheck" ;;
    5) SCENARIO="missing-configmap" ;;
    6) SCENARIO="missing-secret" ;;
    7) SCENARIO="service-no-endpoints" ;;
    8) SCENARIO="node-affinity" ;;
    9) SCENARIO="node-taint" ;;
    10) SCENARIO="resource-quota" ;;
    11) SCENARIO="insufficient-resources" ;;
    12) SCENARIO="unbound-pvc" ;;
    13) SCENARIO="init-container-failure" ;;
    14) SCENARIO="runtime-error" ;;
    15) SCENARIO="argocd-drift" ;;
    16) SCENARIO="pod-pending" ;;
    17) SCENARIO="dns-resolution" ;;
    18) SCENARIO="deployment-unavailable" ;;
    19) SCENARIO="high-cpu" ;;
    20) SCENARIO="high-memory" ;;
    21) SCENARIO="deployment-rollback" ;;
    22) SCENARIO="api-unavailable" ;;
    23) SCENARIO="argocd-degraded" ;;
    24) SCENARIO="node-not-ready" ;;
    q|Q) exit 0 ;;
    *) error "Invalid selection: ${selection}"; exit 1 ;;
  esac
}

confirm_scenario() {
  local scenario="$1"
  [[ "${YES}" == "true" ]] && return 0

  cat <<EOF
Scenario: $(scenario_title "${scenario}")

This will create temporary resources in namespace:
${CHAOS_NAMESPACE}

No production application resources will be modified.

Continue? [y/N] 
EOF
  read -r answer
  [[ "${answer}" == "y" || "${answer}" == "Y" ]]
}

pod_name_for() {
  local scenario="$1"
  kubectl_cmd get pods -n "${CHAOS_NAMESPACE}" -l "$(resource_selector "${scenario}")" \
    -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true
}

wait_for_state() {
  local scenario="$1"
  local timeout="${2:-${DEFAULT_TIMEOUT}}"
  local observed=""
  local pod=""
  local attempt=1

  info "Waiting for $(scenario_expected_state "${scenario}")..." >&2
  while (( attempt <= timeout )); do
    case "${scenario}" in
      crashloopbackoff|runtime-error)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}' 2>/dev/null || true)"
        [[ "${observed}" == "CrashLoopBackOff" ]] && printf '%s\n' "${observed}" && return 0
        ;;
      imagepullbackoff)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}' 2>/dev/null || true)"
        [[ "${observed}" == "ImagePullBackOff" || "${observed}" == "ErrImagePull" ]] && printf '%s\n' "${observed}" && return 0
        ;;
      oomkilled)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}' 2>/dev/null || true)"
        [[ "${observed}" == "OOMKilled" ]] && printf '%s\n' "${observed}" && return 0
        ;;
      failed-healthcheck)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null || true)"
        [[ "${observed}" == "false" ]] && printf '%s\n' "Ready=false" && return 0
        ;;
      missing-configmap|missing-secret)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].state.waiting.reason}' 2>/dev/null || true)"
        [[ "${observed}" == "CreateContainerConfigError" ]] && printf '%s\n' "${observed}" && return 0
        ;;
      service-no-endpoints)
        observed="$(kubectl_cmd get endpoints opspulse-chaos-service -n "${CHAOS_NAMESPACE}" -o jsonpath='{.subsets}' 2>/dev/null || true)"
        [[ "${observed}" == "" ]] && printf '%s\n' "No endpoints" && return 0
        ;;
      node-affinity|insufficient-resources)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
        [[ "${observed}" == "Pending" ]] && printf '%s\n' "${observed}" && return 0
        ;;
      resource-quota)
        if ! apply_manifest "$(manifest_path "${scenario}")" >/tmp/opspulse-resource-quota.out 2>&1; then
          cat /tmp/opspulse-resource-quota.out
          return 0
        fi
        ;;
      unbound-pvc)
        observed="$(kubectl_cmd get pvc opspulse-chaos-unbound-pvc -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
        [[ "${observed}" == "Pending" ]] && printf '%s\n' "PVC Pending" && return 0
        ;;
      pod-pending)
        pod="$(pod_name_for "${scenario}")"
        if [[ "${pod}" != "" ]]; then
          observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
          if [[ "${observed}" == "Pending" ]] && kubectl_cmd get events -n "${CHAOS_NAMESPACE}" \
            --field-selector "involvedObject.name=${pod},reason=FailedScheduling" -o name 2>/dev/null | grep -q .; then
            printf '%s\n' "Pending (FailedScheduling)" && return 0
          fi
        fi
        ;;
      dns-resolution)
        pod="$(pod_name_for "${scenario}")"
        if [[ "${pod}" != "" ]] && kubectl_cmd logs "${pod}" -n "${CHAOS_NAMESPACE}" --tail=20 2>/dev/null | grep -q DNS_LOOKUP_FAILED; then
          observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.containerStatuses[0].ready}' 2>/dev/null || true)"
          [[ "${observed}" == "false" ]] && printf '%s\n' "DNS_LOOKUP_FAILED, Ready=false" && return 0
          observed="DNS_LOOKUP_FAILED, waiting for Ready=false"
        fi
        ;;
      deployment-unavailable)
        observed="$(kubectl_cmd get deployment opspulse-chaos-deployment-unavailable -n "${CHAOS_NAMESPACE}" \
          -o jsonpath='{.status.conditions[?(@.type=="Progressing")].reason}' 2>/dev/null || true)"
        if [[ "${observed}" == "ProgressDeadlineExceeded" ]]; then
          printf '%s\n' "0/2 available, ProgressDeadlineExceeded" && return 0
        fi
        ;;
      high-cpu)
        pod="$(pod_name_for "${scenario}")"
        if [[ "${pod}" != "" ]]; then
          observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
          if [[ "${observed}" == "Running" ]] && kubectl_cmd logs "${pod}" -n "${CHAOS_NAMESPACE}" --tail=5 2>/dev/null | grep -q CPU_BURN_STARTED; then
            printf '%s\n' "Running, busy loop capped at 250m CPU" && return 0
          fi
        fi
        ;;
      high-memory)
        pod="$(pod_name_for "${scenario}")"
        if [[ "${pod}" != "" ]]; then
          observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
          if [[ "${observed}" == "Running" ]] && kubectl_cmd logs "${pod}" -n "${CHAOS_NAMESPACE}" --tail=5 2>/dev/null | grep -q MEMORY_BALLAST_ALLOCATED; then
            printf '%s\n' "Running, holding 96Mi of a 128Mi limit" && return 0
          fi
        fi
        ;;
      deployment-rollback)
        observed="$(kubectl_cmd get pods -n "${CHAOS_NAMESPACE}" -l app=opspulse-chaos-deployment-rollback \
          -o jsonpath='{.items[*].status.containerStatuses[0].state.waiting.reason}' 2>/dev/null || true)"
        if [[ "${observed}" == *ErrImagePull* || "${observed}" == *ImagePullBackOff* ]]; then
          local available
          available="$(kubectl_cmd get deployment opspulse-chaos-deployment-rollback -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.availableReplicas}' 2>/dev/null || true)"
          [[ "${available}" == "1" ]] && printf '%s\n' "v2 Pod stuck in image pull, v1 still serving (1 available)" && return 0
        fi
        ;;
      api-unavailable)
        if kubectl_cmd logs opspulse-chaos-api-client -n "${CHAOS_NAMESPACE}" --tail=5 2>/dev/null | grep -q API_HEALTH_FAILED; then
          observed="$(kubectl_cmd get endpoints opspulse-chaos-api -n "${CHAOS_NAMESPACE}" -o jsonpath='{.subsets}' 2>/dev/null || true)"
          [[ "${observed}" == "" ]] && printf '%s\n' "API scaled to 0, no endpoints, client logs API_HEALTH_FAILED" && return 0
          observed="API_HEALTH_FAILED, waiting for empty endpoints"
        fi
        ;;
      init-container-failure)
        pod="$(pod_name_for "${scenario}")"
        observed="$(kubectl_cmd get pod "${pod}" -n "${CHAOS_NAMESPACE}" -o jsonpath='{.status.initContainerStatuses[0].state.waiting.reason}' 2>/dev/null || true)"
        [[ "${observed}" == "CrashLoopBackOff" ]] && printf '%s\n' "${observed}" && return 0
        ;;
    esac

    printf '[%s/%s] Observed state: %s\n' "${attempt}" "${timeout}" "${observed:-waiting}" >&2
    sleep 1
    attempt=$((attempt + 1))
  done

  return 1
}

post_apply() {
  local scenario="$1"
  case "${scenario}" in
    deployment-rollback)
      local deployment="deployment/opspulse-chaos-deployment-rollback"
      info "Waiting for the known-good release (v1) to become available..."
      kubectl_cmd rollout status "${deployment}" -n "${CHAOS_NAMESPACE}" --timeout="${DEFAULT_TIMEOUT}s"
      info "Shipping the bad release (v2): an image tag that does not exist."
      kubectl_cmd set image "${deployment}" -n "${CHAOS_NAMESPACE}" http=nginx:0.0.0-opspulse-bad-release
      # Keep the value free of spaces: KUBECTL_CMD may run through ssh, which re-splits arguments.
      kubectl_cmd annotate "${deployment}" -n "${CHAOS_NAMESPACE}" --overwrite \
        kubernetes.io/change-cause=v2-bad-release-nginx:0.0.0-opspulse-bad-release
      ;;
  esac
}

print_result() {
  local scenario="$1"
  local observed="$2"
  section "INCIDENT REPRODUCED"
  cat <<EOF
Scenario:
$(scenario_title "${scenario}")

Namespace:
${CHAOS_NAMESPACE}

Expected State:
$(scenario_expected_state "${scenario}")

Observed State:
${observed}

Runbook:
$(runbook_path "${scenario}")

Useful diagnostics:

$(print_diagnostics "${scenario}")

Observability:

$(print_observability_guidance)

Cleanup:

./scripts/incidents/cleanup.sh ${scenario}
EOF
}

dry_run() {
  local scenario="$1"
  section "DRY RUN"
  cat <<EOF
Scenario: $(scenario_title "${scenario}")
Manifest: $(manifest_path "${scenario}")
Namespace: ${CHAOS_NAMESPACE}
Expected State: $(scenario_expected_state "${scenario}")
Prometheus Signal: $(scenario_prometheus_signal "${scenario}")
Loki/Event Evidence: $(scenario_loki_signal "${scenario}")
Runbook: $(runbook_path "${scenario}")
Cleanup: ./scripts/incidents/cleanup.sh ${scenario}

No cluster changes were made.
EOF
  if [[ "$(scenario_mode "${scenario}")" != "manual-only" ]]; then
    apply_manifest "$(manifest_path "${scenario}")" --dry-run=client >/dev/null
  fi
}

manual_only() {
  local scenario="$1"
  section "MANUAL-ONLY SCENARIO"
  if [[ "${scenario}" == "argocd-drift" ]]; then
    cat <<EOF
Scenario: $(scenario_title "${scenario}")

This scenario is intentionally manual because it validates Argo CD self-healing
against a GitOps-managed workload. It should only be run after Argo CD is
installed and the opspulse Application is Synced/Healthy.

Safe drift command:

sudo k3s kubectl scale deployment/opspulse-web -n opspulse --replicas=1

Expected:
Argo CD detects OutOfSync and restores the Git-desired replica count.

Verification:

sudo k3s kubectl get application opspulse -n argocd
sudo k3s kubectl get deployment opspulse-web -n opspulse

Runbook:
$(runbook_path "${scenario}")
EOF
    return 0
  fi

  if [[ "${scenario}" == "argocd-degraded" ]]; then
    cat <<EOF
Scenario: $(scenario_title "${scenario}")

This scenario is manual because it creates an Argo CD Application, which the
runner is not allowed to do. Nothing was changed.

1. Make sure scripts/incidents/manual/ is committed and pushed to main.

2. Create the throwaway Application (it deploys a bad image into ${CHAOS_NAMESPACE}):

sudo k3s kubectl apply -f scripts/incidents/manual/argocd-degraded-application.yaml

3. Watch Sync go to Synced while Health goes Progressing, then Degraded (~1-2 min):

sudo k3s kubectl get application opspulse-chaos-degraded -n argocd -w

4. Investigate it with the runbook commands:

sudo k3s kubectl describe application opspulse-chaos-degraded -n argocd
sudo k3s kubectl get pods -n ${CHAOS_NAMESPACE} -l opspulse.io/scenario=argocd-degraded
sudo k3s kubectl get events -n ${CHAOS_NAMESPACE} --sort-by=.lastTimestamp

5. Practise the GitOps fix: change the image to nginx:1.27-alpine in
scripts/incidents/manual/argocd-degraded/deployment.yaml, commit and push, and
watch Health return to Healthy.

Cleanup (the finalizer also deletes the Deployment it created):

sudo k3s kubectl delete application opspulse-chaos-degraded -n argocd

Runbook:
$(runbook_path "${scenario}")
EOF
    return 0
  fi

  if [[ "${scenario}" == "node-not-ready" ]]; then
    cat <<EOF
Scenario: $(scenario_title "${scenario}")

This scenario is manual because it takes a real node out of service. The
framework never stops K3s itself. Nothing was changed.

Safe read-only checks you can run now:

sudo k3s kubectl get nodes -o wide
sudo k3s kubectl describe node workpi | sed -n '/Conditions:/,/Addresses:/p'
sudo k3s kubectl get pods -A -o wide --field-selector spec.nodeName=workpi

To practise the full incident, follow the "Reproduction / Validation" section
of the runbook. Only ever use the worker node (workpi), never homepi, which
runs the Kubernetes API.

Runbook:
$(runbook_path "${scenario}")
EOF
    return 0
  fi

  cat <<EOF
Scenario: $(scenario_title "${scenario}")

This scenario is intentionally manual-only because safely reproducing it would
require changing real node taints or relying on cluster-specific taint state.

No resources were created.

Runbook:
$(runbook_path "${scenario}")

Safe alternative:
Use node-affinity or insufficient-resources to reproduce scheduler failures
without modifying production node taints.
EOF
}

run_scenario() {
  local scenario="$1"
  local observed

  if [[ "$(scenario_mode "${scenario}")" == "manual-only" ]]; then
    manual_only "${scenario}"
    return 0
  fi

  preflight "${scenario}"

  if [[ "${DRY_RUN}" == "true" ]]; then
    dry_run "${scenario}"
    return 0
  fi

  if ! confirm_scenario "${scenario}"; then
    warn "Cancelled."
    exit 1
  fi

  ensure_namespace
  info "Applying scenario manifest: $(manifest_path "${scenario}")"
  if [[ "${scenario}" == "resource-quota" ]]; then
    apply_manifest "$(manifest_path "${scenario}")" >/tmp/opspulse-resource-quota.out 2>&1 || true
  else
    apply_manifest "$(manifest_path "${scenario}")"
  fi
  post_apply "${scenario}"

  if observed="$(wait_for_state "${scenario}" "${DEFAULT_TIMEOUT}")"; then
    success "Incident reproduced successfully."
    print_result "${scenario}" "${observed}"
  else
    error "Timed out waiting for expected scenario state."
    kubectl_cmd get all,pvc,events -n "${CHAOS_NAMESPACE}" --sort-by=.metadata.name || true
    printf '\nCleanup:\n./scripts/incidents/cleanup.sh %s\n' "${scenario}"
    exit 1
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --list) LIST=true; shift ;;
    --yes|-y) YES=true; shift ;;
    --dry-run) DRY_RUN=true; shift ;;
    --cleanup) CLEANUP=true; shift; SCENARIO="${1:-}"; shift || true ;;
    --help|-h) usage; exit 0 ;;
    -*)
      error "Unknown option: $1"
      usage
      exit 1
      ;;
    *)
      SCENARIO="$1"
      shift
      ;;
  esac
done

if [[ "${LIST}" == "true" ]]; then
  list_scenarios
  exit 0
fi

if [[ "${CLEANUP}" == "true" ]]; then
  exec "${SCRIPT_DIR}/cleanup.sh" "${SCENARIO}"
fi

if [[ "${SCENARIO}" == "" ]]; then
  interactive_menu
fi

run_scenario "${SCENARIO}"
