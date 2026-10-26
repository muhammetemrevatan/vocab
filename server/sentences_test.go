package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"testing"
)

func sentenceFixtureWord(t *testing.T, f routeFixture, name string) wordView {
	t.Helper()
	view := f.add(t, f.ownerToken, name, "ev")
	record, err := f.app.FindRecordById("words", view.ID)
	if err != nil {
		t.Fatal(err)
	}
	word, err := loadWord(record)
	if err != nil {
		t.Fatal(err)
	}
	word.Asked = 1
	word.Correct = 1
	word.FirstStudyDate = addDays(today(), -2)
	word.Sentence = "I am at home."
	record.Set("state", word)
	if err := f.app.Save(record); err != nil {
		t.Fatal(err)
	}
	return view
}
func approveSentence(t *testing.T, f routeFixture, id, tr string) {
	t.Helper()
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/save", f.ownerToken, map[string]any{"wordId": id, "en": "I am at home.", "tr": tr}), http.StatusOK)
}
func nextSentence(t *testing.T, f routeFixture) *Question {
	t.Helper()
	response := f.request(t, "POST", "/api/wordbox/sentences/next", f.ownerToken, nil)
	requireStatus(t, response, http.StatusOK)
	result := decodeRoute[struct {
		Question *Question `json:"question"`
		Audio    string    `json:"audio"`
	}](t, response)
	if result.Question != nil && result.Audio != "I am at home." {
		t.Fatal("New sentence must include English audio text")
	}
	if result.Question == nil && result.Audio != "" {
		t.Fatal("Completed practice must not repeat the last audio")
	}
	return result.Question
}
func TestSentencePracticeIndependentQuotaAndOwnership(t *testing.T) {
	f := newRouteFixture(t)
	var first string
	for i := 0; i < 6; i++ {
		w := sentenceFixtureWord(t, f, fmt.Sprintf("home%d", i))
		approveSentence(t, f, w.ID, "Evdeyim.")
		if i == 0 {
			first = w.ID
		}
	}
	untouched := routeSnapshot(t, f.app, f.owner.Id)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/sentences/state", "", nil), http.StatusUnauthorized)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/save", f.otherToken, map[string]string{"wordId": first, "en": "I am at home.", "tr": "Başka"}), http.StatusNotFound)
	requireStatus(t, f.request(t, "GET", "/api/collections/sentences/records", f.ownerToken, nil), http.StatusForbidden)
	for i := 0; i < 5; i++ {
		q := nextSentence(t, f)
		if q == nil || q.Word.En != "" || q.Direction != "tr2en" {
			t.Fatal("Sentence question must hide English and use Turkish to English")
		}
		input := map[string]any{"wordId": q.Word.ID, "requestId": fmt.Sprintf("sentence-test-answer-%03d", i), "given": "I'm at home!"}
		result := f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input)
		requireStatus(t, result, http.StatusOK)
		if result.Header().Get("Server-Timing") == "" {
			t.Fatal("Sentence answer is missing server processing duration")
		}
		reply := decodeRoute[sentenceReply](t, result)
		if reply.AnswerOutcome == nil || !reply.Correct || reply.Update == nil || reply.Update.Study.Introduced != i+1 {
			t.Fatalf("Unexpected answer: %+v", reply)
		}
		duplicate := f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input)
		requireStatus(t, duplicate, http.StatusOK)
		if !reflect.DeepEqual(reply, decodeRoute[sentenceReply](t, duplicate)) {
			t.Fatal("Retry did not return saved result")
		}
	}
	if nextSentence(t, f) != nil {
		t.Fatal("More than five new sentences introduced")
	}
	days, err := sentenceDays(f.app, f.owner.Id)
	if err != nil || len(days) != 1 || days[0].Correct != 5 || len(days[0].NewWords) != 5 {
		t.Fatalf("Independent daily stats: %+v %v", days, err)
	}
	if !bytes.Equal(untouched, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("Sentence practice modified word history")
	}
	other := f.request(t, "GET", "/api/wordbox/sentences/state", f.otherToken, nil)
	requireStatus(t, other, http.StatusOK)
	if got := decodeRoute[struct {
		Data stateResponse `json:"data"`
	}](t, other); len(got.Data.Words) != 0 {
		t.Fatal("Another user's sentences leaked")
	}
}
func TestSentencePendingAIErrorAndSupportedRecall(t *testing.T) {
	f := newRouteFixture(t)
	source := sentenceFixtureWord(t, f, "home")
	approveSentence(t, f, source.ID, "Evdeyim.")
	q := nextSentence(t, f)
	input := map[string]any{"wordId": q.Word.ID, "requestId": "sentence-pending-answer-001", "given": "I am home."}
	pending := f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input)
	requireStatus(t, pending, http.StatusOK)
	if !decodeRoute[sentenceReply](t, pending).Pending {
		t.Fatal("Unmatched answer must remain ungraded")
	}
	t.Setenv("GEMINI_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "fake")
	t.Setenv("OPENROUTER_TEXT_MODEL", "openrouter/free")
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) { return nil, errors.New("offline") })}
	input["evaluate"] = true
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input), http.StatusServiceUnavailable)
	days, err := sentenceDays(f.app, f.owner.Id)
	if err != nil || len(days) != 0 {
		t.Fatal("AI failure must not create a daily result")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/hint", f.ownerToken, map[string]string{"wordId": q.Word.ID}), http.StatusOK)
	resumed := f.request(t, "POST", "/api/wordbox/sentences/next", f.ownerToken, nil)
	if decodeRoute[struct {
		Hint string `json:"hint"`
	}](t, resumed).Hint != "I am at home." {
		t.Fatal("Revealed answer must survive reload")
	}
	input["given"] = "I am at home."
	input["evaluate"] = false
	result := f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input)
	requireStatus(t, result, http.StatusOK)
	reply := decodeRoute[sentenceReply](t, result)
	if reply.Result != "supported" || reply.Word.HintUsed != 1 {
		t.Fatal("Client cannot omit the persisted hint penalty")
	}
}
func TestSentenceAIAlternativeSavedAndRevisionInvalidation(t *testing.T) {
	f := newRouteFixture(t)
	source := sentenceFixtureWord(t, f, "home")
	approveSentence(t, f, source.ID, "Evdeyim.")
	q := nextSentence(t, f)
	t.Setenv("GEMINI_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "fake")
	t.Setenv("OPENROUTER_TEXT_MODEL", "openrouter/free")
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		body, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": `{"correct":true,"feedback":"Anlam korunuyor."}`}}}})
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(body)), Header: make(http.Header)}, nil
	})}
	input := map[string]any{"wordId": q.Word.ID, "requestId": "sentence-ai-alternative-001", "given": "I am home.", "evaluate": true}
	result := f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, input)
	requireStatus(t, result, http.StatusOK)
	if !decodeRoute[sentenceReply](t, result).Correct {
		t.Fatal("Valid AI alternative rejected")
	}
	saved, err := savedSentence(f.app, f.owner.Id, source.ID)
	if err != nil {
		t.Fatal(err)
	}
	var aliases []string
	if saved.UnmarshalJSONField("aliases", &aliases) != nil || len(aliases) != 1 {
		t.Fatal("AI-approved alternative not saved")
	}
	approveSentence(t, f, source.ID, "Şu anda evdeyim.")
	saved, _ = savedSentence(f.app, f.owner.Id, source.ID)
	word, _ := loadWord(saved)
	if word.Asked != 0 {
		t.Fatal("Changed translation must reset sentence review")
	}
	if saved.UnmarshalJSONField("aliases", &aliases) != nil || len(aliases) != 0 {
		t.Fatal("Old aliases survived a changed translation")
	}
	q = nextSentence(t, f)
	record, _ := f.app.FindRecordById("words", source.ID)
	var state WordState
	_ = record.UnmarshalJSONField("state", &state)
	state.Sentence = "I am going home."
	state.SentenceTr = "Eve gidiyorum."
	record.Set("state", state)
	if err := f.app.Save(record); err != nil {
		t.Fatal(err)
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/answer", f.ownerToken, map[string]string{"wordId": q.Word.ID, "requestId": "sentence-stale-answer-001", "given": "I am at home."}), http.StatusConflict)
}
func TestSentenceSourcesRequireStudiedWordsAndDraftApproval(t *testing.T) {
	f := newRouteFixture(t)
	fresh := f.add(t, f.ownerToken, "fresh", "yeni")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/sentences/save", f.ownerToken, map[string]string{"wordId": fresh.ID, "en": "I miss home.", "tr": "Evimi özledim."}), http.StatusBadRequest)
	source := sentenceFixtureWord(t, f, "home")
	if err := putSentence(f.app, f.owner.Id, source.ID, "I am at home.", "Evdeyim.", false); err != nil {
		t.Fatal(err)
	}
	if nextSentence(t, f) != nil {
		t.Fatal("Unapproved draft entered practice")
	}
	approveSentence(t, f, source.ID, "Evdeyim.")
	q := nextSentence(t, f)
	if q == nil {
		t.Fatal("Approved sentence missing")
	}
	if err := f.app.ResetBootstrapState(); err != nil {
		t.Fatal(err)
	}
	if err := f.app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	next := nextSentence(t, f)
	if next == nil || next.Word.ID != q.Word.ID {
		t.Fatal("Active sentence must survive restart")
	}
}
func TestSentenceNormalizationPreservesMeaning(t *testing.T) {
	for _, pair := range [][2]string{{"I'm at home!", "i am at home."}, {"I don't run.", "I do not run."}, {"You're here, today.", "You are here today"}} {
		if sentenceKey(pair[0]) != sentenceKey(pair[1]) {
			t.Fatalf("Equivalent form: %v", pair)
		}
	}
	for _, pair := range [][2]string{{"I am home.", "I am not home."}, {"I was home.", "I am home."}, {"I go home.", "I went home."}, {"Its color is red.", "It is color is red."}} {
		if sentenceKey(pair[0]) == sentenceKey(pair[1]) {
			t.Fatalf("Different meaning: %v", pair)
		}
	}
	if sentenceKey("...") != "" {
		t.Fatal("Punctuation became an answer")
	}
}

func TestLegacyWordEditPreservesSentenceTranslationUnlessEnglishChanges(t *testing.T) {
	f := newRouteFixture(t)
	source := sentenceFixtureWord(t, f, "home")
	approveSentence(t, f, source.ID, "Evdeyim.")
	f.completeStudy(t)
	response := f.request(t, "PATCH", "/api/wordbox/words/"+source.ID, f.ownerToken, map[string]string{"en": "home", "tr": "ev / yuva", "sentence": "I am at home."})
	requireStatus(t, response, http.StatusOK)
	if decodeRoute[wordView](t, response).SentenceTr != "Evdeyim." {
		t.Fatal("Legacy edit erased the saved translation")
	}
	response = f.request(t, "PATCH", "/api/wordbox/words/"+source.ID, f.ownerToken, map[string]string{"en": "home", "tr": "ev / yuva", "sentence": "I am going home."})
	requireStatus(t, response, http.StatusOK)
	if decodeRoute[wordView](t, response).SentenceTr != "" {
		t.Fatal("English changed but old Turkish translation survived")
	}
}
