package main

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

const accountTestPassword = "isolated-registration-password-2026"

func registerTestAccount(t *testing.T, f routeFixture, username string, starter bool) *core.Record {
	t.Helper()
	response := f.request(t, "POST", "/api/accounts/register", "", map[string]any{"username": username, "password": accountTestPassword, "avatarId": "panda", "starterWords": starter})
	requireStatus(t, response, 202)
	user, err := f.app.FindFirstRecordByData("users", "username", strings.ToLower(username))
	if err != nil {
		t.Fatal(err)
	}
	return user
}
func makeTestAdmin(t *testing.T, f routeFixture) {
	t.Helper()
	f.owner.Set("role", "admin")
	if err := f.app.Save(f.owner); err != nil {
		t.Fatal(err)
	}
}
func seedTestCatalog(t *testing.T, f routeFixture) {
	t.Helper()
	collection, err := f.app.FindCollectionByNameOrId("starter_words")
	if err != nil {
		t.Fatal(err)
	}
	for _, pair := range [][2]string{{"home", "ev"}, {"work", "çalışmak"}} {
		record := core.NewRecord(collection)
		record.Set("en", pair[0])
		record.Set("tr", pair[1])
		if err := f.app.Save(record); err != nil {
			t.Fatal(err)
		}
	}
}
func TestRegistrationPendingAuthenticationAndAPIProtection(t *testing.T) {
	f := newRouteFixture(t)
	user := registerTestAccount(t, f, "pending_user", false)
	if user.Email() != "" {
		t.Fatal("Username registration persisted an email")
	}
	if user.GetString("role") != "user" || user.GetString("status") != "pending" || !user.ValidatePassword(accountTestPassword) {
		t.Fatal("Registration privilege or password policy failed")
	}
	login := f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": user.GetString("username"), "password": accountTestPassword})
	requireStatus(t, login, 403)
	if !strings.Contains(login.Body.String(), "approval_required") || strings.Contains(login.Body.String(), `"token"`) {
		t.Fatal("Pending login issued credentials or lost approval notice")
	}
	invalid := f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": user.GetString("username"), "password": "wrong-password"})
	requireStatus(t, invalid, 400)
	if strings.Contains(invalid.Body.String(), "approval_required") {
		t.Fatal("Incorrect password revealed approval status")
	}
	token, err := user.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/api/wordbox/state", "/api/wordbox/account", "/api/wordbox/admin/requests"} {
		requireStatus(t, f.request(t, "GET", path, token, nil), 403)
	}
	requireStatus(t, f.request(t, "POST", "/api/collections/users/auth-refresh", token, nil), 403)
	requireStatus(t, f.request(t, "GET", "/api/collections/users/records/"+user.Id, token, nil), 404)
}
func TestAccountEndpointsRejectPrivilegeEscalationAndForeignAccess(t *testing.T) {
	f := newRouteFixture(t)
	pending := registerTestAccount(t, f, "waiting_user", false)
	for _, methodPath := range [][2]string{{"GET", "/api/wordbox/admin/requests"}, {"POST", "/api/wordbox/admin/requests/" + pending.Id + "/approve"}, {"POST", "/api/wordbox/admin/requests/" + pending.Id + "/reject"}} {
		requireStatus(t, f.request(t, methodPath[0], methodPath[1], "", nil), 401)
		requireStatus(t, f.request(t, methodPath[0], methodPath[1], f.otherToken, nil), 403)
	}
	requireStatus(t, f.request(t, "PATCH", "/api/collections/users/records/"+f.other.Id, f.otherToken, map[string]any{"role": "admin", "status": "approved", "avatar_id": "cat"}), 403)
	requireStatus(t, f.request(t, "GET", "/api/collections/users/records/"+f.owner.Id, f.otherToken, nil), 404)
	requireStatus(t, f.request(t, "GET", "/api/collections/starter_words/records", f.otherToken, nil), 403)
	requireStatus(t, f.request(t, "POST", "/api/collections/users/records", "", map[string]any{"email": "bypass@example.test", "password": accountTestPassword, "passwordConfirm": accountTestPassword, "role": "admin", "status": "approved"}), 403)
	requireStatus(t, f.request(t, "POST", "/api/accounts/register", "", map[string]any{"email": "admin-attempt@example.test", "password": accountTestPassword, "avatarId": "fox", "starterWords": false, "role": "admin"}), 400)
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/account/avatar", f.otherToken, map[string]any{"avatarId": "fox", "role": "admin"}), 400)
	requireStatus(t, f.request(t, "PATCH", "/api/wordbox/account/avatar", f.otherToken, map[string]any{"avatarId": "https://example.com/photo.svg"}), 400)
	makeTestAdmin(t, f)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/requests", f.ownerToken, nil), 200)
	f.owner.Set("role", "user")
	if err := f.app.Save(f.owner); err != nil {
		t.Fatal(err)
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/admin/requests", f.ownerToken, nil), 403)
}
func TestApprovalCopiesOnlyStarterDefinitionsAndKeepsOwnersIsolated(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	seedTestCatalog(t, f)
	original := grammarFixtureWord(t, f)
	pending := registerTestAccount(t, f, "approved_user", true)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+pending.Id+"/approve", f.ownerToken, map[string]any{}), 200)
	pending, err := f.app.FindRecordById("users", pending.Id)
	if err != nil {
		t.Fatal(err)
	}
	if pending.GetString("status") != "approved" || pending.GetString("role") != "user" {
		t.Fatal("Approval assigned invalid privilege")
	}
	token, err := pending.NewAuthToken()
	if err != nil {
		t.Fatal(err)
	}
	login := f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": pending.GetString("username"), "password": accountTestPassword})
	requireStatus(t, login, 200)
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", token, nil))
	if len(state.Words) != 2 || len(state.DailyStats) != 0 {
		t.Fatal("Starter definitions or clean history missing")
	}
	for _, word := range state.Words {
		if word.Asked != 0 || word.Correct != 0 || word.Incorrect != 0 || word.ID == original.ID || word.Image != "" {
			t.Fatal("Starter copied personal history/image/identity")
		}
	}
	for _, methodPath := range [][2]string{{"GET", "/api/wordbox/words/" + original.ID + "/image"}, {"PATCH", "/api/wordbox/words/" + original.ID}, {"DELETE", "/api/wordbox/words/" + original.ID}} {
		requireStatus(t, f.request(t, methodPath[0], methodPath[1], token, map[string]any{"en": "attack", "tr": "değişiklik"}), 404)
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+pending.Id+"/approve", f.ownerToken, map[string]any{}), 404)
	count, err := f.app.CountRecords("words", dbx.HashExp{"owner": pending.Id})
	if err != nil || count != 2 {
		t.Fatal("Repeated approval duplicated the starter pack")
	}
	blank := registerTestAccount(t, f, "blank_user", false)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+blank.Id+"/approve", f.ownerToken, nil), 200)
	count, err = f.app.CountRecords("words", dbx.HashExp{"owner": blank.Id})
	if err != nil || count != 0 {
		t.Fatal("Opt-out copied starter words")
	}
}
func TestRejectDeletesPendingAccountAndRelatedRecords(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	pending := registerTestAccount(t, f, "rejected_user", false)
	words, err := f.app.FindCollectionByNameOrId("words")
	if err != nil {
		t.Fatal(err)
	}
	record := core.NewRecord(words)
	record.Set("owner", pending.Id)
	record.Set("en", "private")
	record.Set("tr", "özel")
	record.Set("en_key", "private")
	record.Set("state", WordState{})
	if err := f.app.Save(record); err != nil {
		t.Fatal(err)
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+pending.Id+"/reject", f.ownerToken, nil), 200)
	if _, err := f.app.FindRecordById("users", pending.Id); err == nil {
		t.Fatal("Rejected identity retained")
	}
	if _, err := f.app.FindRecordById("words", record.Id); err == nil {
		t.Fatal("Rejected user's related data retained")
	}
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+f.owner.Id+"/reject", f.ownerToken, nil), 404)
	requireStatus(t, f.request(t, "POST", "/api/wordbox/admin/requests/"+f.other.Id+"/reject", f.ownerToken, nil), 404)
}
func TestDuplicateRegistrationDoesNotResetExistingAccount(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	requireStatus(t, f.request(t, "POST", "/api/accounts/register", "", map[string]any{"username": f.owner.GetString("username"), "password": "attacker-new-password-2026", "avatarId": "lion", "starterWords": false}), 202)
	owner, err := f.app.FindRecordById("users", f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	if owner.GetString("role") != "admin" || owner.GetString("status") != "approved" || !owner.ValidatePassword("isolated-test-password-2026") {
		t.Fatal("Duplicate registration changed existing account")
	}
	first := registerTestAccount(t, f, "vatanemre123", false)
	if first.GetString("role") != "user" {
		t.Fatal("Public signup can grant an initial-admin role from its username")
	}
}
func TestRegistrationValidationAvatarAndAdminPagination(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	for _, input := range []map[string]any{
		{"username": "1_invalid", "password": accountTestPassword, "avatarId": "cat"},
		{"username": "valid_user", "password": "short", "avatarId": "cat"},
		{"username": "valid_user", "password": strings.Repeat("x", 73), "avatarId": "cat"},
		{"username": "valid_user", "password": accountTestPassword, "avatarId": "../photo"},
	} {
		requireStatus(t, f.request(t, "POST", "/api/accounts/register", "", input), 400)
	}
	response := f.request(t, "PATCH", "/api/wordbox/account/avatar", f.otherToken, map[string]any{"avatarId": "owl"})
	requireStatus(t, response, 200)
	if got := decodeRoute[accountView](t, response); got.AvatarID != "owl" || got.ID != f.other.Id || got.Role != "user" {
		t.Fatal("Avatar response changed identity")
	}
	options := f.request(t, "GET", "/api/accounts/options", "", nil)
	requireStatus(t, options, 200)
	var metadata struct {
		Avatars      []string `json:"avatars"`
		StarterCount int      `json:"starterCount"`
	}
	if err := json.Unmarshal(options.Body.Bytes(), &metadata); err != nil || len(metadata.Avatars) != 10 {
		t.Fatal("Ten avatar choices missing")
	}
	list := f.request(t, "GET", "/api/wordbox/admin/requests?page=-1", f.ownerToken, nil)
	requireStatus(t, list, 200)
	var page struct {
		Page, PageSize int
		Items          []accountView
	}
	if err := json.Unmarshal(list.Body.Bytes(), &page); err != nil || page.Page != 1 || page.PageSize != 20 {
		t.Fatal("Bounded request pagination missing")
	}
}

func TestRegistrationRateLimitAndOperationsAdminIsolation(t *testing.T) {
	f := newRouteFixture(t)
	for _, path := range []string{"/api/collections", "/api/settings", "/api/collections/_superusers/records"} {
		requireStatus(t, f.request(t, "GET", path, f.otherToken, nil), 403)
	}
	for attempt := 0; attempt < 6; attempt++ {
		response := f.request(t, "POST", "/api/accounts/register", "", map[string]any{"username": f.owner.GetString("username"), "password": accountTestPassword, "avatarId": "fox", "starterWords": false})
		expected := 202
		if attempt == 5 {
			expected = 429
		}
		requireStatus(t, response, expected)
	}
}

func TestUsernameLoginPolicyAndEmailRegistrationRejection(t *testing.T) {
	f := newRouteFixture(t)
	settings := f.app.Settings()
	settings.RateLimits.Enabled = false
	if err := f.app.Save(settings); err != nil {
		t.Fatal(err)
	}
	registered := registerTestAccount(t, f, "New_Learner", false)
	if registered.GetString("username") != "new_learner" || registered.Email() != "" {
		t.Fatal("Username normalization or empty email policy failed")
	}
	for _, input := range []map[string]any{
		{"email": "person@example.test", "password": accountTestPassword, "avatarId": "fox"},
		{"username": "person@example.test", "password": accountTestPassword, "avatarId": "fox"},
		{"username": "admin", "password": accountTestPassword, "avatarId": "fox"},
		{"username": "valid_name", "password": accountTestPassword, "avatarId": "fox", "email": "person@example.test"},
	} {
		requireStatus(t, f.request(t, "POST", "/api/accounts/register", "", input), 400)
	}
	normalLogin := f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": "OWNER", "password": "isolated-test-password-2026"})
	requireStatus(t, normalLogin, 200)
	requireStatus(t, f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": f.owner.Email(), "password": "isolated-test-password-2026"}), 400)
	makeTestAdmin(t, f)
	requireStatus(t, f.request(t, "POST", "/api/collections/users/auth-with-password", "", map[string]string{"identity": f.owner.Email(), "password": "isolated-test-password-2026"}), 200)
	requireStatus(t, f.request(t, "POST", "/api/accounts/register", "", map[string]any{"username": "OwNeR", "password": accountTestPassword, "avatarId": "fox"}), 202)
	owner, err := f.app.FindRecordById("users", f.owner.Id)
	if err != nil || owner.GetString("role") != "admin" || !owner.ValidatePassword("isolated-test-password-2026") {
		t.Fatal("Case-insensitive duplicate username changed the admin")
	}
}
