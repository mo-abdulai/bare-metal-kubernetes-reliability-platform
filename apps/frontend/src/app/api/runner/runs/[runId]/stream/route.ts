import { NextResponse } from "next/server";

import { getRunnerBaseUrl, isRunId, runnerHeaders } from "@/lib/api/runner";

export const dynamic = "force-dynamic";

interface StreamRouteContext {
  params: Promise<{ runId: string }>;
}

// Pipes the runner's Server-Sent Events straight through to the browser.
export async function GET(request: Request, { params }: StreamRouteContext) {
  const { runId } = await params;
  const baseUrl = getRunnerBaseUrl();
  if (!baseUrl) {
    return NextResponse.json({ detail: "The script runner is not configured." }, { status: 503 });
  }
  if (!isRunId(runId)) {
    return NextResponse.json({ detail: "Invalid run id." }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/runs/${runId}/stream`, {
      headers: runnerHeaders({ Accept: "text/event-stream" }),
      cache: "no-store",
      // Stop reading from the runner as soon as the browser disconnects.
      signal: request.signal,
    });
  } catch {
    return NextResponse.json({ detail: "The script runner is unreachable." }, { status: 502 });
  }

  if (!upstream.ok || !upstream.body) {
    const payload = await upstream.json().catch(() => ({ detail: "Run stream is unavailable." }));
    return NextResponse.json(payload, { status: upstream.status || 502 });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
