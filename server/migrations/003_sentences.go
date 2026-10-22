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
		words, err := app.FindCollectionByNameOrId("words")
		if err != nil {
			return err
		}
		sentences := ownerCollection("sentences", users.Id)
		sentences.ListRule, sentences.ViewRule = nil, nil
		sentences.Fields.Add(
			&core.RelationField{Name: "source_word", CollectionId: words.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
			&core.TextField{Name: "en", Required: true, Max: 800},
			&core.TextField{Name: "tr", Required: true, Max: 2000},
			&core.TextField{Name: "revision", Required: true, Max: 64},
			&core.BoolField{Name: "approved"},
			&core.JSONField{Name: "aliases", MaxSize: 1 << 16},
			&core.JSONField{Name: "state", MaxSize: 1 << 18},
		)
		sentences.AddIndex("idx_sentences_owner_source", true, "owner, source_word", "")
		if err := app.Save(sentences); err != nil {
			return err
		}
		for _, item := range []struct{ name, index string }{{"sentence_daily_stats", "day"}, {"sentence_progress", ""}, {"sentence_answer_receipts", "request_id"}} {
			c := ownerCollection(item.name, users.Id)
			if item.index == "day" {
				c.Fields.Add(&core.TextField{Name: "day", Required: true, Max: 10}, &core.JSONField{Name: "stats", MaxSize: 1 << 20})
			}
			if item.index == "" {
				c.Fields.Add(&core.JSONField{Name: "state", MaxSize: 1 << 16})
			}
			if item.index == "request_id" {
				c.Fields.Add(&core.TextField{Name: "request_id", Required: true, Max: 80}, &core.JSONField{Name: "result", MaxSize: 1 << 18})
			}
			fields := "owner"
			if item.index != "" {
				fields += ", " + item.index
			}
			c.AddIndex("idx_"+item.name+"_owner", true, fields, "")
			if err := app.Save(c); err != nil {
				return err
			}
		}
		return nil
	}, nil)
}
