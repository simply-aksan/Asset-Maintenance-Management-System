package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/cmms/backend/internal/auth"
	"github.com/cmms/backend/internal/config"
	"github.com/cmms/backend/internal/database"
	"github.com/cmms/backend/internal/handlers"
	appMiddleware "github.com/cmms/backend/internal/middleware"
	"github.com/cmms/backend/internal/models"
	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	ctx := context.Background()
	var pool *pgxpool.Pool
	if cfg.DatabaseURL != "" {
		pool, err = database.Connect(ctx, cfg.DatabaseURL)
		if err != nil {
			log.Printf("[warn] PostgreSQL connection failed (%v). Server will start with database disconnected.", err)
		} else {
			defer pool.Close()
			log.Println("[db] connected to PostgreSQL")

			if cfg.AutoMigrate {
				if err := database.RunMigrations(ctx, pool); err != nil {
					log.Fatalf("run migrations: %v", err)
				}
			}
		}
	} else {
		log.Println("[warn] DATABASE_URL not set. Copy backend/.env.example to backend/.env and set DATABASE_URL.")
	}

	tokenManager := auth.NewTokenManager(cfg.JWTSecret, cfg.JWTExpiry)
	healthHandler := handlers.NewHealthHandler(pool, cfg.AppEnv)
	authHandler := handlers.NewAuthHandler(pool, tokenManager)
	locationHandler := handlers.NewLocationHandler(pool)
	assetHandler := handlers.NewAssetHandler(pool)
	workOrderHandler := handlers.NewWorkOrderHandler(pool)
	scheduleHandler := handlers.NewScheduleHandler(pool)
	dashboardHandler := handlers.NewDashboardHandler(pool)

	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)
	r.Use(chimw.Timeout(30 * time.Second))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Public health check
	r.Get("/health", healthHandler.Check)

	// API v1
	r.Route("/api/v1", func(r chi.Router) {
		// Public auth endpoints
		r.Post("/auth/register", authHandler.Register)
		r.Post("/auth/login", authHandler.Login)

		// Protected endpoints (require valid Bearer JWT)
		r.Group(func(r chi.Router) {
			r.Use(appMiddleware.Authenticate(tokenManager))

			// Profile & Dashboard
			r.Get("/auth/me", authHandler.Me)
			r.Get("/dashboard/summary", dashboardHandler.Summary)

			// Users & RBAC
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Get("/users", authHandler.ListUsers)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin)).
				Patch("/users/{id}/role", authHandler.UpdateUserRole)

			// Locations / Sites
			r.Get("/locations", locationHandler.List)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Post("/locations", locationHandler.Create)

			// Assets, QR Identification, Meter Readings & Maintenance History
			r.Get("/assets", assetHandler.List)
			r.Get("/assets/qr/{qrToken}", assetHandler.GetByQR)
			r.Get("/assets/{id}", assetHandler.GetByID)
			r.Get("/assets/{id}/history", assetHandler.GetHistory)
			r.Post("/assets/{id}/meter-readings", assetHandler.AddMeterReading)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Post("/assets", assetHandler.Create)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Patch("/assets/{id}", assetHandler.Update)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin)).
				Delete("/assets/{id}", assetHandler.Delete)

			// Work Orders (Preventive & Corrective)
			r.Get("/work-orders", workOrderHandler.List)
			r.Post("/work-orders", workOrderHandler.Create)
			r.Get("/work-orders/{id}", workOrderHandler.GetByID)
			r.Patch("/work-orders/{id}", workOrderHandler.Update)
			r.Patch("/work-orders/{id}/status", workOrderHandler.UpdateStatus)

			// Preventive Maintenance Schedules
			r.Get("/pm-schedules", scheduleHandler.List)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Post("/pm-schedules", scheduleHandler.Create)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager)).
				Patch("/pm-schedules/{id}", scheduleHandler.Update)
			r.With(appMiddleware.RequireRoles(models.RoleAdmin, models.RoleManager, models.RoleTechnician)).
				Post("/pm-schedules/{id}/generate-wo", scheduleHandler.GenerateWorkOrder)
		})
	})

	srv := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      r,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	go func() {
		log.Printf("[api] CMMS backend listening on http://localhost:%s (%s)", cfg.Port, cfg.AppEnv)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("[api] shutting down server...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Fatalf("graceful shutdown failed: %v", err)
	}
	log.Println("[api] server stopped cleanly")
}
