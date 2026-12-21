import { Circle } from "lucide-react";

import { statusClasses } from "@/lib/utils/styles";
import type { NodeStatus } from "@/types/infrastructure";
import type { ServiceHealth } from "@/types/services";

export type StatusValue = NodeStatus | ServiceHealth | "Static" | "Verified" | "Documented" | "Ready";

interface StatusBadgeProps {
  status: StatusValue;
  label?: string;
}

const liveStatuses = new Set<string>(["connected", "ok", "ready", "Ready", "Verified", "configured"]);

export function StatusBadge({ status, label }: StatusBadgeProps) {
  const display = label || status;
  const isLive = liveStatuses.has(status);

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium ${statusClasses(status === "Ready" ? "Verified" : status)}`}>
      {isLive ? (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-50" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
        </span>
      ) : (
        <Circle aria-hidden="true" className="h-2 w-2 shrink-0 fill-current" />
      )}
      {display}
    </span>
  );
}
