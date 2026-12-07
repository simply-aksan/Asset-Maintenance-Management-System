package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/cmms/backend/internal/middleware"
	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AssetHandler struct {
	db *pgxpool.Pool
}

func NewAssetHandler(db *pgxpool.Pool) *AssetHandler {
	return &AssetHandler{db: db}
}

const assetSelectQuery = `
	SELECT
		a.id, a.asset_code, a.qr_token::text, a.name, a.category,
		a.manufacturer, a.model, a.serial_number,
		a.location_id::text, COALESCE(l.name, ''), COALESCE(l.code, ''),
		a.status, a.criticality,
		CASE WHEN a.purchase_date IS NULL THEN NULL ELSE TO_CHAR(a.purchase_date, 'YYYY-MM-DD') END,
		a.purchase_cost::float8, a.meter_unit, a.current_meter::float8,
		a.specifications,
		(SELECT COUNT(*) FROM work_orders wo WHERE wo.asset_id = a.id AND wo.status IN ('open', 'assigned', 'in_progress', 'on_hold'))::int,
		a.created_at, a.updated_at
	FROM assets a
	LEFT JOIN locations l ON l.id = a.location_id
`

func scanAsset(row pgx.Row) (models.Asset, error) {
	var a models.Asset
	var specsRaw []byte
	err := row.Scan(
		&a.ID, &a.AssetCode, &a.QRToken, &a.Name, &a.Category,
		&a.Manufacturer, &a.Model, &a.SerialNumber,
		&a.LocationID, &a.LocationName, &a.LocationCode,
		&a.Status, &a.Criticality,
		&a.PurchaseDate, &a.PurchaseCost, &a.MeterUnit, &a.CurrentMeter,
		&specsRaw, &a.OpenWOCount,
		&a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return a, err
	}
	if len(specsRaw) > 0 {
		_ = json.Unmarshal(specsRaw, &a.Specifications)
	}
	if a.Specifications == nil {
		a.Specifications = map[string]any{}
	}
	return a, nil
}

func (h *AssetHandler) List(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	status := strings.TrimSpace(r.URL.Query().Get("status"))
	category := strings.TrimSpace(r.URL.Query().Get("category"))
	search := strings.TrimSpace(r.URL.Query().Get("search"))

	conditions := make([]string, 0)
	args := make([]any, 0)
	argIdx := 1

	if status != "" && status != "all" {
		conditions = append(conditions, fmt.Sprintf("a.status = $%d", argIdx))
		args = append(args, status)
		argIdx++
	}
	if category != "" && category != "all" {
		conditions = append(conditions, fmt.Sprintf("a.category = $%d", argIdx))
		args = append(args, category)
		argIdx++
	}
	if search != "" {
		conditions = append(conditions, fmt.Sprintf("(a.name ILIKE $%d OR a.asset_code ILIKE $%d OR a.model ILIKE $%d OR a.manufacturer ILIKE $%d)", argIdx, argIdx, argIdx, argIdx))
		args = append(args, "%"+search+"%")
		argIdx++
	}

	query := assetSelectQuery
	if len(conditions) > 0 {
		query += " WHERE " + strings.Join(conditions, " AND ")
	}
	query += " ORDER BY CASE a.status WHEN 'down' THEN 1 WHEN 'under_maintenance' THEN 2 WHEN 'operational' THEN 3 ELSE 4 END, a.created_at DESC"

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch assets")
		return
	}
	defer rows.Close()

	assets := make([]models.Asset, 0)
	for rows.Next() {
		a, err := scanAsset(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan asset")
			return
		}
		assets = append(assets, a)
	}

	response.JSON(w, http.StatusOK, assets)
}

