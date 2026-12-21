"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { ClusterTopology } from "@/components/dashboard/cluster-topology";
import { MetricCard } from "@/components/dashboard/metric-card";
import { RelativeTime } from "@/components/ui/relative-time";
import { StatusBadge } from "@/components/ui/status-badge";
import type {
  EventsResult,
  LiveClusterResult,
  LogsResult,
  MetricsResult,
  OpsPulseApiResult,
} from "@/lib/api/opspulse";
import { clusterNodes, platformActivity, platformCapabilities, platformSummary } from "@/lib/data/infrastructure";
import type { ClusterNode, NodeRole, NodeStatus, PlatformActivity } from "@/types/infrastructure";

export interface DashboardData {
  apiStatus: OpsPulseApiResult;
  clusterInventory: LiveClusterResult;
  metricsSummary: MetricsResult;
  recentLogs: LogsResult;
  recentEvents: EventsResult;
}

function normalizeNodeRole(role: string): NodeRole {
  return role === "control-plane" ? "control-plane" : "worker";
}

function normalizeNodeStatus(status: string): NodeStatus {
  return status === "Ready" ? "ready" : status === "NotReady" ? "not-ready" : "unknown";
}

function liveNodesToTopologyNodes(nodes: Array<{
  name: string; role: string; status: string; architecture: string; osImage: string;
  kernelVersion: string; kubeletVersion: string; containerRuntime: string; internalIp: string;
  cpuCapacity: string; cpuAllocatable: string; memoryCapacity: string; memoryAllocatable: string;
  storageCapacity: string; storageAllocatable: string;
}>): ClusterNode[] {
  return nodes.map((node) => ({
    id: node.name,
    hostname: node.name,
    role: normalizeNodeRole(node.role),
    architecture: node.architecture,
    operatingSystem: node.osImage,
    cpu: `${node.cpuCapacity} / ${node.cpuAllocatable} allocatable`,
    memory: `${node.memoryCapacity} / ${node.memoryAllocatable} allocatable`,
    storage: `${node.storageCapacity} / ${node.storageAllocatable} allocatable`,
    k3sVersion: node.kubeletVersion,
    networkAddress: node.internalIp,
    status: normalizeNodeStatus(node.status),
    notes: `${node.kernelVersion} · ${node.containerRuntime}`,
  }));
}

function utilizationBarColor(pct: number) {
  if (pct >= 90) return "bg-red-500 dark:bg-red-400";
  if (pct >= 70) return "bg-amber-500 dark:bg-amber-400";
  return "bg-emerald-500 dark:bg-emerald-400";
}

function utilizationTextColor(pct: number) {
  if (pct >= 90) return "text-red-600 dark:text-red-400";
  if (pct >= 70) return "text-amber-600 dark:text-amber-400";
  return "text-zinc-900 dark:text-zinc-100";
}

function UtilizationBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">{label}</span>
        <span className={`font-mono text-sm font-semibold tabular-nums ${utilizationTextColor(percent)}`}>{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-surface-800">
        <div
          className={`h-full rounded-full transition-all duration-700 ${utilizationBarColor(percent)}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
    </div>
  );
}

const POLL_INTERVAL_MS = 20_000;

export function LiveDashboard({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setLastRefreshedAt(new Date().toISOString());
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        setData(await res.json());
        setLastRefreshedAt(new Date().toISOString());
      }
    } catch {
      // keep existing data on network error
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const { apiStatus, clusterInventory, metricsSummary, recentLogs, recentEvents } = data;

  const platform =
    apiStatus.status === "connected"
      ? { ...apiStatus.data.platform, environment: "bare-metal" }
      : { name: "Bare-Metal Kubernetes Reliability & Operations Platform", environment: "bare-metal", orchestrator: "K3s", architecture: "ARM64" };

  const apiVersion = apiStatus.status === "connected" ? apiStatus.data.service.version : "—";

  const liveSummary =
    clusterInventory.status === "connected"
      ? [
          { label: "Nodes", value: `${clusterInventory.data.summary.readyNodes}/${clusterInventory.data.summary.nodes}`, state: "Ready" as const, description: "Ready nodes in the K3s cluster." },
          { label: "Deployments", value: `${clusterInventory.data.summary.readyDeployments}/${clusterInventory.data.summary.deployments}`, state: "Ready" as const, description: "Available Deployments in the namespace." },
          { label: "Pods", value: `${clusterInventory.data.summary.readyPods}/${clusterInventory.data.summary.pods}`, state: "Ready" as const, description: "Ready Pods in the namespace." },
          { label: "Services", value: `${clusterInventory.data.summary.services}`, state: "Ready" as const, description: "Kubernetes Services exposed." },
        ]
      : platformSummary;

  const topologyNodes = clusterInventory.status === "connected" ? liveNodesToTopologyNodes(clusterInventory.data.nodes) : clusterNodes;
  const liveDeployments = clusterInventory.status === "connected" ? clusterInventory.data.deployments : [];
  const livePods = clusterInventory.status === "connected" ? clusterInventory.data.pods : [];
  const liveServices = clusterInventory.status === "connected" ? clusterInventory.data.services : [];
  const metricNodes = metricsSummary.status === "connected" ? metricsSummary.data.nodes : [];
  const apiMetrics = metricsSummary.status === "connected" ? metricsSummary.data.api : null;

  const liveEvents: PlatformActivity[] =
    clusterInventory.status === "connected"
      ? [
          ...liveDeployments.map((d) => ({ id: `deployment-${d.name}`, title: `${d.name} deployment available`, detail: `${d.ready}/${d.desired} replicas ready using ${d.image}.`, status: "completed" as const })),
          ...livePods.slice(0, 4).map((p) => ({ id: `pod-${p.name}`, title: `${p.name} running on ${p.nodeName}`, detail: `${p.phase} pod at ${p.podIp} with ${p.restarts} restarts.`, status: "completed" as const })),
        ]
      : [];

  const metaItems: [string, string][] = [
    ["Environment", platform.environment],
    ["Orchestrator", platform.orchestrator],
    ["Architecture", platform.architecture],
    ["API Version", apiVersion],
    ["Backend", apiStatus.status === "connected" ? "Connected" : "Unavailable"],
  ];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5">

      {/* ── Header ── */}
      <section className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-500">OpsPulse Infrastructure Console</p>
            <h1 className="mt-1.5 text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">{platform.name}</h1>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge status="Documented" label={`bare-metal · ${platform.architecture} · ${platform.orchestrator}`} />
              <StatusBadge status={apiStatus.status === "connected" ? "connected" : "unavailable"} label={apiStatus.status === "connected" ? "Backend Connected" : "Backend Unavailable"} />
              <StatusBadge status={clusterInventory.status === "connected" ? "connected" : "unavailable"} label={clusterInventory.status === "connected" ? "Kubernetes API" : "Inventory Unavailable"} />
              <StatusBadge status={metricsSummary.status === "connected" ? "connected" : "unavailable"} label={metricsSummary.status === "connected" ? "Prometheus" : "Metrics Unavailable"} />
              <StatusBadge status={recentLogs.status === "connected" ? "connected" : "unavailable"} label={recentLogs.status === "connected" ? "Logs Live" : "Logs Unavailable"} />
            </div>
            <div className="flex items-center justify-end gap-3">
              {lastRefreshedAt ? <RelativeTime value={lastRefreshedAt} prefix="Refreshed" /> : null}
              <button
                onClick={refresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/70 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50 dark:border-white/[0.08] dark:bg-surface-900 dark:text-zinc-400 dark:hover:bg-white/[0.04]"
              >
                <RefreshCw aria-hidden="true" className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Alert banners ── */}
      {apiStatus.status === "unavailable" ? (
        <section className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-300">
          OpsPulse API is currently unavailable. Static infrastructure information remains visible while backend communication recovers.
        </section>
      ) : null}

      {clusterInventory.status === "unavailable" ? (
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-300">
          Kubernetes inventory is currently unavailable. Documented repository data remains visible as a fallback.
        </section>
      ) : null}

      {/* ── Summary metric cards ── */}
      <section aria-label="Platform summary" className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {liveSummary.map((item) => (
          <MetricCard key={item.label} item={item} />
        ))}
      </section>

      {/* ── Platform metadata strip ── */}
      <section aria-label="API platform metadata" className="overflow-hidden rounded-xl border border-zinc-200/70 bg-white dark:border-white/[0.07] dark:bg-surface-900">
        <dl className="grid grid-cols-2 divide-x divide-y divide-zinc-200/70 sm:grid-cols-3 xl:grid-cols-5 dark:divide-white/[0.06]">
          {metaItems.map(([label, value]) => (
            <div key={label} className="px-4 py-3">
              <dt className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-600">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-200">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── Cluster topology ── */}
      <ClusterTopology
        nodes={topologyNodes}
        sourceLabel={clusterInventory.status === "connected" ? `K3s Cluster · live ${clusterInventory.data.namespace} inventory` : "K3s Cluster · repository fallback"}
        sourceStatus={clusterInventory.status === "connected" ? "connected" : "Documented"}
      />

      {/* ── Live Resource Utilization ── */}
      <section aria-label="Prometheus node utilization" className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Live Resource Utilization</p>
          <StatusBadge status={metricsSummary.status === "connected" ? "connected" : "unavailable"} label={metricsSummary.status === "connected" ? "Metrics Live" : "Metrics Unavailable"} />
        </div>
        <p className="mt-1 text-xs text-zinc-500">Node-exporter Prometheus metrics · green &lt;70% · amber &lt;90% · red ≥90%</p>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {metricNodes.length > 0 ? (
            metricNodes.map((node) => (
              <article key={node.name} className="rounded-xl border border-zinc-200/60 bg-zinc-50 p-4 dark:border-white/[0.05] dark:bg-surface-850">
                <h3 className="mb-4 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{node.name}</h3>
                <div className="space-y-3.5">
                  <UtilizationBar percent={node.cpuPercent} label="CPU" />
                  <UtilizationBar percent={node.memoryPercent} label="Memory" />
                  <UtilizationBar percent={node.filesystemPercent} label="Filesystem" />
                </div>
              </article>
            ))
          ) : (
            <p className="text-sm text-zinc-500">Prometheus utilization metrics are unavailable.</p>
          )}
        </div>
      </section>

      {/* ── Operational snapshot ── */}
      <section aria-label="Live operational snapshot" className="grid gap-4 xl:grid-cols-3">

        {/* Deployments */}
        <div className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Deployments</p>
          <div className="mt-4 space-y-2">
            {liveDeployments.length > 0 ? (
              liveDeployments.map((deployment) => (
                <div key={deployment.name} className="rounded-lg border border-zinc-200/60 bg-zinc-50 p-3 dark:border-white/[0.05] dark:bg-surface-850">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{deployment.name}</p>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">{deployment.image}</p>
                    </div>
                    <StatusBadge status={deployment.status === "available" ? "connected" : "unknown"} label={`${deployment.ready}/${deployment.desired}`} />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-zinc-500">Live deployment data is unavailable.</p>
            )}
          </div>
        </div>

        {/* Pod Placement */}
        <div className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Pod Placement</p>
          <div className="mt-4 space-y-2">
            {livePods.length > 0 ? (
              livePods.map((pod) => {
                const restartBg =
                  pod.restarts > 5 ? "border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20"
                  : pod.restarts > 0 ? "border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/20"
                  : "border-zinc-200/60 bg-zinc-50 dark:border-white/[0.05] dark:bg-surface-850";
                const restartText =
                  pod.restarts > 5 ? "text-red-600 dark:text-red-400"
                  : "text-amber-600 dark:text-amber-400";
                return (
                  <div key={pod.name} className={`flex items-start justify-between gap-3 rounded-lg border p-3 ${restartBg}`}>
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{pod.name}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">{pod.nodeName} · {pod.podIp}</p>
                      {pod.restarts > 0 ? (
                        <p className={`mt-0.5 text-xs font-semibold ${restartText}`}>{pod.restarts} restart{pod.restarts !== 1 ? "s" : ""}</p>
                      ) : null}
                    </div>
                    <StatusBadge status={pod.ready ? "connected" : "unknown"} label={pod.phase} />
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-zinc-500">Live pod data is unavailable.</p>
            )}
          </div>
        </div>

        {/* Services */}
        <div className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Services</p>
          <div className="mt-4 space-y-2">
            {liveServices.length > 0 ? (
              liveServices.map((service) => (
                <div key={service.name} className="rounded-lg border border-zinc-200/60 bg-zinc-50 p-3 dark:border-white/[0.05] dark:bg-surface-850">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{service.name}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">{service.type} · {service.ports.join(", ")}</p>
                    </div>
                    <StatusBadge status={service.readyEndpoints > 0 ? "connected" : "unknown"} label={`${service.readyEndpoints} ep`} />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-zinc-500">Live service data is unavailable.</p>
            )}
          </div>
        </div>
      </section>

      {/* ── API Metrics ── */}
      <section aria-label="OpsPulse API metrics" className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">OpsPulse API Metrics</p>
          <StatusBadge status={apiMetrics?.up ? "connected" : "unavailable"} label={apiMetrics?.up ? "Scrape Up" : "Scrape Unavailable"} />
        </div>
        <p className="mt-1 text-xs text-zinc-500">FastAPI `/metrics` endpoint scraped by Prometheus.</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-zinc-200/60 bg-zinc-50 p-3 dark:border-white/[0.05] dark:bg-surface-850">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">Request rate</dt>
            <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{apiMetrics ? `${apiMetrics.requestRatePerSecond}/s` : "—"}</dd>
          </div>
          <div className={`rounded-lg border p-3 ${apiMetrics && apiMetrics.errorRatePerSecond > 0 ? "border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20" : "border-zinc-200/60 bg-zinc-50 dark:border-white/[0.05] dark:bg-surface-850"}`}>
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">5xx rate</dt>
            <dd className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${apiMetrics && apiMetrics.errorRatePerSecond > 0 ? "text-red-600 dark:text-red-400" : "text-zinc-900 dark:text-zinc-100"}`}>
              {apiMetrics ? `${apiMetrics.errorRatePerSecond}/s` : "—"}
            </dd>
          </div>
          <div className="rounded-lg border border-zinc-200/60 bg-zinc-50 p-3 dark:border-white/[0.05] dark:bg-surface-850">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">p95 duration</dt>
            <dd className="mt-1.5 font-mono text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{apiMetrics?.p95DurationSeconds != null ? `${apiMetrics.p95DurationSeconds}s` : "—"}</dd>
          </div>
        </dl>
      </section>

      {/* ── Recent Events + Log Signals ── */}
      <section aria-label="Recent operational events" className="grid gap-4 xl:grid-cols-2">

        <div className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Operational Events</p>
            <StatusBadge status={recentEvents.status === "connected" ? "connected" : "unavailable"} label={recentEvents.status === "connected" ? "Events Live" : "Unavailable"} />
          </div>
          <div className="mt-4 space-y-2">
            {recentEvents.status === "connected" && recentEvents.data.length > 0 ? (
              recentEvents.data.slice(0, 5).map((event) => {
                const isWarning = event.type === "Warning";
                const itemBg = isWarning
                  ? "border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/20"
                  : "border-zinc-200/60 bg-zinc-50 dark:border-white/[0.05] dark:bg-surface-850";
                return (
                  <div key={`${event.timestamp}-${event.reason}-${event.objectName}`} className={`rounded-lg border p-3 ${itemBg}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        {new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <StatusBadge status={isWarning ? "unavailable" : "Documented"} label={event.type} />
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{event.reason}</p>
                    </div>
                    <p className="mt-1.5 text-xs text-zinc-500">{event.objectKind} {event.objectName}</p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-400 dark:text-zinc-500">{event.message}</p>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-zinc-500">
                {recentEvents.status === "connected" ? "No recent Kubernetes events returned." : "Kubernetes events are currently unavailable."}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <div className="flex items-center justify-between gap-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Log Signals</p>
            <StatusBadge status={recentLogs.status === "connected" ? "connected" : "unavailable"} label={recentLogs.status === "connected" ? "Loki Connected" : "Unavailable"} />
          </div>
          <div className="mt-4 space-y-2">
            {recentLogs.status === "connected" && recentLogs.data.length > 0 ? (
              recentLogs.data.slice(0, 5).map((entry) => {
                const isError = entry.level === "error";
                const itemBg = isError
                  ? "border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20"
                  : "border-zinc-200/60 bg-zinc-50 dark:border-white/[0.05] dark:bg-surface-850";
                return (
                  <div key={`${entry.timestamp}-${entry.pod}-${entry.message}`} className={`rounded-lg border p-3 ${itemBg}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                      <StatusBadge status={isError ? "unavailable" : "Documented"} label={entry.level.toUpperCase()} />
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{entry.service}</p>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-zinc-500">{entry.message}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">{entry.pod || "unknown pod"} · {entry.node || "unknown node"}</p>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-zinc-500">
                {recentLogs.status === "connected" ? "No recent error-level log signals returned." : "Loki is currently unavailable."}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── Platform Capabilities + Activity Feeds ── */}
      <div className="grid gap-5 xl:grid-cols-[1fr_400px]">
        <section className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Platform Capabilities</p>
          <p className="mt-1 text-xs text-zinc-500">
            {clusterInventory.status === "connected" ? "Verified by live Kubernetes inventory." : "Verified from repository architecture documentation."}
          </p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {platformCapabilities.map((capability) => (
              <li key={capability} className="rounded-lg border border-zinc-200/60 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-white/[0.05] dark:bg-surface-850 dark:text-zinc-300">
                {capability}
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-5">
          <ActivityFeed
            activity={liveEvents}
            title="Live Events"
            description={clusterInventory.status === "connected" ? "Current deployment and pod readiness from the Kubernetes API." : "Live Kubernetes events are unavailable while inventory is disconnected."}
          />
          <ActivityFeed
            activity={platformActivity}
            title="Project Milestones"
            description="Repository-backed implementation milestones and validation history."
          />
        </div>
      </div>

    </div>
  );
}
