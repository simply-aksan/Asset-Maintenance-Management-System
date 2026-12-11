package handlers

import (
	"math"
	"net/http"
	"sync"

	"github.com/cmms/backend/internal/cache"
	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AnalyticsHandler struct {
	db    *pgxpool.Pool
	cache *cache.Store
}

func NewAnalyticsHandler(db *pgxpool.Pool, c *cache.Store) *AnalyticsHandler {
	return &AnalyticsHandler{db: db, cache: c}
}

// Overview aggregates maintenance spend (parts + labor + vendor), downtime, MTTR, PM vs CM ratio,
// 6-month trend, top cost assets, and inventory valuation in parallel goroutines with in-memory caching.
func (h *AnalyticsHandler) Overview(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	const cacheKey = "analytics:overview"
	if cached, ok := h.cache.Get(cacheKey); ok {
		w.Header().Set("X-Cache", "HIT")
		response.JSON(w, http.StatusOK, cached)
		return
	}

	ctx := r.Context()
	out := models.AnalyticsOverview{
		MonthlyTrend:      make([]models.MonthlyCostPoint, 0),
		TopCostAssets:     make([]models.AssetCostBreakdown, 0),
		ByMaintenanceType: make([]models.TypeCostBreakdown, 0),
		ByAssetCategory:   make([]models.CategoryCostBreakdown, 0),
	}

	var wg sync.WaitGroup
	wg.Add(6)

	// 1. Headline KPI totals
	go func() {
		defer wg.Done()
		_ = h.db.QueryRow(ctx, `
			WITH wo_parts AS (
				SELECT work_order_id, COALESCE(SUM(total_cost), 0)::float8 AS parts_cost
				FROM work_order_parts
				GROUP BY work_order_id
			)
			SELECT
				COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0)::float8,
				COALESCE(SUM(wo.labor_cost), 0)::float8,
				COALESCE(SUM(wo.external_vendor_cost), 0)::float8,
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE wo.status = 'completed')::int,
				COUNT(*) FILTER (WHERE wo.maintenance_type = 'preventive')::int,
				COUNT(*) FILTER (WHERE wo.maintenance_type = 'corrective')::int,
				COALESCE(SUM(wo.downtime_minutes), 0)::int,
				COALESCE(AVG(
					CASE
						WHEN wo.status = 'completed' AND wo.started_at IS NOT NULL AND wo.completed_at IS NOT NULL
							THEN EXTRACT(EPOCH FROM (wo.completed_at - wo.started_at)) / 3600.0
						WHEN wo.status = 'completed' AND wo.downtime_minutes > 0
							THEN wo.downtime_minutes / 60.0
						ELSE NULL
					END
				), 0)::float8
			FROM work_orders wo
			LEFT JOIN wo_parts wp ON wp.work_order_id = wo.id
			WHERE wo.status <> 'cancelled'
		`).Scan(
			&out.TotalPartsCost,
			&out.TotalLaborCost,
			&out.TotalVendorCost,
			&out.TotalWorkOrders,
			&out.CompletedWorkOrders,
			&out.PreventiveCount,
			&out.CorrectiveCount,
			&out.TotalDowntimeMinutes,
			&out.AvgMTTRHours,
		)
	}()

	// 2. Inventory valuation & low stock counts
	go func() {
		defer wg.Done()
		_ = h.db.QueryRow(ctx, `
			SELECT
				COALESCE(SUM(quantity_on_hand * unit_cost), 0)::float8,
				COUNT(*)::int,
				COUNT(*) FILTER (WHERE quantity_on_hand <= min_stock_level)::int
			FROM spare_parts
		`).Scan(&out.InventoryValue, &out.TotalSKUs, &out.LowStockSKUs)
	}()

	// 3. 6-month cost trend
	go func() {
		defer wg.Done()
		monthRows, err := h.db.Query(ctx, `
			WITH months AS (
				SELECT date_trunc('month', NOW()) - (n || ' months')::interval AS m
				FROM generate_series(5, 0, -1) AS n
			),
			wo_parts AS (
				SELECT work_order_id, COALESCE(SUM(total_cost), 0)::float8 AS parts_cost
				FROM work_order_parts
				GROUP BY work_order_id
			)
			SELECT
				TO_CHAR(months.m, 'YYYY-MM') AS month_key,
				TO_CHAR(months.m, 'Mon YY') AS label,
				COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0)::float8 AS parts_cost,
				COALESCE(SUM(wo.labor_cost), 0)::float8 AS labor_cost,
				COALESCE(SUM(wo.external_vendor_cost), 0)::float8 AS vendor_cost,
				COUNT(wo.id)::int AS wo_count,
				COALESCE(SUM(wo.downtime_minutes), 0)::int AS downtime_min
			FROM months
			LEFT JOIN work_orders wo
				ON date_trunc('month', COALESCE(wo.completed_at, wo.reported_at)) = months.m
				AND wo.status <> 'cancelled'
			LEFT JOIN wo_parts wp ON wp.work_order_id = wo.id
			GROUP BY months.m
			ORDER BY months.m ASC
		`)
		if err != nil {
			return
		}
		defer monthRows.Close()
		list := make([]models.MonthlyCostPoint, 0, 6)
		for monthRows.Next() {
			var p models.MonthlyCostPoint
			if err := monthRows.Scan(&p.Month, &p.Label, &p.PartsCost, &p.LaborCost, &p.VendorCost, &p.WOCount, &p.DowntimeMin); err == nil {
				p.TotalCost = p.PartsCost + p.LaborCost + p.VendorCost
				list = append(list, p)
			}
		}
		out.MonthlyTrend = list
	}()

	// 4. Top Cost Assets
	go func() {
		defer wg.Done()
		assetRows, err := h.db.Query(ctx, `
			WITH wo_parts AS (
				SELECT work_order_id, COALESCE(SUM(total_cost), 0)::float8 AS parts_cost
				FROM work_order_parts
				GROUP BY work_order_id
			)
			SELECT
				a.id, a.asset_code, a.name, a.category, a.status,
				COUNT(wo.id)::int AS wo_count,
				COALESCE(SUM(wo.downtime_minutes), 0)::int AS downtime_min,
				COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0)::float8 AS parts_cost,
				COALESCE(SUM(wo.labor_cost), 0)::float8 AS labor_cost,
				COALESCE(SUM(wo.external_vendor_cost), 0)::float8 AS vendor_cost
			FROM assets a
			LEFT JOIN work_orders wo ON wo.asset_id = a.id AND wo.status <> 'cancelled'
			LEFT JOIN wo_parts wp ON wp.work_order_id = wo.id
			GROUP BY a.id, a.asset_code, a.name, a.category, a.status
			ORDER BY (COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0) + COALESCE(SUM(wo.labor_cost), 0) + COALESCE(SUM(wo.external_vendor_cost), 0)) DESC, wo_count DESC
			LIMIT 8
		`)
		if err != nil {
			return
		}
		defer assetRows.Close()
		list := make([]models.AssetCostBreakdown, 0, 8)
		for assetRows.Next() {
			var item models.AssetCostBreakdown
			if err := assetRows.Scan(
				&item.AssetID, &item.AssetCode, &item.AssetName, &item.Category, &item.Status,
				&item.WOCount, &item.DowntimeMin, &item.PartsCost, &item.LaborCost, &item.VendorCost,
			); err == nil {
				item.TotalCost = item.PartsCost + item.LaborCost + item.VendorCost
				list = append(list, item)
			}
		}
		out.TopCostAssets = list
	}()

	// 5. Breakdown by Maintenance Type
	go func() {
		defer wg.Done()
		typeRows, err := h.db.Query(ctx, `
			WITH wo_parts AS (
				SELECT work_order_id, COALESCE(SUM(total_cost), 0)::float8 AS parts_cost
				FROM work_order_parts
				GROUP BY work_order_id
			)
			SELECT
				wo.maintenance_type,
				COUNT(wo.id)::int,
				COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0)::float8,
				COALESCE(SUM(wo.labor_cost), 0)::float8,
				COALESCE(SUM(wo.external_vendor_cost), 0)::float8
			FROM work_orders wo
			LEFT JOIN wo_parts wp ON wp.work_order_id = wo.id
			WHERE wo.status <> 'cancelled'
			GROUP BY wo.maintenance_type
			ORDER BY wo.maintenance_type ASC
		`)
		if err != nil {
			return
		}
		defer typeRows.Close()
		list := make([]models.TypeCostBreakdown, 0, 3)
		for typeRows.Next() {
			var t models.TypeCostBreakdown
			if err := typeRows.Scan(&t.MaintenanceType, &t.WOCount, &t.PartsCost, &t.LaborCost, &t.VendorCost); err == nil {
				t.TotalCost = t.PartsCost + t.LaborCost + t.VendorCost
				list = append(list, t)
			}
		}
		out.ByMaintenanceType = list
	}()

	// 6. Breakdown by Asset Category
	go func() {
		defer wg.Done()
		catRows, err := h.db.Query(ctx, `
			WITH wo_parts AS (
				SELECT work_order_id, COALESCE(SUM(total_cost), 0)::float8 AS parts_cost
				FROM work_order_parts
				GROUP BY work_order_id
			)
			SELECT
				a.category,
				COUNT(DISTINCT a.id)::int,
				COUNT(wo.id)::int,
				(COALESCE(SUM(COALESCE(wp.parts_cost, 0)), 0) + COALESCE(SUM(wo.labor_cost), 0) + COALESCE(SUM(wo.external_vendor_cost), 0))::float8
			FROM assets a
			LEFT JOIN work_orders wo ON wo.asset_id = a.id AND wo.status <> 'cancelled'
			LEFT JOIN wo_parts wp ON wp.work_order_id = wo.id
			GROUP BY a.category
			ORDER BY 4 DESC
		`)
		if err != nil {
			return
		}
		defer catRows.Close()
		list := make([]models.CategoryCostBreakdown, 0, 6)
		for catRows.Next() {
			var c models.CategoryCostBreakdown
			if err := catRows.Scan(&c.Category, &c.AssetCount, &c.WOCount, &c.TotalCost); err == nil {
				list = append(list, c)
			}
		}
		out.ByAssetCategory = list
	}()

	wg.Wait()

	out.TotalMaintenanceCost = out.TotalPartsCost + out.TotalLaborCost + out.TotalVendorCost
	out.AvgMTTRHours = math.Round(out.AvgMTTRHours*10) / 10
	pmAndCM := out.PreventiveCount + out.CorrectiveCount
	if pmAndCM > 0 {
		out.PMRatioPercent = math.Round((float64(out.PreventiveCount)/float64(pmAndCM))*1000) / 10
	}

	h.cache.Set(cacheKey, out)
	w.Header().Set("X-Cache", "MISS")
	response.JSON(w, http.StatusOK, out)
}