func (h *AssetHandler) Create(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	var req models.CreateAssetRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.AssetCode = strings.ToUpper(strings.TrimSpace(req.AssetCode))
	req.Name = strings.TrimSpace(req.Name)
	if req.AssetCode == "" || req.Name == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Asset code and name are required")
		return
	}
	if req.Category == "" {
		req.Category = "machinery"
	}
	if req.Status == "" {
		req.Status = "operational"
	}
	if req.Criticality == "" {
		req.Criticality = "medium"
	}
	if req.MeterUnit == "" {
		req.MeterUnit = "hours"
	}
	if req.LocationID != nil && strings.TrimSpace(*req.LocationID) == "" {
		req.LocationID = nil
	}
	if req.PurchaseDate != nil && strings.TrimSpace(*req.PurchaseDate) == "" {
		req.PurchaseDate = nil
	}
	if req.Specifications == nil {
		req.Specifications = map[string]any{}
	}
	specsBytes, _ := json.Marshal(req.Specifications)

	var newID string
	err := h.db.QueryRow(r.Context(), `
		INSERT INTO assets (
			asset_code, name, category, manufacturer, model, serial_number,
			location_id, status, criticality, purchase_date, purchase_cost,
			meter_unit, current_meter, specifications
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12, $13, $14::jsonb)
		RETURNING id
	`,
		req.AssetCode, req.Name, req.Category, strings.TrimSpace(req.Manufacturer),
		strings.TrimSpace(req.Model), strings.TrimSpace(req.SerialNumber),
		req.LocationID, req.Status, req.Criticality, req.PurchaseDate, req.PurchaseCost,
		req.MeterUnit, req.CurrentMeter, specsBytes,
	).Scan(&newID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			if pgErr.Code == "23505" {
				response.Error(w, http.StatusConflict, "ASSET_CODE_EXISTS", "Asset code already exists")
				return
			}
			if pgErr.Code == "23514" || pgErr.Code == "22P02" {
				response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Invalid asset field value")
				return
			}
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create asset")
		return
	}

	asset, err := h.fetchAssetByID(r.Context(), newID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Asset created but failed to load")
		return
	}

	response.JSON(w, http.StatusCreated, asset)
}

func (h *AssetHandler) fetchAssetByID(ctx context.Context, id string) (models.Asset, error) {
	return scanAsset(h.db.QueryRow(ctx, assetSelectQuery+" WHERE a.id = $1", id))
}

func (h *AssetHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	asset, err := h.fetchAssetByID(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "Asset not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load asset")
		return
	}

	response.JSON(w, http.StatusOK, asset)
}

func (h *AssetHandler) GetByQR(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	token := strings.TrimSpace(chi.URLParam(r, "qrToken"))
	asset, err := scanAsset(h.db.QueryRow(r.Context(), assetSelectQuery+" WHERE a.qr_token::text = $1 OR a.asset_code = $2", token, strings.ToUpper(token)))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "No asset matches this QR token or asset code")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to look up asset by QR")
		return
	}

	response.JSON(w, http.StatusOK, asset)
}

func (h *AssetHandler) Update(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.UpdateAssetRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	sets := make([]string, 0)
	args := make([]any, 0)
	idx := 1

	addField := func(col string, val any) {
		sets = append(sets, fmt.Sprintf("%s = $%d", col, idx))
		args = append(args, val)
		idx++
	}

	if req.Name != nil {
		addField("name", strings.TrimSpace(*req.Name))
	}
	if req.Category != nil {
		addField("category", *req.Category)
	}
	if req.Manufacturer != nil {
		addField("manufacturer", strings.TrimSpace(*req.Manufacturer))
	}
	if req.Model != nil {
		addField("model", strings.TrimSpace(*req.Model))
	}
	if req.SerialNumber != nil {
		addField("serial_number", strings.TrimSpace(*req.SerialNumber))
	}
	if req.LocationID != nil {
		if strings.TrimSpace(*req.LocationID) == "" {
			addField("location_id", nil)
		} else {
			addField("location_id", *req.LocationID)
		}
	}
	if req.Status != nil {
		addField("status", *req.Status)
	}
	if req.Criticality != nil {
		addField("criticality", *req.Criticality)
	}
	if req.PurchaseDate != nil {
		if strings.TrimSpace(*req.PurchaseDate) == "" {
			addField("purchase_date", nil)
		} else {
			sets = append(sets, fmt.Sprintf("purchase_date = $%d::date", idx))
			args = append(args, *req.PurchaseDate)
			idx++
		}
	}
	if req.PurchaseCost != nil {
		addField("purchase_cost", *req.PurchaseCost)
	}
	if req.MeterUnit != nil {
		addField("meter_unit", *req.MeterUnit)
	}
	if req.CurrentMeter != nil {
		addField("current_meter", *req.CurrentMeter)
	}
	if req.Specifications != nil {
		b, _ := json.Marshal(req.Specifications)
		sets = append(sets, fmt.Sprintf("specifications = $%d::jsonb", idx))
		args = append(args, b)
		idx++
	}

	if len(sets) == 0 {
		response.Error(w, http.StatusBadRequest, "NO_FIELDS", "No fields provided to update")
		return
	}

	args = append(args, id)
	cmdTag, err := h.db.Exec(r.Context(), fmt.Sprintf("UPDATE assets SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "UPDATE_FAILED", "Failed to update asset")
		return
	}
	if cmdTag.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "Asset not found")
		return
	}

	asset, err := h.fetchAssetByID(r.Context(), id)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to reload asset")
		return
	}

	response.JSON(w, http.StatusOK, asset)
}

