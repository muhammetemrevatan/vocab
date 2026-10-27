package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

type aiTransport func(*http.Request) (*http.Response, error)

func (f aiTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestAIProviderFallback(t *testing.T) {
	valid := `{"meanings":["ev"],"sentence":"I am at home.","sentenceTr":"Evdeyim."}`
	for _, scenario := range []string{"success", "quota", "timeout", "invalid", "empty", "both-fail", "openrouter-only", "cancelled"} {
		t.Run(scenario, func(t *testing.T) {
			t.Setenv("GEMINI_API_KEY", "fake-gemini-secret")
			t.Setenv("OPENROUTER_API_KEY", "fake-openrouter-secret")
			if scenario == "openrouter-only" {
				t.Setenv("GEMINI_API_KEY", "")
			}
			original := aiHTTPClient
			t.Cleanup(func() { aiHTTPClient = original })
			var calls []string
			aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
				provider := "gemini"
				if r.URL.Host == "openrouter.ai" {
					provider = "openrouter"
				}
				calls = append(calls, provider)
				if _, ok := r.Context().Deadline(); !ok {
					t.Fatal("Provider needs a bounded timeout")
				}
				payload := valid
				status := http.StatusOK
				if provider == "gemini" {
					if r.Header.Get("x-goog-api-key") != "fake-gemini-secret" || r.Header.Get("Authorization") != "" {
						t.Fatal("Gemini credentials mixed with OpenRouter")
					}
					switch scenario {
					case "quota", "both-fail":
						status = 429
					case "timeout":
						return nil, context.DeadlineExceeded
					case "invalid":
						payload = `{"meanings":[],"sentence":""}`
					case "empty":
						payload = ""
					}
				} else {
					if r.Header.Get("Authorization") != "Bearer fake-openrouter-secret" || r.Header.Get("x-goog-api-key") != "" {
						t.Fatal("OpenRouter credentials mixed with Gemini")
					}
					var body map[string]any
					if json.NewDecoder(r.Body).Decode(&body) != nil || body["stream"] != false || body["response_format"].(map[string]any)["type"] != "json_object" {
						t.Fatal("Invalid OpenRouter request")
					}
					if scenario == "both-fail" {
						status = 503
					}
				}
				var output any
				if provider == "gemini" {
					output = map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"parts": []any{map[string]string{"text": payload}}}}}}
				} else {
					output = map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": payload}}}}
				}
				data, _ := json.Marshal(output)
				if status != 200 {
					data = []byte("fake-gemini-secret fake-openrouter-secret upstream diagnostics")
				}
				return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(string(data))), Header: make(http.Header)}, nil
			})}
			ctx := context.Background()
			if scenario == "cancelled" {
				cancelled, cancel := context.WithCancel(ctx)
				cancel()
				ctx = cancelled
			}
			result, err := askAI(ctx, "Return JSON for home", validateSuggestion)
			expected := []string{"gemini", "openrouter"}
			if scenario == "success" {
				expected = []string{"gemini"}
			}
			if scenario == "openrouter-only" {
				expected = []string{"openrouter"}
			}
			if scenario == "cancelled" {
				expected = nil
			}
			if !reflect.DeepEqual(calls, expected) {
				t.Fatalf("Provider order: %v", calls)
			}
			if scenario == "both-fail" || scenario == "cancelled" {
				if err == nil || strings.Contains(err.Error(), "secret") || strings.Contains(err.Error(), "upstream diagnostics") {
					t.Fatalf("Unsafe failure: %v", err)
				}
			} else if err != nil || result != valid {
				t.Fatalf("Result %q: %v", result, err)
			}
		})
	}
}

func TestAIContextValidationTriggersFallback(t *testing.T) {
	t.Setenv("GEMINI_API_KEY", "fake")
	t.Setenv("OPENROUTER_API_KEY", "fake")
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	calls := 0
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if calls == 1 {
			return nil, errors.New("offline")
		}
		data := `{"choices":[{"message":{"content":"{\"examples\":[{\"sentence\":\"I am home.\",\"meanings\":[\"ev\"]},{\"sentence\":\"She is home.\",\"meanings\":[\"ev\"]}]}"}}]}`
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data)), Header: make(http.Header)}, nil
	})}
	_, err := askAI(context.Background(), "json", func(s string) error { return validateContext(s, "home") })
	if err != nil || calls != 2 {
		t.Fatalf("Context fallback failed: %v", err)
	}
	if validateContext(`{"examples":[{"sentence":"No target.","meanings":["ev"]},{"sentence":"No target.","meanings":["ev"]}]}`, "home") == nil {
		t.Fatal("Missing target accepted")
	}
}

func TestOpenRouterRejectsPaidModelsBeforeSending(t *testing.T) {
	t.Setenv("OPENROUTER_API_KEY", "fake")
	t.Setenv("OPENROUTER_TEXT_MODEL", "paid/model")
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		t.Fatal("A paid model must never send a request")
		return nil, errors.New("unexpected request")
	})}
	if _, err := askOpenRouter(context.Background(), "json"); err == nil {
		t.Fatal("Paid model accepted")
	}
}

func TestAIGrammarTokenBudgetPreservesFallback(t *testing.T) {
	t.Setenv("GEMINI_API_KEY", "fake-budget-gemini")
	t.Setenv("OPENROUTER_API_KEY", "fake-budget-router")
	t.Setenv("OPENROUTER_TEXT_MODEL", "openrouter/free")
	previous := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = previous })
	calls := 0
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if r.URL.Host == "generativelanguage.googleapis.com" {
			config := body["generationConfig"].(map[string]any)
			if config["maxOutputTokens"] != float64(2400) {
				t.Fatal("Gemini grammar budget missing")
			}
			return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader("")), Header: make(http.Header)}, nil
		}
		if body["max_tokens"] != float64(2400) || body["model"] != "openrouter/free" {
			t.Fatal("OpenRouter budget or free-model guard changed")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"{\"valid\":true}"}}]}`)), Header: make(http.Header)}, nil
	})}
	_, err := askAIWithLimit(context.Background(), "Isolated grammar test", func(value string) error {
		if !json.Valid([]byte(value)) {
			return errors.New("invalid")
		}
		return nil
	}, 2400)
	if err != nil || calls != 2 {
		t.Fatalf("Budgeted fallback failed: calls=%d err=%v", calls, err)
	}
}
