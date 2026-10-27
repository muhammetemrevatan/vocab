package main

import (
	"fmt"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type managedAccountsPage struct {
	Items      []managedAccountView `json:"items"`
	Total      int                  `json:"total"`
	Page       int                  `json:"page"`
	PageSize   int                  `json:"pageSize"`
	AdminCount int                  `json:"adminCount"`
}

func accountEditInput(t *testing.T, f routeFixture, id, role string) map[string]any {
	t.Helper()
	user, err := f.app.FindRecordById("users", id)
	if err != nil {
		t.Fatal(err)
	}
	return map[string]any{"username": user.GetString("username"), "role": role, "avatarId": user.GetString("avatar_id"), "expectedUpdated": user.GetString("updated")}
}
func TestManagedAccountsRequireAdminAndKeepPendingSeparate(t *testing.T) {
	f := newRouteFixture(t)
	input := accountEditInput(t, f, f.other.Id, "admin")
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users", "", nil), 401)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users", f.otherToken, nil), 403)
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.otherToken, input), 403)
	makeTestAdmin(t, f)
	requireStatus(t, f.request(t, "GET", "/api/collections", f.ownerToken, nil), 403)
	requireStatus(t, f.request(t, "PATCH", "/api/collections/users/records/"+f.other.Id, f.ownerToken, map[string]any{"role": "admin"}), 403)
	pending := registerTestAccount(t, f, "pending_member", false)
	list := f.request(t, "GET", "/api/wordbox/admin/users", f.ownerToken, nil)
	requireStatus(t, list, 200)
	if strings.Contains(list.Body.String(), pending.Id) || strings.Contains(list.Body.String(), f.other.Email()) || strings.Contains(list.Body.String(), "tokenKey") || strings.Contains(list.Body.String(), "password") {
		t.Fatal("Member list exposed a pending user, regular email or secret")
	}
	got := decodeRoute[managedAccountsPage](t, list)
	if got.Total != 2 || len(got.Items) != 2 || got.AdminCount != 1 || got.PageSize != 20 {
		t.Fatalf("Invalid member page: %+v", got)
	}
	if list.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("Private admin list can be cached")
	}
	for _, item := range got.Items {
		if item.Updated == "" {
			t.Fatal("Missing optimistic concurrency version")
		}
	}
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+pending.Id, f.ownerToken, accountEditInput(t, f, pending.Id, "admin")), 404)
}
func TestManagedAccountRoleAndIdentityEditingPreservesStudyAndCredentials(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	word := f.add(t, f.otherToken, "private", "özel")
	input := accountEditInput(t, f, f.other.Id, "admin")
	input["username"] = "new_member"
	input["avatarId"] = "owl"
	response := f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, input)
	requireStatus(t, response, 200)
	changed := decodeRoute[managedAccountView](t, response)
	if changed.Username != "new_member" || changed.Role != "admin" || changed.AvatarID != "owl" {
		t.Fatal("Requested account changes missing")
	}
	user, err := f.app.FindRecordById("users", f.other.Id)
	if err != nil || !user.ValidatePassword("isolated-test-password-2026") || user.GetString("status") != "approved" {
		t.Fatal("Editing changed credentials or approval")
	}
	if _, err := ownedWord(f.app, f.other.Id, word.ID); err != nil {
		t.Fatal("Editing changed word ownership")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users", f.otherToken, nil), 200)
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, accountEditInput(t, f, f.other.Id, "user")), 200)
	user, err = f.app.FindRecordById("users", f.other.Id)
	if err != nil || user.Email() != "" || user.GetString("role") != "user" {
		t.Fatal("Demotion failed to remove email or privilege")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users", f.otherToken, nil), 401)
	freshToken, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users", freshToken, nil), 403)
	if err := f.app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	user, err = f.app.FindRecordById("users", f.other.Id)
	if err != nil || user.GetString("username") != "new_member" || user.GetString("role") != "user" {
		t.Fatal("Deployment changed manually edited account")
	}
}
func TestManagedAccountLastAdminStaleAndFieldProtection(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	input := accountEditInput(t, f, f.owner.Id, "user")
	input["username"] = "changed_owner"
	input["avatarId"] = "cat"
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.owner.Id, f.ownerToken, input), 409)
	owner, err := f.app.FindRecordById("users", f.owner.Id)
	if err != nil || owner.GetString("role") != "admin" || owner.GetString("username") != "owner" || owner.GetString("avatar_id") != "fox" || owner.Email() == "" {
		t.Fatal("Last-admin rejection partially changed the account")
	}
	input = accountEditInput(t, f, f.other.Id, "user")
	input["expectedUpdated"] = "stale-version"
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, input), 409)
	for _, field := range []string{"password", "email", "status", "owner", "id"} {
		input = accountEditInput(t, f, f.other.Id, "user")
		input[field] = "unexpected"
		requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, input), 400)
	}
	input = accountEditInput(t, f, f.other.Id, "user")
	input["username"] = "OWNER"
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, input), 409)
	input = accountEditInput(t, f, f.other.Id, "superuser")
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.ownerToken, input), 400)
}
func TestManagedAccountListingFiltersSearchAndPagination(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	users, err := f.app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 23; i++ {
		user := core.NewRecord(users)
		user.Set("username", fmt.Sprintf("learner_%02d", i))
		user.Set("status", "approved")
		user.Set("role", "user")
		user.Set("avatar_id", "cat")
		user.SetPassword("test-listing-password-2026")
		if err := f.app.Save(user); err != nil {
			t.Fatal(err)
		}
	}
	first := decodeRoute[managedAccountsPage](t, f.request(t, "GET", "/api/wordbox/admin/users", f.ownerToken, nil))
	second := decodeRoute[managedAccountsPage](t, f.request(t, "GET", "/api/wordbox/admin/users?page=2", f.ownerToken, nil))
	if first.Total != 25 || len(first.Items) != 20 || len(second.Items) != 5 || second.Page != 2 {
		t.Fatal("Member pagination exceeded twenty or lost members")
	}
	admins := decodeRoute[managedAccountsPage](t, f.request(t, "GET", "/api/wordbox/admin/users?role=admin", f.ownerToken, nil))
	if admins.Total != 1 || admins.Items[0].ID != f.owner.Id {
		t.Fatal("Admin filter includes regular users")
	}
	found := decodeRoute[managedAccountsPage](t, f.request(t, "GET", "/api/wordbox/admin/users?search="+url.QueryEscape("LEARNER_02"), f.ownerToken, nil))
	if found.Total != 1 || found.Items[0].Username != "learner_02" {
		t.Fatal("Username search or total disagrees")
	}
	injected := decodeRoute[managedAccountsPage](t, f.request(t, "GET", "/api/wordbox/admin/users?search="+url.QueryEscape("' OR 1=1--"), f.ownerToken, nil))
	if injected.Total != 0 {
		t.Fatal("Search escaped parameter binding")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/users?role=superuser", f.ownerToken, nil), 400)
	var plan []struct {
		Detail string `db:"detail"`
	}
	if err := f.app.DB().NewQuery("EXPLAIN QUERY PLAN SELECT * FROM users WHERE status='approved' ORDER BY role,username,id LIMIT 20").All(&plan); err != nil {
		t.Fatal(err)
	}
	used := false
	for _, row := range plan {
		used = used || strings.Contains(row.Detail, "idx_users_status_role_username")
		if strings.Contains(row.Detail, "TEMP B-TREE") {
			t.Fatal("Member listing requires a temporary sort")
		}
	}
	if !used {
		t.Fatal("Member ordering index missing")
	}
}
func TestConcurrentAdminSelfDemotionsKeepOneApprovedAdmin(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	f.other.Set("role", "admin")
	if err := f.app.Save(f.other); err != nil {
		t.Fatal(err)
	}
	left, right := accountEditInput(t, f, f.owner.Id, "user"), accountEditInput(t, f, f.other.Id, "user")
	results := make(chan *httptest.ResponseRecorder, 2)
	start := make(chan struct{})
	go func() {
		<-start
		results <- f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.owner.Id, f.ownerToken, left)
	}()
	go func() {
		<-start
		results <- f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.other.Id, f.otherToken, right)
	}()
	close(start)
	successes := 0
	for range 2 {
		response := <-results
		if response.Code == 200 {
			successes++
		} else if response.Code != 403 && response.Code != 409 {
			t.Fatalf("Unexpected concurrent response %d: %s", response.Code, response.Body.String())
		}
	}
	count, err := f.app.CountRecords("users", dbx.HashExp{"role": "admin", "status": "approved"})
	if err != nil || count != 1 || successes != 1 {
		t.Fatalf("Last-admin invariant failed: %d admins, %d changes: %v", count, successes, err)
	}
}

func TestManagedAccountSelfDemotionReportsRevokedSession(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	f.other.Set("role", "admin")
	if err := f.app.Save(f.other); err != nil {
		t.Fatal(err)
	}
	response := f.request(t, "PATCH", "/api/wordbox/admin/users/"+f.owner.Id, f.ownerToken, accountEditInput(t, f, f.owner.Id, "user"))
	requireStatus(t, response, 200)
	view := decodeRoute[managedAccountView](t, response)
	if !view.SessionInvalidated || view.Email != "" || view.Role != "user" {
		t.Fatal("Self-demotion failed to report email removal and token invalidation")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/account", f.ownerToken, nil), 401)
}
