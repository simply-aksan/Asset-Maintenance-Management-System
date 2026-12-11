package middleware

import (
	"bytes"
	"fmt"
	"net/http"
	"time"

	"github.com/cmms/backend/internal/cache"
)

type timingResponseWriter struct {
	http.ResponseWriter
	start       time.Time
	statusCode  int
	wroteHeader bool
}

func (w *timingResponseWriter) WriteHeader(code int) {
	if !w.wroteHeader {
		w.statusCode = code
		elapsed := time.Since(w.start)
		ms := float64(elapsed.Microseconds()) / 1000.0
		sec := elapsed.Seconds()
		w.Header().Set("X-Response-Time", fmt.Sprintf("%.2fms", ms))
		w.Header().Set("X-Response-Time-Sec", fmt.Sprintf("%.4fs", sec))
		w.Header().Set("Server-Timing", fmt.Sprintf("app;dur=%.2f", ms))
		w.wroteHeader = true
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *timingResponseWriter) Write(b []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(b)
}

// ResponseTimer stamps exact server processing latency into HTTP response headers before flush.
func ResponseTimer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tw := &timingResponseWriter{
			ResponseWriter: w,
			start:          time.Now(),
			statusCode:     http.StatusOK,
		}
		next.ServeHTTP(tw, r)
	})
}

type statusCaptureWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusCaptureWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

// InvalidateOnWrite clears the shared in-memory read cache whenever a mutating request succeeds (2xx).
func InvalidateOnWrite(store *cache.Store) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
				sc := &statusCaptureWriter{ResponseWriter: w, status: http.StatusOK}
				next.ServeHTTP(sc, r)
				if sc.status >= 200 && sc.status < 400 {
					store.InvalidateAll()
				}
			default:
				next.ServeHTTP(w, r)
			}
		})
	}
}

type cachedPayload struct {
	contentType string
	body        []byte
}

type bodyBufferWriter struct {
	http.ResponseWriter
	status int
	buf    bytes.Buffer
}

func (w *bodyBufferWriter) WriteHeader(code int) {
	w.status = code
}

func (w *bodyBufferWriter) Write(b []byte) (int, error) {
	return w.buf.Write(b)
}

// CachedGET serves pre-serialized 200 JSON GET responses from memory in sub-millisecond time.
func CachedGET(store *cache.Store) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet || store == nil {
				next.ServeHTTP(w, r)
				return
			}

			key := "GET:" + r.URL.RequestURI()
			if raw, ok := store.Get(key); ok {
				if payload, valid := raw.(cachedPayload); valid {
					if payload.contentType != "" {
						w.Header().Set("Content-Type", payload.contentType)
					}
					w.Header().Set("X-Cache", "HIT")
					w.WriteHeader(http.StatusOK)
					_, _ = w.Write(payload.body)
					return
				}
			}

			bw := &bodyBufferWriter{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(bw, r)

			if bw.status == http.StatusOK && bw.buf.Len() > 0 {
				bodyCopy := make([]byte, bw.buf.Len())
				copy(bodyCopy, bw.buf.Bytes())
				store.Set(key, cachedPayload{
					contentType: w.Header().Get("Content-Type"),
					body:        bodyCopy,
				})
				w.Header().Set("X-Cache", "MISS")
			}
			w.WriteHeader(bw.status)
			_, _ = w.Write(bw.buf.Bytes())
		})
	}
}
