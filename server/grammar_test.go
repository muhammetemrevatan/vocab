package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
)

func grammarFixtureWord(t *testing.T, f routeFixture) wordView {
	t.Helper()
	view := f.add(t, f.ownerToken, "home", "ev")
	r, err := ownedWord(f.app, f.owner.Id, view.ID)
	if err != nil {
		t.Fatal(err)
	}
	w, err := loadWord(r)
	if err != nil {
		t.Fatal(err)
	}
	w.Asked = 2
	w.Correct = 1
	r.Set("state", w)
	if err := f.app.Save(r); err != nil {
		t.Fatal(err)
	}
	return view
}
func mockGrammarAI(t *testing.T, respond func(string) (string, error)) *int {
	t.Helper()
	t.Setenv("GEMINI_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "fake-grammar-key")
	t.Setenv("OPENROUTER_TEXT_MODEL", "openrouter/free")
	previous := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = previous })
	calls := new(int)
	var callsMu sync.Mutex
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		callsMu.Lock()
		*calls++
		callsMu.Unlock()
		var body struct {
			Messages []struct {
				Content string `json:"content"`
			} `json:"messages"`
			MaxTokens int `json:"max_tokens"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if len(body.Messages) != 1 {
			t.Fatal("Missing AI prompt")
		}
		if strings.Contains(body.Messages[0].Content, "Plans: ") && (body.MaxTokens < 800 || body.MaxTokens > 6000) {
			t.Fatal("Grammar generation needs a bounded larger token budget")
		}
		content, err := respond(body.Messages[0].Content)
		if err != nil {
			return nil, err
		}
		data, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"message": map[string]string{"content": content}}}})
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(data)), Header: make(http.Header)}, nil
	})}
	return calls
}
func grammarGenerated(t *testing.T, prompt string) string {
	t.Helper()
	parts := strings.SplitN(prompt, "Plans: ", 2)
	if len(parts) != 2 {
		t.Fatal("Missing generation plan")
	}
	var plans []grammarPlan
	if json.Unmarshal([]byte(parts[1]), &plans) != nil {
		t.Fatal("Invalid plans")
	}
	var questions []map[string]any
	for _, p := range plans {
		questions = append(questions, map[string]any{"slot": p.Slot, "wordId": p.WordID, "tense": p.Tense, "en": "I work at home every day.", "tr": fmt.Sprintf("Her gün evde çalışıyorum (%d).", p.Slot)})
	}
	data, _ := json.Marshal(map[string]any{"questions": questions})
	return string(data)
}
func startGrammar(t *testing.T, f routeFixture, count int, tenses []string, request string) grammarSessionView {
	t.Helper()
	r := f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, map[string]any{"requestId": request, "count": count, "tenses": tenses})
	requireStatus(t, r, 200)
	return decodeRoute[grammarSessionView](t, r)
}
func TestGrammarOptionsAccessAndValidation(t *testing.T) {
	f := newRouteFixture(t)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/grammar/state", "", nil), 401)
	state := f.request(t, "GET", "/api/wordbox/grammar/state", f.ownerToken, nil)
	requireStatus(t, state, 200)
	got := decodeRoute[struct {
		Tenses   []grammarTense      `json:"tenses"`
		Eligible int                 `json:"eligibleWords"`
		Session  *grammarSessionView `json:"session"`
	}](t, state)
	if len(got.Tenses) != 12 || got.Eligible != 0 || got.Session != nil {
		t.Fatalf("Unexpected options: %+v", got)
	}
	for _, tense := range got.Tenses {
		if tense.Name == "" || tense.Formula == "" || tense.RuleEn == "" || tense.RuleTr == "" {
			t.Fatal("Incomplete rule catalog")
		}
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, map[string]any{"requestId": "grammar-empty-account-0001", "count": 5, "tenses": []string{"present_simple"}}), 400)
	f.add(t, f.ownerToken, "unstudied", "yeni")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, map[string]any{"requestId": "grammar-unstudied-0001", "count": 5, "tenses": []string{"present_simple"}}), 400)
	for _, input := range []map[string]any{
		{"requestId": "grammar-invalid-0001", "count": 0, "tenses": []string{"present_simple"}},
		{"requestId": "grammar-invalid-0001", "count": 21, "tenses": []string{"present_simple"}},
		{"requestId": "grammar-invalid-0001", "count": 5, "tenses": []string{"invalid"}},
		{"requestId": "grammar-invalid-0001", "count": 5, "tenses": []string{"present_simple", "present_simple"}},
		{"requestId": "grammar-invalid-0001", "count": 5, "tenses": []string{}},
	} {
		requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, input), 400)
	}
	requireStatus(t, f.request(t, "POST", "/api/collections/grammar_sessions/records", f.ownerToken, map[string]any{"owner": f.owner.Id, "request_id": "direct-write-000001", "state": map[string]any{}}), 403)
}
func TestGrammarRoundIsolationHiddenTenseAndIdempotency(t *testing.T) {
	f := newRouteFixture(t)
	source := grammarFixtureWord(t, f)
	snapshot := routeSnapshot(t, f.app, f.owner.Id)
	calls := mockGrammarAI(t, func(prompt string) (string, error) {
		if strings.Contains(prompt, "Plans: ") {
			return grammarGenerated(t, prompt), nil
		}
		return `{"correct":false,"explanation":"Use the auxiliary required by the time context."}`, nil
	})
	q := startGrammar(t, f, 2, []string{"present_simple", "present_continuous"}, "grammar-start-repeat-0001")
	if q.Total != 2 || q.Question == nil || q.Result != nil || q.Answered != 0 {
		t.Fatalf("Unexpected start: %+v", q)
	}
	raw, _ := json.Marshal(q)
	if bytes.Contains(raw, []byte("present_simple")) || bytes.Contains(raw, []byte("Present Simple")) || bytes.Contains(raw, []byte("I work at home")) || bytes.Contains(raw, []byte(source.ID)) {
		t.Fatal("Question reveals reference, target word or tense")
	}
	_, stored, err := grammarRecord(f.app, f.owner.Id, q.ID)
	if err != nil {
		t.Fatal(err)
	}
	tenses := map[string]bool{}
	for _, item := range stored.Questions {
		tenses[item.Tense] = true
		if item.WordID != source.ID {
			t.Fatal("Used an unstudied or foreign word")
		}
	}
	if len(tenses) != 2 {
		t.Fatal("Selected tenses not distributed across enough questions")
	}
	duplicate := startGrammar(t, f, 2, []string{"present_simple", "present_continuous"}, "grammar-start-repeat-0001")
	if duplicate.ID != q.ID || *calls != 1 {
		t.Fatal("Start retry regenerated the round")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/answer", f.otherToken, map[string]any{"sessionId": q.ID, "questionId": q.Question.ID, "requestId": "grammar-foreign-answer-0001", "given": "test"}), 404)
	requireStatus(t, f.request(t, "GET", "/api/collections/grammar_sessions/records/"+q.ID, f.ownerToken, nil), 403)
	input := map[string]any{"sessionId": q.ID, "questionId": q.Question.ID, "requestId": "grammar-answer-repeat-0001", "given": "I working home.", "language": "tr"}
	answer := f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, input)
	requireStatus(t, answer, 200)
	result := decodeRoute[grammarSessionView](t, answer)
	if result.Result == nil || result.Result.Correct || result.Result.Rule == "" || result.Result.Formula == "" || result.Result.Tense == "" || result.Incorrect != 1 {
		t.Fatalf("Missing incorrect-answer teaching feedback: %+v", result)
	}
	retry := f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, input)
	requireStatus(t, retry, 200)
	if !reflect.DeepEqual(result, decodeRoute[grammarSessionView](t, retry)) || *calls != 2 {
		t.Fatal("Answer retry regraded or counted twice")
	}
	nextInput := map[string]any{"sessionId": q.ID, "questionId": q.Question.ID}
	next := f.request(t, "POST", "/api/wordbox/grammar/next", f.ownerToken, nextInput)
	requireStatus(t, next, 200)
	current := decodeRoute[grammarSessionView](t, next)
	again := f.request(t, "POST", "/api/wordbox/grammar/next", f.ownerToken, nextInput)
	requireStatus(t, again, 200)
	if !reflect.DeepEqual(current, decodeRoute[grammarSessionView](t, again)) || current.Position != 2 || current.Result != nil {
		t.Fatal("Next retry skipped a question or exposed feedback")
	}
	other := f.request(t, "GET", "/api/wordbox/grammar/state", f.otherToken, nil)
	requireStatus(t, other, 200)
	if !bytes.Contains(other.Body.Bytes(), []byte(`"session":null`)) {
		t.Fatal("Session leaked to another account")
	}
	resumed := f.request(t, "GET", "/api/wordbox/grammar/state", f.ownerToken, nil)
	requireStatus(t, resumed, 200)
	if !bytes.Contains(resumed.Body.Bytes(), []byte(q.ID)) {
		t.Fatal("Last round was not resumable")
	}
	if !bytes.Equal(snapshot, routeSnapshot(t, f.app, f.owner.Id)) {
		t.Fatal("Grammar modified word practice state")
	}
}
func TestGrammarAIFailureDoesNotSaveAndCompletedRoundsAreUnlimited(t *testing.T) {
	f := newRouteFixture(t)
	grammarFixtureWord(t, f)
	fail := false
	mockGrammarAI(t, func(prompt string) (string, error) {
		if fail {
			return "", errors.New("offline")
		}
		if strings.Contains(prompt, "Plans: ") {
			return grammarGenerated(t, prompt), nil
		}
		return `{"correct":true,"explanation":"The tense and meaning are correct."}`, nil
	})
	q := startGrammar(t, f, 1, []string{"present_simple"}, "grammar-complete-start-0001")
	input := map[string]any{"sessionId": q.ID, "questionId": q.Question.ID, "requestId": "grammar-complete-answer-0001", "given": "I work at home every day.", "language": "en"}
	fail = true
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, input), 503)
	_, stored, err := grammarRecord(f.app, f.owner.Id, q.ID)
	if err != nil || stored.Questions[0].Result != nil {
		t.Fatal("AI failure wrote an answer")
	}
	receipt, err := grammarReceipt(f.app, "grammar_answer_receipts", f.owner.Id, "grammar-complete-answer-0001")
	if err != nil || receipt != nil {
		t.Fatal("Failed AI created a receipt")
	}
	fail = false
	answer := f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, input)
	requireStatus(t, answer, 200)
	if !decodeRoute[grammarSessionView](t, answer).Result.Correct {
		t.Fatal("Valid AI assessment was not saved")
	}
	next := f.request(t, "POST", "/api/wordbox/grammar/next", f.ownerToken, map[string]any{"sessionId": q.ID, "questionId": q.Question.ID})
	requireStatus(t, next, 200)
	final := decodeRoute[grammarSessionView](t, next)
	if !final.Completed || final.Correct != 1 || final.Question != nil {
		t.Fatalf("Incomplete summary: %+v", final)
	}
	second := startGrammar(t, f, 1, []string{"future_perfect_continuous"}, "grammar-complete-start-0002")
	if second.ID == q.ID || second.Total != 1 {
		t.Fatal("New independent round was blocked by daily completion")
	}
}
func TestGrammarRejectsInvalidGeneratedQuestionsAndStaleJudgments(t *testing.T) {
	f := newRouteFixture(t)
	grammarFixtureWord(t, f)
	malformed := true
	var sessionID string
	mockGrammarAI(t, func(prompt string) (string, error) {
		if strings.Contains(prompt, "Plans: ") {
			if malformed {
				return `{"questions":[]}`, nil
			}
			return grammarGenerated(t, prompt), nil
		}
		r, s, err := grammarRecord(f.app, f.owner.Id, sessionID)
		if err != nil {
			t.Fatal(err)
		}
		s.Index++
		r.Set("state", s)
		if err := f.app.Save(r); err != nil {
			t.Fatal(err)
		}
		return `{"correct":true,"explanation":"Valid."}`, nil
	})
	input := map[string]any{"requestId": "grammar-malformed-start-001", "count": 1, "tenses": []string{"past_simple"}}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, input), 503)
	rows, err := f.app.FindRecordsByFilter("grammar_sessions", "owner = {:owner}", "", 10, 0, map[string]any{"owner": f.owner.Id})
	if err != nil || len(rows) != 0 {
		t.Fatal("Invalid generation created a session")
	}
	malformed = false
	q := startGrammar(t, f, 1, []string{"past_simple"}, "grammar-stale-start-0001")
	sessionID = q.ID
	answer := f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, map[string]any{"sessionId": q.ID, "questionId": q.Question.ID, "requestId": "grammar-stale-answer-0001", "given": "I worked at home."})
	requireStatus(t, answer, 409)
	receipt, err := grammarReceipt(f.app, "grammar_answer_receipts", f.owner.Id, "grammar-stale-answer-0001")
	if err != nil || receipt != nil {
		t.Fatal("Stale AI result was saved")
	}
}

func TestGrammarConcurrentStartReusesOneGenerationAndReceipt(t *testing.T) {
	f := newRouteFixture(t)
	grammarFixtureWord(t, f)
	entered, unblock := make(chan struct{}), make(chan struct{})
	var enteredOnce, unblockOnce sync.Once
	release := func() { unblockOnce.Do(func() { close(unblock) }) }
	defer release()
	calls := mockGrammarAI(t, func(prompt string) (string, error) {
		enteredOnce.Do(func() { close(entered) })
		select {
		case <-unblock:
		case <-time.After(3 * time.Second):
			return "", errors.New("test provider wait expired")
		}
		return grammarGenerated(t, prompt), nil
	})
	input := map[string]any{"requestId": "grammar-concurrent-start-0001", "count": 2, "tenses": []string{"present_simple"}}
	responses := make(chan *httptest.ResponseRecorder, 2)
	post := func() { responses <- f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, input) }
	go post()
	select {
	case <-entered:
	case <-time.After(3 * time.Second):
		t.Fatal("First start did not reach the provider")
	}
	go post()
	select {
	case <-responses:
		t.Fatal("Round returned before the provider completed")
	case <-time.After(30 * time.Millisecond):
	}
	release()
	var sessionID string
	for range 2 {
		select {
		case response := <-responses:
			requireStatus(t, response, 200)
			view := decodeRoute[grammarSessionView](t, response)
			if sessionID != "" && view.ID != sessionID {
				t.Fatal("Duplicate start created a different round")
			}
			sessionID = view.ID
		case <-time.After(3 * time.Second):
			t.Fatal("Concurrent start did not finish")
		}
	}
	if *calls != 1 {
		t.Fatalf("Duplicate start called AI %d times", *calls)
	}
	rows, err := f.app.FindRecordsByFilter("grammar_sessions", "owner = {:owner}", "", 10, 0, map[string]any{"owner": f.owner.Id})
	if err != nil || len(rows) != 1 {
		t.Fatalf("Expected one round receipt; got %d: %v", len(rows), err)
	}
}

func TestGrammarBeginnerUsesOnlyAnsweredOwnerVocabulary(t *testing.T) {
	f := newRouteFixture(t)
	home := grammarFixtureWord(t, f)
	otherStudied := f.add(t, f.ownerToken, "meticulous", "titiz")
	r, err := ownedWord(f.app, f.owner.Id, otherStudied.ID)
	if err != nil {
		t.Fatal(err)
	}
	word, err := loadWord(r)
	if err != nil {
		t.Fatal(err)
	}
	word.Asked = 1
	r.Set("state", word)
	if err := f.app.Save(r); err != nil {
		t.Fatal(err)
	}
	unseen := f.add(t, f.ownerToken, "never-studied", "çalışılmadı")
	foreign := f.add(t, f.otherToken, "foreign-word", "başkasının kelimesi")
	calls := mockGrammarAI(t, func(prompt string) (string, error) {
		if !strings.Contains(prompt, "Beginner difficulty") || !strings.Contains(prompt, "5–10 words") {
			t.Fatal("Beginner generation policy missing")
		}
		if strings.Contains(prompt, unseen.ID) || strings.Contains(prompt, foreign.ID) {
			t.Fatal("Unstudied or foreign word reached the AI prompt")
		}
		if !strings.Contains(prompt, home.ID) || !strings.Contains(prompt, otherStudied.ID) {
			t.Fatal("Answered words missing from the candidate pool")
		}
		var generated struct {
			Questions []map[string]any `json:"questions"`
		}
		if err := json.Unmarshal([]byte(grammarGenerated(t, prompt)), &generated); err != nil {
			t.Fatal(err)
		}
		for _, question := range generated.Questions {
			question["wordId"] = home.ID
		}
		encoded, err := json.Marshal(generated)
		return string(encoded), err
	})
	body := map[string]any{"requestId": "grammar-beginner-start-0001", "count": 2, "tenses": []string{"present_simple"}, "difficulty": "beginner"}
	response := f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, body)
	requireStatus(t, response, 200)
	view := decodeRoute[grammarSessionView](t, response)
	if view.Difficulty != "beginner" {
		t.Fatal("Difficulty not returned")
	}
	_, session, err := grammarRecord(f.app, f.owner.Id, view.ID)
	if err != nil {
		t.Fatal(err)
	}
	if session.Difficulty != "beginner" {
		t.Fatal("Difficulty not persisted")
	}
	for _, question := range session.Questions {
		if question.WordID != home.ID || question.Word != "home" {
			t.Fatal("Beginner source did not match the selected studied candidate")
		}
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, body), 200)
	if *calls != 1 {
		t.Fatal("Saved beginner round called AI again")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, map[string]any{"requestId": "grammar-invalid-level-0001", "count": 2, "tenses": []string{"present_simple"}, "difficulty": "expert"}), 400)
}

func TestGrammarRejectsGeneratedUnstudiedTargetsAtEveryDifficulty(t *testing.T) {
	f := newRouteFixture(t)
	grammarFixtureWord(t, f)
	unseen := f.add(t, f.ownerToken, "unseen", "yeni")
	mockGrammarAI(t, func(prompt string) (string, error) {
		var generated struct {
			Questions []map[string]any `json:"questions"`
		}
		if err := json.Unmarshal([]byte(grammarGenerated(t, prompt)), &generated); err != nil {
			t.Fatal(err)
		}
		generated.Questions[0]["wordId"] = unseen.ID
		encoded, err := json.Marshal(generated)
		return string(encoded), err
	})
	for _, difficulty := range []string{"normal", "beginner"} {
		requireStatus(t, f.request(t, "POST", "/api/wordbox/grammar/start", f.ownerToken, map[string]any{"requestId": "grammar-unseen-" + difficulty + "-0001", "count": 1, "tenses": []string{"present_simple"}, "difficulty": difficulty}), 503)
	}
	rows, err := f.app.FindRecordsByFilter("grammar_sessions", "owner = {:owner}", "", 10, 0, map[string]any{"owner": f.owner.Id})
	if err != nil || len(rows) != 0 {
		t.Fatal("Invalid generated target was saved")
	}
}

func TestGrammarFeedbackIsTurkishWithEnglishInterface(t *testing.T) {
	f := newRouteFixture(t)
	grammarFixtureWord(t, f)
	tense, _ := grammarTenseByID("present_simple")
	mockGrammarAI(t, func(prompt string) (string, error) {
		if strings.Contains(prompt, "Plans: ") {
			return grammarGenerated(t, prompt), nil
		}
		if !strings.Contains(prompt, "Always in Turkish, regardless of the interface language") {
			t.Fatal("Feedback language was not fixed to Turkish")
		}
		var data map[string]string
		if err := json.Unmarshal([]byte(strings.SplitN(prompt, "Data: ", 2)[1]), &data); err != nil {
			t.Fatal(err)
		}
		if data["rule"] != tense.RuleTr {
			t.Fatal("Teacher prompt did not use the Turkish rule")
		}
		return `{"correct":false,"explanation":"He öznesiyle fiil -s eki almalıdır."}`, nil
	})
	view := startGrammar(t, f, 1, []string{"present_simple"}, "grammar-turkish-start-0001")
	if view.Difficulty != "normal" {
		t.Fatal("Existing clients must default to normal")
	}
	response := f.request(t, "POST", "/api/wordbox/grammar/answer", f.ownerToken, map[string]any{"sessionId": view.ID, "questionId": view.Question.ID, "requestId": "grammar-turkish-answer-0001", "given": "He work at home.", "language": "en"})
	requireStatus(t, response, 200)
	result := decodeRoute[grammarSessionView](t, response).Result
	if result == nil || result.Rule != tense.RuleTr || result.Explanation != "He öznesiyle fiil -s eki almalıdır." {
		t.Fatalf("Incorrect feedback language: %+v", result)
	}
}
