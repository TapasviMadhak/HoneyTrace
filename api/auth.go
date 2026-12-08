package main

import (
	"crypto/subtle"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// AuthConfig holds API security keys and authorization rules
type AuthConfig struct {
	MasterAPIKey   string
	DashboardKey   string
	RequireAuthAll bool
	// DevMode allows master-only routes when no HONEYTRACE_API_KEY is set.
	// Only for local development; production must set a key.
	DevMode bool
}

// GlobalAuth holds the active authentication configuration
var GlobalAuth = NewAuthConfig()

// NewAuthConfig initializes authentication rules from environment
func NewAuthConfig() *AuthConfig {
	return &AuthConfig{
		MasterAPIKey:   strings.TrimSpace(os.Getenv("HONEYTRACE_API_KEY")),
		DashboardKey:   strings.TrimSpace(os.Getenv("HONEYTRACE_DASHBOARD_KEY")),
		RequireAuthAll: strings.ToLower(strings.TrimSpace(os.Getenv("HONEYTRACE_REQUIRE_AUTH_ALL"))) == "true",
		DevMode:        strings.ToLower(strings.TrimSpace(os.Getenv("HONEYTRACE_DEV_MODE"))) == "true",
	}
}

// Reload re-reads environment variables
func (a *AuthConfig) Reload() {
	a.MasterAPIKey = strings.TrimSpace(os.Getenv("HONEYTRACE_API_KEY"))
	a.DashboardKey = strings.TrimSpace(os.Getenv("HONEYTRACE_DASHBOARD_KEY"))
	a.RequireAuthAll = strings.ToLower(strings.TrimSpace(os.Getenv("HONEYTRACE_REQUIRE_AUTH_ALL"))) == "true"
	a.DevMode = strings.ToLower(strings.TrimSpace(os.Getenv("HONEYTRACE_DEV_MODE"))) == "true"
}

// MasterConfigured reports whether privileged routes can be used at all.
func (a *AuthConfig) MasterConfigured() bool {
	return a.MasterAPIKey != "" || a.DevMode
}

func keysEqual(provided, expected string) bool {
	if provided == "" || expected == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) == 1
}

// ExtractAPIKey extracts the authentication key from Headers or Query Parameters
func ExtractAPIKey(r *http.Request) string {
	// 1. Check X-API-Key header
	if key := strings.TrimSpace(r.Header.Get("X-API-Key")); key != "" {
		return key
	}

	// 2. Check Authorization: Bearer <key>
	if authHeader := strings.TrimSpace(r.Header.Get("Authorization")); authHeader != "" {
		if strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
			return strings.TrimSpace(authHeader[7:])
		}
		return authHeader
	}

	return ""
}

// IsAuthorized checks if the given request provides a valid master or dashboard key
func (a *AuthConfig) IsAuthorized(r *http.Request, requireMaster bool) bool {
	// No master key configured: fail closed for privileged routes unless
	// HONEYTRACE_DEV_MODE=true. General routes stay open (nothing to check against).
	if a.MasterAPIKey == "" {
		if requireMaster {
			return a.DevMode
		}
		return true
	}

	providedKey := ExtractAPIKey(r)
	if providedKey == "" {
		return false
	}

	// Master key always grants full access
	if keysEqual(providedKey, a.MasterAPIKey) {
		return true
	}

	// Dashboard key grants access if master is not strictly required
	if !requireMaster && keysEqual(providedKey, a.DashboardKey) {
		return true
	}

	return false
}

// RequireMasterAuth enforces authentication for high-privilege routes (AI, payload downloads, session forensics)
func RequireMasterAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, X-Requested-With")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		if !GlobalAuth.MasterConfigured() {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":   "AdminDisabled",
				"message": "Admin features are disabled: HONEYTRACE_API_KEY is not configured on the server.",
			})
			return
		}

		if !GlobalAuth.IsAuthorized(r, true) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":   "Unauthorized",
				"message": "Valid HoneyTrace API key required for this endpoint. Provide X-API-Key or Authorization header.",
			})
			return
		}

		next(w, r)
	}
}

