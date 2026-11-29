package main

import (
	"strings"
	"testing"
)

func TestChangePasswordRequiresCurrentPasswordAndRevokesSessions(t *testing.T) {
	f := newRouteFixture(t)
	const path = "/api/wordbox/account/password"
	const old = "isolated-test-password-2026"
	const next = "isolated-new-password-2026"
	input := map[string]any{"currentPassword": old, "newPassword": next}
	requireStatus(t, f.request(t, "POST", path, "", input), 401)
	requireStatus(t, f.request(t, "POST", path, f.otherToken, map[string]any{"currentPassword": "wrong", "newPassword": next}), 400)
	requireStatus(t, f.request(t, "POST", path, f.otherToken, map[string]any{"currentPassword": old, "newPassword": strings.Repeat("ş", 37)}), 400)
	requireStatus(t, f.request(t, "POST", path, f.otherToken, map[string]any{"currentPassword": old, "newPassword": old}), 400)
	requireStatus(t, f.request(t, "POST", path, f.otherToken, input), 200)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/account", f.otherToken, nil), 401)
	requireStatus(t, f.request(t, "GET", "/api/wordbox/account", f.ownerToken, nil), 200)
	const signIn = "/api/collections/users/auth-with-password"
	requireStatus(t, f.request(t, "POST", signIn, "", map[string]any{"identity": "other", "password": old}), 400)
	requireStatus(t, f.request(t, "POST", signIn, "", map[string]any{"identity": "other", "password": next}), 200)
}

func TestPasswordRecoveryRequestsArePrivateAndDoNotChangeAccountAccess(t *testing.T) {
	f := newRouteFixture(t)
	makeTestAdmin(t, f)
	registerTestAccount(t, f, "pending_reader", false)
	studied := f.add(t, f.otherToken, "home", "ev")
	f.add(t, f.otherToken, "book", "kitap")
	f.add(t, f.ownerToken, "private", "özel")
	record, err := ownedWord(f.app, f.other.Id, studied.ID)
	if err != nil {
		t.Fatal(err)
	}
	record.Set("state", WordState{En: "home", Tr: "ev", Asked: 2, LastAskedDate: "2026-01-03"})
	if err = f.app.Save(record); err != nil {
		t.Fatal(err)
	}

	const intake = "/api/accounts/password-recovery"
	const admin = "/api/wordbox/admin/password-recovery"
	send := func(name string) string {
		response := f.request(t, "POST", intake, "", map[string]any{
			"username": name, "studiedCount": 0, "lastStudyDay": "2026-01-02",
		})
		requireStatus(t, response, 202)
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("Recovery response can be cached")
		}
		return response.Body.String()
	}
	ack := send(" OTHER ")
	if send("unknown_user") != ack || send("pending_reader") != ack || send("other") != ack {
		t.Fatal("Public acknowledgement differs by account status")
	}
	requireStatus(t, f.request(t, "GET", admin, "", nil), 401)
	requireStatus(t, f.request(t, "GET", admin, f.otherToken, nil), 403)
	requireStatus(t, f.request(t, "GET", "/api/collections/password_recovery_requests/records", f.otherToken, nil), 403)
	list := func() []recoveryRequestView {
		response := f.request(t, "GET", admin, f.ownerToken, nil)
		requireStatus(t, response, 200)
		return decodeRoute[struct{ Items []recoveryRequestView }](t, response).Items
	}
	items := list()
	if len(items) != 1 {
		t.Fatalf("Expected a single open request, got %+v", items)
	}
	item := items[0]
	if item.Username != "other" || item.StudiedCount == nil || *item.StudiedCount != 0 ||
		item.LastStudyDay != "2026-01-02" || item.RecordedCount != 1 || item.RecordedLastStudyDay != "2026-01-03" {
		t.Fatalf("Unexpected recovery review data: %+v", item)
	}
	closePath := admin + "/" + item.ID + "/close"
	requireStatus(t, f.request(t, "POST", closePath, f.otherToken, nil), 403)
	requireStatus(t, f.request(t, "POST", closePath, f.ownerToken, nil), 200)
	if len(list()) != 0 {
		t.Fatal("Closed recovery request is still listed")
	}
	requireStatus(t, f.request(t, "GET", "/api/wordbox/account", f.otherToken, nil), 200)
}
