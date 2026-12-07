package auth

import (
	"testing"
	"time"

	"github.com/cmms/backend/internal/models"
)

func TestHashAndCheckPassword(t *testing.T) {
	hash, err := HashPassword("strongpass123")
	if err != nil {
		t.Fatalf("expected password hash, got error: %v", err)
	}
	if !CheckPassword(hash, "strongpass123") {
		t.Fatal("expected valid password check to pass")
	}
	if CheckPassword(hash, "wrongpass") {
		t.Fatal("expected invalid password check to fail")
	}
	if _, err := HashPassword("short"); err == nil {
		t.Fatal("expected error for password shorter than 8 characters")
	}
}

func TestTokenManagerRoundTrip(t *testing.T) {
	tm := NewTokenManager("super-secret-test-key", time.Hour)
	user := models.User{
		ID:       "user-123",
		Email:    "manager@cmms.local",
		FullName: "Budi Santoso",
		Role:     models.RoleManager,
	}

	token, err := tm.GenerateToken(user)
	if err != nil {
		t.Fatalf("generate token failed: %v", err)
	}

	claims, err := tm.ParseToken(token)
	if err != nil {
		t.Fatalf("parse token failed: %v", err)
	}
	if claims.UserID != user.ID || claims.Role != models.RoleManager || claims.Email != user.Email {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}
