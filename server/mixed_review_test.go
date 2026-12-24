package main

import (
	"fmt"
	"testing"
)

func TestMixedDailyReviewsAlternateAcrossDifferentWords(t *testing.T) {
	f := newRouteFixture(t)
	day := today()
	for i, pair := range [][2]string{
		{"bridge", "köprü"}, {"bread", "ekmek"}, {"door", "kapı"},
		{"water", "su"}, {"book", "kitap"}, {"street", "sokak"},
	} {
		item := f.add(t, f.ownerToken, pair[0], pair[1])
		record, err := f.app.FindRecordById("words", item.ID)
		if err != nil {
			t.Fatal(err)
		}
		word := establishedWord(day)
		word.En, word.Tr = pair[0], pair[1]
		word.AddedAt = int64(i + 1)
		record.Set("state", word)
		if err := f.app.Save(record); err != nil {
			t.Fatal(err)
		}
	}
	next := func() *Question {
		r := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"})
		requireStatus(t, r, 200)
		return decodeRoute[struct{ Question *Question }](t, r).Question
	}
	seen := make(map[string]int)
	directions := make(map[string]bool)
	lastDirection := ""
	for i := 1; i <= 12; i++ {
		q := next()
		if q == nil {
			t.Fatalf("review %d missing", i)
		}
		if i <= 5 && q.Direction == lastDirection {
			t.Fatalf("review %d repeated direction despite available cards: %s", i, q.Direction)
		}
		if prior := seen[q.Word.ID]; prior > 0 && i-prior <= 4 {
			t.Fatalf("review %d repeated word with other cards available; last seen at %d", i, prior)
		}
		k := q.Word.ID + "/" + q.Direction
		if directions[k] {
			t.Fatalf("successful review %q was queued twice", k)
		}
		seen[q.Word.ID], directions[k], lastDirection = i, true, q.Direction
		if i == 3 {
			if again := next(); again == nil || again.Turn != q.Turn {
				t.Fatal("refresh must keep the same unanswered turn")
			}
		}
		given := q.Word.Tr
		if q.Direction == "tr2en" {
			given = q.Word.En
		}
		input := answerPayload(q.Word.ID, fmt.Sprintf("mixed-review-%06d", i), given)
		input["turn"], input["direction"] = q.Turn, q.Direction
		requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), 200)
	}
	if q := next(); q != nil {
		t.Fatalf("unexpected question after both directions: %+v", q)
	}
}

func TestMixedDailySmallPoolAndNewWordOrder(t *testing.T) {
	day := "2026-12-19"
	a, b := establishedWord(day), establishedWord(day)
	a.ID, b.ID = "a", "b"
	p := Progress{LastWordID: b.ID, LastDirection: "en2tr", RecentReviewDay: day, RecentReviewWords: [4]string{"", "", a.ID, b.ID}}
	study := Study{Day: day, NewLimit: 5}
	if q := selectQuestion([]WordState{a, b}, study, p, "mixed", day); q == nil || q.Word.ID != a.ID || q.Direction != "tr2en" {
		t.Fatalf("expected the less recent word in the other direction: %+v", q)
	}
	if q := selectQuestion([]WordState{b}, study, p, "mixed", day); q == nil || q.Direction != "tr2en" {
		t.Fatalf("one remaining word still needs a review: %+v", q)
	}
	if q := selectQuestion([]WordState{a, b}, study, p, "en2tr", day); q == nil || q.Direction != "en2tr" {
		t.Fatalf("single direction must stay fixed: %+v", q)
	}

	fresh := []WordState{{ID: "z", En: "zebra", AddedAt: 2}, {ID: "a", En: "apple", AddedAt: 1}}
	if q := selectQuestion(fresh, study, p, "mixed", day); q == nil || q.Word.ID != "a" || q.Direction != "en2tr" {
		t.Fatalf("new word introductions retain their original order: %+v", q)
	}
	fresh[0].FirstStudyDate = day
	study.Introduced = study.NewLimit
	if q := selectQuestion(fresh, study, p, "mixed", day); q == nil || q.Word.ID != "z" {
		t.Fatalf("already reserved new word must resume at the daily limit: %+v", q)
	}
}

func TestMixedDailyHistoryCountsOnlyDisplayedCardAndResetsDaily(t *testing.T) {
	const day = "2026-12-19"
	word := testWord()
	p := Progress{RecentReviewDay: addDays(day, -1), RecentReviewWords: [4]string{"", "", "", "yesterday"}}
	daily := DailyStats{Date: day}
	outcome := applyWordAnswer(&word, &daily, &p, "en2tr", "wrong", false, false, 0, day)
	if !outcome.PairedWrong || p.LastDirection != "en2tr" || p.RecentReviewDay != day ||
		p.RecentReviewWords != ([4]string{"", "", "", word.ID}) {
		t.Fatalf("history must use today's displayed card: %+v", p)
	}
	for i := 0; i < 6; i++ {
		applyWordAnswer(&word, &daily, &p, "tr2en", word.En, false, false, 0, day)
	}
	if p.RecentReviewWords != ([4]string{word.ID, word.ID, word.ID, word.ID}) {
		t.Fatalf("recent card history must be bounded: %+v", p)
	}
}
