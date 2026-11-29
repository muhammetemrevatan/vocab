package main

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
)

func TestAccountMigrationBootstrapsOnlyPreexistingAdminAndSnapshotsDefinitions(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	defer app.ResetBootstrapState()
	registerAccountHooks(app)
	var previous core.MigrationsList
	for _, migration := range core.AppMigrations.Items() {
		if migration.File < "006_accounts.go" {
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
	admin := core.NewRecord(users)
	admin.SetEmail("vatanemre123@gmail.com")
	admin.SetPassword(accountTestPassword)
	if err := app.Save(admin); err != nil {
		t.Fatal(err)
	}
	regular := core.NewRecord(users)
	regular.SetEmail("legacy@example.test")
	regular.SetPassword(accountTestPassword)
	if err := app.Save(regular); err != nil {
		t.Fatal(err)
	}
	words, err := app.FindCollectionByNameOrId("words")
	if err != nil {
		t.Fatal(err)
	}
	for _, owner := range []string{admin.Id, regular.Id} {
		word := core.NewRecord(words)
		word.Set("owner", owner)
		word.Set("en", "home")
		word.Set("tr", "ev")
		word.Set("en_key", "home")
		word.Set("state", WordState{Asked: 99, Correct: 80})
		if err := app.Save(word); err != nil {
			t.Fatal(err)
		}
	}
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	admin, err = app.FindRecordById("users", admin.Id)
	if err != nil {
		t.Fatal(err)
	}
	regular, err = app.FindRecordById("users", regular.Id)
	if err != nil {
		t.Fatal(err)
	}
	if admin.GetString("role") != "admin" || admin.GetString("status") != "approved" || regular.GetString("role") != "user" || regular.GetString("status") != "approved" {
		t.Fatal("Legacy account upgrade assigned wrong roles/status")
	}
	if admin.Email() != "vatanemre123@gmail.com" || admin.GetString("username") != "vatanemre123" || regular.Email() != "" || regular.GetString("username") != "member_"+regular.Id {
		t.Fatal("Username migration failed to retain admin email or clear regular email")
	}
	if !regular.ValidatePassword(accountTestPassword) {
		t.Fatal("Username migration changed regular credentials")
	}
	if !admin.ValidatePassword(accountTestPassword) {
		t.Fatal("Migration changed existing password")
	}
	templates, err := app.FindAllRecords("starter_words")
	if err != nil {
		t.Fatal(err)
	}
	if len(templates) != 1 || templates[0].GetString("en") != "home" || templates[0].GetString("tr") != "ev" {
		t.Fatal("Catalog mixed owners or missed definitions")
	}
	if templates[0].Get("state") != nil || templates[0].Get("owner") != nil {
		t.Fatal("Catalog copied private ownership/history")
	}

	regular.Set("role", "admin")
	if err := app.Save(regular); err != nil {
		t.Fatal(err)
	}
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	persisted, err := app.FindRecordById("users", regular.Id)
	if err != nil || persisted.GetString("role") != "admin" {
		t.Fatal("A later deployment reset a manually assigned admin role")
	}
	source, err := app.FindFirstRecordByData("words", "owner", regular.Id)
	if err != nil {
		t.Fatal(err)
	}
	state, err := loadWord(source)
	if err != nil || state.Asked != 99 || state.Correct != 80 {
		t.Fatal("Username migration changed legacy study history")
	}
	count, err := app.CountRecords("starter_words")
	if err != nil || count != 1 {
		t.Fatal("Repeated startup duplicated starter catalog")
	}
}
