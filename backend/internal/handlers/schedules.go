package handlers

import (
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

type ScheduleHandler struct {
	db *pgxpool.Pool
}

func NewScheduleHandler(db *pgxpool.Pool) *ScheduleHandler {
	return &ScheduleHandler{db: db}
}

const scheduleSelectQuery = `
	SELECT
		ms.id, ms.asset_id, a.asset_code, a.name, a.meter_unit, a.current_meter::float8,
		ms.title, ms.description, ms.trigger_type,
		ms.interval_days, ms.interval_meter::float8,
		ms.last_completed_at, ms.next_due_at,
		ms.last_meter_value::float8, ms.next_due_meter::float8,
		ms.default_priority, ms.estimated_duration_minutes,
		ms.assigned_to::text, COALESCE(u.full_name, ''),
		ms.is_active, ms.created_at, ms.updated_at
	FROM maintenance_schedules ms
	JOIN assets a ON a.id = ms.asset_id
	LEFT JOIN users u ON u.id = ms.assigned_to
`

func scanSchedule(row pgx.Row) (models.MaintenanceSchedule, error) {
	var s models.MaintenanceSchedule
	err := row.Scan(
		&s.ID, &s.AssetID, &s.AssetCode, &s.AssetName, &s.AssetMeterUnit, &s.AssetCurrentMeter,
		&s.Title, &s.Description, &s.TriggerType,
		&s.IntervalDays, &s.IntervalMeter,
		&s.LastCompletedAt, &s.NextDueAt,
		&s.LastMeterValue, &s.NextDueMeter,
		&s.DefaultPriority, &s.EstimatedDurationMinutes,
		&s.AssignedTo, &s.AssignedToName,
		&s.IsActive, &s.CreatedAt, &s.UpdatedAt,
	)
	return s, err
}

func (h *ScheduleHandler) List(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	assetID := strings.TrimSpace(r.URL.Query().Get("asset_id"))
	query := scheduleSelectQuery
	args := make([]any, 0)
	if assetID != "" {
		query += " WHERE ms.asset_id = $1"
		args = append(args, assetID)
	}
	query += " ORDER BY ms.is_active DESC, ms.next_due_at ASC NULLS LAST, ms.created_at DESC"

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load PM schedules")
		return
	}
	defer rows.Close()

	list := make([]models.MaintenanceSchedule, 0)
	for rows.Next() {
		s, err := scanSchedule(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan PM schedule")
			return
		}
		list = append(list, s)
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *ScheduleHandler) Create(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	var req models.CreateScheduleRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.AssetID = strings.TrimSpace(req.AssetID)
	req.Title = strings.TrimSpace(req.Title)
	if req.AssetID == "" || req.Title == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Asset and schedule title are required")
		return
	}
	if req.TriggerType == "" {
		req.TriggerType = "time_based"
	}
	if req.DefaultPriority == "" {
		req.DefaultPriority = "medium"
	}
	if req.EstimatedDurationMinutes <= 0 {
		req.EstimatedDurationMinutes = 60
	}
	if req.AssignedTo != nil && strings.TrimSpace(*req.AssignedTo) == "" {
		req.AssignedTo = nil
	}

	var nextDueAt *time.Time
	if req.NextDueAt != nil && strings.TrimSpace(*req.NextDueAt) != "" {
		parsed, err := parseFlexibleTime(*req.NextDueAt)
		if err != nil {
			response.Error(w, http.StatusBadRequest, "INVALID_DATE", "Invalid next_due_at date")
			return
		}
		nextDueAt = &parsed
	} else if req.IntervalDays != nil && *req.IntervalDays > 0 {
		t := time.Now().UTC().AddDate(0, 0, *req.IntervalDays)
		nextDueAt = &t
	}

	var id string
	err := h.db.QueryRow(r.Context(), `
		INSERT INTO maintenance_schedules (
			asset_id, title, description, trigger_type,
			interval_days, interval_meter, next_due_at, next_due_meter,
			default_priority, estimated_duration_minutes, assigned_to
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		RETURNING id
	`,
		req.AssetID, req.Title, strings.TrimSpace(req.Description), req.TriggerType,
		req.IntervalDays, req.IntervalMeter, nextDueAt, req.NextDueMeter,
		req.DefaultPriority, req.EstimatedDurationMinutes, req.AssignedTo,
	).Scan(&id)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "CREATE_SCHEDULE_FAILED", "Failed to create PM schedule")
		return
	}

	sched, err := scanSchedule(h.db.QueryRow(r.Context(), scheduleSelectQuery+" WHERE ms.id = $1", id))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Created PM schedule but failed to reload")
		return
	}

	response.JSON(w, http.StatusCreated, sched)
}

