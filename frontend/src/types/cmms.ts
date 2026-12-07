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

export interface WorkOrderDetail extends WorkOrder {
  logs: WorkOrderLog[];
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
