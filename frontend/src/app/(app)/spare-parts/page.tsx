import { ModulePlaceholder } from "@/components/module-placeholder";

export default function SparePartsPage() {
  return (
    <ModulePlaceholder
      phase="Tahap 4"
      title="Spare Parts Inventory Tracking"
      description="Manajemen stok suku cadang, alert minimum stock, stock-in gudang, dan pemotongan otomatis secara atomik saat digunakan di Work Order."
      tables={["spare_parts", "work_order_parts", "part_transactions"]}
      endpoints={[
        "GET /api/v1/spare-parts",
        "POST /api/v1/spare-parts",
        "POST /api/v1/spare-parts/{id}/stock-in",
        "POST /api/v1/work-orders/{id}/parts",
      ]}
    />
  );
}
