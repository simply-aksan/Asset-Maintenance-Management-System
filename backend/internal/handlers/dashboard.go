package handlers

import (
	"net/http"

	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DashboardHandler struct {
	db *pgxpool.Pool
}

func NewDashboardHandler(db *pgxpool.Pool) *DashboardHandler {
	return &DashboardHandler{db: db}
}

func (h *DashboardHandler) Summary(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	ctx := r.Context()
	summary := models.DashboardSummary{
		RecentAssets:      make([]models.Asset, 0),
		ActiveWorkOrders:  make([]models.WorkOrder, 0),
		UpcomingSchedules: make([]models.MaintenanceSchedule, 0),
	}

	_ = h.db.QueryRow(ctx, `
		SELECT
			COUNT(*)::int,
			COUNT(*) FILTER (WHERE status = 'operational')::int,
			COUNT(*) FILTER (WHERE status = 'under_maintenance')::int,
			COUNT(*) FILTER (WHERE status = 'down')::int
		FROM assets
	`).Scan(&summary.TotalAssets, &summary.OperationalAssets, &summary.UnderMaintenanceAssets, &summary.DownAssets)

	_ = h.db.QueryRow(ctx, `
		SELECT
			COUNT(*) FILTER (WHERE status IN ('open', 'assigned', 'on_hold'))::int,
			COUNT(*) FILTER (WHERE status = 'in_progress')::int,
			COUNT(*) FILTER (WHERE status = 'completed')::int,
			COUNT(*) FILTER (WHERE priority = 'critical' AND status NOT IN ('completed', 'cancelled'))::int
		FROM work_orders
	`).Scan(&summary.OpenWorkOrders, &summary.InProgressWorkOrders, &summary.CompletedWorkOrders, &summary.CriticalWorkOrders)

	_ = h.db.QueryRow(ctx, `
		SELECT COUNT(*)::int
		FROM maintenance_schedules ms
		JOIN assets a ON a.id = ms.asset_id
		WHERE ms.is_active = TRUE
		  AND (
			(ms.next_due_at IS NOT NULL AND ms.next_due_at <= NOW() + INTERVAL '7 days')
			OR (ms.next_due_meter IS NOT NULL AND a.current_meter >= ms.next_due_meter)
		  )
	`).Scan(&summary.DuePMSchedules)

	assetRows, err := h.db.Query(ctx, assetSelectQuery+`
		ORDER BY CASE a.status WHEN 'down' THEN 1 WHEN 'under_maintenance' THEN 2 WHEN 'operational' THEN 3 ELSE 4 END,
		         a.updated_at DESC
		LIMIT 8
	`)
	if err == nil {
		defer assetRows.Close()
		for assetRows.Next() {
			if a, err := scanAsset(assetRows); err == nil {
				summary.RecentAssets = append(summary.RecentAssets, a)
			}
		}
	}

	woRows, err := h.db.Query(ctx, workOrderSelectQuery+`
		WHERE wo.status NOT IN ('cancelled')
		ORDER BY
			CASE wo.status WHEN 'in_progress' THEN 1 WHEN 'open' THEN 2 WHEN 'assigned' THEN 3 WHEN 'on_hold' THEN 4 ELSE 5 END,
			CASE wo.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
			wo.created_at DESC
		LIMIT 8
	`)
	if err == nil {
		defer woRows.Close()
		for woRows.Next() {
			if wo, err := scanWorkOrder(woRows); err == nil {
				summary.ActiveWorkOrders = append(summary.ActiveWorkOrders, wo)
			}
		}
	}

	schedRows, err := h.db.Query(ctx, scheduleSelectQuery+`
		WHERE ms.is_active = TRUE
		ORDER BY ms.next_due_at ASC NULLS LAST
		LIMIT 6
	`)
	if err == nil {
		defer schedRows.Close()
		for schedRows.Next() {
			if s, err := scanSchedule(schedRows); err == nil {
				summary.UpcomingSchedules = append(summary.UpcomingSchedules, s)
			}
		}
	}

	response.JSON(w, http.StatusOK, summary)
}
