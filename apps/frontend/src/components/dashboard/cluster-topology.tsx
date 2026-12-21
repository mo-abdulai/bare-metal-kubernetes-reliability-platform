import { ArrowRightLeft, Cpu } from "lucide-react";

import { StatusBadge } from "@/components/ui/status-badge";
import type { StatusValue } from "@/components/ui/status-badge";
import { nodeStatusLabel } from "@/lib/utils/styles";
import type { ClusterNode } from "@/types/infrastructure";

interface ClusterTopologyProps {
  nodes: ClusterNode[];
  sourceLabel?: string;
  sourceStatus?: StatusValue;
}

export function ClusterTopology({ nodes, sourceLabel = "K3s Cluster · static architecture model", sourceStatus = "Documented" }: ClusterTopologyProps) {
  const [controlPlane, worker] = nodes;

  return (
    <section className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">Infrastructure Topology</p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-500">{sourceLabel}</p>
        </div>
        <StatusBadge status={sourceStatus} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_auto_1fr] lg:items-center">
        <TopologyNode node={controlPlane} />
        <div className="flex items-center justify-center gap-2 text-xs font-medium text-zinc-400 dark:text-zinc-500 lg:flex-col">
          <ArrowRightLeft aria-hidden="true" className="h-4 w-4 text-blue-500 dark:text-blue-400" />
          <span>cluster link</span>
        </div>
        <TopologyNode node={worker} />
      </div>
    </section>
  );
}

function TopologyNode({ node }: { node: ClusterNode }) {
  return (
    <article className="rounded-xl border border-zinc-200/60 bg-zinc-50 p-4 dark:border-white/[0.05] dark:bg-surface-850">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
            <Cpu aria-hidden="true" className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">{node.hostname}</h3>
            <p className="text-xs capitalize text-zinc-500">{node.role.replace("-", " ")}</p>
          </div>
        </div>
        <StatusBadge status={node.status} label={nodeStatusLabel(node.status)} />
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
        {[
          ["Architecture", node.architecture],
          ["OS", node.operatingSystem],
          ["CPU", node.cpu],
          ["Memory", node.memory],
          ["Storage", node.storage],
        ].map(([label, value]) => (
          <div key={label} className={label === "Storage" ? "sm:col-span-2" : ""}>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">{label}</dt>
            <dd className="mt-0.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