func (h *ScheduleHandler) Update(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.UpdateScheduleRequest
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
	if req.TriggerType != nil {
		add("trigger_type", *req.TriggerType)
	}
	if req.IntervalDays != nil {
		add("interval_days", *req.IntervalDays)
	}
	if req.IntervalMeter != nil {
		add("interval_meter", *req.IntervalMeter)
	}
	if req.NextDueAt != nil {
		if strings.TrimSpace(*req.NextDueAt) == "" {
			add("next_due_at", nil)
		} else {
			parsed, err := parseFlexibleTime(*req.NextDueAt)
			if err != nil {
				response.Error(w, http.StatusBadRequest, "INVALID_DATE", "Invalid next_due_at format")
				return
			}
			add("next_due_at", parsed)
		}
	}
	if req.NextDueMeter != nil {
		add("next_due_meter", *req.NextDueMeter)
	}
	if req.DefaultPriority != nil {
		add("default_priority", *req.DefaultPriority)
	}
	if req.EstimatedDurationMinutes != nil {
		add("estimated_duration_minutes", *req.EstimatedDurationMinutes)
	}
	if req.AssignedTo != nil {
		if strings.TrimSpace(*req.AssignedTo) == "" {
			add("assigned_to", nil)
		} else {
			add("assigned_to", *req.AssignedTo)
		}
	}
	if req.IsActive != nil {
		add("is_active", *req.IsActive)
	}

	if len(sets) == 0 {
		response.Error(w, http.StatusBadRequest, "NO_FIELDS", "No fields provided to update")
		return
	}

	args = append(args, id)
	cmdTag, err := h.db.Exec(r.Context(), fmt.Sprintf("UPDATE maintenance_schedules SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "UPDATE_FAILED", "Failed to update PM schedule")
		return
	}
	if cmdTag.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "SCHEDULE_NOT_FOUND", "PM schedule not found")
		return
	}

	sched, err := scanSchedule(h.db.QueryRow(r.Context(), scheduleSelectQuery+" WHERE ms.id = $1", id))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to reload PM schedule")
		return
	}

	response.JSON(w, http.StatusOK, sched)
}

// GenerateWorkOrder creates a preventive Work Order from a PM schedule and advances the next due cycle.
func (h *ScheduleHandler) GenerateWorkOrder(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	scheduleID := chi.URLParam(r, "id")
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

	var assetID, title, description, defaultPriority string
	var intervalDays *int
	var intervalMeter *float64
	var assignedTo *string
	var currentMeter float64

	err = tx.QueryRow(ctx, `
		SELECT ms.asset_id, ms.title, ms.description, ms.default_priority,
		       ms.interval_days, ms.interval_meter::float8, ms.assigned_to::text,
		       a.current_meter::float8
		FROM maintenance_schedules ms
		JOIN assets a ON a.id = ms.asset_id
		WHERE ms.id = $1
		FOR UPDATE
	`, scheduleID).Scan(&assetID, &title, &description, &defaultPriority, &intervalDays, &intervalMeter, &assignedTo, &currentMeter)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "SCHEDULE_NOT_FOUND", "PM schedule not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load PM schedule")
		return
	}

	woNumber, err := generateWONumberTx(ctx, tx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to generate WO number")
		return
	}

	status := "open"
	if assignedTo != nil {
		status = "assigned"
	}
	now := time.Now().UTC()

	var woID string
	err = tx.QueryRow(ctx, `
		INSERT INTO work_orders (
			wo_number, asset_id, schedule_id, title, description,
			maintenance_type, priority, status, requested_by, assigned_to, scheduled_date
		)
		VALUES ($1, $2, $3, $4, $5, 'preventive', $6, $7, $8, $9, $10)
		RETURNING id
	`, woNumber, assetID, scheduleID, "[PM] "+title, description, defaultPriority, status, actorID, assignedTo, now).Scan(&woID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create preventive work order")
		return
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO work_order_logs (work_order_id, actor_id, action, old_status, new_status, notes)
		VALUES ($1, $2, 'created', '', $3, $4)
	`, woID, actorID, status, fmt.Sprintf("Generated automatically from PM schedule (%s)", title))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to log generated work order")
		return
	}

	var nextDueAt *time.Time
	if intervalDays != nil && *intervalDays > 0 {
		t := now.AddDate(0, 0, *intervalDays)
		nextDueAt = &t
	}
	var nextDueMeter *float64
	if intervalMeter != nil && *intervalMeter > 0 {
		m := currentMeter + *intervalMeter
		nextDueMeter = &m
	}

	_, err = tx.Exec(ctx, `
		UPDATE maintenance_schedules
		SET last_completed_at = $1,
		    next_due_at = COALESCE($2, next_due_at),
		    last_meter_value = $3,
		    next_due_meter = COALESCE($4, next_due_meter)
		WHERE id = $5
	`, now, nextDueAt, currentMeter, nextDueMeter, scheduleID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to advance PM schedule")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit generated work order")
		return
	}

	wo, err := scanWorkOrder(h.db.QueryRow(ctx, workOrderSelectQuery+" WHERE wo.id = $1", woID))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Work order generated but failed to load")
		return
	}

	response.JSON(w, http.StatusCreated, wo)
}
