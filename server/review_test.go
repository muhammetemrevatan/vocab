package main

import (
	"math"
	"testing"
)

func testWord() WordState { return WordState{ID: "word1", En: "miss", Tr: "özlemek / kaçırmak"} }

func establishedWord(day string) WordState {
	w := testWord()
	w.Asked = 4
	w.FirstStudyDate = addDays(day, -7)
	ensureDirections(&w, day, 0)
	return w
}

func TestLearningScoreUsesFirstRecallNotDailyRetries(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	progress := Progress{}
	daily := DailyStats{Date: day}
	first := applyAnswer(&w, &daily, &progress, "en2tr", "yanlış", false, false, 0, day)
	if !first.First || first.Learning {
		t.Fatal("Established first attempt should measure recall")
	}
	for i := 0; i < 10; i++ {
		applyAnswer(&w, &daily, &progress, "en2tr", "özlemek", false, false, 0, day)
	}
	applyAnswer(&w, &daily, &progress, "tr2en", "MISS", true, false, 0, day)
	study := studyFor([]WordState{w}, []DailyStats{daily}, day)
	if study.Total != 2 || study.Rate != .25 {
		t.Fatalf("First recall score: %+v", study)
	}
	if daily.Correct != 11 || daily.Incorrect != 1 {
		t.Fatalf("Daily workload must include retries: %+v", daily)
	}
	if study.NewLimit != 5 {
		t.Fatal("Low recall must not reduce the fixed daily limit")
	}
}

func TestThreeCalendarDaysAndLimits(t *testing.T) {
	day := "2026-10-12"
	for _, tc := range []struct{ correct, supported, limit int }{{7, 0, 5}, {8, 0, 5}, {9, 0, 5}, {6, 0, 5}, {6, 2, 5}} {
		words := make([]WordState, 10)
		for i := range words {
			words[i] = establishedWord(day)
			result := "wrong"
			if i < tc.correct {
				result = "correct"
			} else if i < tc.correct+tc.supported {
				result = "supported"
			}
			words[i].DirectionReview.EnToTr.FirstAttempts = []FirstAttempt{
				{Date: addDays(day, -3), Result: "wrong"},
				{Date: addDays(day, -2), Result: result},
				{Date: day, Result: "wrong", Learning: true},
				{Date: addDays(day, 1), Result: "wrong"},
			}
		}
		study := studyFor(words, nil, day)
		if study.Total != 10 || study.NewLimit != tc.limit {
			t.Fatalf("Case %+v: %+v", tc, study)
		}
	}
}

func TestColdStartAndReservationSurviveReload(t *testing.T) {
	day := "2026-10-12"
	words := []WordState{testWord()}
	study := studyFor(words, nil, day)
	if study.NewLimit != 5 || study.Total != 0 {
		t.Fatalf("Starter missing: %+v", study)
	}
	q := selectQuestion(words, study, Progress{}, "mixed", day)
	if q == nil {
		t.Fatal("Fresh account needs a starter")
	}
	words[0].FirstStudyDate = day
	study = studyFor(words, nil, day)
	if q = selectQuestion(words, study, Progress{}, "mixed", day); q == nil {
		t.Fatal("Reserved unanswered card must resume on reload")
	}
	daily := DailyStats{Date: day}
	progress := Progress{}
	outcome := applyAnswer(&words[0], &daily, &progress, "en2tr", "özlemek", false, false, 0, day)
	if !outcome.Learning || words[0].FirstStudyDate != day || len(daily.NewWords) != 1 {
		t.Fatal("First answer must establish introduction")
	}
	if studyFor(words, []DailyStats{daily}, day).Total != 0 {
		t.Fatal("Initial learning must not masquerade as later recall")
	}
	applyAnswer(&words[0], &daily, &progress, "tr2en", "miss", false, false, 0, day)
	if selectQuestion(words, studyFor(words, nil, day), progress, "mixed", day) != nil {
		t.Fatal("Starter should finish both directions")
	}
}

