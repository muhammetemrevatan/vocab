package migrations

import (
	"strings"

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
			if email, ok := users.Fields.GetByName("email").(*core.EmailField); ok {
				email.Required = false
			}
			users.Fields.Add(&core.TextField{Name: "username", Required: true, Min: 3, Max: 32, Pattern: "^[a-z][a-z0-9_]{2,31}$"})
			users.AddIndex("idx_users_username", true, "username COLLATE NOCASE", "username != ''")
			users.PasswordAuth.IdentityFields = []string{"username", "email"}
			if err := tx.Save(users); err != nil {
				return err
			}
			records, err := tx.FindAllRecords(users)
			if err != nil {
				return err
			}
			for _, user := range records {
				username := "member_" + strings.ToLower(user.Id)
				if user.GetString("role") == "admin" && user.Email() == "vatanemre123@gmail.com" {
					username = "vatanemre123"
				}
				user.Set("username", username)
				if user.GetString("role") != "admin" {
					user.SetEmail("")
					user.SetVerified(false)
				}
				if err := tx.Save(user); err != nil {
					return err
				}
			}
			return nil
		})
	}, nil)
}
