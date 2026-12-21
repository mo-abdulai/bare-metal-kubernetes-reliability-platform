import { CheckCircle2, FileText } from "lucide-react";

import type { PlatformActivity } from "@/types/infrastructure";

interface ActivityFeedProps {
  activity: PlatformActivity[];
  title?: string;
  description?: string;
}

export function ActivityFeed({
  activity,
  title = "Recent Activity",
  description = "Repository-backed project milestones, not live operational events.",
}: ActivityFeedProps) {
  return (
    <section className="rounded-xl border border-zinc-200/70 bg-white p-5 dark:border-white/[0.07] dark:bg-surface-900">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">{title}</p>
      <p className="mt-1 text-xs text-zinc-500">{description}</p>

      <ol className="mt-4 space-y-3">
        {activity.map((item) => {
          const Icon = item.status === "completed" ? CheckCircle2 : FileText;

          return (
            <li key={item.id} className="flex gap-3">
              <div className="mt-0.5 shrink-0 text-blue-500 dark:text-blue-400">
                <Icon aria-hidden="true" className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{item.title}</p>
                <p className="text-xs leading-relaxed text-zinc-500">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
