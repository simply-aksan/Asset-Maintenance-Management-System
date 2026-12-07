package handlers

import (
	"context"
	"net/http"
	"time"

	"github.com/cmms/backend/internal/response"
	"github.com/jackc/pgx/v5/pgxpool"
)

type HealthHandler struct {
	db  *pgxpool.Pool
	env string
}

func NewHealthHandler(db *pgxpool.Pool, env string) *HealthHandler {
	return &HealthHandler{db: db, env: env}
}

func (h *HealthHandler) Check(w http.ResponseWriter, r *http.Request) {
	dbStatus := "not_configured"
	if h.db != nil {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := h.db.Ping(ctx); err != nil {
			dbStatus = "unreachable"
		} else {
			dbStatus = "connected"
		}
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"status":      "ok",
		"service":     "cmms-api",
		"environment": h.env,
		"database":    dbStatus,
		"timestamp":   time.Now().UTC().Format(time.RFC3339),
	})
}
