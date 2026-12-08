package main

import (
	"log"
	"mime"
	"net"
	"net/http"
	"path/filepath"
	"strings"
)

// maxChatMessageLen caps a single chat message / history entry sent to the LLM.
const maxChatMessageLen = 4000

// maxRequestBody caps request bodies on every route (largest legit body is an AI chat turn).
const maxRequestBody = 256 << 10

// serverError logs the real error server-side and returns a generic message,
// so file paths, SQL errors and upstream API details never reach the client.
func serverError(w http.ResponseWriter, req *http.Request, status int, public string, err error) {
	if err != nil {
		log.Printf("[%d] %s %s: %v", status, req.Method, req.URL.Path, err)
	}
	http.Error(w, public, status)
}

// attachmentDisposition builds a safe Content-Disposition header for a filename
// that may come from attacker-controlled honeypot data.
func attachmentDisposition(name string) string {
	name = filepath.Base(strings.TrimSpace(name))
	clean := strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f || r == '"' || r == '\\' || r == '/' {
			return '_'
		}
		return r
	}, name)
	if clean == "" || clean == "." || clean == ".." {
		clean = "payload.bin"
	}
	if v := mime.FormatMediaType("attachment", map[string]string{"filename": clean}); v != "" {
		return v
	}
	return `attachment; filename="payload.bin"`
}

// securityHeaders adds baseline browser hardening headers to every response and
// caps request body size.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		// Conservative CSP: blocks framing, plugins and <base> hijacking without
		// breaking the globe's WebGL / inline styles.
		h.Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'")
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, maxRequestBody)
		}
		next.ServeHTTP(w, r)
	})
}

// isTrustedProxy reports whether a direct peer may set X-Real-IP / X-Forwarded-For.
// Only the local reverse proxy (nginx on the same host) qualifies; anyone else
// could spoof these headers to dodge per-IP rate limits.
func isTrustedProxy(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// isLookupableIP accepts only globally routable IPs for third-party reputation
// lookups, so arbitrary strings can't reach upstream URLs or fill caches.
func isLookupableIP(s string) bool {
	ip := net.ParseIP(strings.TrimSpace(s))
	if ip == nil {
		return false
	}
	return ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast()
}
