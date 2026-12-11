package handlers

import (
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

type SparePartHandler struct {
	db *pgxpool.Pool
}

func NewSparePartHandler(db *pgxpool.Pool) *SparePartHandler {
	return &SparePartHandler{db: db}
}

const sparePartSelectQuery = `
	SELECT
		id, part_number, name, category, unit,
		quantity_on_hand::float8, min_stock_level::float8, unit_cost::float8,
		storage_location, supplier_name,
		(quantity_on_hand <= min_stock_level) AS is_low_stock,
		created_at, updated_at
	FROM spare_parts
`

func scanSparePart(row pgx.Row) (models.SparePart, error) {
	var p models.SparePart
	err := row.Scan(
		&p.ID, &p.PartNumber, &p.Name, &p.Category, &p.Unit,
		&p.QuantityOnHand, &p.MinStockLevel, &p.UnitCost,
		&p.StorageLocation, &p.SupplierName, &p.IsLowStock,
		&p.CreatedAt, &p.UpdatedAt,
	)
	return p, err
}

func (h *SparePartHandler) List(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	category := strings.TrimSpace(r.URL.Query().Get("category"))
	search := strings.TrimSpace(r.URL.Query().Get("search"))
	lowStock := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("low_stock")), "true")

	conditions := make([]string, 0)
	args := make([]any, 0)
	idx := 1

	if category != "" && category != "all" {
		conditions = append(conditions, fmt.Sprintf("LOWER(category) = LOWER($%d)", idx))
		args = append(args, category)
		idx++
	}
	if lowStock {
		conditions = append(conditions, "quantity_on_hand <= min_stock_level")
	}
	if search != "" {
		conditions = append(conditions, fmt.Sprintf("(part_number ILIKE $%d OR name ILIKE $%d OR supplier_name ILIKE $%d OR storage_location ILIKE $%d)", idx, idx, idx, idx))
		args = append(args, "%"+search+"%")
		idx++
	}

	query := sparePartSelectQuery
	if len(conditions) > 0 {
		query += " WHERE " + strings.Join(conditions, " AND ")
	}
	query += " ORDER BY (quantity_on_hand <= min_stock_level) DESC, name ASC"

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load spare parts")
		return
	}
	defer rows.Close()

	parts := make([]models.SparePart, 0)
	for rows.Next() {
		p, err := scanSparePart(rows)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan spare part")
			return
		}
		parts = append(parts, p)
	}

	response.JSON(w, http.StatusOK, parts)
}