func TestIntervalsAndWrongResetAreIndependentByDirection(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	p := Progress{}
	for index, interval := range intervals {
		d := DailyStats{Date: day}
		out := applyAnswer(&w, &d, &p, "en2tr", "özlemek", false, false, 0, day)
		if out.ReviewStage != index+1 || out.NextReviewDate != addDays(day, interval) {
			t.Fatalf("Stage %d: %+v", index+1, out)
		}
		day = out.NextReviewDate
	}
	other := w.DirectionReview.TrToEn
	d := DailyStats{Date: day}
	out := applyAnswer(&w, &d, &p, "en2tr", "yanlış", false, false, 0, day)
	if out.ReviewStage != 0 || out.NextReviewDate != addDays(day, 1) || w.DirectionReview.EnToTr.Streak != 0 {
		t.Fatal("Wrong recall must reset spacing")
	}
	if w.DirectionReview.TrToEn.Asked != other.Asked || w.DirectionReview.TrToEn.NextReviewDate != other.NextReviewDate {
		t.Fatal("Other direction must remain independent")
	}
	applyAnswer(&w, &d, &p, "en2tr", "özlemek", false, false, 0, day)
	if w.DirectionReview.EnToTr.ReviewStage != 0 || w.DirectionReview.EnToTr.NextReviewDate != addDays(day, 1) {
		t.Fatal("Same-day correction cannot advance spacing")
	}
}

func TestSupportReceivesHalfScoreAndShortRetry(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	d := DailyStats{Date: day}
	p := Progress{}
	out := applyAnswer(&w, &d, &p, "en2tr", "özlemek", true, false, 0, day)
	if out.Result != "supported" || w.DirectionReview.EnToTr.ReviewStage != 0 || w.DirectionReview.EnToTr.RepeatDate != day {
		t.Fatal("Support must trigger short retry")
	}
	if study := studyFor([]WordState{w}, nil, day); study.Rate != .5 || study.Total != 1 {
		t.Fatalf("Support score %+v", study)
	}
}

func TestStaleRetryDoesNotOverrideFutureDueDate(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	for _, name := range []string{"en2tr", "tr2en"} {
		track := direction(&w, name)
		track.NextReviewDate = addDays(day, 3)
		track.RepeatDate = addDays(day, -1)
		track.RepeatAtSeq = 2
	}
	if selectQuestion([]WordState{w}, Study{}, Progress{Sequence: 20}, "mixed", day) != nil {
		t.Fatal("Yesterday's retry must expire")
	}
}

func TestCoolingOnlyWordDoesNotDeadlock(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	w.DirectionReview.EnToTr.RepeatDate = day
	w.DirectionReview.EnToTr.RepeatAtSeq = 9
	w.DirectionReview.EnToTr.NextReviewDate = addDays(day, 1)
	if selectQuestion([]WordState{w}, Study{}, Progress{Sequence: 1}, "en2tr", day) == nil {
		t.Fatal("Only pending retry must be selectable")
	}
}

func TestDueReviewsPrecedeFreshAndAvoidConsecutiveWord(t *testing.T) {
	day := "2026-10-12"
	a, b, fresh := establishedWord(day), establishedWord(day), testWord()
	b.ID, fresh.ID = "word2", "fresh"
	q := selectQuestion([]WordState{a, b, fresh}, Study{NewLimit: 5}, Progress{LastWordID: a.ID, LastDirection: "en2tr"}, "mixed", day)
	if q == nil || q.Word.ID != b.ID {
		t.Fatalf("Expected different due word: %+v", q)
	}
}

