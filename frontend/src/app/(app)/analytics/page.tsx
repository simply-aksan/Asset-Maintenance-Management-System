import { ModulePlaceholder } from "@/components/module-placeholder";

export default function AnalyticsPage() {
  return (
    <ModulePlaceholder
      phase="Tahap 4"
      title="Maintenance Cost Analytics"
      description="Dashboard eksekutif untuk memantau total biaya maintenance (parts + labor + vendor), tren bulanan, downtime, dan rasio PM vs CM."
      tables={["work_orders", "work_order_parts", "assets"]}
      endpoints={[
        "GET /api/v1/analytics/overview",
        "GET /api/v1/analytics/cost-by-asset",
        "GET /api/v1/analytics/monthly-trend",
      ]}
    />
  );
}
