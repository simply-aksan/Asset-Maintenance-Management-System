package cache

import (
	"sync"
	"time"
)

type entry struct {
	value     any
	expiresAt time.Time
}

// Store is a lightweight, thread-safe in-memory response cache with TTL and instant invalidation on writes.
type Store struct {
	mu      sync.RWMutex
	items   map[string]entry
	defaultTTL time.Duration
}

func New(defaultTTL time.Duration) *Store {
	if defaultTTL <= 0 {
		defaultTTL = 30 * time.Second
	}
	return &Store{
		items:      make(map[string]entry, 64),
		defaultTTL: defaultTTL,
	}
}

func (s *Store) Get(key string) (any, bool) {
	if s == nil {
		return nil, false
	}
	s.mu.RLock()
	e, ok := s.items[key]
	s.mu.RUnlock()
	if !ok {
		return nil, false
	}
	if time.Now().After(e.expiresAt) {
		s.mu.Lock()
		delete(s.items, key)
		s.mu.Unlock()
		return nil, false
	}
	return e.value, true
}

func (s *Store) Set(key string, value any) {
	if s == nil {
		return
	}
	s.mu.Lock()
	s.items[key] = entry{
		value:     value,
		expiresAt: time.Now().Add(s.defaultTTL),
	}
	s.mu.Unlock()
}

// InvalidateAll clears all cached entries immediately after any write mutation to guarantee fresh reads.
func (s *Store) InvalidateAll() {
	if s == nil {
		return
	}
	s.mu.Lock()
	clear(s.items)
	s.mu.Unlock()
}
