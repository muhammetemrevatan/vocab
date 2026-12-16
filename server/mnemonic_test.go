package main

import (
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func TestMnemonicValidation(t *testing.T) {
	for _, invalid := range []string{"not json", "{}", `{"mnemonic":" "}`, `{"mnemonic":"<script>"}`, `{"mnemonic":"` + strings.Repeat("ş", 241) + `"}`} {
		if _, err := parseMnemonic(invalid); err == nil {
			t.Fatalf("accepted %q", invalid)
		}
	}
}

func TestMnemonicOwnershipCacheAndConcurrentAnswers(t *testing.T) {
	f := newRouteFixture(t)
	w := f.add(t, f.ownerToken, "tie", "kravat")
	path := "/api/wordbox/words/" + w.ID + "/mnemonic"
	body := map[string]string{"en": "tie", "tr": "kravat"}
	request := func(token string, code int) string {
		res := f.request(t, "POST", path, token, body)
		requireStatus(t, res, code)
		if code != 200 {
			return ""
		}
		return decodeRoute[map[string]string](t, res)["mnemonic"]
	}
	request(f.otherToken, 404)
	request(f.ownerToken, 403)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(w.ID, "mnemonic-wrong-answer", "yanlış")), 200)
	t.Setenv("GEMINI_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "")
	request(f.ownerToken, 503)
	t.Setenv("GEMINI_API_KEY", "test")
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	calls := 0
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		payload := `{"candidates":[{"content":{"parts":[{"text":"{\"mnemonic\":\"Kravatlı bir tay.\"}"}]}}]}`
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(payload)), Header: make(http.Header)}, nil
	})}
	if request(f.ownerToken, 200) != "Kravatlı bir tay." || request(f.ownerToken, 200) != "Kravatlı bir tay." || calls != 1 {
		t.Fatal("expected exactly one AI call and the saved result")
	}
	_, words, _, _, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	previous := words[0]
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(w.ID, "mnemonic-correct-retry", "kravat")), 200)
	_, before, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	body["text"] = "  Kendi  notum. "
	if request(f.ownerToken, 200) != "Kendi notum." || calls != 1 {
		t.Fatal("personal hook must bypass AI")
	}
	if text, err := saveMnemonic(f.app, f.owner.Id, previous, "Geç gelen sonuç"); err != nil || text != "Kendi notum." {
		t.Fatal("late AI result replaced a personal hook")
	}
	_, after, nextDays, nextProgress, err := loadAll(f.app, f.owner.Id)
	before[0].Mnemonic = "Kendi notum."
	if err != nil || !reflect.DeepEqual(before, after) || !reflect.DeepEqual(days, nextDays) || progress != nextProgress {
		t.Fatal("mnemonic modified study history")
	}
	f.completeStudy(t)
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+w.ID, f.ownerToken, map[string]string{"en": "tie", "tr": "bağlamak"}), 200)
	request(f.ownerToken, 409)
	_, edited, _, _, err := loadAll(f.app, f.owner.Id)
	if err != nil || edited[0].Mnemonic != "" {
		t.Fatal("stale hook after changing meaning")
	}
}
