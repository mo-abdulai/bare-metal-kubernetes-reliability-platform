import { StatusBadge } from "@/components/ui/status-badge";
import type { PlatformSummary } from "@/types/infrastructure";

export function MetricCard({ item }: { item: PlatformSummary }) {
  return (
    <article className="flex flex-col rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">{item.label}</p>
        <StatusBadge status={item.state} />
      </div>
      <p className="mt-4 font-mono text-4xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">{item.value}</p>
      <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-500">{item.description}</p>
    </article>
  );
}
