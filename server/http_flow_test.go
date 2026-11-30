package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Exercise the complete login flow with real HTTP request bodies.
func TestLoginAndFirstQuestionOverHTTP(t *testing.T) {
	f := newRouteFixture(t)
	server := httptest.NewServer(f.handler)
	defer server.Close()
	call := func(method, path, token string, body any) *http.Response {
		t.Helper()
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		request, err := http.NewRequest(method, server.URL+path, bytes.NewReader(encoded))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Content-Type", "application/json")
		if token != "" {
			request.Header.Set("Authorization", token)
		}
		response, err := server.Client().Do(request)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { response.Body.Close() })
		return response
	}
	login := call("POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": f.owner.GetString("username"), "password": "isolated-test-password-2026"})
	if login.StatusCode != http.StatusOK {
		t.Fatalf("login status: %d", login.StatusCode)
	}
	var auth struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(login.Body).Decode(&auth); err != nil {
		t.Fatal(err)
	}
	state := call("GET", "/api/wordbox/state", auth.Token, nil)
	if state.StatusCode != http.StatusOK {
		t.Fatalf("state status: %d", state.StatusCode)
	}
	word := call("POST", "/api/wordbox/words", auth.Token, map[string]string{"en": "hello", "tr": "merhaba", "sentence": "I say hello."})
	if word.StatusCode != http.StatusCreated {
		t.Fatalf("add word status: %d", word.StatusCode)
	}
	next := call("POST", "/api/wordbox/next", auth.Token, map[string]string{"direction": "mixed"})
	if next.StatusCode != http.StatusOK {
		t.Fatalf("first question status: %d", next.StatusCode)
	}
	var prompt struct {
		Question *Question `json:"question"`
		Study    Study     `json:"study"`
	}
	if err := json.NewDecoder(next.Body).Decode(&prompt); err != nil {
		t.Fatal(err)
	}
	if prompt.Question == nil || prompt.Study.Introduced != 1 {
		t.Fatalf("First question did not reserve a new slot: %+v", prompt)
	}
	given := "merhaba"
	if prompt.Question.Direction == "tr2en" {
		given = "hello"
	}
	body := answerPayload(prompt.Question.Word.ID, "http-flow-answer-001", given)
	body["direction"] = prompt.Question.Direction
	answer := call("POST", "/api/wordbox/answer", auth.Token, body)
	if answer.StatusCode != http.StatusOK {
		t.Fatalf("answer status: %d", answer.StatusCode)
	}
	for _, response := range []*http.Response{next, answer} {
		if !strings.HasPrefix(response.Header.Get("Server-Timing"), "app;dur=") {
			t.Fatalf("%s did not report handler time", response.Request.URL.Path)
		}
	}
}

func TestDecodeBodyStrictJSON(t *testing.T) {
	for _, test := range []struct {
		name  string
		body  string
		valid bool
	}{
		{"valid with whitespace", " {\"direction\":\"mixed\"} \n", true},
		{"empty", "", false},
		{"malformed", "{", false},
		{"unknown field", `{"direction":"mixed","extra":true}`, false},
		{"second value", `{"direction":"mixed"}{"direction":"mixed"}`, false},
		{"trailing garbage", `{"direction":"mixed"}garbage`, false},
		{"oversized", strings.Repeat(" ", (12<<20)+1), false},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest("POST", "/", strings.NewReader(test.body))
			var input struct {
				Direction string `json:"direction"`
			}
			err := decodeBody(request, &input)
			if (err == nil) != test.valid {
				t.Fatalf("valid=%v, error=%v", test.valid, err)
			}
		})
	}
}
