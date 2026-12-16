package main

import (
	"context"
	"database/sql"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func traceQueries(t *testing.T, app core.App) func() []string {
	t.Helper()
	var mu sync.Mutex
	var statements []string
	for _, builder := range []dbx.Builder{app.ConcurrentDB(), app.NonconcurrentDB()} {
		db, ok := builder.(*dbx.DB)
		if !ok {
			t.Fatal("Unexpected database builder")
		}
		previous := db.QueryLogFunc
		db.QueryLogFunc = func(ctx context.Context, duration time.Duration, statement string, rows *sql.Rows, err error) {
			mu.Lock()
			statements = append(statements, strings.ToLower(strings.NewReplacer("`", "", "\"", "").Replace(statement)))
			mu.Unlock()
			if previous != nil {
				previous(ctx, duration, statement, rows, err)
			}
		}
		t.Cleanup(func() { db.QueryLogFunc = previous })
	}
	return func() []string { mu.Lock(); defer mu.Unlock(); return append([]string(nil), statements...) }
}
func TestSchedulingSkipsHistoricalDailyReads(t *testing.T) {
	f := newRouteFixture(t)
	f.add(t, f.ownerToken, "sample", "örnek")
	if err := seedPhrases(f.app, f.owner.Id); err != nil {
		t.Fatal(err)
	}
	queries := traceQueries(t, f.app)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"}), 200)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/phrases/next", f.ownerToken, map[string]string{"direction": "mixed"}), 200)
	var progressReads int
	for _, statement := range queries() {
		if strings.Contains(statement, "from daily_stats") || strings.Contains(statement, "from phrase_daily_stats") {
			t.Fatalf("Scheduling unnecessarily read history: %s", statement)
		}
		if strings.Contains(statement, "select progress.* from progress") {
			progressReads++
		}
	}
	if progressReads != 1 {
		t.Fatalf("Expected one word-progress read, got %d", progressReads)
	}
}
func TestFullStatePreservesDecodedWordsImagesHistoryAndSummaries(t *testing.T) {
	f := newRouteFixture(t)
	f.add(t, f.ownerToken, "sample", "örnek")
	f.add(t, f.ownerToken, "second", "ikinci")
	records, words, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	expectedWords := make([]wordView, 0, len(records))
	for _, record := range records {
		view, err := wordAsView(record)
		if err != nil {
			t.Fatal(err)
		}
		expectedWords = append(expectedWords, view)
	}
	day := today()
	expected := stateResponse{Rules: practiceRules(), Practice: &WordPractice{Remaining: 5}, SpeechEnabled: speechConfigured(), Words: expectedWords, DailyStats: days, Progress: progress, Study: studyFor(words, days, day), Tomorrow: tomorrowSummary(words, days, day), WordEditingLocked: studyIncomplete(words, days, progress, day)}
	response := f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil)
	requireStatus(t, response, 200)
	if !reflect.DeepEqual(expected, decodeRoute[stateResponse](t, response)) {
		t.Fatal("Full-state wire contract changed")
	}
	records[0].Set("image", "synthetic_preview.png")
	views := wordViews(records, words)
	if views[0].Image != "synthetic_preview.png" || !reflect.DeepEqual(views[0].WordState, words[0]) {
		t.Fatal("Image metadata or decoded state was lost")
	}
}
func TestSentenceStateReadsSourcesOnceAndStillRejectsStalePairs(t *testing.T) {
	f := newRouteFixture(t)
	source := sentenceFixtureWord(t, f, "home")
	approveSentence(t, f, source.ID, "Evdeyim.")
	queries := traceQueries(t, f.app)
	response := f.request(t, "GET", "/api/wordbox/sentences/state", f.ownerToken, nil)
	requireStatus(t, response, 200)
	sourceReads := 0
	for _, statement := range queries() {
		if strings.Contains(statement, "select words.* from words") {
			sourceReads++
		}
	}
	if sourceReads != 1 {
		t.Fatalf("Expected one source read, got %d", sourceReads)
	}
	state := decodeRoute[struct {
		Data       stateResponse       `json:"data"`
		Candidates []sentenceCandidate `json:"candidates"`
	}](t, response)
	if len(state.Data.Words) != 1 || len(state.Candidates) != 1 || !state.Candidates[0].Approved {
		t.Fatal("Approved pair disappeared")
	}
	_, err := updateOwnedWord(f.app, f.owner.Id, source.ID, func(_ core.App, _ *core.Record, w *WordState) error {
		w.Sentence = "I am at work."
		w.SentenceTr = ""
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	response = f.request(t, "GET", "/api/wordbox/sentences/state", f.ownerToken, nil)
	requireStatus(t, response, 200)
	state = decodeRoute[struct {
		Data       stateResponse       `json:"data"`
		Candidates []sentenceCandidate `json:"candidates"`
	}](t, response)
	if len(state.Data.Words) != 0 || state.Candidates[0].Approved {
		t.Fatal("Stale reference became eligible after source edit")
	}
}
func TestCreatedOrderingIndexesAvoidTemporarySorting(t *testing.T) {
	f := newRouteFixture(t)
	for _, table := range []string{"words", "phrases", "sentences", "grammar_sessions"} {
		var rows []struct {
			Detail string `db:"detail"`
		}
		query := "EXPLAIN QUERY PLAN SELECT * FROM " + table + " WHERE owner = {:owner} ORDER BY created DESC LIMIT 10000"
		if err := f.app.DB().NewQuery(query).Bind(dbx.Params{"owner": f.owner.Id}).All(&rows); err != nil {
			t.Fatal(err)
		}
		used := false
		for _, row := range rows {
			if strings.Contains(row.Detail, "TEMP B-TREE") {
				t.Fatalf("%s still sorts: %s", table, row.Detail)
			}
			used = used || strings.Contains(row.Detail, "idx_"+table+"_owner_created")
		}
		if !used {
			t.Fatalf("%s did not use its owner/created index: %+v", table, rows)
		}
	}
}

func TestGrammarReceiptsUseOwnerRequestIndexes(t *testing.T) {
	f := newRouteFixture(t)
	for _, table := range []string{"grammar_sessions", "grammar_answer_receipts"} {
		var rows []struct {
			Detail string `db:"detail"`
		}
		query := "EXPLAIN QUERY PLAN SELECT * FROM " + table + " WHERE owner = {:owner} AND request_id = {:request} LIMIT 1"
		if err := f.app.DB().NewQuery(query).Bind(dbx.Params{"owner": f.owner.Id, "request": "index-probe-request-0001"}).All(&rows); err != nil {
			t.Fatal(err)
		}
		used := false
		for _, row := range rows {
			used = used || strings.Contains(row.Detail, "idx_"+table+"_request")
		}
		if !used {
			t.Fatalf("%s receipt query did not use its owner/request index: %+v", table, rows)
		}
	}
}

func TestPendingAccountsUseStatusOrderingIndex(t *testing.T) {
	f := newRouteFixture(t)
	var rows []struct {
		Detail string `db:"detail"`
	}
	if err := f.app.DB().NewQuery("EXPLAIN QUERY PLAN SELECT * FROM users WHERE status = 'pending' ORDER BY created,id LIMIT 20").All(&rows); err != nil {
		t.Fatal(err)
	}
	used := false
	for _, row := range rows {
		if strings.Contains(row.Detail, "TEMP B-TREE") {
			t.Fatal("Pending accounts require a temporary sort:", row.Detail)
		}
		used = used || strings.Contains(row.Detail, "idx_users_status_created")
	}
	if !used {
		t.Fatal("Pending account listing did not use its index")
	}
}
