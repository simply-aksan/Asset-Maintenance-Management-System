package handlers

import (
	"net/http"
	"sync"

	"github.com/cmms/backend/internal/cache"
	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DashboardHandler struct {
	db    *pgxpool.Pool
	cache *cache.Store
}

func NewDashboardHandler(db *pgxpool.Pool, c *cache.Store) *DashboardHandler {
	return &DashboardHandler{db: db, cache: c}
}

func (h *DashboardHandler) Summary(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	const cacheKey = "dashboard:summary"
	if cached, ok := h.cache.Get(cacheKey); ok {
		w.Header().Set("X-Cache", "HIT")
		response.JSON(w, http.StatusOK, cached)
		return
	}

	ctx := r.Context()
	summary := models.DashboardSummary{
		RecentAssets:      make([]models.Asset, 0),
		ActiveWorkOrders:  make([]models.WorkOrder, 0),
		UpcomingSchedules: make([]models.MaintenanceSchedule, 0),
	}

	var wg sync.WaitGroup
	wg.Add(6)

	go func() {
		defer wg.Done()
		_ = h.db.QueryRow(ctx, `
			SELECT
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE status = 'operational')::int,
				COUNT(*) FILTER (WHERE status = 'under_maintenance')::int,
				COUNT(*) FILTER (WHERE status = 'down')::int
			FROM assets
		`).Scan(&summary.TotalAssets, &summary.OperationalAssets, &summary.UnderMaintenanceAssets, &summary.DownAssets)
	}()

	go func() {
		defer wg.Done()
		_ = h.db.QueryRow(ctx, `
			SELECT
				COUNT(*) FILTER (WHERE status IN ('open', 'assigned', 'on_hold'))::int,
				COUNT(*) FILTER (WHERE status = 'in_progress')::int,
				COUNT(*) FILTER (WHERE status = 'completed')::int,
				COUNT(*) FILTER (WHERE priority = 'critical' AND status NOT IN ('completed', 'cancelled'))::int
			FROM work_orders
		`).Scan(&summary.OpenWorkOrders, &summary.InProgressWorkOrders, &summary.CompletedWorkOrders, &summary.CriticalWorkOrders)
	}()

	go func() {
		defer wg.Done()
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
	}()

	go func() {
		defer wg.Done()
		assetRows, err := h.db.Query(ctx, assetSelectQuery+`
			ORDER BY CASE a.status WHEN 'down' THEN 1 WHEN 'under_maintenance' THEN 2 WHEN 'operational' THEN 3 ELSE 4 END,
			         a.updated_at DESC
			LIMIT 8
		`)
		if err != nil {
			return
		}
		defer assetRows.Close()
		list := make([]models.Asset, 0, 8)
		for assetRows.Next() {
			if a, err := scanAsset(assetRows); err == nil {
				list = append(list, a)
			}
		}
		summary.RecentAssets = list
	}()

	go func() {
		defer wg.Done()
		woRows, err := h.db.Query(ctx, workOrderSelectQuery+`
			WHERE wo.status NOT IN ('cancelled')
			ORDER BY
				CASE wo.status WHEN 'in_progress' THEN 1 WHEN 'open' THEN 2 WHEN 'assigned' THEN 3 WHEN 'on_hold' THEN 4 ELSE 5 END,
				CASE wo.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
				wo.created_at DESC
			LIMIT 8
		`)
		if err != nil {
			return
		}
		defer woRows.Close()
		list := make([]models.WorkOrder, 0, 8)
		for woRows.Next() {
			if wo, err := scanWorkOrder(woRows); err == nil {
				list = append(list, wo)
			}
		}
		summary.ActiveWorkOrders = list
	}()

	go func() {
		defer wg.Done()
		schedRows, err := h.db.Query(ctx, scheduleSelectQuery+`
			WHERE ms.is_active = TRUE
			ORDER BY ms.next_due_at ASC NULLS LAST
			LIMIT 6
		`)
		if err != nil {
			return
		}
		defer schedRows.Close()
		list := make([]models.MaintenanceSchedule, 0, 6)
		for schedRows.Next() {
			if s, err := scanSchedule(schedRows); err == nil {
				list = append(list, s)
			}
		}
		summary.UpcomingSchedules = list
	}()

	wg.Wait()

	h.cache.Set(cacheKey, summary)
	w.Header().Set("X-Cache", "MISS")
	response.JSON(w, http.StatusOK, summary)
}
