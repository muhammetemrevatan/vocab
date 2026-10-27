package main

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type managedAccountView struct {
	accountView
	Created            string `json:"created"`
	Updated            string `json:"updated"`
	SessionInvalidated bool   `json:"sessionInvalidated,omitempty"`
}

func managedAccount(user *core.Record) managedAccountView {
	return managedAccountView{accountView: account(user), Created: user.GetString("created"), Updated: user.GetString("updated")}
}

var errLastAdmin = errors.New("last approved admin")
var errAdminRequired = errors.New("approved admin required")
var errAccountChanged = errors.New("account changed")
var errUsernameTaken = errors.New("username unavailable")

func adminUsersRoute(e *core.RequestEvent) error {
	role := e.Request.URL.Query().Get("role")
	if role != "" && role != "all" && role != "admin" && role != "user" {
		return bad(e, "Geçerli bir hesap rolü seç.")
	}
	search := strings.ToLower(strings.TrimSpace(e.Request.URL.Query().Get("search")))
	if len(search) > 32 {
		return bad(e, "Arama en fazla 32 karakter olabilir.")
	}
	conditions := []dbx.Expression{dbx.HashExp{"status": "approved"}}
	if role == "admin" || role == "user" {
		conditions = append(conditions, dbx.HashExp{"role": role})
	}
	if search != "" {
		conditions = append(conditions, dbx.NewExp("instr(username, {:search}) > 0", dbx.Params{"search": search}))
	}
	where := dbx.And(conditions...)
	total, err := e.App.CountRecords("users", where)
	if err != nil {
		return err
	}
	page, _ := strconv.Atoi(e.Request.URL.Query().Get("page"))
	page = max(1, min(page, max(1, int((total+19)/20))))
	records := []*core.Record{}
	err = e.App.RecordQuery("users").AndWhere(where).OrderBy("role ASC", "username ASC", "id ASC").Limit(20).Offset(int64((page - 1) * 20)).All(&records)
	if err != nil {
		return err
	}
	items := make([]managedAccountView, 0, len(records))
	for _, user := range records {
		items = append(items, managedAccount(user))
	}
	admins, err := e.App.CountRecords("users", dbx.HashExp{"status": "approved", "role": "admin"})
	if err != nil {
		return err
	}
	return e.JSON(200, map[string]any{"items": items, "total": total, "page": page, "pageSize": 20, "adminCount": admins})
}

func adminUpdateUserRoute(e *core.RequestEvent) error {
	var input struct {
		Username        string `json:"username"`
		Role            string `json:"role"`
		AvatarID        string `json:"avatarId"`
		ExpectedUpdated string `json:"expectedUpdated"`
	}
	if decodeBody(e.Request, &input) != nil {
		return bad(e, "Geçersiz hesap düzenleme isteği.")
	}
	input.Username = strings.ToLower(strings.TrimSpace(input.Username))
	if !usernamePattern.MatchString(input.Username) || (input.Role != "admin" && input.Role != "user") || !validAvatar(input.AvatarID) || input.ExpectedUpdated == "" || len(input.ExpectedUpdated) > 50 {
		return bad(e, "Kullanıcı adı, rol ve avatar seçimini kontrol et.")
	}
	var view managedAccountView
	err := e.App.RunInTransaction(func(tx core.App) error {
		actor, err := tx.FindRecordById("users", e.Auth.Id)
		if err != nil || actor.GetString("role") != "admin" || actor.GetString("status") != "approved" {
			return errAdminRequired
		}
		user, err := tx.FindRecordById("users", e.Request.PathValue("id"))
		if err != nil || user.GetString("status") != "approved" {
			return errWordNotFound
		}
		if user.GetString("updated") != input.ExpectedUpdated {
			return errAccountChanged
		}
		if input.Username != user.GetString("username") && !validUsername(input.Username) {
			return errUsernameTaken
		}
		existing, err := tx.FindFirstRecordByData("users", "username", input.Username)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if existing != nil && existing.Id != user.Id {
			return errUsernameTaken
		}
		previousEmail := user.Email()
		if user.GetString("role") == "admin" && input.Role == "user" {
			count, err := tx.CountRecords("users", dbx.HashExp{"role": "admin", "status": "approved"})
			if err != nil {
				return err
			}
			if count <= 1 {
				return errLastAdmin
			}
			user.SetEmail("")
			user.SetVerified(false)
		}
		user.Set("username", input.Username)
		user.Set("role", input.Role)
		user.Set("avatar_id", input.AvatarID)
		if err := tx.Save(user); err != nil {
			return err
		}
		view = managedAccount(user)
		view.SessionInvalidated = previousEmail != user.Email()
		return nil
	})
	switch {
	case errors.Is(err, errAdminRequired):
		return e.ForbiddenError("Bu işlem için yönetici yetkisi gerekiyor.", nil)
	case errors.Is(err, errWordNotFound):
		return e.NotFoundError("Onaylı hesap bulunamadı.", nil)
	case errors.Is(err, errLastAdmin):
		return e.JSON(http.StatusConflict, map[string]string{"error": "Son yöneticinin admin yetkisi kaldırılamaz. Önce başka bir kullanıcıyı admin yap."})
	case errors.Is(err, errAccountChanged):
		return e.JSON(http.StatusConflict, map[string]string{"error": "Hesap bu sırada değişti. Listeyi yenileyip tekrar düzenle."})
	case errors.Is(err, errUsernameTaken):
		return e.JSON(http.StatusConflict, map[string]string{"error": "Bu kullanıcı adı kullanılamıyor."})
	case err != nil:
		return e.JSON(503, map[string]string{"error": "Hesap güncellenemedi. Hiçbir değişiklik kaydedilmedi."})
	}
	return e.JSON(200, view)
}
