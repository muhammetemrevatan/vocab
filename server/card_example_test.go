package main

import (
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func TestExampleSuggestionOnlyFillsMissingDraftWithoutSaving(t *testing.T) {
	f := newRouteFixture(t)
	w := f.add(t, f.ownerToken, "bridge", "köprü")
	q := decodeRoute[struct {
		Question Question `json:"question"`
	}](t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "tr2en"})).Question
	t.Setenv("GEMINI_API_KEY", "test")
	t.Setenv("OPENROUTER_API_KEY", "")
	previous := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = previous })
	calls := 0
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		payload := `{"candidates":[{"content":{"parts":[{"text":"{\"sentence\":\"Different.\",\"sentenceTr\":\"Köprüden geçiyoruz.\"}"}]}}]}`
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(payload)), Header: make(http.Header)}, nil
	})}
	original := cardExample{q.Word.Sentence, q.Word.SentenceTr}
	draft := cardExample{Sentence: "We cross the bridge."}
	body := map[string]any{"original": original, "example": draft, "sequence": 0, "suggest": true}
	path := "/api/wordbox/words/" + w.ID + "/example"
	requireStatus(t, f.request(t, "POST", path, f.otherToken, body), 404)
	got := decodeRoute[cardExample](t, f.request(t, "POST", path, f.ownerToken, body))
	if got.Sentence != draft.Sentence || got.SentenceTr != "Köprüden geçiyoruz." || calls != 1 {
		t.Fatal(got, calls)
	}
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if state.Words[0].Sentence != original.Sentence || state.Words[0].SentenceTr != original.SentenceTr || state.Progress.Sequence != 0 {
		t.Fatal("Unconfirmed proposal saved")
	}
}

func TestCardExample(t *testing.T) {
	for _, dir := range []string{"en2tr", "tr2en"} {
		t.Run(dir, func(t *testing.T) {
			f := newRouteFixture(t)
			w := f.add(t, f.ownerToken, "bridge", "köprü")
			next := func() Question {
				return decodeRoute[struct {
					Question Question `json:"question"`
				}](t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": dir})).Question
			}
			state := func() stateResponse {
				return decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
			}
			q := next()
			if !q.CanEditExample || q.Direction != dir {
				t.Fatal("Missing editor", q.Direction)
			}
			original := cardExample{q.Word.Sentence, q.Word.SentenceTr}
			edited := cardExample{"We cross the bridge.", "Köprüden geçiyoruz."}
			body := map[string]any{"original": original, "example": edited, "sequence": 0}
			path := "/api/wordbox/words/" + w.ID + "/example"
			send := func(token string, status int) { requireStatus(t, f.request(t, "POST", path, token, body), status) }
			before := state()
			send(f.otherToken, 404)
			send(f.ownerToken, 200)
			send(f.ownerToken, 409)
			after := state()
			if !reflect.DeepEqual(before.Progress, after.Progress) || !reflect.DeepEqual(before.DailyStats, after.DailyStats) || after.Words[0].SentenceTr != edited.SentenceTr || after.Words[0].En != w.En {
				t.Fatal("Edit affected study state or did not persist")
			}
			given := w.Tr
			if dir == "tr2en" {
				given = w.En
			}
			answer := answerPayload(w.ID, "current-example-answer-01", given)
			answer["direction"] = dir
			requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answer), 200)
			body["original"] = edited
			body["example"] = cardExample{"A long bridge.", "Uzun bir köprü."}
			send(f.ownerToken, 409)
			body["sequence"] = state().Progress.Sequence
			send(f.ownerToken, 200)
			if state().Words[0].Correct != 1 {
				t.Fatal("Editing changed score")
			}
		})
	}
}

func TestCompleteExamplePreservesDraft(t *testing.T) {
	for _, draft := range []cardExample{{Sentence: "My own example."}, {SentenceTr: "Kendi örneğim."}} {
		got, err := completeExample(draft, `{"sentence":"Other.","sentenceTr":"Başka."}`)
		if err != nil || got.Sentence == "" || got.SentenceTr == "" || draft.Sentence != "" && got.Sentence != draft.Sentence || draft.SentenceTr != "" && got.SentenceTr != draft.SentenceTr {
			t.Fatal(got, err)
		}
	}
	if _, err := completeExample(cardExample{}, `{"sentence":"Incomplete."}`); err == nil {
		t.Fatal("Incomplete result")
	}
}
