package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/cmms/backend/internal/auth"
	"github.com/cmms/backend/internal/models"
)

func TestAuthenticateAndRequireRoles(t *testing.T) {
	tm := auth.NewTokenManager("test-secret-key", time.Hour)
	techToken, err := tm.GenerateToken(models.User{
		ID:    "tech-1",
		Email: "tech@cmms.local",
		Role:  models.RoleTechnician,
	})
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}

	protected := Authenticate(tm)(
		RequireRoles(models.RoleAdmin, models.RoleManager)(
			http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusOK)
			}),
		),
	)

	// 1. Missing token -> 401
	rec := httptest.NewRecorder()
	protected.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/users", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}

	// 2. Technician accessing admin/manager route -> 403
	req := httptest.NewRequest(http.MethodGet, "/users", nil)
	req.Header.Set("Authorization", "Bearer "+techToken)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for technician, got %d", rec.Code)
	}

	// 3. Manager accessing admin/manager route -> 200
	mgrToken, _ := tm.GenerateToken(models.User{
		ID:    "mgr-1",
		Email: "mgr@cmms.local",
		Role:  models.RoleManager,
	})
	req = httptest.NewRequest(http.MethodGet, "/users", nil)
	req.Header.Set("Authorization", "Bearer "+mgrToken)
	rec = httptest.NewRecorder()
	protected.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for manager, got %d", rec.Code)
	}
}
