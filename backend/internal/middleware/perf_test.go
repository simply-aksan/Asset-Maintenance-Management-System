package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/cmms/backend/internal/cache"
)

func TestResponseTimerAndCachedGET(t *testing.T) {
	store := cache.New(5 * time.Second)
	calls := 0

	handler := ResponseTimer(
		InvalidateOnWrite(store)(
			CachedGET(store)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(`{"data":"ok"}`))
			})),
		),
	)

	// First GET -> MISS
	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, httptest.NewRequest(http.MethodGet, "/api/v1/assets", nil))
	if rec1.Header().Get("X-Cache") != "MISS" {
		t.Fatalf("expected X-Cache MISS, got %q", rec1.Header().Get("X-Cache"))
	}
	if rec1.Header().Get("X-Response-Time") == "" {
		t.Fatal("expected X-Response-Time header")
	}

	// Second GET -> HIT (handler not re-invoked)
	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, httptest.NewRequest(http.MethodGet, "/api/v1/assets", nil))
	if rec2.Header().Get("X-Cache") != "HIT" || calls != 1 {
		t.Fatalf("expected X-Cache HIT with 1 handler call, got %q and %d calls", rec2.Header().Get("X-Cache"), calls)
	}

	// Mutating POST -> invalidates cache
	recPost := httptest.NewRecorder()
	handler.ServeHTTP(recPost, httptest.NewRequest(http.MethodPost, "/api/v1/assets", nil))

	// Next GET -> MISS again
	rec3 := httptest.NewRecorder()
	handler.ServeHTTP(rec3, httptest.NewRequest(http.MethodGet, "/api/v1/assets", nil))
	if rec3.Header().Get("X-Cache") != "MISS" {
		t.Fatalf("expected X-Cache MISS after POST invalidation, got %q", rec3.Header().Get("X-Cache"))
	}
}
