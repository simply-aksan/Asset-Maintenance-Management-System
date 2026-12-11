import { recordLatency } from "@/lib/latency";
import type {
  AnalyticsOverview,
  ApiEnvelope,
  Asset,
  AssetHistoryResponse,
  AssetMeterReading,
  AuthResponse,
  DashboardSummary,
  HealthStatus,
  Location,
  MaintenanceSchedule,
  PartTransaction,
  Role,
  SparePart,
  User,
  WorkOrder,
  WorkOrderDetail,
  WorkOrderPart,
  WorkOrderStatus,
} from "@/types/cmms";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

const TOKEN_STORAGE_KEY = "cmms_auth_token";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  tokenOverride?: string | null
): Promise<T> {
  const token = tokenOverride !== undefined ? tokenOverride : getStoredToken();
  const headers = new Headers(options.headers);

  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      `Cannot reach backend API at ${API_BASE_URL}. Make sure the Go server is running.`
    );
  }
  const clientMs =
    typeof performance !== "undefined"
      ? Math.max(0.05, Number((performance.now() - t0).toFixed(2)))
      : 0;
  const xCache = res.headers.get("X-Cache");
  const serverTime = res.headers.get("X-Response-Time") || undefined;
  recordLatency({
    source: xCache === "HIT" ? "API_HIT" : "API_MISS",
    clientMs,
    serverHeader: serverTime,
    endpoint: path.split("?")[0],
  });

  let body: ApiEnvelope<T> | null = null;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    body = null;
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code || "HTTP_ERROR",
      body?.error?.message || `Request failed with status ${res.status}`
    );
  }

  if (!body || body.data === undefined) {
    throw new ApiError(res.status, "EMPTY_RESPONSE", "Unexpected empty response");
  }

  return body.data;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v && v !== "all") sp.set(k, v);
  });
  const q = sp.toString();
  return q ? `?${q}` : "";
}

export const api = {
  health: () => request<HealthStatus>("/health", { method: "GET" }, null),

  // Auth & Users
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    department: string;
  }) =>
    request<AuthResponse>(
      "/api/v1/auth/register",
      { method: "POST", body: JSON.stringify(payload) },
      null
    ),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>(
      "/api/v1/auth/login",
      { method: "POST", body: JSON.stringify(payload) },
      null
    ),

  me: (token?: string) =>
    request<User>("/api/v1/auth/me", { method: "GET" }, token),

  listUsers: () => request<User[]>("/api/v1/users", { method: "GET" }),

  updateUserRole: (userId: string, role: Role) =>
    request<User>(`/api/v1/users/${userId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),

  // Dashboard
  dashboardSummary: () =>
    request<DashboardSummary>("/api/v1/dashboard/summary", { method: "GET" }),

  // Locations
  listLocations: () => request<Location[]>("/api/v1/locations", { method: "GET" }),

  createLocation: (payload: {
    code: string;
    name: string;
    site_area: string;
    description: string;
  }) =>
    request<Location>("/api/v1/locations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Assets & QR & History
  listAssets: (filters?: { status?: string; category?: string; search?: string }) =>
    request<Asset[]>(
      `/api/v1/assets${buildQuery(filters || {})}`,
      { method: "GET" }
    ),

  createAsset: (payload: Record<string, unknown>) =>
    request<Asset>("/api/v1/assets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getAsset: (id: string) =>
    request<Asset>(`/api/v1/assets/${id}`, { method: "GET" }),

  getAssetByQR: (qrToken: string) =>
    request<Asset>(`/api/v1/assets/qr/${encodeURIComponent(qrToken)}`, {
      method: "GET",
    }),

  updateAsset: (id: string, payload: Record<string, unknown>) =>
    request<Asset>(`/api/v1/assets/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getAssetHistory: (id: string) =>
    request<AssetHistoryResponse>(`/api/v1/assets/${id}/history`, {
      method: "GET",
    }),

  addMeterReading: (
    assetId: string,
    payload: { reading_value: number; notes: string }
  ) =>
    request<AssetMeterReading>(`/api/v1/assets/${assetId}/meter-readings`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Work Orders
  listWorkOrders: (filters?: {
    status?: string;
    type?: string;
    priority?: string;
    asset_id?: string;
    search?: string;
  }) =>
    request<WorkOrder[]>(
      `/api/v1/work-orders${buildQuery(filters || {})}`,
      { method: "GET" }
    ),

  createWorkOrder: (payload: Record<string, unknown>) =>
    request<WorkOrderDetail>("/api/v1/work-orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getWorkOrder: (id: string) =>
    request<WorkOrderDetail>(`/api/v1/work-orders/${id}`, { method: "GET" }),

  updateWorkOrder: (id: string, payload: Record<string, unknown>) =>
    request<WorkOrderDetail>(`/api/v1/work-orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  updateWorkOrderStatus: (
    id: string,
    payload: {
      status: WorkOrderStatus;
      notes?: string;
      downtime_minutes?: number;
      labor_hours?: number;
      labor_cost?: number;
      external_vendor_cost?: number;
      root_cause?: string;
      resolution_notes?: string;
    }
  ) =>
    request<WorkOrderDetail>(`/api/v1/work-orders/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  consumeWorkOrderPart: (
    workOrderId: string,
    payload: { spare_part_id: string; quantity_used: number; notes?: string }
  ) =>
    request<WorkOrderPart>(`/api/v1/work-orders/${workOrderId}/parts`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Preventive Maintenance Schedules
  listSchedules: (assetId?: string) =>
    request<MaintenanceSchedule[]>(
      `/api/v1/pm-schedules${buildQuery({ asset_id: assetId })}`,
      { method: "GET" }
    ),

  createSchedule: (payload: Record<string, unknown>) =>
    request<MaintenanceSchedule>("/api/v1/pm-schedules", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSchedule: (id: string, payload: Record<string, unknown>) =>
    request<MaintenanceSchedule>(`/api/v1/pm-schedules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  generateScheduleWO: (scheduleId: string) =>
    request<WorkOrder>(`/api/v1/pm-schedules/${scheduleId}/generate-wo`, {
      method: "POST",
    }),

  // Spare Parts Inventory & Ledger
  listSpareParts: (filters?: {
    category?: string;
    search?: string;
    low_stock?: string;
  }) =>
    request<SparePart[]>(
      `/api/v1/spare-parts${buildQuery(filters || {})}`,
      { method: "GET" }
    ),

  createSparePart: (payload: Record<string, unknown>) =>
    request<SparePart>("/api/v1/spare-parts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateSparePart: (id: string, payload: Record<string, unknown>) =>
    request<SparePart>(`/api/v1/spare-parts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  stockInSparePart: (
    id: string,
    payload: {
      quantity: number;
      transaction_type: "stock_in" | "adjustment";
      unit_cost?: number;
      notes?: string;
    }
  ) =>
    request<SparePart>(`/api/v1/spare-parts/${id}/stock-in`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listPartTransactions: (sparePartId?: string) =>
    request<PartTransaction[]>(
      `/api/v1/spare-parts/transactions${buildQuery({ spare_part_id: sparePartId })}`,
      { method: "GET" }
    ),

  // Cost Analytics
  getAnalyticsOverview: () =>
    request<AnalyticsOverview>("/api/v1/analytics/overview", { method: "GET" }),
};