func TestAllWordMeaningsAcceptedInContextWithoutCrossWordLeak(t *testing.T) {
	w := testWord()
	w.ContextPack = &ContextPack{Word: "miss", Examples: []ContextExample{{Sentence: "I miss home.", Meanings: []string{"özlemek", ""}}, {Sentence: "I miss the bus.", Meanings: []string{"kaçırmak"}}}}
	if !matchesContextAnswer(w, 0, "kaçırmak") || !matchesAnswer(w, "en2tr", "özlemek / kaçırmak") {
		t.Fatal("Every valid word meaning remains accepted")
	}
	if matchesAnswer(w, "en2tr", "özlemek / yanlış") || matchesAnswer(w, "en2tr", "") {
		t.Fatal("Unknown/empty meanings must fail")
	}
	w.ContextPack.Word = "other"
	if matchesContextAnswer(w, 0, "özlemek") {
		t.Fatal("A stale pack must not validate context")
	}
}

func TestMeaningStatisticsDoNotInferUnansweredMeanings(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	d := DailyStats{Date: day}
	p := Progress{}
	applyAnswer(&w, &d, &p, "en2tr", "özlemek", false, false, 0, day)
	if w.MeaningStats["özlemek"].Correct != 1 || w.MeaningStats["kaçırmak"].Asked != 0 {
		t.Fatalf("Unanswered meaning inferred: %+v", w.MeaningStats)
	}
	applyAnswer(&w, &d, &p, "tr2en", "miss", false, false, 0, day)
	if w.MeaningStats["özlemek"].Asked != 1 {
		t.Fatal("English answer must not infer Turkish meaning")
	}
	applyAnswer(&w, &d, &p, "en2tr", "özlemek", true, false, 0, day)
	if stat := w.MeaningStats["özlemek"]; stat.Supported != 1 || stat.Incorrect != 0 {
		t.Fatalf("Support is not a wrong meaning: %+v", stat)
	}
}

func TestLegacyDoesNotInventRecallAndAccuracySkipsLearningWeight(t *testing.T) {
	day := "2026-10-12"
	w := establishedWord(day)
	if w.DirectionReview.EnToTr.Asked != 0 || len(w.DirectionReview.EnToTr.FirstAttempts) != 0 {
		t.Fatal("Legacy direction history must not be fabricated")
	}
	track := DirectionState{FirstAttempts: []FirstAttempt{{Date: day, Result: "correct", Learning: true}, {Date: day, Result: "wrong"}}}
	if math.Abs(trackAccuracy(&track)-1.0/3) > 1e-9 {
		t.Fatal("Learning attempts must not increase recall history weight")
	}
}

func TestTomorrowSummaryCountsUniqueDueWordsAndCapsFresh(t *testing.T) {
	day := "2026-10-12"
	a, b, legacy, fresh := establishedWord(day), establishedWord(day), testWord(), testWord()
	b.ID, legacy.ID, fresh.ID = "later", "legacy", "fresh"
	a.DirectionReview.EnToTr.NextReviewDate = addDays(day, 1)
	a.DirectionReview.TrToEn.NextReviewDate = addDays(day, 1)
	a.DirectionReview.EnToTr.FirstAttempts = []FirstAttempt{{Date: addDays(day, -2), Result: "wrong"}, {Date: day, Result: "correct"}}
	b.DirectionReview.EnToTr.NextReviewDate = addDays(day, 4)
	b.DirectionReview.TrToEn.NextReviewDate = addDays(day, 4)
	b.DirectionReview.EnToTr.RepeatAtSeq = 1
	b.DirectionReview.EnToTr.RepeatDate = day
	legacy.Asked = 1
	legacy.NextReviewDate = addDays(day, 1)
	result := tomorrowSummary([]WordState{a, b, legacy, fresh}, nil, day)
	if result.Day != addDays(day, 1) || result.ReviewCount != 2 || result.NewLimit != 1 || result.Rate != 1 {
		t.Fatalf("Tomorrow projection: %+v", result)
	}
	if result = tomorrowSummary([]WordState{a, b, legacy}, nil, day); result.NewLimit != 0 {
		t.Fatal("No unseen words: prediction must be zero")
	}
}

