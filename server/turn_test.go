package main

import (
	"net/http"
	"testing"
)

func TestSimultaneousWebAndAndroidTurn(t *testing.T) {
	f := newRouteFixture(t)
	w := f.add(t, f.ownerToken, "bridge", "köprü")
	ask := func() *Question {
		r := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"})
		requireStatus(t, r, 200)
		return decodeRoute[struct{ Question *Question }](t, r).Question
	}
	a, b := ask(), ask()
	if a.Turn == "" || a.Turn != b.Turn {
		t.Fatal("turn must match")
	}
	codes := make(chan int, 2)
	for _, id := range []string{"browser-answer-00001", "android-answer-00001"} {
		go func() {
			input := answerPayload(w.ID, id, "köprü")
			input["turn"] = a.Turn
			codes <- f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input).Code
		}()
	}
	x, y := <-codes, <-codes
	if !(x == 200 && y == 409 || x == 409 && y == 200) {
		t.Fatalf("expected one commit, got %d and %d", x, y)
	}
	_, words, days, p, err := loadAll(f.app, f.owner.Id)
	if err != nil || p.Sequence != 1 || words[0].Asked != 1 || len(days) != 1 || days[0].Correct != 1 {
		t.Fatal("duplicate answer recorded")
	}
}

func TestSharedTurnAndDurableHints(t *testing.T) {
	f := newRouteFixture(t)
	w := f.add(t, f.ownerToken, "bridge", "köprü")
	post := func(route string, body any, code int) []byte {
		t.Helper()
		r := f.request(t, "POST", "/api/wordbox/"+route, f.ownerToken, body)
		requireStatus(t, r, code)
		return r.Body.Bytes()
	}
	next := func(dir string) *Question {
		r := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": dir})
		requireStatus(t, r, 200)
		return decodeRoute[struct{ Question *Question }](t, r).Question
	}
	q := next("en2tr")
	if q.Turn == "" || q.Hinted {
		t.Fatal("expected fresh turn")
	}
	mark := map[string]any{"wordId": w.ID, "direction": q.Direction, "turn": q.Turn}
	post("hint", mark, 200)
	post("hint", mark, 200)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/hint", f.otherToken, mark), http.StatusConflict)
	reopened := next("mixed")
	if reopened.Turn != q.Turn || !reopened.Hinted {
		t.Fatal("reopening lost turn or support")
	}
	input := answerPayload(w.ID, "android-client-id-0001", "köprü")
	input["turn"] = q.Turn
	post("answer", input, 200)
	post("answer", input, 200)
	input["requestId"] = "browser-client-id-0002"
	post("answer", input, 409)
	post("hint", mark, 409)
	_, words, days, p, err := loadAll(f.app, f.owner.Id)
	if err != nil || len(days) != 1 || p.Sequence != 1 || words[0].KnownOnFirstAnswer || words[0].HintUsed != 1 {
		t.Fatalf("wrong state %+v %v", p, err)
	}
	repeat := next("en2tr")
	if repeat == nil || repeat.Turn == q.Turn || repeat.Hinted {
		t.Fatal("new repetition retained old state")
	}
	post("answer", input, 409)
	input["turn"] = repeat.Turn
	post("answer", input, 200)
}
