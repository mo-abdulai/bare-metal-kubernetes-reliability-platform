"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { navItems, OpsPulseMark } from "@/components/layout/sidebar";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200/80 text-zinc-500 transition hover:bg-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.06]"
        aria-label="Open navigation"
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-xs flex-col border-r border-white/[0.06] bg-surface-950 px-3 py-5 shadow-panel">
            <div className="flex items-center justify-between px-2">
              <OpsPulseMark />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 transition hover:bg-white/[0.06] focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Close navigation"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="mt-7">
              <ul className="space-y-0.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;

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
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                          isActive
                            ? "bg-blue-500/10 text-blue-400"
                            : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                        }`}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>
        </div>
      ) : null}
    </div>
  );
}
