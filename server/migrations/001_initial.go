package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func ownerCollection(name, userID string) *core.Collection {
	collection := core.NewBaseCollection(name)
	collection.ListRule = types.Pointer("owner = @request.auth.id")
	collection.ViewRule = types.Pointer("owner = @request.auth.id")
	// All writes go through authenticated application routes so the client cannot
	// replace another device's answer history with a stale copy.
	collection.CreateRule = nil
	collection.UpdateRule = nil
	collection.DeleteRule = nil
	collection.Fields.Add(&core.RelationField{
		Name: "owner", CollectionId: userID, Required: true, MaxSelect: 1,
	})
	collection.Fields.Add(
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)
	return collection
}

func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			users = core.NewAuthCollection("users")
		}
		users.ListRule = types.Pointer("id = @request.auth.id")
		users.ViewRule = types.Pointer("id = @request.auth.id")
		users.CreateRule = nil // invitation by the administrator only
		users.UpdateRule = types.Pointer("id = @request.auth.id")
		users.DeleteRule = nil
		if err := app.Save(users); err != nil {
			return err
		}

		words := ownerCollection("words", users.Id)
		words.Fields.Add(
			&core.TextField{Name: "en_key", Required: true, Max: 100},
			&core.TextField{Name: "en", Required: true, Max: 100},
			&core.TextField{Name: "tr", Required: true, Max: 800},
			&core.TextField{Name: "legacy_id", Max: 100},
			&core.JSONField{Name: "state", MaxSize: 1 << 18},
			&core.FileField{Name: "image", MaxSize: 5 << 20, MimeTypes: []string{"image/jpeg", "image/png", "image/webp"}, Protected: true},
		)
		words.AddIndex("idx_words_owner_en", true, "owner, en_key", "")
		words.AddIndex("idx_words_owner_legacy", true, "owner, legacy_id", "legacy_id != ''")
		if err := app.Save(words); err != nil {
			return err
		}

		days := ownerCollection("daily_stats", users.Id)
		days.Fields.Add(&core.TextField{Name: "day", Required: true, Max: 10}, &core.JSONField{Name: "stats", MaxSize: 1 << 20})
		days.AddIndex("idx_daily_owner_day", true, "owner, day", "")
		if err := app.Save(days); err != nil {
			return err
		}

		progress := ownerCollection("progress", users.Id)
		progress.Fields.Add(&core.JSONField{Name: "state", MaxSize: 1 << 16})
		progress.AddIndex("idx_progress_owner", true, "owner", "")
		if err := app.Save(progress); err != nil {
			return err
		}

		receipts := ownerCollection("answer_receipts", users.Id)
		receipts.Fields.Add(&core.TextField{Name: "request_id", Required: true, Max: 80}, &core.JSONField{Name: "result", MaxSize: 1 << 18})
		receipts.AddIndex("idx_receipt_owner_request", true, "owner, request_id", "")
		return app.Save(receipts)
	}, nil)
}
