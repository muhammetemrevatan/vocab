package main

import (
	"bytes"
	"net/http"
	"testing"
)

func TestSpokenAnswerOnlyCommitsMatches(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "bridge", "köprü")
	post := func(route string, body any, status int) []byte {
		t.Helper()
		res := f.request(t, "POST", "/api/wordbox/"+route, f.ownerToken, body)
		requireStatus(t, res, status)
		return res.Body.Bytes()
	}
	post("next", map[string]string{"direction": "en2tr"}, http.StatusOK)
	before := routeSnapshot(t, f.app, f.owner.Id)
	input := answerPayload(word.ID, "spoken-confirmation-123", "köprücük")
	input["onlyIfCorrect"] = true
	res := post("answer", input, http.StatusOK)
	if !bytes.Contains(res, []byte(`"needsConfirmation":true`)) || !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("mismatch changed practice or created a receipt")
	}
	input["given"] = "KOPRU"
	input["context"] = true
	post("answer", input, http.StatusOK)
	if !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("stale context counted as an answer")
	}
	input["context"] = false
	input["direction"] = "tr2en"
	input["given"] = "bridge"
	post("answer", input, http.StatusBadRequest)
	if !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("stale question changed progress")
	}
	input["direction"] = "en2tr"
	input["given"] = "KOPRU"
	post("answer", input, http.StatusOK)
	post("answer", input, http.StatusOK)
	_, words, days, p, err := loadAll(f.app, f.owner.Id)
	if err != nil || words[0].Correct != 1 || words[0].Incorrect != 0 || len(days) != 1 || days[0].Correct != 1 || p.Sequence != 1 {
		t.Fatal("matching transcript must count exactly once")
	}
	post("next", map[string]string{"direction": "tr2en"}, http.StatusOK)
	manual := answerPayload(word.ID, "confirmed-spoken-answer", "wrong")
	manual["direction"] = "tr2en"
	manual["onlyIfCorrect"] = true
	post("answer", manual, http.StatusOK)
	delete(manual, "onlyIfCorrect")
	post("answer", manual, http.StatusOK)
	_, words, _, p, err = loadAll(f.app, f.owner.Id)
	if err != nil || words[0].Incorrect != 1 || p.Sequence != 2 {
		t.Fatal("explicit confirmation should count one miss")
	}
}
