package main

import (
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestGetClientIP_IgnoresSpoofedHeadersFromUntrustedPeers(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "198.51.100.7:5555"
	r.Header.Set("X-Real-IP", "1.2.3.4")
	r.Header.Set("X-Forwarded-For", "5.6.7.8")
	if got := getClientIP(r); got != "198.51.100.7" {
		t.Errorf("untrusted peer: expected RemoteAddr, got %q", got)
	}
}

func TestGetClientIP_HonoursLocalProxy(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "127.0.0.1:5555"
	r.Header.Set("X-Real-IP", "203.0.113.9")
	if got := getClientIP(r); got != "203.0.113.9" {
		t.Errorf("local proxy X-Real-IP: got %q", got)
	}

	r2 := httptest.NewRequest("GET", "/", nil)
	r2.RemoteAddr = "127.0.0.1:5555"
	r2.Header.Set("X-Forwarded-For", "6.6.6.6, 203.0.113.10")
	if got := getClientIP(r2); got != "203.0.113.10" {
		t.Errorf("local proxy XFF should use rightmost hop, got %q", got)
	}
}

func TestAttachmentDisposition_SanitizesAttackerFilenames(t *testing.T) {
	cases := []string{
		"evil\"; filename=\"x.html",
		"../../etc/passwd",
		"a\r\nSet-Cookie: x=1",
		"",
	}
	for _, c := range cases {
		got := attachmentDisposition(c)
		if strings.ContainsAny(got, "\r\n") {
			t.Errorf("header injection for %q: %q", c, got)
		}
		mt, params, err := mime.ParseMediaType(got)
		if err != nil || mt != "attachment" || len(params) != 1 {
			t.Errorf("disposition for %q did not parse to a single filename: %q (%v)", c, got, err)
			continue
		}
		if fn := params["filename"]; strings.ContainsAny(fn, "/\\\"") || fn == ".." {
			t.Errorf("unsafe filename for %q: %q", c, fn)
		}
	}
}

func TestSecurityHeaders_AndBodyLimit(t *testing.T) {
	var readErr error
	h := securityHeaders(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		buf := make([]byte, maxRequestBody+10)
		total := 0
		for {
			n, err := r.Body.Read(buf[total:])
			total += n
			if err != nil {
				readErr = err
				break
			}
		}
	}))
	big := strings.NewReader(strings.Repeat("a", maxRequestBody+5))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("POST", "/api/v1/ai/chat", big))
	if rec.Header().Get("X-Frame-Options") != "DENY" || rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("missing security headers: %v", rec.Header())
	}
	if readErr == nil || readErr.Error() != "http: request body too large" {
		t.Errorf("expected body limit error, got %v", readErr)
	}
}

func TestIsLookupableIP(t *testing.T) {
	good := []string{"8.8.8.8", "31.132.169.132", "2606:4700:4700::1111"}
	bad := []string{"", "x", "10.0.0.1", "192.168.1.1", "127.0.0.1", "::1", "169.254.1.1", "1.2.3.4/../x", "0.0.0.0"}
	for _, g := range good {
		if !isLookupableIP(g) {
			t.Errorf("expected %q to be allowed", g)
		}
	}
	for _, b := range bad {
		if isLookupableIP(b) {
			t.Errorf("expected %q to be rejected", b)
		}
	}
}
