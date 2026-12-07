package handlers

import (
	"errors"
	"net/http"
	"strings"

	"github.com/cmms/backend/internal/auth"
	"github.com/cmms/backend/internal/middleware"
	"github.com/cmms/backend/internal/models"
	"github.com/cmms/backend/internal/response"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AuthHandler struct {
	db     *pgxpool.Pool
	tokens *auth.TokenManager
}

func NewAuthHandler(db *pgxpool.Pool, tokens *auth.TokenManager) *AuthHandler {
	return &AuthHandler{db: db, tokens: tokens}
}

func (h *AuthHandler) ensureDB(w http.ResponseWriter) bool {
	if h.db == nil {
		response.Error(w, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Database is not connected. Configure DATABASE_URL in backend/.env")
		return false
	}
	return true
}

// Register creates a new user. The very first registered user becomes 'admin'; subsequent signups default to 'operator'.
func (h *AuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	if !h.ensureDB(w) {
		return
	}

	var req models.RegisterRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	req.FullName = strings.TrimSpace(req.FullName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.Department = strings.TrimSpace(req.Department)

	if req.FullName == "" || req.Email == "" || !strings.Contains(req.Email, "@") {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Full name and a valid email are required")
		return
	}

	passwordHash, err := auth.HashPassword(req.Password)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "WEAK_PASSWORD", err.Error())
		return
	}

	ctx := r.Context()
	tx, err := h.db.Begin(ctx)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to start transaction")
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Serialize first-user bootstrap check using advisory transaction lock
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(42001)`); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to acquire lock")
		return
	}

	var userCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&userCount); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to query users")
		return
	}

	role := models.RoleOperator
	if userCount == 0 {
		role = models.RoleAdmin
	}

	var user models.User
	err = tx.QueryRow(ctx, `
		INSERT INTO users (full_name, email, password_hash, role, department)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, full_name, email, role, department, is_active, created_at, updated_at
	`, req.FullName, req.Email, passwordHash, role, req.Department).Scan(
		&user.ID, &user.FullName, &user.Email, &user.Role, &user.Department, &user.IsActive, &user.CreatedAt, &user.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, http.StatusConflict, "EMAIL_EXISTS", "An account with this email already exists")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to create user")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to commit transaction")
		return
	}

	token, err := h.tokens.GenerateToken(user)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to issue authentication token")
		return
	}

	response.JSON(w, http.StatusCreated, models.AuthResponse{
		Token: token,
		User:  user,
	})
}

// Login authenticates an existing active user and issues a JWT.
func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	if !h.ensureDB(w) {
		return
	}

	var req models.LoginRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if email == "" || req.Password == "" {
		response.Error(w, http.StatusBadRequest, "VALIDATION_ERROR", "Email and password are required")
		return
	}

	var user models.User
	err := h.db.QueryRow(r.Context(), `
		SELECT id, full_name, email, password_hash, role, department, is_active, created_at, updated_at
		FROM users
		WHERE email = $1
	`, email).Scan(
		&user.ID, &user.FullName, &user.Email, &user.PasswordHash, &user.Role, &user.Department, &user.IsActive, &user.CreatedAt, &user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to look up account")
		return
	}

	if !user.IsActive {
		response.Error(w, http.StatusForbidden, "ACCOUNT_DISABLED", "This account is deactivated")
		return
	}

	if !auth.CheckPassword(user.PasswordHash, req.Password) {
		response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	token, err := h.tokens.GenerateToken(user)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to issue authentication token")
		return
	}

	response.JSON(w, http.StatusOK, models.AuthResponse{
		Token: token,
		User:  user,
	})
}

// Me returns the profile of the currently authenticated user.
func (h *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	if !h.ensureDB(w) {
		return
	}

	claims, ok := middleware.GetClaims(r.Context())
	if !ok {
		response.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
		return
	}

	var user models.User
	err := h.db.QueryRow(r.Context(), `
		SELECT id, full_name, email, role, department, is_active, created_at, updated_at
		FROM users
		WHERE id = $1
	`, claims.UserID).Scan(
		&user.ID, &user.FullName, &user.Email, &user.Role, &user.Department, &user.IsActive, &user.CreatedAt, &user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "USER_NOT_FOUND", "User no longer exists")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to load user profile")
		return
	}

	response.JSON(w, http.StatusOK, user)
}

// ListUsers returns all users (accessible to admin & manager for team assignment).
func (h *AuthHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	if !h.ensureDB(w) {
		return
	}

	rows, err := h.db.Query(r.Context(), `
		SELECT id, full_name, email, role, department, is_active, created_at, updated_at
		FROM users
		ORDER BY created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to fetch users")
		return
	}
	defer rows.Close()

	users := make([]models.User, 0)
	for rows.Next() {
		var u models.User
		if err := rows.Scan(&u.ID, &u.FullName, &u.Email, &u.Role, &u.Department, &u.IsActive, &u.CreatedAt, &u.UpdatedAt); err != nil {
			response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to scan user")
			return
		}
		users = append(users, u)
	}

	response.JSON(w, http.StatusOK, users)
}

// UpdateUserRole allows an admin to change another user's RBAC role.
func (h *AuthHandler) UpdateUserRole(w http.ResponseWriter, r *http.Request) {
	if !h.ensureDB(w) {
		return
	}

	targetID := chi.URLParam(r, "id")
	var req models.UpdateUserRoleRequest
	if err := response.DecodeJSON(r, &req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_JSON", "Invalid JSON payload")
		return
	}

	if !models.IsValidRole(req.Role) {
		response.Error(w, http.StatusBadRequest, "INVALID_ROLE", "Role must be one of: admin, manager, technician, operator")
		return
	}

	var user models.User
	err := h.db.QueryRow(r.Context(), `
		UPDATE users
		SET role = $1
		WHERE id = $2
		RETURNING id, full_name, email, role, department, is_active, created_at, updated_at
	`, req.Role, targetID).Scan(
		&user.ID, &user.FullName, &user.Email, &user.Role, &user.Department, &user.IsActive, &user.CreatedAt, &user.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			response.Error(w, http.StatusNotFound, "USER_NOT_FOUND", "User not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to update user role")
		return
	}

	response.JSON(w, http.StatusOK, user)
}
