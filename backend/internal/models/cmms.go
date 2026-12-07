package models

import "time"

type Location struct {
	ID          string    `json:"id"`
	Code        string    `json:"code"`
	Name        string    `json:"name"`
	SiteArea    string    `json:"site_area"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type CreateLocationRequest struct {
	Code        string `json:"code"`
	Name        string `json:"name"`
	SiteArea    string `json:"site_area"`
	Description string `json:"description"`
}

type Asset struct {
	ID             string         `json:"id"`
	AssetCode      string         `json:"asset_code"`
	QRToken        string         `json:"qr_token"`
	Name           string         `json:"name"`
	Category       string         `json:"category"`
	Manufacturer   string         `json:"manufacturer"`
	Model          string         `json:"model"`
	SerialNumber   string         `json:"serial_number"`
	LocationID     *string        `json:"location_id"`
	LocationName   string         `json:"location_name,omitempty"`
	LocationCode   string         `json:"location_code,omitempty"`
	Status         string         `json:"status"`
	Criticality    string         `json:"criticality"`
	PurchaseDate   *string        `json:"purchase_date"`
	PurchaseCost   float64        `json:"purchase_cost"`
	MeterUnit      string         `json:"meter_unit"`
	CurrentMeter   float64        `json:"current_meter"`
	Specifications map[string]any `json:"specifications"`
	OpenWOCount    int            `json:"open_wo_count"`
	CreatedAt      time.Time      `json:"created_at"`
	UpdatedAt      time.Time      `json:"updated_at"`
}

type CreateAssetRequest struct {
	AssetCode      string         `json:"asset_code"`
	Name           string         `json:"name"`
	Category       string         `json:"category"`
	Manufacturer   string         `json:"manufacturer"`
	Model          string         `json:"model"`
	SerialNumber   string         `json:"serial_number"`
	LocationID     *string        `json:"location_id"`
	Status         string         `json:"status"`
	Criticality    string         `json:"criticality"`
	PurchaseDate   *string        `json:"purchase_date"`
	PurchaseCost   float64        `json:"purchase_cost"`
	MeterUnit      string         `json:"meter_unit"`
	CurrentMeter   float64        `json:"current_meter"`
	Specifications map[string]any `json:"specifications"`
}

type UpdateAssetRequest struct {
	Name           *string        `json:"name"`
	Category       *string        `json:"category"`
	Manufacturer   *string        `json:"manufacturer"`
	Model          *string        `json:"model"`
	SerialNumber   *string        `json:"serial_number"`
	LocationID     *string        `json:"location_id"`
	Status         *string        `json:"status"`
	Criticality    *string        `json:"criticality"`
	PurchaseDate   *string        `json:"purchase_date"`
	PurchaseCost   *float64       `json:"purchase_cost"`
	MeterUnit      *string        `json:"meter_unit"`
	CurrentMeter   *float64       `json:"current_meter"`
	Specifications map[string]any `json:"specifications"`
}

type AssetMeterReading struct {
	ID             string    `json:"id"`
	AssetID        string    `json:"asset_id"`
	ReadingValue   float64   `json:"reading_value"`
	RecordedBy     *string   `json:"recorded_by"`
	RecordedByName string    `json:"recorded_by_name,omitempty"`
	RecordedAt     time.Time `json:"recorded_at"`
	Notes          string    `json:"notes"`
}

type CreateMeterReadingRequest struct {
	ReadingValue float64 `json:"reading_value"`
	Notes        string  `json:"notes"`
}

type MaintenanceSchedule struct {
	ID                       string     `json:"id"`
	AssetID                  string     `json:"asset_id"`
	AssetCode                string     `json:"asset_code,omitempty"`
	AssetName                string     `json:"asset_name,omitempty"`
	AssetMeterUnit           string     `json:"asset_meter_unit,omitempty"`
	AssetCurrentMeter        float64    `json:"asset_current_meter,omitempty"`
	Title                    string     `json:"title"`
	Description              string     `json:"description"`
	TriggerType              string     `json:"trigger_type"`
	IntervalDays             *int       `json:"interval_days"`
	IntervalMeter            *float64   `json:"interval_meter"`
	LastCompletedAt          *time.Time `json:"last_completed_at"`
	NextDueAt                *time.Time `json:"next_due_at"`
	LastMeterValue           *float64   `json:"last_meter_value"`
	NextDueMeter             *float64   `json:"next_due_meter"`
	DefaultPriority          string     `json:"default_priority"`
	EstimatedDurationMinutes int        `json:"estimated_duration_minutes"`
	AssignedTo               *string    `json:"assigned_to"`
	AssignedToName           string     `json:"assigned_to_name,omitempty"`
	IsActive                 bool       `json:"is_active"`
	CreatedAt                time.Time  `json:"created_at"`
	UpdatedAt                time.Time  `json:"updated_at"`
}

type CreateScheduleRequest struct {
	AssetID                  string   `json:"asset_id"`
	Title                    string   `json:"title"`
	Description              string   `json:"description"`
	TriggerType              string   `json:"trigger_type"`
	IntervalDays             *int     `json:"interval_days"`
	IntervalMeter            *float64 `json:"interval_meter"`
	NextDueAt                *string  `json:"next_due_at"`
	NextDueMeter             *float64 `json:"next_due_meter"`
	DefaultPriority          string   `json:"default_priority"`
	EstimatedDurationMinutes int      `json:"estimated_duration_minutes"`
	AssignedTo               *string  `json:"assigned_to"`
}

type UpdateScheduleRequest struct {
	Title                    *string  `json:"title"`
	Description              *string  `json:"description"`
	TriggerType              *string  `json:"trigger_type"`
	IntervalDays             *int     `json:"interval_days"`
	IntervalMeter            *float64 `json:"interval_meter"`
	NextDueAt                *string  `json:"next_due_at"`
	NextDueMeter             *float64 `json:"next_due_meter"`
	DefaultPriority          *string  `json:"default_priority"`
	EstimatedDurationMinutes *int     `json:"estimated_duration_minutes"`
	AssignedTo               *string  `json:"assigned_to"`
	IsActive                 *bool    `json:"is_active"`
}

type WorkOrder struct {
	ID                 string     `json:"id"`
	WONumber           string     `json:"wo_number"`
	AssetID            string     `json:"asset_id"`
	AssetCode          string     `json:"asset_code,omitempty"`
	AssetName          string     `json:"asset_name,omitempty"`
	AssetCategory      string     `json:"asset_category,omitempty"`
	LocationName       string     `json:"location_name,omitempty"`
	ScheduleID         *string    `json:"schedule_id"`
	Title              string     `json:"title"`
	Description        string     `json:"description"`
	MaintenanceType    string     `json:"maintenance_type"`
	Priority           string     `json:"priority"`
	Status             string     `json:"status"`
	RequestedBy        *string    `json:"requested_by"`
	RequestedByName    string     `json:"requested_by_name,omitempty"`
	AssignedTo         *string    `json:"assigned_to"`
	AssignedToName     string     `json:"assigned_to_name,omitempty"`
	ReportedAt         time.Time  `json:"reported_at"`
	ScheduledDate      *time.Time `json:"scheduled_date"`
	StartedAt          *time.Time `json:"started_at"`
	CompletedAt        *time.Time `json:"completed_at"`
	DowntimeMinutes    int        `json:"downtime_minutes"`
	LaborHours         float64    `json:"labor_hours"`
	LaborCost          float64    `json:"labor_cost"`
	ExternalVendorCost float64    `json:"external_vendor_cost"`
	FailureCode        string     `json:"failure_code"`
	RootCause          string     `json:"root_cause"`
	ResolutionNotes    string     `json:"resolution_notes"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`
}

type WorkOrderLog struct {
	ID          string    `json:"id"`
	WorkOrderID string    `json:"work_order_id"`
	ActorID     *string   `json:"actor_id"`
	ActorName   string    `json:"actor_name,omitempty"`
	ActorRole   string    `json:"actor_role,omitempty"`
	Action      string    `json:"action"`
	OldStatus   string    `json:"old_status"`
	NewStatus   string    `json:"new_status"`
	Notes       string    `json:"notes"`
	CreatedAt   time.Time `json:"created_at"`
}

type WorkOrderDetail struct {
	WorkOrder
	Logs []WorkOrderLog `json:"logs"`
}

type CreateWorkOrderRequest struct {
	AssetID         string  `json:"asset_id"`
	ScheduleID      *string `json:"schedule_id"`
	Title           string  `json:"title"`
	Description     string  `json:"description"`
	MaintenanceType string  `json:"maintenance_type"`
	Priority        string  `json:"priority"`
	AssignedTo      *string `json:"assigned_to"`
	ScheduledDate   *string `json:"scheduled_date"`
	FailureCode     string  `json:"failure_code"`
}

type UpdateWorkOrderRequest struct {
	Title              *string  `json:"title"`
	Description        *string  `json:"description"`
	Priority           *string  `json:"priority"`
	AssignedTo         *string  `json:"assigned_to"`
	ScheduledDate      *string  `json:"scheduled_date"`
	DowntimeMinutes    *int     `json:"downtime_minutes"`
	LaborHours         *float64 `json:"labor_hours"`
	LaborCost          *float64 `json:"labor_cost"`
	ExternalVendorCost *float64 `json:"external_vendor_cost"`
	FailureCode        *string  `json:"failure_code"`
	RootCause          *string  `json:"root_cause"`
	ResolutionNotes    *string  `json:"resolution_notes"`
}

type UpdateWorkOrderStatusRequest struct {
	Status          string   `json:"status"`
	Notes           string   `json:"notes"`
	DowntimeMinutes *int     `json:"downtime_minutes"`
	LaborHours      *float64 `json:"labor_hours"`
	LaborCost       *float64 `json:"labor_cost"`
	RootCause       *string  `json:"root_cause"`
	ResolutionNotes *string  `json:"resolution_notes"`
}

type AssetHistoryResponse struct {
	Asset         Asset               `json:"asset"`
	WorkOrders    []WorkOrder         `json:"work_orders"`
	MeterReadings []AssetMeterReading `json:"meter_readings"`
}

type DashboardSummary struct {
	TotalAssets            int                   `json:"total_assets"`
	OperationalAssets      int                   `json:"operational_assets"`
	UnderMaintenanceAssets int                   `json:"under_maintenance_assets"`
	DownAssets             int                   `json:"down_assets"`
	OpenWorkOrders         int                   `json:"open_work_orders"`
	InProgressWorkOrders   int                   `json:"in_progress_work_orders"`
	CompletedWorkOrders    int                   `json:"completed_work_orders"`
	CriticalWorkOrders     int                   `json:"critical_work_orders"`
	DuePMSchedules         int                   `json:"due_pm_schedules"`
	RecentAssets           []Asset               `json:"recent_assets"`
	ActiveWorkOrders       []WorkOrder           `json:"active_work_orders"`
	UpcomingSchedules      []MaintenanceSchedule `json:"upcoming_schedules"`
}

type SparePart struct {
	ID              string    `json:"id"`
	PartNumber      string    `json:"part_number"`
	Name            string    `json:"name"`
	Category        string    `json:"category"`
	Unit            string    `json:"unit"`
	QuantityOnHand  float64   `json:"quantity_on_hand"`
	MinStockLevel   float64   `json:"min_stock_level"`
	UnitCost        float64   `json:"unit_cost"`
	StorageLocation string    `json:"storage_location"`
	SupplierName    string    `json:"supplier_name"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}
