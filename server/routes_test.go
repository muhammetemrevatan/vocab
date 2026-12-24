package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

type routeFixture struct {
	app                    core.App
	handler                http.Handler
	owner, other           *core.Record
	ownerToken, otherToken string
}

func newRouteFixture(t *testing.T) routeFixture {
	t.Helper()
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ResetBootstrapState() })
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	registerAccountHooks(app)
	router, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	registerRoutes(router)
	handler, err := router.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	create := func(email string) (*core.Record, string) {
		user := core.NewRecord(users)
		user.SetEmail(email)
		user.Set("username", strings.Split(email, "@")[0])
		user.Set("status", "approved")
		user.Set("role", "user")
		user.Set("avatar_id", "fox")
		user.SetPassword("isolated-test-password-2026")
		if err := app.Save(user); err != nil {
			t.Fatal(err)
		}
		token, err := user.NewAuthToken()
		if err != nil {
			t.Fatal(err)
		}
		return user, token
	}
	owner, ownerToken := create("owner@example.test")
	other, otherToken := create("other@example.test")
	return routeFixture{app: app, handler: handler, owner: owner, other: other, ownerToken: ownerToken, otherToken: otherToken}
}

func (f routeFixture) request(t *testing.T, method, path, token string, body any) *httptest.ResponseRecorder {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(method, path, bytes.NewReader(encoded))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", token)
	}
	response := httptest.NewRecorder()
	f.handler.ServeHTTP(response, request)
	return response
}

func requireStatus(t *testing.T, response *httptest.ResponseRecorder, code int) {
	t.Helper()
	if response.Code != code {
		t.Fatalf("Status %d; expected %d. Body: %s", response.Code, code, response.Body.String())
	}
}

