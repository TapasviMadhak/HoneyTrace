package main

import (
	"encoding/json"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"
)

// AIBudget caps how many LLM calls the public can trigger per UTC day, so an
// open AI console can never run up an unbounded Groq bill. Requests carrying
// the operator key are not counted against it.
type AIBudget struct {
	mu    sync.Mutex
	limit int
	day   string
	used  int
}

func NewAIBudget() *AIBudget {
	limit := 300
	if v, err := strconv.Atoi(os.Getenv("HONEYTRACE_AI_DAILY_LIMIT")); err == nil && v >= 0 {
		limit = v
	}
	return &AIBudget{limit: limit}
}

// Take consumes one call. It returns false once today's public budget is spent.
func (b *AIBudget) Take() bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	today := time.Now().UTC().Format("2006-01-02")
	if b.day != today {
		b.day, b.used = today, 0
	}
	if b.used >= b.limit {
		return false
	}
	b.used++
	return true
}

// Remaining reports how many public calls are left today.
func (b *AIBudget) Remaining() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.day != time.Now().UTC().Format("2006-01-02") {
		return b.limit
	}
	if b.used >= b.limit {
		return 0
	}
	return b.limit - b.used
}

var PublicAIBudget = NewAIBudget()

// isOperator reports whether the request carries the master key.
func isOperator(r *http.Request) bool {
	return GlobalAuth.MasterAPIKey != "" && GlobalAuth.IsAuthorized(r, true)
}

// PublicAI opens an LLM-backed route to everyone, with a tight per-IP rate
// limit and the shared daily budget. Operators skip both.
func PublicAI(next http.HandlerFunc) http.HandlerFunc {
	limited := RateLimit(PublicAIRateLimiter, next)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, X-Requested-With")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if isOperator(r) {
			next(w, r)
			return
		}
		limited(w, r)
	}
}

// spendPublicAI is called by handlers right before an actual LLM call.
// It writes a 429 and returns false when the public daily budget is used up.
func spendPublicAI(w http.ResponseWriter, r *http.Request) bool {
	if isOperator(r) || PublicAIBudget.Take() {
		return true
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Retry-After", "3600")
	w.WriteHeader(http.StatusTooManyRequests)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error":   "DailyLimit",
		"message": "The AI analyst has hit today's public limit. It resets at midnight UTC.",
	})
	return false
}