func (h *SparePartHandler) Create(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	var req models.CreateSparePartRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.PartNumber = strings.ToUpper(strings.TrimSpace(req.PartNumber))
	req.Name = strings.TrimSpace(req.Name)
	if req.PartNumber == "" || req.Name == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Part number and name are required")
		return
	}
	if req.Category == "" {
		req.Category = "general"
	}
	if req.Unit == "" {
		req.Unit = "pcs"
	}
	if req.QuantityOnHand < 0 || req.MinStockLevel < 0 || req.UnitCost < 0 {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Stock and cost values cannot be negative")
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

	var part models.SparePart
	err = tx.QueryRow(ctx, `
		INSERT INTO spare_parts (
			part_number, name, category, unit,
			quantity_on_hand, min_stock_level, unit_cost,
			storage_location, supplier_name
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING id, part_number, name, category, unit,
		          quantity_on_hand::float8, min_stock_level::float8, unit_cost::float8,
		          storage_location, supplier_name,
		          (quantity_on_hand <= min_stock_level),
		          created_at, updated_at
	`,
		req.PartNumber, req.Name, strings.TrimSpace(req.Category), strings.TrimSpace(req.Unit),
		req.QuantityOnHand, req.MinStockLevel, req.UnitCost,
		strings.TrimSpace(req.StorageLocation), strings.TrimSpace(req.SupplierName),
	).Scan(
		&part.ID, &part.PartNumber, &part.Name, &part.Category, &part.Unit,
		&part.QuantityOnHand, &part.MinStockLevel, &part.UnitCost,
		&part.StorageLocation, &part.SupplierName, &part.IsLowStock,
		&part.CreatedAt, &part.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "PART_NUMBER_EXISTS", "Part number already exists")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create spare part")
		return
	}

	if req.QuantityOnHand > 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO part_transactions (spare_part_id, transaction_type, quantity_delta, unit_cost, notes, performed_by)
			VALUES ($1, 'stock_in', $2, $3, 'Initial opening stock balance', $4)
		`, part.ID, req.QuantityOnHand, req.UnitCost, actorID)
		if err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to record opening ledger")
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit spare part")
		return
	}

	response.JSON(w, http.StatusCreated, part)
}

func (h *SparePartHandler) Update(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.UpdateSparePartRequest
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

	if req.Name != nil {
		add("name", strings.TrimSpace(*req.Name))
	}
	if req.Category != nil {
		add("category", strings.TrimSpace(*req.Category))
	}
	if req.Unit != nil {
		add("unit", strings.TrimSpace(*req.Unit))
	}
	if req.MinStockLevel != nil {
		add("min_stock_level", *req.MinStockLevel)
	}
	if req.UnitCost != nil {
		add("unit_cost", *req.UnitCost)
	}
	if req.StorageLocation != nil {
		add("storage_location", strings.TrimSpace(*req.StorageLocation))
	}
	if req.SupplierName != nil {
		add("supplier_name", strings.TrimSpace(*req.SupplierName))
	}

	if len(sets) == 0 {
		response.Error(w, http.StatusBadRequest, "NO_FIELDS", "No fields provided to update")
		return
	}

	args = append(args, id)
	cmdTag, err := h.db.Exec(r.Context(), fmt.Sprintf("UPDATE spare_parts SET %s WHERE id = $%d", strings.Join(sets, ", "), idx), args...)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "UPDATE_FAILED", "Failed to update spare part")
		return
	}
	if cmdTag.RowsAffected() == 0 {
		response.Error(w, http.StatusNotFound, "PART_NOT_FOUND", "Spare part not found")
		return
	}

	part, err := scanSparePart(h.db.QueryRow(r.Context(), sparePartSelectQuery+" WHERE id = $1", id))
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to reload spare part")
		return
	}

	response.JSON(w, http.StatusOK, part)
}

// StockIn atomically increments stock (or applies an inventory adjustment) and records a part_transactions ledger entry.
func (h *SparePartHandler) StockIn(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	id := chi.URLParam(r, "id")
	var req models.StockInRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	txType := strings.TrimSpace(req.TransactionType)
	if txType == "" {
		txType = "stock_in"
	}
	if txType != "stock_in" && txType != "adjustment" {
		response.Error(w, http.StatusBadRequest, "INVALID_TYPE", "transaction_type must be 'stock_in' or 'adjustment'")
		return
	}
	if txType == "stock_in" && req.Quantity <= 0 {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Stock-in quantity must be greater than 0")
		return
	}
	if txType == "adjustment" && req.Quantity == 0 {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Adjustment delta cannot be 0")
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

	var currentQty, currentCost float64
	err = tx.QueryRow(ctx, `SELECT quantity_on_hand::float8, unit_cost::float8 FROM spare_parts WHERE id = $1 FOR UPDATE`, id).
		Scan(&currentQty, &currentCost)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "PART_NOT_FOUND", "Spare part not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to lock spare part")
		return
	}

	newQty := currentQty + req.Quantity
	if newQty < 0 {
		response.Error(w, http.StatusConflict, "NEGATIVE_STOCK", "Adjustment would result in negative stock on hand")
		return
	}

	effectiveCost := currentCost
	if req.UnitCost != nil && *req.UnitCost >= 0 {
		effectiveCost = *req.UnitCost
	}

	var updated models.SparePart
	err = tx.QueryRow(ctx, `
		UPDATE spare_parts
		SET quantity_on_hand = $1, unit_cost = $2
		WHERE id = $3
		RETURNING id, part_number, name, category, unit,
		          quantity_on_hand::float8, min_stock_level::float8, unit_cost::float8,
		          storage_location, supplier_name,
		          (quantity_on_hand <= min_stock_level),
		          created_at, updated_at
	`, newQty, effectiveCost, id).Scan(
		&updated.ID, &updated.PartNumber, &updated.Name, &updated.Category, &updated.Unit,
		&updated.QuantityOnHand, &updated.MinStockLevel, &updated.UnitCost,
		&updated.StorageLocation, &updated.SupplierName, &updated.IsLowStock,
		&updated.CreatedAt, &updated.UpdatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update spare part stock")
		return
	}

	notes := strings.TrimSpace(req.Notes)
	if notes == "" {
		if txType == "stock_in" {
			notes = "Warehouse restock received"
		} else {
			notes = "Manual inventory stock adjustment"
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO part_transactions (spare_part_id, transaction_type, quantity_delta, unit_cost, notes, performed_by)
		VALUES ($1, $2, $3, $4, $5, $6)
	`, id, txType, req.Quantity, effectiveCost, notes, actorID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to write inventory ledger")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit stock transaction")
		return
	}

	response.JSON(w, http.StatusOK, updated)
}

