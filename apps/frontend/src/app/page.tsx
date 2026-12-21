import { LiveDashboard } from "@/components/dashboard/live-dashboard";
import {
  getClusterInventoryResult,
  getMetricsSummaryResult,
  getPlatformStatusResult,
  getRecentEventsResult,
  getRecentLogsResult,
} from "@/lib/api/opspulse";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [apiStatus, clusterInventory, metricsSummary, recentLogs, recentEvents] = await Promise.all([
    getPlatformStatusResult(),
    getClusterInventoryResult(),
    getMetricsSummaryResult(),
    getRecentLogsResult(),
    getRecentEventsResult(),
  ]);

  return (
    <LiveDashboard
      initialData={{ apiStatus, clusterInventory, metricsSummary, recentLogs, recentEvents }}
    />
  );
}
