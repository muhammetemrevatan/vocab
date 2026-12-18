package main

import (
	"bytes"
	"net/http"
	"testing"
)

func TestPhraseCatalogIsUniqueAndMatchesNaturalAnswerFormatting(t *testing.T) {
	catalog, err := phraseCatalog()
	if err != nil || len(catalog) != 255 {
		t.Fatalf("catalog count=%d error=%v", len(catalog), err)
	}
	seen := map[string]bool{}
	for _, entry := range catalog {
		key := phraseKey(entry.En)
		if key == "" || entry.Tr == "" || seen[key] {
			t.Fatalf("invalid duplicate entry: %+v", entry)
		}
		seen[key] = true
	}
	for _, sample := range []struct {
		word        WordState
		name, given string
		correct     bool
	}{
		{WordState{En: "What's up?", Tr: "Naber"}, "tr2en", "What is up", true},
		{WordState{En: "Don't worry!", Tr: "Endişelenme"}, "tr2en", "DON’T WORRY.", true},
		{WordState{En: "Don't worry!", Tr: "Endişelenme"}, "tr2en", "Dont worry", true},
		{WordState{En: "I'm back!", Tr: "Geri geldim"}, "tr2en", "Im back", true},
		{WordState{En: "Let's go!", Tr: "Haydi gidelim"}, "tr2en", "Lets go", true},
		{WordState{En: "Don't worry!", Tr: "Endişelenme"}, "en2tr", "Endişelenme!", true},
		{WordState{En: "I am in love with her!", Tr: "Ona aşığım"}, "tr2en", "I am in love with him", true},
		{WordState{En: "What's up?", Tr: "Naber"}, "tr2en", "How are you", false},
		{WordState{En: "What's up?", Tr: "Naber"}, "en2tr", "", false},
	} {
		if got := matchesPhrase(sample.word, sample.name, sample.given); got != sample.correct {
			t.Fatalf("%q matched=%v", sample.given, got)
		}
	}
}

func TestPhraseRoutesKeepDailyPlansAndHistoriesSeparate(t *testing.T) {
	f := newRouteFixture(t)
	f.add(t, f.ownerToken, "miss", "özlemek")
	before := routeSnapshot(t, f.app, f.owner.Id)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/phrases/state", "", nil), http.StatusUnauthorized)
	response := f.request(t, "GET", "/api/wordbox/phrases/state", f.ownerToken, nil)
	requireStatus(t, response, http.StatusOK)
	state := decodeRoute[stateResponse](t, response)
	if len(state.Words) != 255 || state.Study.NewLimit != 5 {
		t.Fatal("phrases must have their own starter limit")
	}
	f.request(t, "GET", "/api/wordbox/phrases/state", f.ownerToken, nil)
	records, err := allRecords(f.app, "phrases", f.owner.Id, "")
	if err != nil || len(records) != 255 {
		t.Fatal("reloading duplicated the catalog")
	}
	questionResponse := f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "en2tr"})
	requireStatus(t, questionResponse, http.StatusOK)
	question := decodeRoute[struct {
		Question Question `json:"question"`
	}](t, questionResponse).Question
	input := map[string]any{"wordId": question.Word.ID, "direction": "en2tr", "given": meanings(question.Word.Tr)[0], "hint": false, "requestId": "phrase-correct-answer-001"}
	if question.Word.Sentence == "" {
		t.Fatal("missing phrase example")
	}
	input["onlyIfCorrect"], input["given"] = true, "unmatched transcript"
	preview := f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input)
	requireStatus(t, preview, http.StatusOK)
	if !decodeRoute[map[string]bool](t, preview)["needsConfirmation"] {
		t.Fatal("unmatched speech must wait for confirmation")
	}
	input["given"] = meanings(question.Word.Tr)[0]
	answer := f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input)
	requireStatus(t, answer, http.StatusOK)
	if !decodeRoute[AnswerOutcome](t, answer).Correct {
		t.Fatal("valid Turkish phrase rejected")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input), http.StatusOK)
	questionResponse = f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "tr2en"})
	question = decodeRoute[struct {
		Question Question `json:"question"`
	}](t, questionResponse).Question
	input = map[string]any{"wordId": question.Word.ID, "direction": "tr2en", "given": question.Word.En, "hint": true, "requestId": "phrase-supported-answer-002"}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input), http.StatusOK)
	end := decodeRoute[struct {
		Question *Question `json:"question"`
	}](t, f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "mixed"}))
	if end.Question != nil {
		if end.Question.Word.ID != question.Word.ID || end.Question.Direction != "tr2en" {
			t.Fatal("supported phrase answer must return before opening another phrase")
		}
		input["requestId"], input["hint"] = "phrase-unaided-answer-003", false
		requireStatus(t, f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input), http.StatusOK)
		end = decodeRoute[struct {
			Question *Question `json:"question"`
		}](t, f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "mixed"}))
	}
	if end.Question == nil || end.Question.Word.ID == question.Word.ID {
		t.Fatal("phrase practice should offer another phrase within the five-item limit")
	}
	_, _, days, progress, err := loadPhrases(f.app, f.owner.Id)
	if err != nil || len(days) != 1 || days[0].Correct != 3 || days[0].HintedCorrect != 1 || progress.Sequence != 3 {
		t.Fatalf("phrase answers not persisted once: %+v %+v %v", days, progress, err)
	}
	if !bytes.Equal(before, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("phrase practice mutated word data")
	}
	foreign := f.request(t, "POST", "/api/wordbox/phrases/answer", f.otherToken, input)
	if foreign.Code < 400 {
		t.Fatal("another user answered an owner's phrase")
	}
	otherState := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/phrases/state", f.otherToken, nil))
	if len(otherState.DailyStats) != 0 || otherState.Words[0].Asked != 0 {
		t.Fatal("phrase histories leaked between accounts")
	}
	direct := f.request(t, "PATCH", "/api/collections/phrases/records/"+question.Word.ID, f.ownerToken, map[string]any{"state": map[string]int{"correct": 999}})
	if direct.Code < 400 {
		t.Fatal("direct writes can forge phrase statistics")
	}
}

func TestWrongPhraseAnswerReturnsWithinTheSameSession(t *testing.T) {
	f := newRouteFixture(t)
	response := f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "en2tr"})
	question := decodeRoute[struct {
		Question Question `json:"question"`
	}](t, response).Question
	input := map[string]any{"wordId": question.Word.ID, "direction": "en2tr", "given": "not a valid answer", "hint": false, "requestId": "phrase-wrong-answer-001"}
	response = f.request(t, "POST", "/api/wordbox/phrases/answer", f.ownerToken, input)
	requireStatus(t, response, http.StatusOK)
	result := decodeRoute[AnswerOutcome](t, response)
	if result.Correct || result.Word.Incorrect != 1 || result.NextReviewDate != addDays(today(), 1) {
		t.Fatal("wrong phrase answer did not reset its direction")
	}
	next := decodeRoute[struct {
		Question Question `json:"question"`
	}](t, f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "en2tr"}))
	if next.Question.Word.ID != question.Word.ID {
		t.Fatal("only due phrase must return instead of bypassing the quota")
	}
}
