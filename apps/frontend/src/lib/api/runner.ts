export type RunnerAction = "dry-run" | "reproduce" | "status" | "cleanup";

export const RUNNER_ACTIONS: readonly RunnerAction[] = ["dry-run", "reproduce", "status", "cleanup"];

export interface RunnerScenario {
  id: string;
  title: string;
  runbook: string;
  mode: string;
  expectedState: string;
  runnable: boolean;
}

export interface RunnerScenarioLookup {
  enabled: boolean;
  scenario: RunnerScenario;
}

interface RunnerScenariosResponse {
  enabled: boolean;
  scenarios: RunnerScenario[];
}

const RUN_ID_PATTERN = /^[a-f0-9]{12}$/;

export function isRunId(value: string): boolean {
  return RUN_ID_PATTERN.test(value);
}

export function isRunnerAction(value: unknown): value is RunnerAction {
  return typeof value === "string" && (RUNNER_ACTIONS as readonly string[]).includes(value);
}

export function getRunnerBaseUrl(): string | null {
  return process.env.OPSPULSE_RUNNER_URL || null;
}

export function runnerHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = process.env.OPSPULSE_RUNNER_TOKEN;
  return token ? { ...extra, "X-Runner-Token": token } : extra;
}

/**
 * Finds the incident scenario linked to a runbook, preferring an automatic one over a manual-only guide.
 * Returns null when no runner is configured, it is unreachable, or the runbook has no scenario.
 */
export async function getRunnerScenarioForRunbook(runbookId: string): Promise<RunnerScenarioLookup | null> {
  const baseUrl = getRunnerBaseUrl();
  if (!baseUrl) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(`${baseUrl}/scenarios`, {
      headers: runnerHeaders({ Accept: "application/json" }),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const body = (await response.json()) as RunnerScenariosResponse;
    const linked = body.scenarios.filter((candidate) => candidate.runbook === runbookId);
    // Prefer a scenario that can actually reproduce the incident; fall back to a manual-only guide.
    const scenario = linked.find((candidate) => candidate.runnable) ?? linked[0];
    return scenario ? { enabled: body.enabled, scenario } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
