package handlers

import (
	"errors"
	"net/http"
	"strings"

	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type LocationHandler struct {
	db *pgxpool.Pool
}

func NewLocationHandler(db *pgxpool.Pool) *LocationHandler {
	return &LocationHandler{db: db}
}

func (h *LocationHandler) List(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	rows, err := h.db.Query(r.Context(), `
		SELECT id, code, name, site_area, description, created_at, updated_at
		FROM locations
		ORDER BY code ASC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch locations")
		return
	}
	defer rows.Close()

	locations := make([]models.Location, 0)
	for rows.Next() {
		var loc models.Location
		if err := rows.Scan(&loc.ID, &loc.Code, &loc.Name, &loc.SiteArea, &loc.Description, &loc.CreatedAt, &loc.UpdatedAt); err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan location")
			return
		}
		locations = append(locations, loc)
	}

	response.JSON(w, http.StatusOK, locations)
}

func (h *LocationHandler) Create(w http.ResponseWriter, r *http.Request) {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected")
		return
	}

	var req models.CreateLocationRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.Code = strings.ToUpper(strings.TrimSpace(req.Code))
	req.Name = strings.TrimSpace(req.Name)
	req.SiteArea = strings.TrimSpace(req.SiteArea)
	req.Description = strings.TrimSpace(req.Description)

	if req.Code == "" || req.Name == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Location code and name are required")
		return
	}

	var loc models.Location
	err := h.db.QueryRow(r.Context(), `
		INSERT INTO locations (code, name, site_area, description)
		VALUES ($1, $2, $3, $4)
		RETURNING id, code, name, site_area, description, created_at, updated_at
	`, req.Code, req.Name, req.SiteArea, req.Description).Scan(
		&loc.ID, &loc.Code, &loc.Name, &loc.SiteArea, &loc.Description, &loc.CreatedAt, &loc.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "LOCATION_CODE_EXISTS", "Location code already exists")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create location")
		return
	}

	response.JSON(w, http.StatusCreated, loc)
}
