"use client";

import "@xterm/xterm/css/xterm.css";

import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import { Activity, Eraser, FlaskConical, Loader2, Play, SquareTerminal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type RunnerAction = "dry-run" | "reproduce" | "status" | "cleanup";
type RunStatus = "idle" | "starting" | "running" | "succeeded" | "failed" | "timed_out" | "disconnected";

interface RunTerminalProps {
  scenarioId: string;
  scenarioTitle: string;
  expectedState: string;
  /** False for manual-only scenarios: only the guide (dry-run) can be shown. */
  runnable: boolean;
  enabled: boolean;
}

interface RunSummary {
  id: string;
  status: "running" | "succeeded" | "failed" | "timed_out";
  exitCode: number | null;
}

const ACTIONS: { action: RunnerAction; label: string; icon: typeof Play; confirm?: string; tone: string }[] = [
  {
    action: "dry-run",
    label: "Dry run",
    icon: FlaskConical,
    tone: "border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800",
  },
  {
    action: "reproduce",
    label: "Reproduce",
    icon: Play,
    confirm: "This creates failing workloads in the opspulse-chaos namespace. Continue?",
    tone: "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 dark:border-blue-500 dark:bg-blue-600 dark:hover:bg-blue-500",
  },
  {
    action: "status",
    label: "Status",
    icon: Activity,
    tone: "border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800",
  },
  {
    action: "cleanup",
    label: "Cleanup",
    icon: Trash2,
    confirm: "This deletes the scenario's resources from opspulse-chaos. Continue?",
    tone: "border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40",
  },
];

const STATUS_STYLES: Record<RunStatus, { label: string; className: string }> = {
  idle: { label: "Idle", className: "border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400" },
  starting: { label: "Starting", className: "border-blue-300 text-blue-700 dark:border-blue-900 dark:text-blue-300" },
  running: { label: "Running", className: "border-blue-300 text-blue-700 dark:border-blue-900 dark:text-blue-300" },
  succeeded: { label: "Succeeded", className: "border-emerald-300 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300" },
  failed: { label: "Failed", className: "border-rose-300 text-rose-700 dark:border-rose-900 dark:text-rose-300" },
  timed_out: { label: "Timed out", className: "border-amber-300 text-amber-700 dark:border-amber-900 dark:text-amber-300" },
  disconnected: { label: "Disconnected", className: "border-amber-300 text-amber-700 dark:border-amber-900 dark:text-amber-300" },
};

const TERMINAL_THEME = {
  background: "#020617",
  foreground: "#e2e8f0",
  cursor: "#020617",
  selectionBackground: "rgba(59, 130, 246, 0.35)",
  black: "#1e293b",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#facc15",
  blue: "#60a5fa",
  magenta: "#c084fc",
  cyan: "#22d3ee",
  white: "#e2e8f0",
  brightBlack: "#64748b",
};

export function RunTerminal({ scenarioId, scenarioTitle, expectedState, runnable, enabled }: RunTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sourceRef = useRef<EventSource | null>(null);
  const [status, setStatus] = useState<RunStatus>("idle");
  const [activeAction, setActiveAction] = useState<RunnerAction | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = status === "starting" || status === "running";

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;

    // xterm touches `window`, so load it only in the browser.
    void Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]).then(([{ Terminal: XTerm }, { FitAddon: Fit }]) => {
      if (disposed || !containerRef.current) {
        return;
      }
      const terminal = new XTerm({
        convertEol: true,
        disableStdin: true,
        cursorBlink: false,
        fontFamily: 'ui-monospace, "SF Mono", "Fira Code", Menlo, monospace',
        fontSize: 12,
        lineHeight: 1.25,
        scrollback: 5000,
        theme: TERMINAL_THEME,
      });
      const fit = new Fit();
      terminal.loadAddon(fit);
      terminal.open(containerRef.current);
      fit.fit();
      terminal.writeln(`\x1b[2mOpsPulse runner · ${scenarioTitle}\x1b[0m`);
      terminal.writeln(
        runnable
          ? "\x1b[2mChoose an action above. Output streams here as the script runs.\x1b[0m"
          : "\x1b[2mManual-only scenario. Press Show guide for the step-by-step exercise.\x1b[0m",
      );
      terminalRef.current = terminal;
      fitRef.current = fit;

      resizeObserver = new ResizeObserver(() => fit.fit());
      resizeObserver.observe(containerRef.current);
    });

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      sourceRef.current?.close();
      terminalRef.current?.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, [scenarioTitle, runnable]);

  const follow = useCallback((runId: string) => {
    sourceRef.current?.close();
    const source = new EventSource(`/api/runner/runs/${runId}/stream`);
    sourceRef.current = source;

    source.addEventListener("start", () => setStatus("running"));
    source.addEventListener("output", (event) => {
      const { data } = JSON.parse((event as MessageEvent<string>).data) as { data: string };
      terminalRef.current?.write(data);
    });
    source.addEventListener("end", (event) => {
      const summary = JSON.parse((event as MessageEvent<string>).data) as RunSummary;
      source.close();
      setStatus(summary.status);
      setExitCode(summary.exitCode);
      const colour = summary.status === "succeeded" ? "32" : "31";
      terminalRef.current?.writeln(`\r\n\x1b[${colour}m● ${summary.status.replace("_", " ")} (exit ${summary.exitCode ?? "n/a"})\x1b[0m`);
    });
    source.onerror = () => {
      // The browser would reconnect and replay the whole log; stop instead and report it.
      if (source.readyState !== EventSource.CLOSED) {
        source.close();
      }
      setStatus((current) => (current === "running" || current === "starting" ? "disconnected" : current));
    };
  }, []);

  async function start(action: RunnerAction, confirmMessage?: string) {
    if (busy || !enabled) {
      return;
    }
    if (confirmMessage && !window.confirm(confirmMessage)) {
      return;
    }

    setError(null);
    setExitCode(null);
    setActiveAction(action);
    setStatus("starting");
    terminalRef.current?.writeln(`\r\n\x1b[36m▶ ${action} ${scenarioId}\x1b[0m`);

    try {
      const response = await fetch("/api/runner/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: scenarioId, action }),
      });
      const payload = (await response.json().catch(() => ({}))) as { id?: string; detail?: string; activeRunId?: string };

      if (response.status === 409 && payload.activeRunId) {
        terminalRef.current?.writeln("\x1b[33mAnother run is in progress; attaching to it.\x1b[0m");
        follow(payload.activeRunId);
        return;
      }
      if (!response.ok || !payload.id) {
        throw new Error(payload.detail || `Runner returned HTTP ${response.status}.`);
      }
      follow(payload.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to start the run.";
      setError(message);
      setStatus("failed");
      terminalRef.current?.writeln(`\x1b[31m${message}\x1b[0m`);
    }
  }

  const statusStyle = STATUS_STYLES[status];
  const visibleActions = runnable
    ? ACTIONS
    : ACTIONS.filter(({ action }) => action === "dry-run").map((entry) => ({ ...entry, label: "Show guide" }));

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-surface-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2">
          <SquareTerminal className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 dark:text-slate-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-slate-50">Run scenario</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Expected: {expectedState}
            </p>
          </div>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border px-2 py-1 text-xs font-medium ${statusStyle.className}`}>
          {busy ? <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> : null}
          {statusStyle.label}
          {activeAction && status !== "idle" ? ` · ${activeAction}` : ""}
          {exitCode !== null && !busy ? ` · exit ${exitCode}` : ""}
        </span>
      </div>

      {!enabled ? (
        <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          The runner is disabled. Set <code className="font-mono">RUNNER_ENABLED=true</code> on the runner to allow runs from this page.
        </p>
      ) : null}

      {!runnable ? (
        <p className="mt-4 rounded-md border border-slate-300 bg-slate-50 p-3 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          This scenario is manual-only: reproducing it would touch real nodes or Argo CD, so the runner will not do it for you.
          Show guide prints the safe step-by-step exercise without changing the cluster.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {visibleActions.map(({ action, label, icon: Icon, confirm, tone }) => (
          <button
            key={action}
            type="button"
            onClick={() => void start(action, confirm)}
            disabled={busy || !enabled}
            className={`inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:focus:ring-offset-surface-900 ${tone}`}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => terminalRef.current?.clear()}
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm text-slate-500 transition hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <Eraser aria-hidden="true" className="h-4 w-4" />
          Clear
        </button>
      </div>

      {error ? <p className="mt-3 text-sm text-rose-700 dark:text-rose-300">{error}</p> : null}

      <div className="mt-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 p-3 dark:border-slate-800">
        <div ref={containerRef} className="h-80 w-full" aria-label="Script output" role="log" />
      </div>
    </section>
  );
}
