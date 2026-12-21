"use client";

import { usePathname } from "next/navigation";

import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";

const titles: Record<string, string> = {
  "/": "Overview",
  "/infrastructure": "Infrastructure",
  "/workloads": "Workloads",
  "/services": "Services",
  "/incidents": "Incidents",
  "/runbooks": "Runbooks",
  "/gitops": "GitOps",
};

export function Topbar() {
  const pathname = usePathname();
  const title = titles[pathname] || "OpsPulse";

  return (
    <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-zinc-200/80 bg-zinc-50/90 px-4 backdrop-blur-sm dark:border-white/[0.06] dark:bg-surface-950/90 sm:px-6">
      <div className="flex items-center gap-3">
        <MobileNav />
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
      </div>
      <ThemeToggle />
    </header>
  );
}