func TestFixedDailyQuotaStopsAtFiveAndResetsTomorrow(t *testing.T) {
	day := "2026-10-18"
	words := make([]WordState, 6)
	for i := range words {
		words[i] = testWord()
		words[i].ID = string(rune('a' + i))
		if i < 5 {
			words[i].FirstStudyDate = day
			words[i].Asked = 2
			ensureDirections(&words[i], day, 0)
			for _, name := range []string{"en2tr", "tr2en"} {
				track := direction(&words[i], name)
				track.Established = true
				track.LastAttemptDate = day
				track.NextReviewDate = addDays(day, 2)
			}
		}
	}
	study := studyFor(words, nil, day)
	if study.Introduced != 5 || selectQuestion(words, study, Progress{}, "mixed", day) != nil {
		t.Fatal("Five distinct new words must exhaust today's quota in both directions")
	}
	tomorrow := addDays(day, 1)
	study = studyFor(words, nil, tomorrow)
	question := selectQuestion(words, study, Progress{}, "mixed", tomorrow)
	if study.Introduced != 0 || study.NewLimit != 5 || question == nil || question.Word.ID != words[5].ID {
		t.Fatal("Tomorrow must restore five slots and offer the remaining unstudied word")
	}
}

func TestNewWordFirstWrongMarksBothDirectionsOnce(t *testing.T) {
	day := "2026-10-26"
	for _, name := range []string{"en2tr", "tr2en"} {
		t.Run(name, func(t *testing.T) {
			word := testWord()
			daily := DailyStats{Date: day}
			progress := Progress{}
			result := applyWordAnswer(&word, &daily, &progress, name, "unknown", false, false, 0, day)
			if !result.PairedWrong || result.Correct || word.Asked != 2 || word.Incorrect != 2 || daily.Incorrect != 2 || progress.Sequence != 2 || len(daily.NewWords) != 1 {
				t.Fatalf("Initial paired wrong: %+v %+v", word, daily)
			}
			for _, direction := range []*DirectionState{&word.DirectionReview.EnToTr, &word.DirectionReview.TrToEn} {
				if direction.Asked != 1 || direction.Incorrect != 1 || len(direction.FirstAttempts) != 1 || direction.FirstAttempts[0].Result != "wrong" || !direction.FirstAttempts[0].Learning || direction.NextReviewDate != addDays(day, 1) || direction.RepeatDate != day || direction.RepeatAtSeq != progress.Sequence+3 {
					t.Fatalf("Direction missing initial failure: %+v", direction)
				}
			}
			other := "en2tr"
			given := "özlemek"
			if name == "en2tr" {
				other = "tr2en"
				given = "miss"
			}
			later := applyWordAnswer(&word, &daily, &progress, other, given, false, false, 0, day)
			if later.PairedWrong || !later.Correct || later.First || direction(&word, other).FirstAttempts[0].Result != "wrong" {
				t.Fatal("Seeing the answer must not replace the first failure")
			}
			again := applyWordAnswer(&word, &daily, &progress, name, "unknown", false, false, 0, day)
			if again.PairedWrong || word.Incorrect != 3 {
				t.Fatal("A later wrong answer created another paired failure")
			}
			study := studyFor([]WordState{word}, []DailyStats{daily}, day)
			if study.Introduced != 1 || study.Total != 0 || study.NewLimit != 5 {
				t.Fatalf("Paired failure changed new-word quota or retention score: %+v", study)
			}
		})
	}
}
func TestFirstCorrectAndOldWordWrongDoNotMarkOtherDirection(t *testing.T) {
	day := "2026-10-26"
	for _, hint := range []bool{false, true} {
		word := testWord()
		daily := DailyStats{Date: day}
		progress := Progress{}
		result := applyWordAnswer(&word, &daily, &progress, "en2tr", "özlemek", hint, false, 0, day)
		if !result.Correct || result.PairedWrong || word.Asked != 1 || word.DirectionReview.TrToEn.Asked != 0 {
			t.Fatal("Correct first answer affected other direction")
		}
	}
	word := establishedWord(day)
	daily := DailyStats{Date: day}
	progress := Progress{}
	before := word.DirectionReview.TrToEn
	result := applyWordAnswer(&word, &daily, &progress, "en2tr", "unknown", false, false, 0, day)
	if result.PairedWrong || word.DirectionReview.TrToEn.Asked != before.Asked || daily.Incorrect != 1 {
		t.Fatal("An old word failure affected other direction")
	}
}

