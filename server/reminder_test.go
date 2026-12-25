package main

import (
	"fmt"
	"net/http"
	"testing"
)

func TestReminderStatusReflectsSharedDailyPractice(t *testing.T) {
	f := newRouteFixture(t)
	const path = "/api/wordbox/reminder-status"
	requireStatus(t, f.request(t, "GET", path, "", nil), http.StatusUnauthorized)

	check := func(token string, pending bool) {
		t.Helper()
		r := f.request(t, "GET", path, token, nil)
		requireStatus(t, r, http.StatusOK)
		if r.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("reminder must not use a cached study status")
		}
		got := decodeRoute[reminderStatus](t, r)
		if got.Day != today() || got.Pending != pending {
			t.Fatalf("reminder status: got %+v, want pending=%t for today", got, pending)
		}
	}

	check(f.ownerToken, false)
	word := f.add(t, f.ownerToken, "bridge", "köprü")
	check(f.ownerToken, true)
	check(f.otherToken, false)
	if record, _, err := getProgress(f.app, f.owner.Id); err != nil || record != nil {
		t.Fatalf("checking the status should not create a practice session: %v", err)
	}
	for i := 0; i < 12; i++ {
		r := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"})
		requireStatus(t, r, http.StatusOK)
		question := decodeRoute[struct{ Question *Question }](t, r).Question
		if question == nil {
			check(f.ownerToken, false)
			return
		}
		given := "köprü"
		if question.Direction == "tr2en" {
			given = "bridge"
		}
		answer := answerPayload(word.ID, fmt.Sprintf("web-answer-for-reminder-%02d", i), given)
		answer["direction"] = question.Direction
		answer["turn"] = question.Turn
		requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answer), http.StatusOK)
		if i == 0 {
			check(f.ownerToken, true)
		}
	}
	t.Fatal("the shared daily practice did not complete")
}
