package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		phrases := ownerCollection("phrases", users.Id)
		phrases.Fields.Add(
			&core.TextField{Name: "en_key", Required: true, Max: 800},
			&core.TextField{Name: "en", Required: true, Max: 800},
			&core.TextField{Name: "tr", Required: true, Max: 2000},
			&core.JSONField{Name: "state", MaxSize: 1 << 18},
		)
		phrases.AddIndex("idx_phrases_owner_en", true, "owner, en_key", "")
		if err := app.Save(phrases); err != nil {
			return err
		}
		days := ownerCollection("phrase_daily_stats", users.Id)
		days.Fields.Add(&core.TextField{Name: "day", Required: true, Max: 10}, &core.JSONField{Name: "stats", MaxSize: 1 << 20})
		days.AddIndex("idx_phrase_daily_owner_day", true, "owner, day", "")
		if err := app.Save(days); err != nil {
			return err
		}
		progress := ownerCollection("phrase_progress", users.Id)
		progress.Fields.Add(&core.JSONField{Name: "state", MaxSize: 1 << 16})
		progress.AddIndex("idx_phrase_progress_owner", true, "owner", "")
		if err := app.Save(progress); err != nil {
			return err
		}
		receipts := ownerCollection("phrase_answer_receipts", users.Id)
		receipts.Fields.Add(&core.TextField{Name: "request_id", Required: true, Max: 80}, &core.JSONField{Name: "result", MaxSize: 1 << 18})
		receipts.AddIndex("idx_phrase_receipts_owner_request", true, "owner, request_id", "")
		return app.Save(receipts)
	}, nil)
}