// ConsumeForWorkOrder atomically deducts spare part inventory, attaches cost snapshot to work_order_parts,
// writes a stock_out entry in part_transactions, and appends a work_order_logs audit event.
func (h *SparePartHandler) ConsumeForWorkOrder(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	workOrderID := chi.URLParam(r, "id")
	var req models.ConsumePartRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.SparePartID = strings.TrimSpace(req.SparePartID)
	if req.SparePartID == "" || req.QuantityUsed <= 0 {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "spare_part_id and quantity_used > 0 are required")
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

	// Verify Work Order exists
	var woNumber string
	if err := tx.QueryRow(ctx, `SELECT wo_number FROM work_orders WHERE id = $1`, workOrderID).Scan(&woNumber); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "WO_NOT_FOUND", "Work order not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to verify work order")
		return
	}

	// Lock spare_parts row to prevent concurrent overselling/negative inventory
	var partNumber, partName, unit string
	var qtyOnHand, unitCost float64
	err = tx.QueryRow(ctx, `
		SELECT part_number, name, unit, quantity_on_hand::float8, unit_cost::float8
		FROM spare_parts
		WHERE id = $1
		FOR UPDATE
	`, req.SparePartID).Scan(&partNumber, &partName, &unit, &qtyOnHand, &unitCost)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "PART_NOT_FOUND", "Spare part not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to lock spare part")
		return
	}

	if qtyOnHand < req.QuantityUsed {
		response.Error(w, http.StatusConflict, "INSUFFICIENT_STOCK",
			fmt.Sprintf("Insufficient stock for %s (%s): requested %.2f %s, available %.2f %s",
				partName, partNumber, req.QuantityUsed, unit, qtyOnHand, unit))
		return
	}

	// 1. Deduct stock
	if _, err := tx.Exec(ctx, `UPDATE spare_parts SET quantity_on_hand = quantity_on_hand - $1 WHERE id = $2`, req.QuantityUsed, req.SparePartID); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to deduct inventory")
		return
	}

	// 2. Insert work_order_parts (PostgreSQL computes total_cost automatically)
	var woPart models.WorkOrderPart
	err = tx.QueryRow(ctx, `
		INSERT INTO work_order_parts (work_order_id, spare_part_id, quantity_used, unit_cost_snapshot, added_by)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, work_order_id, spare_part_id, quantity_used::float8, unit_cost_snapshot::float8, total_cost::float8, added_by::text, created_at
	`, workOrderID, req.SparePartID, req.QuantityUsed, unitCost, actorID).Scan(
		&woPart.ID, &woPart.WorkOrderID, &woPart.SparePartID, &woPart.QuantityUsed,
		&woPart.UnitCostSnapshot, &woPart.TotalCost, &woPart.AddedBy, &woPart.CreatedAt,
	)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to attach part to work order")
		return
	}

	// 3. Record stock_out in inventory ledger
	txNote := strings.TrimSpace(req.Notes)
	if txNote == "" {
		txNote = fmt.Sprintf("Consumed on %s", woNumber)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO part_transactions (spare_part_id, work_order_id, transaction_type, quantity_delta, unit_cost, notes, performed_by)
		VALUES ($1, $2, 'stock_out', $3, $4, $5, $6)
	`, req.SparePartID, workOrderID, -req.QuantityUsed, unitCost, txNote, actorID); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to write stock_out ledger")
		return
	}

	// 4. Append audit log to Work Order timeline
	auditMsg := fmt.Sprintf("Consumed %.2f %s of [%s] %s", req.QuantityUsed, unit, partNumber, partName)
	if _, err := tx.Exec(ctx, `
		INSERT INTO work_order_logs (work_order_id, actor_id, action, notes)
		VALUES ($1, $2, 'part_added', $3)
	`, workOrderID, actorID, auditMsg); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to log part consumption")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit part consumption")
		return
	}

	woPart.PartNumber = partNumber
	woPart.PartName = partName
	woPart.Unit = unit
	if claims != nil {
		woPart.AddedByName = claims.FullName
	}

	response.JSON(w, http.StatusCreated, woPart)
}

func (h *SparePartHandler) ListTransactions(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	partID := strings.TrimSpace(r.URL.Query().Get("spare_part_id"))
	query := `
		SELECT
			pt.id, pt.spare_part_id, sp.part_number, sp.name, sp.unit,
			pt.work_order_id::text, COALESCE(wo.wo_number, ''),
			pt.transaction_type, pt.quantity_delta::float8, pt.unit_cost::float8,
			pt.notes, pt.performed_by::text, COALESCE(u.full_name, 'System'),
			pt.created_at
		FROM part_transactions pt
		JOIN spare_parts sp ON sp.id = pt.spare_part_id
		LEFT JOIN work_orders wo ON wo.id = pt.work_order_id
		LEFT JOIN users u ON u.id = pt.performed_by
	`
	args := make([]any, 0)
	if partID != "" {
		query += " WHERE pt.spare_part_id = $1"
		args = append(args, partID)
	}
	query += " ORDER BY pt.created_at DESC LIMIT 50"

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch part transactions")
		return
	}
	defer rows.Close()

	list := make([]models.PartTransaction, 0)
	for rows.Next() {
		var t models.PartTransaction
		if err := rows.Scan(
			&t.ID, &t.SparePartID, &t.PartNumber, &t.PartName, &t.Unit,
			&t.WorkOrderID, &t.WONumber,
			&t.TransactionType, &t.QuantityDelta, &t.UnitCost,
			&t.Notes, &t.PerformedBy, &t.PerformedByName,
			&t.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan part transaction")
			return
		}
		list = append(list, t)
	}

	response.JSON(w, http.StatusOK, list)
}
