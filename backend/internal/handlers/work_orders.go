package handlers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/cmms/backend/internal/middleware"
	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type WorkOrderHandler struct {
	db *pgxpool.Pool
}

func NewWorkOrderHandler(db *pgxpool.Pool) *WorkOrderHandler {
	return &WorkOrderHandler{db: db}
}

const workOrderSelectQuery = `
	SELECT
		wo.id, wo.wo_number, wo.asset_id,
		a.asset_code, a.name, a.category, COALESCE(l.name, ''),
		wo.schedule_id::text, wo.title, wo.description,
		wo.maintenance_type, wo.priority, wo.status,
		wo.requested_by::text, COALESCE(req_u.full_name, ''),
		wo.assigned_to::text, COALESCE(asg_u.full_name, ''),
		wo.reported_at, wo.scheduled_date, wo.started_at, wo.completed_at,
		wo.downtime_minutes, wo.labor_hours::float8, wo.labor_cost::float8,
		wo.external_vendor_cost::float8,
		wo.failure_code, wo.root_cause, wo.resolution_notes,
		wo.created_at, wo.updated_at
	FROM work_orders wo
	JOIN assets a ON a.id = wo.asset_id
	LEFT JOIN locations l ON l.id = a.location_id
	LEFT JOIN users req_u ON req_u.id = wo.requested_by
	LEFT JOIN users asg_u ON asg_u.id = wo.assigned_to
`

func scanWorkOrder(row pgx.Row) (models.WorkOrder, error) {
	var wo models.WorkOrder
	err := row.Scan(
		&wo.ID, &wo.WONumber, &wo.AssetID,
		&wo.AssetCode, &wo.AssetName, &wo.AssetCategory, &wo.LocationName,
		&wo.ScheduleID, &wo.Title, &wo.Description,
		&wo.MaintenanceType, &wo.Priority, &wo.Status,
		&wo.RequestedBy, &wo.RequestedByName,
		&wo.AssignedTo, &wo.AssignedToName,
		&wo.ReportedAt, &wo.ScheduledDate, &wo.StartedAt, &wo.CompletedAt,
		&wo.DowntimeMinutes, &wo.LaborHours, &wo.LaborCost,
		&wo.ExternalVendorCost,
		&wo.FailureCode, &wo.RootCause, &wo.ResolutionNotes,
		&wo.CreatedAt, &wo.UpdatedAt,
	)
	return wo, err
}

func generateWONumberTx(ctx context.Context, tx pgx.Tx) (string, error) {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(42002)`); err != nil {
		return "", err
	}
	year := time.Now().UTC().Year()
	prefix := fmt.Sprintf("WO-%d-", year)
	var count int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM work_orders WHERE wo_number LIKE $1`, prefix+"%").Scan(&count); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s%04d", prefix, count+1), nil
}

