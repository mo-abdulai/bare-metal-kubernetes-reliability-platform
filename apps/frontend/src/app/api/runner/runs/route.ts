import { NextResponse } from "next/server";

import { getRunnerBaseUrl, isRunnerAction, runnerHeaders } from "@/lib/api/runner";

export const dynamic = "force-dynamic";

const SCENARIO_PATTERN = /^[a-z0-9-]{1,64}$/;

function runnerUnavailable(): NextResponse {
  return NextResponse.json({ detail: "The script runner is not configured." }, { status: 503 });
}

export async function POST(request: Request) {
  const baseUrl = getRunnerBaseUrl();
  if (!baseUrl) {
    return runnerUnavailable();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: "Request body must be JSON." }, { status: 400 });
  }

  const { scenario, action } = (body ?? {}) as { scenario?: unknown; action?: unknown };
  if (typeof scenario !== "string" || !SCENARIO_PATTERN.test(scenario) || !isRunnerAction(action)) {
    return NextResponse.json({ detail: "Provide a valid scenario and action." }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${baseUrl}/runs`, {
      method: "POST",
      headers: runnerHeaders({ "Content-Type": "application/json", Accept: "application/json" }),
      body: JSON.stringify({ scenario, action }),
      cache: "no-store",
    });
    const payload = await upstream.json().catch(() => ({ detail: "The runner returned an invalid response." }));
    return NextResponse.json(payload, { status: upstream.status });
  } catch {
    return NextResponse.json({ detail: "The script runner is unreachable." }, { status: 502 });
  }
}

export async function GET() {
  const baseUrl = getRunnerBaseUrl();
  if (!baseUrl) {
    return runnerUnavailable();
  }

  try {
    const upstream = await fetch(`${baseUrl}/runs`, {
      headers: runnerHeaders({ Accept: "application/json" }),
      cache: "no-store",
    });
    const payload = await upstream.json().catch(() => ({ detail: "The runner returned an invalid response." }));
    return NextResponse.json(payload, { status: upstream.status });
  } catch {
    return NextResponse.json({ detail: "The script runner is unreachable." }, { status: 502 });
  }
}
