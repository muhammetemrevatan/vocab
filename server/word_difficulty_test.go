package main

import (
	"fmt"
	"reflect"
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestWordDifficultyRetriesDoNotHideFirstMiss(t *testing.T) {
	day := "2026-10-12"
	word := establishedWord(day)
	progress := Progress{}
	for i := -3; i < 0; i++ {
		date := addDays(day, i)
		applyWordAnswer(&word, &DailyStats{Date: date}, &progress, "en2tr", "özlemek", false, false, 0, date)
	}
	daily := DailyStats{Date: day}
	first := applyWordAnswer(&word, &daily, &progress, "en2tr", "wrong", false, false, 0, day)
	if !first.First || first.Word.Difficulty != 2.7 {
		t.Fatalf("first miss: %v", first.Word.Difficulty)
	}
	for i := 0; i < 25; i++ {
		retry := applyWordAnswer(&word, &daily, &progress, "en2tr", "özlemek", false, false, 0, day)
		if retry.First || retry.Word.Difficulty != 2.7 || word.Difficulty != 2.7 {
			t.Fatalf("retry %d changed difficulty", i)
		}
	}
	if daily.Correct != 25 || daily.Incorrect != 1 || word.DirectionReview.EnToTr.NextReviewDate != addDays(day, 1) {
		t.Fatal("daily counts or next review changed")
	}
	tomorrow := addDays(day, 1)
	out := applyWordAnswer(&word, &DailyStats{Date: tomorrow}, &progress, "en2tr", "özlemek", false, false, 0, tomorrow)
	if !out.First || out.Word.Difficulty != 2.2 {
		t.Fatalf("next day: %v", out.Word.Difficulty)
	}
}

func TestWordDifficultyMigration(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	var previous core.MigrationsList
	for _, migration := range core.AppMigrations.Items() {
		if migration.File < "010_word_difficulty.go" {
			previous.Add(migration)
		}
	}
	if _, err := core.NewMigrationsRunner(app, previous).Up(); err != nil {
		t.Fatal(err)
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	collection, err := app.FindCollectionByNameOrId("words")
	if err != nil {
		t.Fatal(err)
	}
	type expected struct {
		state          map[string]any
		owner, updated string
	}
	want := map[string]expected{}
	err = app.RunInTransaction(func(tx core.App) error {
		for i := 0; i < 2; i++ {
			user := core.NewRecord(users)
			user.Set("username", fmt.Sprintf("learner_%d", i))
			user.Set("role", "user")
			user.Set("status", "approved")
			user.Set("avatar_id", "fox")
			user.SetPassword("isolated-test-password-2026")
			if err := tx.Save(user); err != nil {
				return err
			}
			for j := 0; j < 110; j++ {
				record := core.NewRecord(collection)
				name := fmt.Sprintf("example%d", j)
				record.Set("owner", user.Id)
				record.Set("en_key", name)
				record.Set("en", name)
				record.Set("tr", "örnek")
				state := map[string]any{
					"asked": 4, "difficulty": 1.9, "correct": 2, "nextReviewDate": "2026-10-14",
					"legacyExtra": "preserve this", "recentAnswers": []AnswerHistory{{Correct: true, Date: "2026-10-12"}},
				}
				score := 1.9
				if j == 0 {
					state["asked"] = 0
				} else if j > 1 {
					first := FirstAttempt{Date: "2026-10-12", Result: "wrong", Learning: true}
					if i == 1 {
						first.Result = "correct"
					}
					track := DirectionState{FirstAttempts: []FirstAttempt{first}, ReviewStage: 2}
					state["directionReview"] = DirectionReview{Version: 1, EnToTr: track, TrToEn: track}
					score = []float64{4.2, 1.8}[i]
				}
				record.Set("state", state)
				if err := tx.Save(record); err != nil {
					return err
				}
				var saved map[string]any
				if err := record.UnmarshalJSONField("state", &saved); err != nil {
					return err
				}
				saved["difficulty"] = score
				want[record.Id] = expected{saved, user.Id, record.GetString("updated")}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for pass := 0; pass < 2; pass++ {
		if err := app.RunAllMigrations(); err != nil {
			t.Fatal(err)
		}
		records, err := app.FindAllRecords("words")
		if err != nil {
			t.Fatal(err)
		}
		if len(records) != len(want) {
			t.Fatal("word count changed")
		}
		for _, record := range records {
			var got map[string]any
			if err := record.UnmarshalJSONField("state", &got); err != nil {
				t.Fatal(err)
			}
			exp := want[record.Id]
			if !reflect.DeepEqual(exp.state, got) || record.GetString("owner") != exp.owner || record.GetString("updated") != exp.updated {
				t.Fatalf("pass %d: word %s changed unexpectedly: got %v, wanted %v", pass, record.Id, got, exp.state)
			}
		}
	}
}
