"use client";

import {
  Activity,
  AlertTriangle,
  BookOpen,
  Boxes,
  FileText,
  Github,
  GitBranch,
  Home,
  Network,
  Server,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/", label: "Overview", icon: Home },
  { href: "/infrastructure", label: "Infrastructure", icon: Server },
  { href: "/workloads", label: "Workloads", icon: Boxes },
  { href: "/services", label: "Services", icon: Network },
  { href: "/incidents", label: "Incidents", icon: AlertTriangle },
  { href: "/runbooks", label: "Runbooks", icon: BookOpen },
  { href: "/gitops", label: "GitOps", icon: GitBranch },
];

const secondaryItems = [
  { href: "/docs", label: "Platform Docs", icon: FileText, disabled: true },
  { href: "#", label: "GitHub", icon: Github, disabled: true },
];

function OpsPulseMark() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
        <Activity aria-hidden="true" className="h-4 w-4" />
      </div>
      <div>
        <div className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">OpsPulse</div>
        <div className="text-[10px] text-zinc-400 dark:text-zinc-500">Reliability Console</div>
      </div>
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden min-h-screen w-60 shrink-0 flex-col border-r border-zinc-200/80 bg-zinc-50 px-3 py-5 dark:border-white/[0.06] dark:bg-surface-950 lg:flex">
      <Link href="/" className="rounded-md px-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
        <OpsPulseMark />
      </Link>

      <nav aria-label="Primary navigation" className="mt-7 flex flex-1 flex-col">
        <ul className="space-y-0.5">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;

            return (
              <li key={item.href} className="relative">
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-[5px] left-0 w-0.5 rounded-r-full bg-blue-500"
                  />
                )}
                <Link
                  href={item.href}
                  className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    isActive
                      ? "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400"
                      : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100"
                  }`}
                  aria-current={isActive ? "page" : undefined}
                >
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                    }`}
                  />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto space-y-4 pt-6">
          <div className="border-t border-zinc-200/80 pt-4 dark:border-white/[0.06]">
            <ul className="space-y-0.5">
              {secondaryItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <span className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-zinc-300 dark:text-zinc-700">
                      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                      {item.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="rounded-lg border border-zinc-200/70 bg-white px-3 py-2.5 dark:border-white/[0.06] dark:bg-surface-900">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-600">Platform</p>
            <p className="mt-1 text-xs font-medium text-zinc-700 dark:text-zinc-400">bare-metal · ARM64</p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-600">K3s · 2 nodes</p>
          </div>
        </div>
      </nav>
    </aside>
  );
}

export { navItems, OpsPulseMark };
