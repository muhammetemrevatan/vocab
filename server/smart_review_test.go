package main

import (
	"encoding/json"
	"testing"
)

func TestSmartReviewSpacingAndCalendar(t *testing.T) {
	day := "2026-12-16"
	w := testWord()
	daily, p := DailyStats{Date: day}, Progress{}
	miss := applyWordAnswer(&w, &daily, &p, "en2tr", "no", false, false, 0, day)
	if !miss.PairedWrong || miss.SmartGap != 3 || w.DirectionReview.TrToEn.SmartStep != 1 {
		t.Fatal("both directions must start at 3 after a first miss")
	}
	fresh := WordState{ID: "other", En: "home", Tr: "ev"}
	for i, gap := range []int{3, 10, 25} {
		// Reload the actual serialized direction and progress before each step.
		raw, _ := json.Marshal([]any{w, p})
		var saved [2]json.RawMessage
		w, p = WordState{}, Progress{}
		if json.Unmarshal(raw, &saved) != nil || json.Unmarshal(saved[0], &w) != nil || json.Unmarshal(saved[1], &p) != nil {
			t.Fatal("could not reload")
		}
		p.Sequence += gap - 1
		p.LastWordID = fresh.ID
		words := []WordState{w, fresh}
		study := studyFor(words, nil, day)
		if q := selectQuestion(words, study, p, "en2tr", day); q == nil || q.Word.ID != fresh.ID {
			t.Fatalf("step %d came too early", i+1)
		}
		if q := selectQuestion(words[:1], study, p, "en2tr", day); (q != nil) != (i == 0) {
			t.Fatal("only the mandatory retry may come early at session end")
		}
		p.Sequence++
		if q := selectQuestion(words, study, p, "en2tr", day); q == nil || q.Word.ID != w.ID {
			t.Fatalf("missing retry after %d answers", gap)
		}
		out := applyWordAnswer(&w, &daily, &p, "en2tr", "özlemek", false, false, 0, day)
		track := w.DirectionReview.EnToTr
		if out.SmartGap != []int{10, 25, 0}[i] || track.NextReviewDate != addDays(day, 1) || track.ReviewStage != 0 || w.Difficulty != 4.2 || len(track.FirstAttempts) != 1 || w.DirectionReview.TrToEn.SmartStep != 1 {
			t.Fatalf("incorrect step %d: %+v", i+1, track)
		}
	}
	if selectQuestion([]WordState{w}, Study{}, p, "en2tr", day) != nil || daily.Correct != 3 || daily.Incorrect != 2 {
		t.Fatal("same-day chain must finish without inventing answers")
	}
	for i, interval := range []int{1, 2, 3, 7, 14, 30} {
		day = w.DirectionReview.EnToTr.NextReviewDate
		out := applyWordAnswer(&w, &DailyStats{Date: day}, &p, "en2tr", "özlemek", false, false, 0, day)
		if out.SmartGap != 0 || out.ReviewStage != i+1 || out.NextReviewDate != addDays(day, interval) {
			t.Fatalf("calendar stage %d changed: %+v", i+1, out)
		}
	}
}

func TestSmartReviewResetAndPairedSpacing(t *testing.T) {
	day := "2026-12-16"
	w := establishedWord(day)
	w.Difficulty = hardPracticeThreshold
	daily, p := DailyStats{Date: day}, Progress{}
	answer := func(given string, hint bool) AnswerOutcome {
		return applyWordAnswer(&w, &daily, &p, "tr2en", given, hint, false, 0, day)
	}
	if answer("wrong", false).SmartGap != 3 || answer("miss", false).SmartGap != 10 {
		t.Fatal("missing hard-word chain")
	}
	fresh := WordState{ID: "fresh", En: "tie", Tr: "kravat"}
	applyWordAnswer(&fresh, &daily, &p, "en2tr", "wrong", false, false, 0, day)
	p.Sequence += 8
	if selectQuestion([]WordState{w}, Study{}, p, "tr2en", day) != nil {
		t.Fatal("paired result advanced another card twice")
	}
	p.Sequence++
	if selectQuestion([]WordState{w}, Study{}, p, "tr2en", day) == nil {
		t.Fatal("paired result should count once")
	}
	if answer("miss", true).SmartGap != 3 || answer("miss", false).SmartGap != 10 || answer("wrong", false).SmartGap != 3 || answer("miss", false).SmartGap != 10 {
		t.Fatal("miss and supported answer must restart at 3")
	}
	day = addDays(day, 1)
	out := answer("miss", false)
	if out.SmartGap != 0 || !out.First || out.ReviewStage != 1 || w.DirectionReview.TrToEn.SmartStep != 0 {
		t.Fatal("yesterday's incomplete steps carried over")
	}
}

func TestSmartReviewSkipsKnownWordsAndOtherPractice(t *testing.T) {
	day := "2026-12-16"
	w := testWord()
	d, p := DailyStats{Date: day}, Progress{}
	result := applyWordAnswer(&w, &d, &p, "en2tr", "özlemek", false, false, 0, day)
	if !w.KnownOnFirstAnswer || result.SmartGap != 0 || studyFor([]WordState{w}, nil, day).NewLimit != 6 {
		t.Fatal("a known word should still earn a slot, without extra retries")
	}
	phrase := testWord()
	applyAnswer(&phrase, &d, &p, "en2tr", "wrong", false, false, 0, day)
	applyAnswer(&phrase, &d, &p, "en2tr", "özlemek", false, false, 0, day)
	if track := phrase.DirectionReview.EnToTr; track.RepeatDate != "" || track.SmartStep != 0 {
		t.Fatal("non-word practice picked up smart retries")
	}
}
