import { NextResponse } from "next/server";

import {
  getClusterInventoryResult,
  getMetricsSummaryResult,
  getPlatformStatusResult,
  getRecentEventsResult,
  getRecentLogsResult,
} from "@/lib/api/opspulse";

export const dynamic = "force-dynamic";

export async function GET() {
  const [apiStatus, clusterInventory, metricsSummary, recentLogs, recentEvents] = await Promise.all([
    getPlatformStatusResult(),
    getClusterInventoryResult(),
    getMetricsSummaryResult(),
    getRecentLogsResult(),
    getRecentEventsResult(),
  ]);

  return NextResponse.json({ apiStatus, clusterInventory, metricsSummary, recentLogs, recentEvents });
}
