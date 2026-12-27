package main

import (
	"bytes"
	"testing"
)

func TestWordPracticeSummary(t *testing.T) {
	day := "2026-12-16"
	study := Study{Day: day, NewLimit: 5, Introduced: 4}
	p := Progress{Sequence: 8, PairedMisses: 1}
	track := DirectionState{RepeatDate: day, RepeatAtSeq: 8, SmartStep: 2}
	words := []WordState{{Asked: 1, Difficulty: 2.3, DirectionReview: &DirectionReview{EnToTr: track, TrToEn: track}}, {Asked: 0, Difficulty: 5}}
	if s := practiceSummary(words, study, p, true); s.Remaining != 1 || s.CanStartExtra || s.CanStartHard {
		t.Fatal(s)
	}
	p.Sequence++
	if s := practiceSummary(words, study, p, true); s.Remaining != 2 || s.ReviewCount != 1 {
		t.Fatal(s)
	}
	p.Sequence = 0
	words[0].DirectionReview.EnToTr.SmartStep = 1
	if s := practiceSummary(words, study, p, true); s.Remaining != 2 {
		t.Fatal(s)
	}
	if s := practiceSummary(words, study, p, false); s.Remaining != 0 || !s.CanStartExtra || !s.CanStartHard {
		t.Fatal(s)
	}
	words[0].Difficulty = 2.2
	if s := practiceSummary(words, study, p, false); !s.CanStartExtra || s.CanStartHard {
		t.Fatal(s)
	}
	days := []DailyStats{{Date: "2026-12-15", Incorrect: 1}, {Date: "2026-12-14", Correct: 1}, {Date: "2026-12-13"}, {Date: "2026-12-12", Correct: 1}}
	if learningStreak(days, day).Days != 3 || learningStreak(days, "2026-12-17").Days != 0 {
		t.Fatal("streak across gaps")
	}
}

func TestWordSpellingAndTranscript(t *testing.T) {
	for _, c := range []struct {
		expected, given string
		warn            bool
	}{
		{"anniversary", "annivarsary", true},
		{"practice", "paractice", true},
		{"practice", "practce", true},
		{"practice", "practcie", true},
		{"practice", "practices", true},
		{"practice", "ractice", true},
		{"practice", "practic", true},
		{"practice", "xpractice", true},
		{" PRACTICE ", "practice", false},
		{"anniversary", "anniverseryy", false},
		{"practice", "pratcixe", false},
		{"practice", "anniversary", false},
		{"practice", "", false},
		{"form", "from", false},
		{"cat", "car", false},
		{"all right", "all rihgt", false},
		{"practice", "pr actice", false},
		{"özlemek", "ozlemek", false},
	} {
		if likelyTypo(WordState{En: c.expected}, "tr2en", c.given) != c.warn {
			t.Error(c)
		}
	}
	for _, c := range []struct {
		expected, given string
		warn            bool
	}{
		{"gündem", "GUNDEM", false},
		{"yatak odası", "yatak odasi", false},
		{"çalışma odası", "CALISMA ODASI", false},
		{"öğrenci", "ogrenci", false},
		{"ışık", "ISIK", false},
		{"çay", "cay", false},
		{"gözlük", "go\u0308zlu\u0308k", false},
		{"gün ışığı / güneş", "GUNES, gun isigi", false},
		{"gündem / günden", "gunden", false},
		{"gündem", "gunden", true},
		{"gündem", "gumdem", true},
		{"öğrenci", "ogrnci", true},
		{"çalışmak", "calismakk", true},
		{"düşünce", "dusucne", true},
		{"yatak odası", "YATAK ODASU", true},
		{"gündem / görüşme", "gorusme, gunden", true},
		{"yatak odası", "yemek odasi", false},
		{"çay", "cam", false},
		{"gündem", "", false},
		{"gündem", "gunden, masa", false},
		{"gündem", "gundem!", false},
	} {
		if likelyTypo(WordState{Tr: c.expected}, "en2tr", c.given) != c.warn {
			t.Error(c)
		}
	}
	word := WordState{En: "meeting", Tr: "gündem", ContextPack: &ContextPack{Word: "meeting", Examples: []ContextExample{{Meanings: []string{"günden", "görüşme"}}}}}
	if likelyTypo(word, "en2tr", "gunden") || !likelyTypo(word, "en2tr", "gorusne") {
		t.Fatal("saved meanings")
	}
	word.ContextPack.Word = "other"
	if !likelyTypo(word, "en2tr", "gunden") {
		t.Fatal("stale context")
	}
	for raw, want := range map[string]string{"Butter,": "Butter", " Butter. ": "Butter", "Don’t!": "Don't", "…": "", " Yatak odası. ": "Yatak odası", "A, B?": "A, B"} {
		if wordTranscript(raw) != want {
			t.Error(raw)
		}
	}
}

