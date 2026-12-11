export type Role = "admin" | "manager" | "technician" | "operator";

export type AssetStatus =
  | "operational"
  | "under_maintenance"
  | "down"
  | "retired";

export type AssetCategory =
  | "heavy_equipment"
  | "machinery"
  | "vehicle"
  | "facility"
  | "electrical"
  | "other";

export type Criticality = "low" | "medium" | "high" | "critical";

export type MaintenanceType = "preventive" | "corrective" | "inspection";

export type WorkOrderStatus =
  | "open"
  | "assigned"
  | "in_progress"
  | "on_hold"
  | "completed"
  | "cancelled";

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  department: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface HealthStatus {
  status: string;
  service: string;
  environment: string;
  database: "connected" | "unreachable" | "not_configured" | string;
  timestamp: string;
}

export interface Location {
  id: string;
  code: string;
  name: string;
  site_area: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface Asset {
  id: string;
  asset_code: string;
  qr_token: string;
  name: string;
  category: AssetCategory;
  manufacturer: string;
  model: string;
  serial_number: string;
  location_id: string | null;
  location_name?: string;
  location_code?: string;
  status: AssetStatus;
  criticality: Criticality;
  purchase_date: string | null;
  purchase_cost: number;
  meter_unit: "hours" | "km" | "cycles" | "none";
  current_meter: number;
  specifications: Record<string, unknown>;
  open_wo_count: number;
  created_at: string;
  updated_at: string;
}

export interface AssetMeterReading {
  id: string;
  asset_id: string;
  reading_value: number;
  recorded_by: string | null;
  recorded_by_name?: string;
  recorded_at: string;
  notes: string;
}

export interface MaintenanceSchedule {
  id: string;
  asset_id: string;
  asset_code?: string;
  asset_name?: string;
  asset_meter_unit?: string;
  asset_current_meter?: number;
  title: string;
  description: string;
  trigger_type: "time_based" | "meter_based" | "both";
  interval_days: number | null;
  interval_meter: number | null;
  last_completed_at: string | null;
  next_due_at: string | null;
  last_meter_value: number | null;
  next_due_meter: number | null;
  default_priority: Criticality;
  estimated_duration_minutes: number;
  assigned_to: string | null;
  assigned_to_name?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkOrder {
  id: string;
  wo_number: string;
  asset_id: string;
  asset_code?: string;
  asset_name?: string;
  asset_category?: string;
  location_name?: string;
  schedule_id: string | null;
  title: string;
  description: string;
  maintenance_type: MaintenanceType;
  priority: Criticality;
  status: WorkOrderStatus;
  requested_by: string | null;
  requested_by_name?: string;
  assigned_to: string | null;
  assigned_to_name?: string;
  reported_at: string;
  scheduled_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  downtime_minutes: number;
  labor_hours: number;
  labor_cost: number;
  external_vendor_cost: number;
  failure_code: string;
  root_cause: string;
  resolution_notes: string;
  created_at: string;
  updated_at: string;
}

export interface WorkOrderLog {
  id: string;
  work_order_id: string;
  actor_id: string | null;
  actor_name?: string;
  actor_role?: string;
  action: string;
  old_status: string;
  new_status: string;
  notes: string;
  created_at: string;
}

export interface WorkOrderPart {
  id: string;
  work_order_id: string;
  spare_part_id: string;
  part_number?: string;
  part_name?: string;
  unit?: string;
  quantity_used: number;
  unit_cost_snapshot: number;
  total_cost: number;
  added_by: string | null;
  added_by_name?: string;
  created_at: string;
}

export interface WorkOrderDetail extends WorkOrder {
  parts_cost: number;
  total_cost: number;
  parts: WorkOrderPart[];
  logs: WorkOrderLog[];
}

export interface SparePart {
  id: string;
  part_number: string;
  name: string;
  category: string;
  unit: string;
  quantity_on_hand: number;
  min_stock_level: number;
  unit_cost: number;
  storage_location: string;
  supplier_name: string;
  is_low_stock: boolean;
  created_at: string;
  updated_at: string;
}

export interface PartTransaction {
  id: string;
  spare_part_id: string;
  part_number?: string;
  part_name?: string;
  unit?: string;
  work_order_id: string | null;
  wo_number?: string;
  transaction_type: "stock_in" | "stock_out" | "adjustment";
  quantity_delta: number;
  unit_cost: number;
  notes: string;
  performed_by: string | null;
  performed_by_name?: string;
  created_at: string;
}

export interface MonthlyCostPoint {
  month: string;
  label: string;
  parts_cost: number;
  labor_cost: number;
  vendor_cost: number;
  total_cost: number;
  wo_count: number;
  downtime_minutes: number;
}

export interface AssetCostBreakdown {
  asset_id: string;
  asset_code: string;
  asset_name: string;
  category: string;
  status: AssetStatus;
  wo_count: number;
  downtime_minutes: number;
  parts_cost: number;
  labor_cost: number;
  vendor_cost: number;
  total_cost: number;
}

export interface TypeCostBreakdown {
  maintenance_type: MaintenanceType | string;
  wo_count: number;
  parts_cost: number;
  labor_cost: number;
  vendor_cost: number;
  total_cost: number;
}

export interface CategoryCostBreakdown {
  category: string;
  asset_count: number;
  wo_count: number;
  total_cost: number;
}

export interface AnalyticsOverview {
  total_maintenance_cost: number;
  total_parts_cost: number;
  total_labor_cost: number;
  total_vendor_cost: number;
  total_work_orders: number;
  completed_work_orders: number;
  preventive_count: number;
  corrective_count: number;
  pm_ratio_percent: number;
  total_downtime_minutes: number;
  avg_mttr_hours: number;
  inventory_value: number;
  total_skus: number;
  low_stock_skus: number;
  monthly_trend: MonthlyCostPoint[];
  top_cost_assets: AssetCostBreakdown[];
  by_maintenance_type: TypeCostBreakdown[];
  by_asset_category: CategoryCostBreakdown[];
}

export interface AssetHistoryResponse {
  asset: Asset;
  work_orders: WorkOrder[];
  meter_readings: AssetMeterReading[];
}

export interface DashboardSummary {
  total_assets: number;
  operational_assets: number;
  under_maintenance_assets: number;
  down_assets: number;
  open_work_orders: number;
  in_progress_work_orders: number;
  completed_work_orders: number;
  critical_work_orders: number;
  due_pm_schedules: number;
  recent_assets: Asset[];
  active_work_orders: WorkOrder[];
  upcoming_schedules: MaintenanceSchedule[];
}

export interface ApiEnvelope<T> {
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}
