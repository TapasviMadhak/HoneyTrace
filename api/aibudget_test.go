package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestAIBudget_StopsAtLimit(t *testing.T) {
	b := &AIBudget{limit: 2}
	if !b.Take() || !b.Take() {
		t.Fatal("first two calls should be allowed")
	}
	if b.Take() {
		t.Error("third call should be refused")
	}
	if b.Remaining() != 0 {
		t.Errorf("expected 0 remaining, got %d", b.Remaining())
	}
}

func TestSpendPublicAI_OperatorBypassesBudget(t *testing.T) {
	prevBudget, prevAuth := PublicAIBudget, *GlobalAuth
	defer func() { PublicAIBudget, *GlobalAuth = prevBudget, prevAuth }()
	PublicAIBudget = &AIBudget{limit: 0}
	GlobalAuth.MasterAPIKey = "op-key"

	rec := httptest.NewRecorder()
	if spendPublicAI(rec, httptest.NewRequest("POST", "/api/v1/ai/chat", nil)) {
		t.Error("visitor should be refused when the budget is empty")
	}
	if rec.Code != http.StatusTooManyRequests {
		t.Errorf("expected 429, got %d", rec.Code)
	}

	req := httptest.NewRequest("POST", "/api/v1/ai/chat", nil)
	req.Header.Set("X-API-Key", "op-key")
	if !spendPublicAI(httptest.NewRecorder(), req) {
		t.Error("operator should bypass the public budget")
	}
}