func TestSharedWordChecks(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "agenda", "gündem")
	f.add(t, f.ownerToken, "fresh", "yeni")
	call := func(path string, input any, code int) []byte {
		t.Helper()
		method := "POST"
		if input == nil {
			method = "GET"
		}
		r := f.request(t, method, "/api/wordbox/"+path, f.ownerToken, input)
		requireStatus(t, r, code)
		return r.Body.Bytes()
	}
	call("extra/words", nil, 403)
	next := call("next", map[string]string{"direction": "en2tr"}, 200)
	if !bytes.Contains(next, []byte(`"practice":`)) {
		t.Fatal("next summary missing")
	}
	input := answerPayload(word.ID, "spelling-check-001", "gunden")
	input["checkSpelling"] = true
	before := routeSnapshot(t, f.app, f.owner.Id)
	if !bytes.Contains(call("answer", input, 200), []byte(`"spellingWarning":true`)) || !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("warning must not count")
	}
	delete(input, "checkSpelling")
	for i := 0; i < 2; i++ {
		r := call("answer", input, 200)
		if !bytes.Contains(r, []byte(`"correct":false`)) || !bytes.Contains(r, []byte(`"learningStreak":1`)) || !bytes.Contains(r, []byte(`"practice":`)) {
			t.Fatalf("confirmation response %s", r)
		}
	}
	_, words, days, _, err := loadAll(f.app, f.owner.Id)
	if err != nil || len(days) != 1 || days[0].Incorrect != 2 || words[0].Asked != 2 {
		t.Fatal("first miss must count once in both directions", err, days)
	}
	call("extra/answer", input, 403)
	f.completeStudy(t)
	if string(bytes.TrimSpace(call("extra/words", nil, 200))) != `{"ids":["`+word.ID+`"]}` {
		t.Fatal("unexpected eligible pool")
	}
	before = routeSnapshot(t, f.app, f.owner.Id)
	input["checkSpelling"] = true
	if !bytes.Contains(call("extra/answer", input, 200), []byte(`"spellingWarning":true`)) {
		t.Fatal("missing warning")
	}
	input["given"] = "GUNDEM"
	if !bytes.Contains(call("extra/answer", input, 200), []byte(`"correct":true`)) || !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("extra mutated")
	}
}

// Run the same first correct response through all daily request formats.
// A client choosing spelling review or automatic mode must not change scoring.
func TestDailyClientsAgreeOnLearning(t *testing.T) {
	for _, flag := range []string{"legacy", "checkSpelling", "onlyIfCorrect"} {
		t.Run(flag, func(t *testing.T) {
			f := newRouteFixture(t)
			word := f.add(t, f.ownerToken, "study", "çalışma odası")
			next := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"})
			requireStatus(t, next, 200)
			input := answerPayload(word.ID, "parity-answer-0001", "CALISMA ODASI")
			if flag != "legacy" {
				input[flag] = true
			}
			res := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
			requireStatus(t, res, 200)
			out := decodeRoute[AnswerOutcome](t, res)
			if !out.First || !out.Correct || !out.Word.KnownOnFirstAnswer || out.Word.Asked != 1 || out.Daily.Correct != 1 || out.Word.Difficulty != 2.3 || out.ReviewStage != 0 || out.NextReviewDate != addDays(out.Daily.Date, 1) {
				t.Fatalf("unexpected first recall %+v", out)
			}
			if out.Update == nil || out.Update.Study.NewLimit != 6 || out.Update.Study.Introduced != 1 || out.Update.Practice == nil {
				t.Fatal("missing allowance or summary")
			}
			state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
			if *state.Practice != *out.Update.Practice || state.LearningStreak != 1 || state.Rules.HardThreshold != hardPracticeThreshold {
				t.Fatal("summary diverged from saved state")
			}
			if state.Study != out.Update.Study || state.Progress.Sequence != 1 {
				t.Fatal("saved plan differs from answer")
			}
		})
	}
}
