package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		return app.RunInTransaction(func(tx core.App) error {
			users, err := tx.FindCollectionByNameOrId("users")
			if err != nil {
				return err
			}
			requests := core.NewBaseCollection("password_recovery_requests")
			minimum, maximum := float64(0), float64(10000000)
			requests.Fields.Add(
				&core.RelationField{Name: "owner", CollectionId: users.Id, Required: true, MaxSelect: 1, CascadeDelete: true},
				&core.NumberField{Name: "studied_count", OnlyInt: true, Min: &minimum, Max: &maximum},
				&core.BoolField{Name: "count_provided"},
				&core.TextField{Name: "last_study_day", Max: 10},
				&core.BoolField{Name: "closed"},
				&core.AutodateField{Name: "created", OnCreate: true},
			)
			requests.AddIndex("idx_recovery_created", false, "created", "")
			requests.AddIndex("idx_recovery_open", false, "closed, created, id", "")
			requests.AddIndex("idx_recovery_owner_created", false, "owner, created", "")
			if err := tx.Save(requests); err != nil {
				return err
			}
			settings := tx.Settings()
			settings.RateLimits.Rules = append(settings.RateLimits.Rules,
				core.RateLimitRule{Label: "/api/accounts/password-recovery", MaxRequests: 5, Duration: 900},
				core.RateLimitRule{Label: "/api/wordbox/account/password", MaxRequests: 5, Duration: 900},
			)
			return tx.Save(settings)
		})
	}, nil)
}
