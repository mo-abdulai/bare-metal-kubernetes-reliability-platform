#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"

usage() {
  cat <<USAGE
Usage:
  ./scripts/incidents/status.sh <scenario>
USAGE
}

if [[ $# -ne 1 ]]; then
  usage
  exit 1
fi

scenario="$1"
if ! is_scenario "${scenario}"; then
  error "Unknown scenario: ${scenario}"
  usage
  exit 1
fi

if [[ "$(scenario_mode "${scenario}")" == "manual-only" ]]; then
  warn "Scenario ${scenario} is manual-only; it creates no resources to inspect."
  exit 0
fi

selector="$(resource_selector "${scenario}")"

section "SCENARIO STATUS: $(scenario_title "${scenario}")"
info "Namespace: ${CHAOS_NAMESPACE}"
info "Expected state: $(scenario_expected_state "${scenario}")"

section "RESOURCES"
if ! namespace_error="$(kubectl_cmd get namespace "${CHAOS_NAMESPACE}" 2>&1 >/dev/null)"; then
  if [[ "${namespace_error}" == *NotFound* ]]; then
    warn "Namespace ${CHAOS_NAMESPACE} does not exist. Nothing is running."
    exit 0
  fi
  error "Cannot query the cluster through: ${KUBECTL_CMD}"
  printf '%s\n' "${namespace_error}" >&2
  exit 1
fi

resources="$(kubectl_cmd get deployments,replicasets,pods,services,endpoints,pvc,configmaps,resourcequotas -n "${CHAOS_NAMESPACE}" -l "${selector}" -o wide 2>&1 || true)"
if [[ "${resources}" == "" || "${resources}" == "No resources found"* ]]; then
  warn "No resources for ${scenario} are present. Run the scenario to reproduce it."
  exit 0
fi
printf '%s\n' "${resources}"

section "RECENT EVENTS"
kubectl_cmd get events -n "${CHAOS_NAMESPACE}" --sort-by=.lastTimestamp 2>/dev/null | tail -n 15 || true