func TestTurkishKeyboardWordAnswers(t *testing.T) {
	for _, tc := range []struct {
		saved, given string
		want         bool
	}{
		{"gündem", "gundem", true}, {"gündem", "GUNDEM", true}, {"gündem", "Gundem", true},
		{"gündem", "gunden", false}, {"gündem", "gumdem", false},
		{"yatak odası", "yatak odasi", true}, {"yatak odası", "  YATAK   ODASI  ", true},
		{"çalışma odası", "CALISMA ODASI", true}, {"öğrenci", "ogrenci", true},
		{"ışık", "ISIK", true}, {"iç çamaşırı", "IC CAMASIRI", true},
		{"gözlük", "go\u0308zlu\u0308k", true}, {"iğne", "I\u0307GNE", true},
		{"gün ışığı / güneş", "GUNES, gun isigi", true},
		{"gün ışığı / güneş", "GUNES, yanlis", false}, {"yatak odası", "yemek odasi", false},
		{"çay", "cay", true}, {"gündem", "", false},
	} {
		if got := matchesAnswer(WordState{Tr: tc.saved}, "en2tr", tc.given); got != tc.want {
			t.Errorf("%q / %q = %v, want %v", tc.saved, tc.given, got, tc.want)
		}
	}
	w := WordState{En: "meeting", Tr: "toplantı", ContextPack: &ContextPack{Word: "meeting", Examples: []ContextExample{{Meanings: []string{"görüşme"}}}}}
	if !matchesContextAnswer(w, 0, "GORUSME") || matchesAnswer(w, "tr2en", "meetıng") {
		t.Fatal("Context meanings should fold Turkish letters only for Turkish answers")
	}
	day := "2026-10-12"
	outcome := applyAnswer(&w, &DailyStats{}, &Progress{}, "en2tr", "toplanti / TOPLANTI", false, false, 0, day)
	if !outcome.Correct || w.MeaningStats["toplantı"].Correct != 1 || len(w.MeaningStats) != 1 {
		t.Fatalf("Expected one correct answer under its saved Turkish spelling: %+v", w.MeaningStats)
	}
	if got := recalledMeanings("sık / şık", "en2tr", "sik"); len(got) != 0 {
		t.Fatalf("Ambiguous spelling credited a specific meaning: %v", got)
	}
}

func TestKnownWordCreditIsPerWordAndDay(t *testing.T) {
	day := "2026-12-13"
	word := testWord()
	progress := Progress{}
	daily := DailyStats{Date: day}
	applyWordAnswer(&word, &daily, &progress, "tr2en", word.En, false, false, 0, day)
	applyWordAnswer(&word, &daily, &progress, "en2tr", "özlemek", false, false, 0, day)
	if got := studyFor([]WordState{word}, nil, day); got.NewLimit != 6 || got.Introduced != 1 || got.Total != 0 {
		t.Fatalf("Both directions of a known word: %+v", got)
	}
	if got := studyFor([]WordState{word}, nil, addDays(day, 1)); got.NewLimit != 5 || got.Introduced != 0 {
		t.Fatalf("Credit carried to another day: %+v", got)
	}
	word = testWord()
	word.ContextPack = &ContextPack{Word: word.En, Examples: []ContextExample{{Meanings: []string{"özlemek"}}}}
	result := applyWordAnswer(&word, &daily, &progress, "en2tr", "özlemek", false, true, 0, day)
	if !result.Correct || word.KnownOnFirstAnswer {
		t.Fatal("Sentence support should count as a correct answer using a slot")
	}
}
