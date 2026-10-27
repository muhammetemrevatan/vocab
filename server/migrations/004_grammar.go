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
		for _, item := range []struct {
			name, field string
			size        int64
		}{
			{"grammar_sessions", "state", 1 << 20},
			{"grammar_answer_receipts", "result", 1 << 16},
		} {
			c := ownerCollection(item.name, users.Id)
			c.ListRule, c.ViewRule = nil, nil
			c.Fields.Add(&core.TextField{Name: "request_id", Required: true, Max: 80}, &core.JSONField{Name: item.field, MaxSize: item.size})
			c.AddIndex("idx_"+item.name+"_request", true, "owner, request_id", "")
			if err := app.Save(c); err != nil {
				return err
			}
		}
		return nil
	}, nil)
}