func (h *AssetHandler) Delete(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	cmdTag, err := h.db.Exec(r.Context(), `DELETE FROM assets WHERE id = $1`, id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			response.Error(w, http.StatusConflict, "ASSET_HAS_WORK_ORDERS", "Cannot delete asset with existing work order history. Set status to 'retired' instead.")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to delete asset")
		return
	}
	if cmdTag.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "Asset not found")
		return
	}

	response.JSON(w, http.StatusOK, map[string]string{"deleted_id": id})
}

func (h *AssetHandler) GetHistory(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	asset, err := h.fetchAssetByID(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "Asset not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load asset")
		return
	}

	woRows, err := h.db.Query(r.Context(), workOrderSelectQuery+" WHERE wo.asset_id = $1 ORDER BY wo.created_at DESC", id)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load maintenance history")
		return
	}
	defer woRows.Close()

	workOrders := make([]models.WorkOrder, 0)
	for woRows.Next() {
		wo, err := scanWorkOrder(woRows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan work order")
			return
		}
		workOrders = append(workOrders, wo)
	}

	mrRows, err := h.db.Query(r.Context(), `
		SELECT mr.id, mr.asset_id, mr.reading_value::float8, mr.recorded_by::text,
		       COALESCE(u.full_name, ''), mr.recorded_at, mr.notes
		FROM asset_meter_readings mr
		LEFT JOIN users u ON u.id = mr.recorded_by
		WHERE mr.asset_id = $1
		ORDER BY mr.recorded_at DESC
		LIMIT 20
	`, id)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load meter readings")
		return
	}
	defer mrRows.Close()

	readings := make([]models.AssetMeterReading, 0)
	for mrRows.Next() {
		var mr models.AssetMeterReading
		if err := mrRows.Scan(&mr.ID, &mr.AssetID, &mr.ReadingValue, &mr.RecordedBy, &mr.RecordedByName, &mr.RecordedAt, &mr.Notes); err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan meter reading")
			return
		}
		readings = append(readings, mr)
	}

	response.JSON(w, http.StatusOK, models.AssetHistoryResponse{
		Asset:         asset,
		WorkOrders:    workOrders,
		MeterReadings: readings,
	})
}

func (h *AssetHandler) AddMeterReading(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.CreateMeterReadingRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}
	if req.ReadingValue < 0 {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Reading value cannot be negative")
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

	var currentMeter float64
	if err := tx.QueryRow(ctx, `SELECT current_meter::float8 FROM assets WHERE id = $1 FOR UPDATE`, id).Scan(&currentMeter); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "ASSET_NOT_FOUND", "Asset not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to lock asset")
		return
	}

	if req.ReadingValue < currentMeter {
		response.Error(w, http.StatusBadRequest, "METER_ROLLBACK", fmt.Sprintf("New reading (%.1f) cannot be lower than current meter (%.1f)", req.ReadingValue, currentMeter))
		return
	}

	var reading models.AssetMeterReading
	err = tx.QueryRow(ctx, `
		INSERT INTO asset_meter_readings (asset_id, reading_value, recorded_by, notes)
		VALUES ($1, $2, $3, $4)
		RETURNING id, asset_id, reading_value::float8, recorded_by::text, recorded_at, notes
	`, id, req.ReadingValue, actorID, strings.TrimSpace(req.Notes)).Scan(
		&reading.ID, &reading.AssetID, &reading.ReadingValue, &reading.RecordedBy, &reading.RecordedAt, &reading.Notes,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to record meter reading")
		return
	}

	if _, err := tx.Exec(ctx, `UPDATE assets SET current_meter = $1 WHERE id = $2`, req.ReadingValue, id); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update asset current meter")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit meter reading")
		return
	}

	if claims != nil {
		reading.RecordedByName = claims.FullName
	}

	response.JSON(w, http.StatusCreated, reading)
}