func (h *WorkOrderHandler) List(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	status := strings.TrimSpace(r.URL.Query().Get("status"))
	mType := strings.TrimSpace(r.URL.Query().Get("type"))
	priority := strings.TrimSpace(r.URL.Query().Get("priority"))
	assetID := strings.TrimSpace(r.URL.Query().Get("asset_id"))
	assignedTo := strings.TrimSpace(r.URL.Query().Get("assigned_to"))
	search := strings.TrimSpace(r.URL.Query().Get("search"))

	conditions := make([]string, 0)
	args := make([]any, 0)
	idx := 1

	if status != "" && status != "all" {
		conditions = append(conditions, fmt.Sprintf("wo.status = $%d", idx))
		args = append(args, status)
		idx++
	}
	if mType != "" && mType != "all" {
		conditions = append(conditions, fmt.Sprintf("wo.maintenance_type = $%d", idx))
		args = append(args, mType)
		idx++
	}
	if priority != "" && priority != "all" {
		conditions = append(conditions, fmt.Sprintf("wo.priority = $%d", idx))
		args = append(args, priority)
		idx++
	}
	if assetID != "" {
		conditions = append(conditions, fmt.Sprintf("wo.asset_id = $%d", idx))
		args = append(args, assetID)
		idx++
	}
	if assignedTo != "" {
		conditions = append(conditions, fmt.Sprintf("wo.assigned_to = $%d", idx))
		args = append(args, assignedTo)
		idx++
	}
	if search != "" {
		conditions = append(conditions, fmt.Sprintf("(wo.wo_number ILIKE $%d OR wo.title ILIKE $%d OR a.asset_code ILIKE $%d OR a.name ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}

	query := workOrderSelectQuery
	if len(conditions) > 0 {
		query += " WHERE " + strings.Join(conditions, " AND ")
	}
	query += ` ORDER BY
		CASE wo.status WHEN 'in_progress' THEN 1 WHEN 'open' THEN 2 WHEN 'assigned' THEN 3 WHEN 'on_hold' THEN 4 WHEN 'completed' THEN 5 ELSE 6 END,
		CASE wo.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
		wo.created_at DESC`

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch work orders")
		return
	}
	defer rows.Close()

	list := make([]models.WorkOrder, 0)
	for rows.Next() {
		wo, err := scanWorkOrder(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan work order")
			return
		}
		list = append(list, wo)
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *WorkOrderHandler) Create(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	var req models.CreateWorkOrderRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.AssetID = strings.TrimSpace(req.AssetID)
	req.Title = strings.TrimSpace(req.Title)
	if req.AssetID == "" || req.Title == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Asset and title are required")
		return
	}
	if req.MaintenanceType == "" {
		req.MaintenanceType = "corrective"
	}
	if req.Priority == "" {
		req.Priority = "medium"
	}
	if req.AssignedTo != nil && strings.TrimSpace(*req.AssignedTo) == "" {
		req.AssignedTo = nil
	}
	if req.ScheduleID != nil && strings.TrimSpace(*req.ScheduleID) == "" {
		req.ScheduleID = nil
	}

	var scheduledTime *time.Time
	if req.ScheduledDate != nil && strings.TrimSpace(*req.ScheduledDate) != "" {
		parsed, err := parseFlexibleTime(*req.ScheduledDate)
		if err != nil {
			response.Error(w, http.StatusBadRequest, "INVALID_DATE", "Scheduled date must be ISO-8601 or YYYY-MM-DD")
			return
		}
		scheduledTime = &parsed
	}

	claims, _ := middleware.GetClaims(r.Context())
	var requesterID *string
	if claims != nil {
		requesterID = &claims.UserID
	}

	initialStatus := "open"
	if req.AssignedTo != nil {
		initialStatus = "assigned"
	}

	ctx := r.Context()
	tx, err := h.db.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to start transaction")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	woNumber, err := generateWONumberTx(ctx, tx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to generate work order number")
		return
	}

	var woID string
	err = tx.QueryRow(ctx, `
		INSERT INTO work_orders (
			wo_number, asset_id, schedule_id, title, description,
			maintenance_type, priority, status, requested_by, assigned_to,
			scheduled_date, failure_code
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		RETURNING id
	`,
		woNumber, req.AssetID, req.ScheduleID, req.Title, strings.TrimSpace(req.Description),
		req.MaintenanceType, req.Priority, initialStatus, requesterID, req.AssignedTo,
		scheduledTime, strings.TrimSpace(req.FailureCode),
	).Scan(&woID)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "CREATE_WO_FAILED", "Failed to create work order (check asset_id and field values)")
		return
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO work_order_logs (work_order_id, actor_id, action, old_status, new_status, notes)
		VALUES ($1, $2, 'created', '', $3, $4)
	`, woID, requesterID, initialStatus, fmt.Sprintf("Work order %s created (%s / %s priority)", woNumber, req.MaintenanceType, req.Priority))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to write audit log")
		return
	}

	// If a critical corrective breakdown is reported, mark the asset as 'down'
	if req.MaintenanceType == "corrective" && req.Priority == "critical" {
		_, _ = tx.Exec(ctx, `UPDATE assets SET status = 'down' WHERE id = $1 AND status <> 'retired'`, req.AssetID)
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit work order")
		return
	}

	detail, err := h.fetchWorkOrderDetail(ctx, woID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Created work order but failed to load details")
		return
	}

	response.JSON(w, http.StatusCreated, detail)
}

func (h *WorkOrderHandler) fetchWorkOrderDetail(ctx context.Context, id string) (models.WorkOrderDetail, error) {
	var detail models.WorkOrderDetail
	wo, err := scanWorkOrder(h.db.QueryRow(ctx, workOrderSelectQuery+" WHERE wo.id = $1", id))
	if err != nil {
		return detail, err
	}
	detail.WorkOrder = wo

	rows, err := h.db.Query(ctx, `
		SELECT l.id, l.work_order_id, l.actor_id::text, COALESCE(u.full_name, 'System'),
		       COALESCE(u.role, ''), l.action, l.old_status, l.new_status, l.notes, l.created_at
		FROM work_order_logs l
		LEFT JOIN users u ON u.id = l.actor_id
		WHERE l.work_order_id = $1
		ORDER BY l.created_at ASC
	`, id)
	if err != nil {
		return detail, err
	}
	defer rows.Close()

	logs := make([]models.WorkOrderLog, 0)
	for rows.Next() {
		var entry models.WorkOrderLog
		if err := rows.Scan(
			&entry.ID, &entry.WorkOrderID, &entry.ActorID, &entry.ActorName,
			&entry.ActorRole, &entry.Action, &entry.OldStatus, &entry.NewStatus,
			&entry.Notes, &entry.CreatedAt,
		); err != nil {
			return detail, err
		}
		logs = append(logs, entry)
	}
	detail.Logs = logs

	partRows, err := h.db.Query(ctx, `
		SELECT
			wp.id, wp.work_order_id, wp.spare_part_id,
			sp.part_number, sp.name, sp.unit,
			wp.quantity_used::float8, wp.unit_cost_snapshot::float8, wp.total_cost::float8,
			wp.added_by::text, COALESCE(u.full_name, 'System'),
			wp.created_at
		FROM work_order_parts wp
		JOIN spare_parts sp ON sp.id = wp.spare_part_id
		LEFT JOIN users u ON u.id = wp.added_by
		WHERE wp.work_order_id = $1
		ORDER BY wp.created_at ASC
	`, id)
	if err != nil {
		return detail, err
	}
	defer partRows.Close()

	parts := make([]models.WorkOrderPart, 0)
	var partsCost float64
	for partRows.Next() {
		var p models.WorkOrderPart
		if err := partRows.Scan(
			&p.ID, &p.WorkOrderID, &p.SparePartID,
			&p.PartNumber, &p.PartName, &p.Unit,
			&p.QuantityUsed, &p.UnitCostSnapshot, &p.TotalCost,
			&p.AddedBy, &p.AddedByName, &p.CreatedAt,
		); err != nil {
			return detail, err
		}
		partsCost += p.TotalCost
		parts = append(parts, p)
	}
	detail.Parts = parts
	detail.PartsCost = partsCost
	detail.TotalCost = partsCost + wo.LaborCost + wo.ExternalVendorCost
	return detail, nil
}

func (h *WorkOrderHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	detail, err := h.fetchWorkOrderDetail(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "WO_NOT_FOUND", "Work order not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load work order")
		return
	}

	response.JSON(w, http.StatusOK, detail)
}

func (h *WorkOrderHandler) Update(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.UpdateWorkOrderRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	sets := make([]string, 0)
	args := make([]any, 0)
	idx := 1
	add := func(col string, val any) {
		sets = append(sets, fmt.Sprintf("%s = $%d", col, idx))
		args = append(args, val)
		idx++
	}

	if req.Title != nil {
		add("title", strings.TrimSpace(*req.Title))
	}
	if req.Description != nil {
		add("description", strings.TrimSpace(*req.Description))
	}
	if req.Priority != nil {
		add("priority", *req.Priority)
	}
	if req.AssignedTo != nil {
		if strings.TrimSpace(*req.AssignedTo) == "" {
			add("assigned_to", nil)
		} else {
			add("assigned_to", *req.AssignedTo)
		}
	}
	if req.ScheduledDate != nil {
		if strings.TrimSpace(*req.ScheduledDate) == "" {
			add("scheduled_date", nil)
		} else {
			parsed, err := parseFlexibleTime(*req.ScheduledDate)
			if err != nil {
				response.Error(w, http.StatusBadRequest, "INVALID_DATE", "Invalid scheduled_date format")
				return
			}
			add("scheduled_date", parsed)
		}
	}
	if req.DowntimeMinutes != nil {
		add("downtime_minutes", *req.DowntimeMinutes)
	}
	if req.LaborHours != nil {
		add("labor_hours", *req.LaborHours)
	}
	if req.LaborCost != nil {
		add("labor_cost", *req.LaborCost)
	}
	if req.ExternalVendorCost != nil {
		add("external_vendor_cost", *req.ExternalVendorCost)
	}
	if req.FailureCode != nil {
		add("failure_code", strings.TrimSpace(*req.FailureCode))
	}
	if req.RootCause != nil {
		add("root_cause", strings.TrimSpace(*req.RootCause))
	}
	if req.ResolutionNotes != nil {
		add("resolution_notes", strings.TrimSpace(*req.ResolutionNotes))
	}

	if len(sets) == 0 {
		response.Error(w, http.StatusBadRequest, "NO_FIELDS", "No fields provided to update")
		return
	}

	args = append(args, id)
	cmdTag, err := h.db.Exec(r.Context(), fmt.Sprintf("UPDATE work_orders SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "UPDATE_FAILED", "Failed to update work order")
		return
	}
	if cmdTag.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "WO_NOT_FOUND", "Work order not found")
		return
	}

	claims, _ := middleware.GetClaims(r.Context())
	var actorID *string
	if claims != nil {
		actorID = &claims.UserID
	}
	_, _ = h.db.Exec(r.Context(), `
		INSERT INTO work_order_logs (work_order_id, actor_id, action, notes)
		VALUES ($1, $2, 'updated', 'Work order details updated')
	`, id, actorID)

	detail, err := h.fetchWorkOrderDetail(r.Context(), id)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to reload work order")
		return
	}

	response.JSON(w, http.StatusOK, detail)
}

func (h *WorkOrderHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.UpdateWorkOrderStatusRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	newStatus := strings.TrimSpace(req.Status)
	switch newStatus {
	case "open", "assigned", "in_progress", "on_hold", "completed", "cancelled":
	default:
		response.Error(w, http.StatusBadRequest, "INVALID_STATUS", "Invalid work order status")
		return
	}

	claims, _ := middleware.GetClaims(r.Context())
	var actorID *string
	if claims != nil {
		actorID = &claims.UserID
	}

	ctx := r.Context()
	tx, err := h.db.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to start transaction")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var oldStatus, assetID string
	var startedAt *time.Time
	err = tx.QueryRow(ctx, `SELECT status, asset_id, started_at FROM work_orders WHERE id = $1 FOR UPDATE`, id).
		Scan(&oldStatus, &assetID, &startedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "WO_NOT_FOUND", "Work order not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to lock work order")
		return
	}

	now := time.Now().UTC()
	sets := []string{"status = $1"}
	args := []any{newStatus}
	idx := 2

	if newStatus == "in_progress" && startedAt == nil {
		sets = append(sets, fmt.Sprintf("started_at = $%d", idx))
		args = append(args, now)
		idx++
	}
	if newStatus == "completed" {
		sets = append(sets, fmt.Sprintf("completed_at = $%d", idx))
		args = append(args, now)
		idx++
	}
	if req.DowntimeMinutes != nil {
		sets = append(sets, fmt.Sprintf("downtime_minutes = $%d", idx))
		args = append(args, *req.DowntimeMinutes)
		idx++
	}
	if req.LaborHours != nil {
		sets = append(sets, fmt.Sprintf("labor_hours = $%d", idx))
		args = append(args, *req.LaborHours)
		idx++
	}
	if req.LaborCost != nil {
		sets = append(sets, fmt.Sprintf("labor_cost = $%d", idx))
		args = append(args, *req.LaborCost)
		idx++
	}
	if req.ExternalVendorCost != nil {
		sets = append(sets, fmt.Sprintf("external_vendor_cost = $%d", idx))
		args = append(args, *req.ExternalVendorCost)
		idx++
	}
	if req.RootCause != nil {
		sets = append(sets, fmt.Sprintf("root_cause = $%d", idx))
		args = append(args, strings.TrimSpace(*req.RootCause))
		idx++
	}
	if req.ResolutionNotes != nil {
		sets = append(sets, fmt.Sprintf("resolution_notes = $%d", idx))
		args = append(args, strings.TrimSpace(*req.ResolutionNotes))
		idx++
	}

	args = append(args, id)
	if _, err := tx.Exec(ctx, fmt.Sprintf("UPDATE work_orders SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update work order status")
		return
	}

	// Keep asset operational status synchronized with active work orders
	if newStatus == "in_progress" {
		_, _ = tx.Exec(ctx, `UPDATE assets SET status = 'under_maintenance' WHERE id = $1 AND status <> 'retired'`, assetID)
	} else if newStatus == "completed" || newStatus == "cancelled" {
		var remainingActive int
		_ = tx.QueryRow(ctx, `SELECT COUNT(*) FROM work_orders WHERE asset_id = $1 AND id <> $2 AND status IN ('open', 'assigned', 'in_progress', 'on_hold')`, assetID, id).Scan(&remainingActive)
		if remainingActive == 0 {
			_, _ = tx.Exec(ctx, `UPDATE assets SET status = 'operational' WHERE id = $1 AND status <> 'retired'`, assetID)
		}
	}

	logNote := strings.TrimSpace(req.Notes)
	if logNote == "" {
		logNote = fmt.Sprintf("Status changed from %s to %s", oldStatus, newStatus)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO work_order_logs (work_order_id, actor_id, action, old_status, new_status, notes)
		VALUES ($1, $2, 'status_changed', $3, $4, $5)
	`, id, actorID, oldStatus, newStatus, logNote); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to record status log")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit status update")
		return
	}

	detail, err := h.fetchWorkOrderDetail(ctx, id)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load updated work order")
		return
	}

	response.JSON(w, http.StatusOK, detail)
}

func parseFlexibleTime(raw string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	layouts := []string{
		time.RFC3339,
		"2006-01-02T15:04",
		"2006-01-02",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, trimmed); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("unrecognized date format: %s", raw)
}