// RequireGeneralAuth enforces authentication if HONEYTRACE_REQUIRE_AUTH_ALL is true
func RequireGeneralAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key, X-Requested-With")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		if GlobalAuth.RequireAuthAll && !GlobalAuth.IsAuthorized(r, false) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":   "Unauthorized",
				"message": "Valid HoneyTrace API key or Dashboard key required. Provide X-API-Key or Authorization header.",
			})
			return
		}

		next(w, r)
	}
}

// --- Per-IP Rate Limiting (Token Bucket / Sliding Window) ---

type rateLimitEntry struct {
	tokens     float64
	lastRefill time.Time
}

// IPRateLimiter provides memory-safe sliding window rate limiting
type IPRateLimiter struct {
	mu       sync.Mutex
	limits   map[string]*rateLimitEntry
	rate     float64 // tokens added per second
	capacity float64 // burst capacity
}

// NewIPRateLimiter creates a rate limiter with specified requests-per-minute and burst capacity
func NewIPRateLimiter(requestsPerMinute int, burstCapacity int) *IPRateLimiter {
	limiter := &IPRateLimiter{
		limits:   make(map[string]*rateLimitEntry),
		rate:     float64(requestsPerMinute) / 60.0,
		capacity: float64(burstCapacity),
	}

	// Periodic cleanup of stale IPs every 5 minutes
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		for range ticker.C {
			limiter.mu.Lock()
			now := time.Now()
			for ip, entry := range limiter.limits {
				if now.Sub(entry.lastRefill) > 10*time.Minute {
					delete(limiter.limits, ip)
				}
			}
			limiter.mu.Unlock()
		}
	}()

	return limiter
}

// Global rate limiters
var (
	GeneralRateLimiter  = NewIPRateLimiter(120, 30) // 120 req/min for general telemetry
	AIRateLimiter       = NewIPRateLimiter(15, 5)   // 15 req/min for expensive AI queries
	PublicAIRateLimiter = NewIPRateLimiter(6, 3)    // 6 req/min per visitor for public AI chat / triage
	IntelRateLimiter    = NewIPRateLimiter(60, 25)  // 60 req/min for AbuseIPDB / GreyNoise lookups (quota-limited)
)

// getClientIP extracts the real client IP. Proxy headers are only honoured when
// the request comes from the local reverse proxy; otherwise RemoteAddr is used.
func getClientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if !isTrustedProxy(r.RemoteAddr) {
		return host
	}
	if realIP := strings.TrimSpace(r.Header.Get("X-Real-IP")); realIP != "" && net.ParseIP(realIP) != nil {
		return realIP
	}
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		// Rightmost entry is the one appended by our own proxy.
		parts := strings.Split(xff, ",")
		if clean := strings.TrimSpace(parts[len(parts)-1]); net.ParseIP(clean) != nil {
			return clean
		}
	}
	return host
}

// Allow checks if the client IP is within rate limits
func (l *IPRateLimiter) Allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := time.Now()
	entry, exists := l.limits[ip]
	if !exists {
		// Cap memory to prevent DoS via infinite IP generation
		if len(l.limits) >= 10000 {
			for k, v := range l.limits {
				if now.Sub(v.lastRefill) > 2*time.Minute {
					delete(l.limits, k)
				}
				if len(l.limits) < 8000 {
					break
				}
			}
			if len(l.limits) >= 10000 {
				return false
			}
		}
		l.limits[ip] = &rateLimitEntry{
			tokens:     l.capacity - 1,
			lastRefill: now,
		}
		return true
	}

	elapsed := now.Sub(entry.lastRefill).Seconds()
	entry.lastRefill = now
	entry.tokens = entry.tokens + (elapsed * l.rate)
	if entry.tokens > l.capacity {
		entry.tokens = l.capacity
	}

	if entry.tokens >= 1.0 {
		entry.tokens -= 1.0
		return true
	}

	return false
}

// RateLimit enforces rate limiting on a handler
func RateLimit(limiter *IPRateLimiter, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ip := getClientIP(r)
		if !limiter.Allow(ip) {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", "5")
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":   "Too Many Requests",
				"message": "Rate limit exceeded. Please slow down your requests.",
			})
			return
		}
		next(w, r)
	}
}
