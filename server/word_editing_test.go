package main

import (
	"bytes"
	"encoding/base64"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func (f routeFixture) uploadHintImage(t *testing.T, id string) *httptest.ResponseRecorder {
	t.Helper()
	picture, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7N8AAAAASUVORK5CYII=")
	if err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("image", "hint.png")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(picture); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest("POST", "/api/wordbox/words/"+id+"/image", &body)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	request.Header.Set("Authorization", f.ownerToken)
	response := httptest.NewRecorder()
	f.handler.ServeHTTP(response, request)
	return response
}

func TestDailyWorkLocksWordEditingAndMissingHintGrantsOnlyCurrentWord(t *testing.T) {
	f := newRouteFixture(t)
	a := f.add(t, f.ownerToken, "miss", "özlemek")
	b := f.add(t, f.ownerToken, "visit", "ziyaret etmek")
	for _, id := range []string{a.ID, b.ID} {
		_, err := updateOwnedWord(f.app, f.owner.Id, id, func(_ core.App, _ *core.Record, word *WordState) error { word.Sentence = ""; return nil })
		if err != nil {
			t.Fatal(err)
		}
	}
	state := func() stateResponse {
		return decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	}
	if !state().WordEditingLocked {
		t.Fatal("Pending daily work must lock editing")
	}
	edit := func(id string) int {
		return f.request(t, "PATCH", "/api/wordbox/words/"+id, f.ownerToken, map[string]string{"en": "miss", "tr": "özlemek", "sentence": "I miss home."}).Code
	}
	if edit(a.ID) != http.StatusForbidden {
		t.Fatal("Editing bypassed the daily lock")
	}
	requireStatus(t, f.uploadHintImage(t, a.ID), http.StatusForbidden)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": "new", "tr": "yeni"}), http.StatusForbidden)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/ai/word", f.ownerToken, map[string]string{"word": "miss"}), http.StatusForbidden)
	question := decodeRoute[struct {
		Question Question `json:"question"`
	}](t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"})).Question
	current, other := question.Word.ID, a.ID
	if current == a.ID {
		other = b.ID
	}
	input := answerPayload(current, "missing-hint-request-001", "")
	input["missingHint"] = true
	response := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	requireStatus(t, response, http.StatusOK)
	if result := decodeRoute[AnswerOutcome](t, response); result.Correct || result.Word.Incorrect != 2 {
		t.Fatal("Missing hint on a new word must record one wrong answer per direction")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusOK)
	got := state()
	if got.Progress.Sequence != 2 || got.DailyStats[0].Incorrect != 2 {
		t.Fatal("Retry double-counted the wrong answer")
	}
	if !got.WordEditingLocked {
		t.Fatal("Hint exception must not unlock the whole account")
	}
	if edit(other) != http.StatusForbidden {
		t.Fatal("Hint exception leaked to another word")
	}
	requireStatus(t, f.uploadHintImage(t, other), http.StatusForbidden)
	requireStatus(t, f.uploadHintImage(t, current), http.StatusOK)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": "new", "tr": "yeni"}), http.StatusForbidden)
	word := question.Word
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+current, f.ownerToken, map[string]string{"en": word.En, "tr": word.Tr, "sentence": "A saved hint."}), http.StatusOK)
	if state().DailyStats[0].Incorrect != 2 {
		t.Fatal("Editing changed the recorded wrong answer")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"}), http.StatusOK)
	if edit(current) != http.StatusForbidden {
		t.Fatal("Next question must revoke the editing exception")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusOK)
	if state().Progress.HintEditWordID != "" {
		t.Fatal("Replaying a receipt must not restore the expired editing exception")
	}
}

func TestMissingHintRejectsExistingHintsAndInactiveWords(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"}), http.StatusOK)
	input := answerPayload(word.ID, "reject-existing-hint-001", "")
	input["missingHint"] = true
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusBadRequest)
	other := f.add(t, f.ownerToken, "visit", "ziyaret etmek")
	_, err := updateOwnedWord(f.app, f.owner.Id, other.ID, func(_ core.App, _ *core.Record, word *WordState) error { word.Sentence = ""; return nil })
	if err != nil {
		t.Fatal(err)
	}
	input["wordId"], input["requestId"] = other.ID, "reject-inactive-hint-001"
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusBadRequest)
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if state.Progress.Sequence != 0 || state.Progress.HintEditWordID != "" || len(state.DailyStats) != 0 {
		t.Fatal("Rejected hint editing must not mutate study data")
	}
}

