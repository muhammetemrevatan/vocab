package main

import (
	"net/http"
	"reflect"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestStreakFreezeCalendar(t *testing.T) {
	cases := []struct {
		name   string
		today  string
		active []string
		count  int
		frozen []string
	}{
		{"empty account", "2027-01-04", nil, 0, []string{}},
		{"today still open", "2027-01-01", []string{"2026-12-30", "2026-12-31"}, 2, []string{}},
		{"automatic freeze yesterday", "2027-01-02", []string{"2026-12-31", "2026-12-30"}, 2, []string{"2027-01-01"}},
		{"resume without counting frozen date", "2027-01-02", []string{"2026-12-31", "2027-01-02", "2026-12-30"}, 3, []string{"2027-01-01"}},
		{"two misses break the streak", "2027-01-03", []string{"2026-12-31"}, 0, []string{"2027-01-01"}},
		{"restart after two misses", "2027-01-03", []string{"2026-12-31", "2027-01-03"}, 1, []string{"2027-01-01"}},
		{"six days is too soon", "2027-01-08", []string{"2026-12-31", "2027-01-02", "2027-01-06", "2027-01-08"}, 1, []string{"2027-01-01"}},
		{"exactly seven days replenishes", "2027-01-09", []string{"2026-12-31", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-09"}, 8, []string{"2027-01-01", "2027-01-08"}},
		{"duplicate and future dates", "2027-01-02", []string{"2027-01-02", "2027-01-05", "2027-01-02", "invalid"}, 1, []string{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := streakForDates(c.active, c.today)
			if got.Days != c.count || !reflect.DeepEqual(got.FrozenDays, c.frozen) {
				t.Fatalf("got %+v, want %d days and freezes %v", got, c.count, c.frozen)
			}
		})
	}
}

func TestStreakFreezeSharedByStateAndFirstAnswer(t *testing.T) {
	f := newRouteFixture(t)
	day := today()
	yesterday := addDays(day, -1)
	collection, err := f.app.FindCollectionByNameOrId("daily_stats")
	if err != nil {
		t.Fatal(err)
	}
	for _, offset := range []int{-3, -2, -1} {
		date := addDays(day, offset)
		stats := DailyStats{Date: date}
		if offset == -2 {
			stats.Incorrect = 1
		} else if offset == -3 {
			stats.Correct = 1
		}
		record := core.NewRecord(collection)
		record.Set("owner", f.owner.Id)
		record.Set("day", date)
		record.Set("stats", stats)
		if err := f.app.Save(record); err != nil {
			t.Fatal(err)
		}
	}
	word := f.add(t, f.ownerToken, "bridge", "köprü")
	state := func(token string) stateResponse {
		t.Helper()
		r := f.request(t, "GET", "/api/wordbox/state", token, nil)
		requireStatus(t, r, http.StatusOK)
		return decodeRoute[stateResponse](t, r)
	}
	wantFrozen := []string{yesterday}
	before := state(f.ownerToken)
	if before.LearningStreak != 2 || !reflect.DeepEqual(before.FrozenStreakDays, wantFrozen) {
		t.Fatalf("before answer: %d %v", before.LearningStreak, before.FrozenStreakDays)
	}
	if other := state(f.otherToken); other.LearningStreak != 0 || len(other.FrozenStreakDays) != 0 {
		t.Fatal("streak escaped its account")
	}
	next := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"})
	requireStatus(t, next, http.StatusOK)
	question := decodeRoute[struct{ Question *Question }](t, next).Question
	if question == nil {
		t.Fatal("expected a daily question")
	}
	input := answerPayload(word.ID, "first-answer-after-freeze", "köprü")
	input["turn"] = question.Turn
	reply := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	requireStatus(t, reply, http.StatusOK)
	update := decodeRoute[AnswerOutcome](t, reply).Update
	after := state(f.ownerToken)
	if update == nil || update.LearningStreak == nil || *update.LearningStreak != 3 ||
		update.FrozenStreakDays == nil || !reflect.DeepEqual(*update.FrozenStreakDays, wantFrozen) ||
		after.LearningStreak != 3 || !reflect.DeepEqual(after.FrozenStreakDays, wantFrozen) {
		t.Fatalf("inconsistent answer and state: %+v / %d %v", update, after.LearningStreak, after.FrozenStreakDays)
	}
	for _, stats := range after.DailyStats {
		if stats.Date == yesterday && stats.Correct+stats.Incorrect != 0 {
			t.Fatalf("freeze generated practice: %+v", stats)
		}
	}
}
