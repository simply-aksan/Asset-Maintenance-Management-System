package cache

import (
	"testing"
	"time"
)

func TestCacheSetGetAndInvalidate(t *testing.T) {
	c := New(50 * time.Millisecond)
	c.Set("k1", "v1")

	val, ok := c.Get("k1")
	if !ok || val != "v1" {
		t.Fatalf("expected cache hit v1, got (%v, %v)", val, ok)
	}

	c.InvalidateAll()
	if _, ok := c.Get("k1"); ok {
		t.Fatal("expected cache miss after InvalidateAll")
	}

	c.Set("k2", 42)
	time.Sleep(60 * time.Millisecond)
	if _, ok := c.Get("k2"); ok {
		t.Fatal("expected cache miss after TTL expiry")
	}
}
