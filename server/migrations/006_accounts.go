package migrations

import (
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(func(app core.App) error {
		return app.RunInTransaction(func(tx core.App) error {
			users, err := tx.FindCollectionByNameOrId("users")
			if err != nil {
				return err
			}
			users.Fields.Add(
				&core.SelectField{Name: "role", Values: []string{"user", "admin"}, Required: true, MaxSelect: 1},
				&core.SelectField{Name: "status", Values: []string{"pending", "approved"}, Required: true, MaxSelect: 1},
				&core.SelectField{Name: "avatar_id", Values: []string{"fox", "cat", "panda", "rabbit", "bear", "frog", "owl", "penguin", "lion", "koala"}, Required: true, MaxSelect: 1},
				&core.BoolField{Name: "starter_requested"},
				&core.AutodateField{Name: "created", OnCreate: true},
				&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
			)
			users.CreateRule, users.UpdateRule, users.DeleteRule = nil, nil, nil
			users.ListRule = types.Pointer("id = @request.auth.id && @request.auth.status = 'approved'")
			users.ViewRule = users.ListRule
			users.AuthRule = types.Pointer("status = 'approved'")
			users.PasswordAuth.Enabled = true
			users.OAuth2.Enabled, users.OTP.Enabled = false, false
			users.AddIndex("idx_users_status_created", false, "status, created, id", "")
			if err := tx.Save(users); err != nil {
				return err
			}
			existing, err := tx.FindAllRecords(users)
			if err != nil {
				return err
			}
			adminID := ""
			for _, user := range existing {
				user.Set("role", "user")
				user.Set("status", "approved")
				user.Set("avatar_id", "fox")
				if user.Email() == "vatanemre123@gmail.com" {
					user.Set("role", "admin")
					adminID = user.Id
				}
				if err := tx.Save(user); err != nil {
					return err
				}
			}
			collections, err := tx.FindAllCollections()
			if err != nil {
				return err
			}
			for _, collection := range collections {
				if owner, ok := collection.Fields.GetByName("owner").(*core.RelationField); ok && owner.CollectionId == users.Id {
					owner.CascadeDelete = true
					if collection.ListRule != nil {
						collection.ListRule = types.Pointer("owner = @request.auth.id && @request.auth.status = 'approved'")
					}
					if collection.ViewRule != nil {
						collection.ViewRule = types.Pointer("owner = @request.auth.id && @request.auth.status = 'approved'")
					}
					if err := tx.Save(collection); err != nil {
						return err
					}
				}
			}
			catalog := core.NewBaseCollection("starter_words")
			catalog.Fields.Add(&core.TextField{Name: "en", Required: true, Max: 100}, &core.TextField{Name: "tr", Required: true, Max: 800})
			catalog.AddIndex("idx_starter_en", true, "en", "")
			if err := tx.Save(catalog); err != nil {
				return err
			}
			if adminID != "" {
				words, err := tx.FindAllRecords("words", dbx.HashExp{"owner": adminID})
				if err != nil {
					return err
				}
				for _, word := range words {
					item := core.NewRecord(catalog)
					item.Set("en", word.GetString("en"))
					item.Set("tr", word.GetString("tr"))
					if err := tx.Save(item); err != nil {
						return err
					}
				}
			}
			settings := tx.Settings()
			settings.RateLimits.Enabled = true
			settings.RateLimits.Rules = append(settings.RateLimits.Rules,
				core.RateLimitRule{Label: "/api/accounts/register", MaxRequests: 5, Duration: 900},
				core.RateLimitRule{Label: "/api/collections/users/auth-with-password", MaxRequests: 20, Duration: 60},
			)
			return tx.Save(settings)
		})
	}, nil)
}