func TestEmptyAccountCanAddStarterWordsAndImages(t *testing.T) {
	f := newRouteFixture(t)
	response := f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": "miss", "tr": "özlemek"})
	requireStatus(t, response, http.StatusCreated)
	word := decodeRoute[wordView](t, response)
	requireStatus(t, f.uploadHintImage(t, word.ID), http.StatusOK)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": "visit", "tr": "ziyaret etmek"}), http.StatusCreated)
}

func TestWrongAnswerAllowsHintEditingWithoutAnotherWrongAnswer(t *testing.T) {
	for _, hasHint := range []bool{false, true} {
		t.Run(map[bool]string{false: "missing hint", true: "existing hint"}[hasHint], func(t *testing.T) {
			f := newRouteFixture(t)
			word := f.add(t, f.ownerToken, "ahead", "ileride / önde")
			if !hasHint {
				_, err := updateOwnedWord(f.app, f.owner.Id, word.ID, func(_ core.App, _ *core.Record, w *WordState) error { w.Sentence = ""; return nil })
				if err != nil {
					t.Fatal(err)
				}
			}
			requireStatus(t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"}), http.StatusOK)
			other := f.add(t, f.ownerToken, "other", "diğer")
			input := answerPayload(word.ID, "wrong-answer-hint-edit-001", "başlık")
			requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusOK)
			state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
			if !state.WordEditingLocked || state.Progress.HintEditWordID != word.ID {
				t.Fatal("wrong answer must unlock only the current word's hint editor")
			}
			requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+word.ID, f.ownerToken, map[string]string{"en": word.En, "tr": word.Tr, "sentence": "Go straight ahead."}), http.StatusOK)
			requireStatus(t, f.uploadHintImage(t, word.ID), http.StatusOK)
			requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+other.ID, f.ownerToken, map[string]string{"en": other.En, "tr": other.Tr, "sentence": "Other hint."}), http.StatusForbidden)
			state = decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
			if state.Progress.Sequence != 2 || state.DailyStats[0].Incorrect != 2 || state.DailyStats[0].Correct != 0 {
				t.Fatal("hint editing must not submit another answer")
			}
			requireStatus(t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"}), http.StatusOK)
			requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+word.ID, f.ownerToken, map[string]string{"en": word.En, "tr": word.Tr, "sentence": "Another hint."}), http.StatusForbidden)
		})
	}
}

func TestCorrectAnswerDoesNotUnlockHintEditingDuringDailyWork(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "ahead", "ileride")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(word.ID, "correct-answer-no-exception", "ileride")), http.StatusOK)
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if state.Progress.HintEditWordID != "" {
		t.Fatal("correct answer must not grant a hint exception")
	}
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/words/"+word.ID, f.ownerToken, map[string]string{"en": word.En, "tr": word.Tr, "sentence": "Changed."}), http.StatusForbidden)
}

func TestDailyCompletionRequiresBothDirectionsAndUnlocksWordManagement(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(word.ID, "complete-english-direction", "özlemek")), http.StatusOK)
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if !state.WordEditingLocked {
		t.Fatal("Completing only English to Turkish must not unlock editing")
	}
	input := answerPayload(word.ID, "complete-turkish-direction", "miss")
	input["direction"] = "tr2en"
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input), http.StatusOK)
	state = decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if state.WordEditingLocked {
		t.Fatal("Finished daily work must unlock editing")
	}
	for _, en := range []string{"visit", "home"} {
		requireStatus(t, f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": en, "tr": "anlam"}), http.StatusCreated)
	}
	record, progress, err := getProgress(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	progress.CompletedDay = addDays(today(), -1)
	if err := saveProgress(f.app, f.owner.Id, record, progress); err != nil {
		t.Fatal(err)
	}
	_, err = updateOwnedWord(f.app, f.owner.Id, word.ID, func(_ core.App, _ *core.Record, word *WordState) error {
		word.DirectionReview.EnToTr.NextReviewDate = today()
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	state = decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if !state.WordEditingLocked {
		t.Fatal("Yesterday's completion must not unlock today's pending work")
	}
}
