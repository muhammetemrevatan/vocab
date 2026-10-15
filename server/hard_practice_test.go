package main

import (
	"bytes"
	"net/http"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestHardPracticeRequiresFinishedDailyWorkFiltersAndNeverWritesScores(t *testing.T) {
	f := newRouteFixture(t)
	var selected []wordView
	for index, level := range []float64{2.9, 3, 5} {
		word := f.add(t, f.ownerToken, []string{"easy", "boundary", "hard"}[index], "anlam")
		_, err := updateOwnedWord(f.app, f.owner.Id, word.ID, func(_ core.App, _ *core.Record, w *WordState) error {
			w.Asked = 2
			w.Correct = 1
			w.Incorrect = 1
			w.Difficulty = level
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
		selected = append(selected, word)
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/hard/words", f.ownerToken, nil), http.StatusForbidden)
	f.completeStudy(t)
	fresh := f.add(t, f.ownerToken, "fresh", "yeni")
	response := f.request(t, "GET", "/api/wordbox/hard/words", f.ownerToken, nil)
	requireStatus(t, response, http.StatusOK)
	pool := decodeRoute[struct {
		Words []wordView `json:"words"`
	}](t, response)
	if len(pool.Words) != 2 || pool.Words[0].ID != selected[2].ID || pool.Words[1].ID != selected[1].ID {
		t.Fatal("hard pool must include studied difficulty >=3 only")
	}
	before := routeSnapshot(t, f.app, f.owner.Id)
	for index, given := range []string{"anlam", "yanlış"} {
		input := answerPayload(selected[1].ID, "hard-practice-answer-001", given)
		input["hint"] = true
		response = f.request(t, "POST", "/api/wordbox/hard/answer", f.ownerToken, input)
		requireStatus(t, response, http.StatusOK)
		if decodeRoute[struct {
			Correct bool `json:"correct"`
		}](t, response).Correct != (index == 0) {
			t.Fatal("hard practice checked answer incorrectly")
		}
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/hard/answer", f.ownerToken, answerPayload(selected[0].ID, "hard-easy-exclusion-001", "anlam")), http.StatusBadRequest)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/hard/answer", f.ownerToken, answerPayload(fresh.ID, "hard-fresh-exclusion-001", "yeni")), http.StatusBadRequest)
	if !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("hard practice changed saved scores or schedules")
	}
}
