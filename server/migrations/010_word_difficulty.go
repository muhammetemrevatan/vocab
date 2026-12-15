package migrations

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/muhammetemrevatan/vocab/server/internal/difficulty"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		zone, err := time.LoadLocation("Europe/Istanbul")
		if err != nil {
			return err
		}
		day := time.Now().In(zone).Format(time.DateOnly)
		return app.RunInTransaction(func(tx core.App) error {
			return rescoreWords(tx, day)
		})
	}, nil)
}

// Read bounded batches in primary key order. Patch just the derived value so
// history, unknown legacy fields, ownership and modification dates survive.
func rescoreWords(app core.App, day string) error {
	type track struct {
		FirstAttempts []difficulty.Attempt `json:"firstAttempts"`
	}
	type state struct {
		Difficulty float64 `json:"difficulty"`
		Directions struct {
			EnToTr track `json:"en2tr"`
			TrToEn track `json:"tr2en"`
		} `json:"directionReview"`
	}
	var cursor string
	var updated, missing int
	for {
		var rows []struct {
			ID    string `db:"id"`
			State []byte `db:"state"`
		}
		err := app.DB().NewQuery(`
			SELECT id, state FROM words
			WHERE id > {:cursor} AND json_extract(state, '$.asked') > 0
			ORDER BY id LIMIT 200`).Bind(dbx.Params{"cursor": cursor}).All(&rows)
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			break
		}
		for _, row := range rows {
			cursor = row.ID
			var word state
			if err := json.Unmarshal(row.State, &word); err != nil {
				return fmt.Errorf("read word history %s: %w", row.ID, err)
			}
			d := word.Directions
			score, ok := difficulty.Score(d.EnToTr.FirstAttempts, d.TrToEn.FirstAttempts, day)
			if !ok {
				missing++
				continue
			}
			if score == word.Difficulty {
				continue
			}
			_, err := app.DB().NewQuery(`
				UPDATE words SET state = json_set(state, '$.difficulty', {:score})
				WHERE id = {:id}`).Bind(dbx.Params{"score": score, "id": row.ID}).Execute()
			if err != nil {
				return fmt.Errorf("update word difficulty %s: %w", row.ID, err)
			}
			updated++
		}
	}
	app.Logger().Info("Word difficulty recalculated", "updated", updated, "withoutFirstAttempts", missing)
	return nil
}