func decodeRoute[T any](t *testing.T, response *httptest.ResponseRecorder) T {
	t.Helper()
	var result T
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func (f routeFixture) add(t *testing.T, token, en, tr string) wordView {
	t.Helper()
	owner := f.owner.Id
	if token == f.otherToken {
		owner = f.other.Id
	}
	collection, err := f.app.FindCollectionByNameOrId("words")
	if err != nil {
		t.Fatal(err)
	}
	record := core.NewRecord(collection)
	record.Set("owner", owner)
	record.Set("en", en)
	record.Set("tr", tr)
	record.Set("en_key", key(en))
	record.Set("state", WordState{En: en, Tr: tr, Sentence: "I miss home.", NextReviewDate: today(), Difficulty: 1})
	if err := f.app.Save(record); err != nil {
		t.Fatal(err)
	}
	view, err := wordAsView(record)
	if err != nil {
		t.Fatal(err)
	}
	return view
}

func (f routeFixture) completeStudy(t *testing.T) {
	t.Helper()
	record, progress, err := getProgress(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	progress.CompletedDay = today()
	if err := saveProgress(f.app, f.owner.Id, record, progress); err != nil {
		t.Fatal(err)
	}
}

func answerPayload(wordID, requestID, given string) map[string]any {
	return map[string]any{"wordId": wordID, "requestId": requestID, "direction": "en2tr", "given": given, "hint": false, "context": false, "contextIndex": 0}
}

func TestRoutesRequireLoginAndApprovedAccount(t *testing.T) {
	f := newRouteFixture(t)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/state", "", nil), http.StatusUnauthorized)
	registration := map[string]any{"email": "public@example.test", "password": "public-password-2026", "passwordConfirm": "public-password-2026"}
	requireStatus(t, f.request(t, "POST", "/api/collections/users/records", "", registration), http.StatusForbidden)
	login := f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": f.owner.GetString("username"), "password": "isolated-test-password-2026"})
	requireStatus(t, login, http.StatusOK)
	auth := decodeRoute[struct {
		Token  string `json:"token"`
		Record struct {
			ID string `json:"id"`
		} `json:"record"`
	}](t, login)
	if auth.Token == "" || auth.Record.ID != f.owner.Id {
		t.Fatal("Login did not authenticate the expected account")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/state", auth.Token, nil), http.StatusOK)
	requireStatus(t, f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": f.owner.Email(), "password": "wrong-password"}), http.StatusBadRequest)
}

func TestRoutesOwnerIsolationAndDuplicateWords(t *testing.T) {
	f := newRouteFixture(t)
	f.completeStudy(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek / kaçırmak")
	state := f.request(t, "GET", "/api/wordbox/state", f.otherToken, nil)
	requireStatus(t, state, http.StatusOK)
	if got := decodeRoute[stateResponse](t, state); len(got.Words) != 0 {
		t.Fatal("Other account saw owner words")
	}
	f.add(t, f.otherToken, "MISS", "özlemek")
	duplicate := f.request(t, "POST", "/api/wordbox/words", f.ownerToken, map[string]string{"en": " MISS ", "tr": "özlemek"})
	requireStatus(t, duplicate, http.StatusBadRequest)
	for _, attack := range []struct {
		method, path string
		body         any
	}{
		{"PATCH", "/api/wordbox/words/" + word.ID, map[string]string{"en": "changed", "tr": "değişti"}},
		{"DELETE", "/api/wordbox/words/" + word.ID, nil},
		{"GET", "/api/wordbox/words/" + word.ID + "/image", nil},
		{"POST", "/api/wordbox/extra/answer", answerPayload(word.ID, "cross-owner-request", "özlemek")},
		{"POST", "/api/wordbox/words/" + word.ID + "/learned", map[string]bool{"learned": true}},
		{"POST", "/api/wordbox/words/" + word.ID + "/context", nil},
	} {
		requireStatus(t, f.request(t, attack.method, attack.path, f.otherToken, attack.body), http.StatusNotFound)
	}
	response := f.request(t, "POST", "/api/wordbox/answer", f.otherToken, answerPayload(word.ID, "cross-owner-normal-request", "özlemek"))
	if response.Code < 400 {
		t.Fatal("Other owner answered a foreign word")
	}
	ownerState := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if len(ownerState.Words) != 1 || ownerState.Words[0].En != "miss" || ownerState.Words[0].Asked != 0 {
		t.Fatal("Cross-owner action mutated owner state")
	}
	direct := f.request(t, "PATCH", "/api/collections/words/records/"+word.ID, f.ownerToken, map[string]any{"state": map[string]int{"correct": 999}})
	requireStatus(t, direct, http.StatusForbidden)
}

func TestAIRoutesNeedConfiguredKey(t *testing.T) {
	t.Setenv("GEMINI_API_KEY", "")
	t.Setenv("OPENROUTER_API_KEY", "")
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	f.completeStudy(t)
	for _, route := range []struct {
		path string
		body any
	}{
		{"/api/wordbox/ai/word", map[string]string{"word": "miss"}},
		{"/api/wordbox/words/" + word.ID + "/context", nil},
	} {
		response := f.request(t, "POST", route.path, f.ownerToken, route.body)
		requireStatus(t, response, http.StatusServiceUnavailable)
		if got := decodeRoute[map[string]string](t, response); got["error"] != "AI özelliği için sunucuda Gemini veya OpenRouter API anahtarı ayarlanmamış." {
			t.Fatalf("Unexpected AI configuration error: %v", got)
		}
	}
}

func TestRoutesAnswerIdempotencyAndPersistence(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek / kaçırmak")
	input := answerPayload(word.ID, "idempotency-request-001", "özlemek")
	first := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	second := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	requireStatus(t, first, http.StatusOK)
	requireStatus(t, second, http.StatusOK)
	a, b := decodeRoute[AnswerOutcome](t, first), decodeRoute[AnswerOutcome](t, second)
	if !a.Correct || a.Update == nil || a.Update.Study.NewLimit != 6 || !reflect.DeepEqual(a, b) {
		t.Fatal("Repeated submission must return the original result")
	}
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if a.Update == nil || !reflect.DeepEqual(a.Update.Study, state.Study) || !reflect.DeepEqual(a.Update.Progress, state.Progress) || !reflect.DeepEqual(a.Update.Tomorrow, state.Tomorrow) || a.Update.WordEditingLocked != state.WordEditingLocked || !reflect.DeepEqual(a.Daily, state.DailyStats[0]) {
		t.Fatal("Compact answer update must match the full account state")
	}
	check := func() {
		_, words, days, progress, err := loadAll(f.app, f.owner.Id)
		if err != nil {
			t.Fatal(err)
		}
		if len(words) != 1 || words[0].Asked != 1 || words[0].Correct != 1 || len(days) != 1 || days[0].Correct != 1 || progress.Sequence != 1 {
			t.Fatalf("Duplicate changed state: words=%+v days=%+v progress=%+v", words, days, progress)
		}
		receipts, err := allRecords(f.app, "answer_receipts", f.owner.Id, "")
		if err != nil || len(receipts) != 1 {
			t.Fatalf("Receipt count %d, error %v", len(receipts), err)
		}
	}
	check()
	if err := f.app.ResetBootstrapState(); err != nil {
		t.Fatal(err)
	}
	if err := f.app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	check()
}

func routeSnapshot(t *testing.T, app core.App, owner string) []byte {
	t.Helper()
	dump := make(map[string][]*core.Record)
	for _, name := range []string{"words", "daily_stats", "progress", "answer_receipts"} {
		records, err := allRecords(app, name, owner, "id")
		if err != nil {
			t.Fatal(err)
		}
		dump[name] = records
	}
	encoded, err := json.Marshal(dump)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}

func TestRoutesExtraPracticeIsReadOnly(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek / kaçırmak")
	fresh := f.add(t, f.ownerToken, "visit", "ziyaret etmek")
	requireStatus(t, f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(word.ID, "establish-extra-word-001", "özlemek")), http.StatusOK)
	f.completeStudy(t)
	before := routeSnapshot(t, f.app, f.owner.Id)
	for _, given := range []string{"özlemek", "kaçırmak", "yanlış"} {
		input := answerPayload(word.ID, "extra-practice-repeat-001", given)
		input["hint"], input["context"] = true, false
		response := f.request(t, "POST", "/api/wordbox/extra/answer", f.ownerToken, input)
		requireStatus(t, response, http.StatusOK)
		result := decodeRoute[struct {
			Correct bool `json:"correct"`
		}](t, response)
		if result.Correct != (given != "yanlış") {
			t.Fatal("Extra evaluation wrong")
		}
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/extra/answer", f.ownerToken, answerPayload(fresh.ID, "extra-fresh-request-001", "ziyaret etmek")), http.StatusBadRequest)
	if after := routeSnapshot(t, f.app, f.owner.Id); !bytes.Equal(before, after) {
		t.Fatalf("Extra practice changed persistent data\nBefore %s\nAfter %s", before, after)
	}
}

func TestRoutesPrivateImages(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	f.completeStudy(t)
	png, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j7N8AAAAASUVORK5CYII=")
	if err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("image", "example.png")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = part.Write(png); err != nil {
		t.Fatal(err)
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest("POST", "/api/wordbox/words/"+word.ID+"/image", &body)
	request.Header.Set("Content-Type", writer.FormDataContentType())
	request.Header.Set("Authorization", f.ownerToken)
	response := httptest.NewRecorder()
	f.handler.ServeHTTP(response, request)
	requireStatus(t, response, http.StatusOK)
	stored := decodeRoute[map[string]string](t, response)
	collection, err := f.app.FindCollectionByNameOrId("words")
	if err != nil {
		t.Fatal(err)
	}
	directPath := "/api/files/" + collection.Id + "/" + word.ID + "/" + stored["image"]
	if direct := f.request(t, "GET", directPath, "", nil); direct.Code < 400 {
		t.Fatal("Protected image accessible without authentication")
	}
	path := "/api/wordbox/words/" + word.ID + "/image"
	image := f.request(t, "GET", path, f.ownerToken, nil)
	requireStatus(t, image, http.StatusOK)
	if !bytes.Equal(image.Body.Bytes(), png) || image.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("Authenticated image bytes/cache policy incorrect")
	}
	requireStatus(t, f.request(t, "GET", path, f.otherToken, nil), http.StatusNotFound)
	requireStatus(t, f.request(t, "GET", path, "", nil), http.StatusUnauthorized)
}

func TestRoutesConcurrentAnswerSubmissionsCountOnce(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	input, err := json.Marshal(answerPayload(word.ID, "concurrent-answer-request-001", "özlemek"))
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	responses := make(chan *httptest.ResponseRecorder, 6)
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			request := httptest.NewRequest("POST", "/api/wordbox/answer", bytes.NewReader(input))
			request.Header.Set("Authorization", f.ownerToken)
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			f.handler.ServeHTTP(response, request)
			responses <- response
		}()
	}
	wg.Wait()
	close(responses)
	for response := range responses {
		requireStatus(t, response, http.StatusOK)
	}
	_, words, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	if len(words) != 1 || words[0].Asked != 1 || len(days) != 1 || days[0].Correct != 1 || progress.Sequence != 1 {
		t.Fatal("Concurrent retries counted more than once")
	}
}

func TestRoutesDelayedContextPreservesAnswersAndRejectsRenamedWord(t *testing.T) {
	f := newRouteFixture(t)
	f.completeStudy(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek / kaçırmak")
	pack := &ContextPack{Version: 1, Word: "miss", Examples: []ContextExample{
		{Sentence: "I miss home.", Meanings: []string{"özlemek"}},
		{Sentence: "I miss the bus.", Meanings: []string{"kaçırmak"}},
	}}
	// Generation started with this word, then an answer arrived before AI did.
	response := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, answerPayload(word.ID, "answer-during-ai-001", "özlemek"))
	requireStatus(t, response, http.StatusOK)
	before := decodeRoute[AnswerOutcome](t, response)
	saved, err := saveGeneratedContext(f.app, f.owner.Id, word.ID, word.En, pack)
	if err != nil || saved == nil {
		t.Fatalf("Save delayed context: %v", err)
	}
	record, err := ownedWord(f.app, f.owner.Id, word.ID)
	if err != nil {
		t.Fatal(err)
	}
	current, err := loadWord(record)
	if err != nil {
		t.Fatal(err)
	}
	if current.Asked != 1 || current.Correct != 1 || current.DirectionReview.EnToTr.Asked != 1 || !reflect.DeepEqual(current.RecentAnswers, before.Word.RecentAnswers) {
		t.Fatal("AI completion overwrote the newer answer")
	}
	_, err = saveGeneratedContext(f.app, f.other.Id, word.ID, word.En, pack)
	if !errors.Is(err, errWordNotFound) {
		t.Fatal("Foreign owner saved context")
	}
	renamed := f.request(t, "PATCH", "/api/wordbox/words/"+word.ID, f.ownerToken, map[string]string{"en": "visit", "tr": "ziyaret etmek", "sentence": "I visit home."})
	requireStatus(t, renamed, http.StatusOK)
	_, err = saveGeneratedContext(f.app, f.owner.Id, word.ID, "miss", pack)
	if !errors.Is(err, errWordChanged) {
		t.Fatal("Delayed old-word context should be discarded after rename")
	}
	record, err = ownedWord(f.app, f.owner.Id, word.ID)
	if err != nil {
		t.Fatal(err)
	}
	current, err = loadWord(record)
	if err != nil {
		t.Fatal(err)
	}
	if current.En != "visit" || current.ContextPack != nil || current.Asked != 1 {
		t.Fatal("Rename/rejected AI changed answer history")
	}
}

func TestRoutesConcurrentEditingAndLearningPreserveAnswerCounts(t *testing.T) {
	f := newRouteFixture(t)
	f.completeStudy(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek / kaçırmak")
	type operation struct {
		method, path string
		body         any
	}
	operations := []operation{
		{"POST", "/api/wordbox/answer", answerPayload(word.ID, "mixed-write-answer-001", "özlemek")},
		{"POST", "/api/wordbox/answer", answerPayload(word.ID, "mixed-write-answer-002", "kaçırmak")},
		{"POST", "/api/wordbox/answer", answerPayload(word.ID, "mixed-write-answer-003", "yanlış")},
		{"PATCH", "/api/wordbox/words/" + word.ID, map[string]string{"en": "miss", "tr": "özlemek / kaçırmak", "sentence": "I miss my family."}},
		{"POST", "/api/wordbox/words/" + word.ID + "/learned", map[string]bool{"learned": true}},
		// These are legacy, independent answers. Issuing a shared turn here
		// would instead require rejecting all but one (covered in turn_test).
		{"GET", "/api/wordbox/state", nil},
	}
	var wg sync.WaitGroup
	responses := make(chan *httptest.ResponseRecorder, len(operations))
	for _, op := range operations {
		encoded, err := json.Marshal(op.body)
		if err != nil {
			t.Fatal(err)
		}
		wg.Add(1)
		go func(op operation, encoded []byte) {
			defer wg.Done()
			request := httptest.NewRequest(op.method, op.path, bytes.NewReader(encoded))
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Authorization", f.ownerToken)
			response := httptest.NewRecorder()
			f.handler.ServeHTTP(response, request)
			responses <- response
		}(op, encoded)
	}
	wg.Wait()
	close(responses)
	for response := range responses {
		requireStatus(t, response, http.StatusOK)
	}
	_, words, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	receipts, err := allRecords(f.app, "answer_receipts", f.owner.Id, "")
	if err != nil {
		t.Fatal(err)
	}
	paired := 0
	for _, receipt := range receipts {
		var result AnswerOutcome
		if err := receipt.UnmarshalJSONField("result", &result); err != nil {
			t.Fatal(err)
		}
		if result.PairedWrong {
			paired++
		}
	}
	if paired > 1 {
		t.Fatal("Only the first response may create a paired wrong")
	}
	if len(words) != 1 || words[0].Asked != 3+paired || words[0].Correct != 2 || words[0].Incorrect != 1+paired || progress.Sequence != 3+paired || len(days) != 1 || days[0].Correct != 2 || days[0].Incorrect != 1+paired {
		t.Fatalf("Concurrent mutation lost answers: words=%+v days=%+v progress=%+v", words, days, progress)
	}
	if words[0].Sentence != "I miss my family." {
		t.Fatal("Concurrent answers reverted the edited sentence")
	}
}

func TestNewWordPairedFailureReceiptIsIdempotent(t *testing.T) {
	f := newRouteFixture(t)
	word := f.add(t, f.ownerToken, "miss", "özlemek")
	input := answerPayload(word.ID, "paired-wrong-receipt-001", "unknown")
	first := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	requireStatus(t, first, http.StatusOK)
	again := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
	requireStatus(t, again, http.StatusOK)
	result := decodeRoute[AnswerOutcome](t, first)
	if !result.PairedWrong || !reflect.DeepEqual(result, decodeRoute[AnswerOutcome](t, again)) {
		t.Fatal("Paired failure receipt changed on retry")
	}
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if state.Progress.Sequence != 2 || state.DailyStats[0].Incorrect != 2 || state.Study.Introduced != 1 || state.Progress.HintEditSequence != 2 || !reflect.DeepEqual(result.Word, state.Words[0].WordState) {
		t.Fatal("Paired update, daily counts or hint permission is inconsistent")
	}
}

func TestDailyWordSlotsReplaceThreeKnownWords(t *testing.T) {
	f := newRouteFixture(t)
	for _, en := range []string{"escape", "garden", "bedroom", "agenda", "study", "ticket", "school", "street", "letter"} {
		f.add(t, f.ownerToken, en, "anlam")
	}
	opened, known := 0, 0
	for attempt := 0; attempt < 25; attempt++ {
		response := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "en2tr"})
		requireStatus(t, response, http.StatusOK)
		next := decodeRoute[struct {
			Question *Question
			Study    Study
		}](t, response)
		if next.Question == nil {
			if opened != 8 || known != 3 || next.Study.NewLimit != 8 || next.Study.Introduced != 8 {
				t.Fatalf("Finished after %d introductions and %d known words: %+v", opened, known, next.Study)
			}
			return
		}
		word := next.Question.Word
		input := answerPayload(word.ID, "daily-slot-test-"+word.ID+string(rune('a'+attempt)), word.Tr)
		if word.Asked == 0 {
			opened++
			if opened <= 3 {
				known++
			} else if opened == 4 {
				input["given"] = "yanlış"
			} else {
				input["hint"] = true
			}
		}
		response = f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, input)
		requireStatus(t, response, http.StatusOK)
		result := decodeRoute[AnswerOutcome](t, response)
		if result.Update.Study.NewLimit != 5+known || result.Update.Study.Introduced != opened {
			t.Fatalf("Expected %d / %d after %s: %+v", opened, 5+known, word.En, result.Update.Study)
		}
	}
	t.Fatal("Word practice did not finish")
}
