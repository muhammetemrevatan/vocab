package main

import (
	"bytes"
	"compress/gzip"
	"fmt"
	"net/http/httptest"
	"os"
	"sort"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func TestPerformanceProbe(t *testing.T) {
	if os.Getenv("VOCAB_PERF_PROBE") != "1" {
		t.Skip("Set VOCAB_PERF_PROBE=1 to run isolated performance measurements")
	}
	for _, size := range []int{300, 3000} {
		t.Run(fmt.Sprint(size), func(t *testing.T) {
			f := newRouteFixture(t)
			day := today()
			err := f.app.RunInTransaction(func(tx core.App) error {
				c, err := tx.FindCollectionByNameOrId("words")
				if err != nil {
					return err
				}
				for i := 0; i < size; i++ {
					en := fmt.Sprintf("auditword%05d", i)
					w := WordState{En: en, Tr: "örnek", Sentence: "This is a short example sentence.", NextReviewDate: day, Difficulty: 1, AddedAt: int64(i)}
					if i < 150 {
						w.Asked = 4
						w.Correct = 3
						w.Incorrect = 1
						w.FirstStudyDate = addDays(day, -7)
						ensureDirections(&w, day, 0)
						for _, name := range []string{"en2tr", "tr2en"} {
							d := direction(&w, name)
							d.Asked = 2
							d.Correct = 1
							d.Established = true
							d.StartedDate = addDays(day, -7)
							d.NextReviewDate = addDays(day, 2)
							if i < 75 {
								d.NextReviewDate = day
							}
							for h := 1; h <= 3; h++ {
								d.FirstAttempts = append(d.FirstAttempts, FirstAttempt{Date: addDays(day, -h), Result: "correct"})
							}
						}
					}
					r := core.NewRecord(c)
					r.Set("owner", f.owner.Id)
					r.Set("en", en)
					r.Set("tr", w.Tr)
					r.Set("en_key", en)
					r.Set("state", w)
					if err := tx.Save(r); err != nil {
						return err
					}
				}
				dc, err := tx.FindCollectionByNameOrId("daily_stats")
				if err != nil {
					return err
				}
				for i := 1; i <= 365; i++ {
					r := core.NewRecord(dc)
					d := addDays(day, -i)
					r.Set("owner", f.owner.Id)
					r.Set("day", d)
					r.Set("stats", DailyStats{Date: d, Correct: 20, Incorrect: 5})
					if err := tx.Save(r); err != nil {
						return err
					}
				}
				return nil
			})
			if err != nil {
				t.Fatal(err)
			}
			median := func(values []time.Duration) float64 {
				sort.Slice(values, func(i, j int) bool { return values[i] < values[j] })
				return float64(values[len(values)/2].Microseconds()) / 1000
			}
			var stateTimes, nextTimes, answerTimes []time.Duration
			var stateBody []byte
			for i := 0; i < 6; i++ {
				start := time.Now()
				state := f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil)
				elapsed := time.Since(start)
				requireStatus(t, state, 200)
				if i > 0 {
					stateTimes = append(stateTimes, elapsed)
				}
				stateBody = state.Body.Bytes()
				start = time.Now()
				next := f.request(t, "POST", "/api/wordbox/next", f.ownerToken, map[string]string{"direction": "mixed"})
				elapsed = time.Since(start)
				requireStatus(t, next, 200)
				if i > 0 {
					nextTimes = append(nextTimes, elapsed)
				}
				q := decodeRoute[struct {
					Question *Question `json:"question"`
				}](t, next).Question
				if q == nil {
					t.Fatal("No probe question")
				}
				given := q.Word.Tr
				if q.Direction == "tr2en" {
					given = q.Word.En
				}
				start = time.Now()
				answer := f.request(t, "POST", "/api/wordbox/answer", f.ownerToken, map[string]any{"requestId": fmt.Sprintf("isolated-performance-answer-%05d", i), "wordId": q.Word.ID, "direction": q.Direction, "given": given})
				elapsed = time.Since(start)
				requireStatus(t, answer, 200)
				if i > 0 {
					answerTimes = append(answerTimes, elapsed)
				}
			}
			var compressed bytes.Buffer
			z := gzip.NewWriter(&compressed)
			_, _ = z.Write(stateBody)
			_ = z.Close()
			t.Logf("SYNTHETIC words=%d studied=150 due=75 history_days=365 warm_median_ms state=%.2f next=%.2f answer=%.2f payload_bytes=%d gzip_bytes=%d", size, median(stateTimes), median(nextTimes), median(answerTimes), len(stateBody), compressed.Len())
			var plan []struct {
				Detail string `db:"detail"`
			}
			if err := f.app.DB().NewQuery("EXPLAIN QUERY PLAN SELECT * FROM words WHERE owner={:owner} ORDER BY created LIMIT 10000").Bind(dbx.Params{"owner": f.owner.Id}).All(&plan); err != nil {
				t.Fatal(err)
			}
			for _, row := range plan {
				t.Log("WORDS QUERY PLAN:", row.Detail)
			}
			request := httptest.NewRequest("GET", "/api/wordbox/state", nil)
			request.Header.Set("Authorization", f.ownerToken)
			request.Header.Set("Accept-Encoding", "gzip")
			response := httptest.NewRecorder()
			f.handler.ServeHTTP(response, request)
			t.Logf("LOCAL API headers cache=%q content_encoding=%q", response.Header().Get("Cache-Control"), response.Header().Get("Content-Encoding"))
		})
	}
}
