package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		for _, name := range []string{"words", "phrases", "sentences", "grammar_sessions"} {
			collection, err := app.FindCollectionByNameOrId(name)
			if err != nil {
				return err
			}
			collection.AddIndex("idx_"+name+"_owner_created", false, "owner, created", "")
			if err := app.Save(collection); err != nil {
				return err
			}
		}
		return nil
	}, nil)
}
