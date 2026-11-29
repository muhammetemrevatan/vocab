package main

import (
	"database/sql"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

var usernamePattern = regexp.MustCompile(`^[a-z][a-z0-9_]{2,31}$`)

func validUsername(value string) bool {
	if !usernamePattern.MatchString(value) {
		return false
	}
	switch value {
	case "admin", "administrator", "root", "support", "system":
		return false
	}
	return true
}

var avatarIDs = []string{"fox", "cat", "panda", "rabbit", "bear", "frog", "owl", "penguin", "lion", "koala"}

func validAvatar(id string) bool {
	for _, avatar := range avatarIDs {
		if avatar == id {
			return true
		}
	}
	return false
}

func registerAccountHooks(app core.App) {
	app.OnRecordUpdate("users").BindFunc(func(e *core.RecordEvent) error {
		previous := e.Record.Original().GetString("username")
		if previous != "" && previous != e.Record.GetString("username") {
			return errUsernameFixed
		}
		return e.Next()
	})
	app.OnRecordAuthWithPasswordRequest("users").BindFunc(func(e *core.RecordAuthWithPasswordRequestEvent) error {
		if e.Record != nil && strings.Contains(e.Identity, "@") && e.Record.GetString("role") != "admin" {
			_ = e.Record.ValidatePassword(e.Password)
			return e.BadRequestError("Failed to authenticate.", nil)
		}
		if e.Record != nil && e.Record.GetString("status") != "approved" {
			if !e.Record.ValidatePassword(e.Password) {
				return e.BadRequestError("Failed to authenticate.", nil)
			}
			return e.JSON(http.StatusForbidden, map[string]string{"code": "approval_required", "message": "Hesabın yönetici onayı bekliyor. Onaylandıktan sonra giriş yapabilirsin."})
		}
		return e.Next()
	})
}

func requireApproved(e *core.RequestEvent) error {
	if e.Auth == nil {
		return e.UnauthorizedError("", nil)
	}
	user, err := e.App.FindRecordById("users", e.Auth.Id)
	if err != nil {
		return e.UnauthorizedError("", nil)
	}
	if user.GetString("status") != "approved" {
		return e.ForbiddenError("Hesabın yönetici onayı bekliyor.", nil)
	}
	e.Auth = user
	return e.Next()
}

func requireAdmin(e *core.RequestEvent) error {
	if e.Auth == nil || e.Auth.GetString("role") != "admin" || e.Auth.GetString("status") != "approved" {
		return e.ForbiddenError("Bu işlem için yönetici yetkisi gerekiyor.", nil)
	}
	return e.Next()
}

type accountView struct {
	ID       string `json:"id"`
	Username string `json:"username"`
	Email    string `json:"email,omitempty"`
	Role     string `json:"role"`
	AvatarID string `json:"avatarId"`
}

func account(user *core.Record) accountView {
	view := accountView{ID: user.Id, Username: user.GetString("username"), Role: user.GetString("role"), AvatarID: user.GetString("avatar_id")}
	if view.Role == "admin" {
		view.Email = user.Email()
	}
	return view
}

func accountOptionsRoute(e *core.RequestEvent) error {
	count, err := e.App.CountRecords("starter_words")
	if err != nil {
		return err
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(200, map[string]any{"avatars": avatarIDs, "starterCount": count, "minimumPasswordLength": 12})
}

func registerAccountRoute(e *core.RequestEvent) error {
	var input struct {
		Username     string `json:"username"`
		Password     string `json:"password"`
		AvatarID     string `json:"avatarId"`
		StarterWords bool   `json:"starterWords"`
	}
	if decodeBody(e.Request, &input) != nil {
		return bad(e, "Geçersiz kayıt isteği.")
	}
	if len(input.Password) > 72 {
		return bad(e, "Şifre çok uzun. Daha kısa bir şifre seç.")
	}
	input.Username = strings.ToLower(strings.TrimSpace(input.Username))
	if !validUsername(input.Username) || utf8.RuneCountInString(input.Password) < 12 || !validAvatar(input.AvatarID) {
		return bad(e, "Geçerli bir kullanıcı adı, en az 12 karakterli şifre ve bir avatar seç.")
	}
	if input.StarterWords {
		count, err := e.App.CountRecords("starter_words")
		if err != nil {
			return err
		}
		if count == 0 {
			return e.JSON(503, map[string]string{"error": "Başlangıç kelime paketi henüz hazır değil."})
		}
	}
	userCollection, err := e.App.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	user := core.NewRecord(userCollection)
	user.Set("username", input.Username)
	user.SetPassword(input.Password)
	user.Set("avatar_id", input.AvatarID)
	user.Set("role", "user")
	user.Set("status", "pending")
	user.Set("starter_requested", input.StarterWords)
	err = e.App.RunInTransaction(func(tx core.App) error {
		existing, lookupErr := tx.FindFirstRecordByData("users", "username", input.Username)
		if existing != nil {
			return nil
		}
		if lookupErr != nil && !errors.Is(lookupErr, sql.ErrNoRows) {
			return lookupErr
		}
		return tx.Save(user)
	})
	if err != nil {
		return e.JSON(503, map[string]string{"error": "Kayıt isteği tamamlanamadı. Daha sonra yeniden dene."})
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	return e.JSON(http.StatusAccepted, map[string]string{"message": "Kayıt isteğin alındı. Hesabın varsa mevcut durumu değişmedi. Yönetici onayından sonra giriş yapabilirsin."})
}

func accountRoute(e *core.RequestEvent) error { return e.JSON(200, account(e.Auth)) }
func avatarRoute(e *core.RequestEvent) error {
	var input struct {
		AvatarID string `json:"avatarId"`
	}
	if decodeBody(e.Request, &input) != nil || !validAvatar(input.AvatarID) {
		return bad(e, "Sunulan avatarlardan birini seç.")
	}
	e.Auth.Set("avatar_id", input.AvatarID)
	if err := e.App.Save(e.Auth); err != nil {
		return err
	}
	return e.JSON(200, account(e.Auth))
}

func adminRequestsRoute(e *core.RequestEvent) error {
	page, _ := strconv.Atoi(e.Request.URL.Query().Get("page"))
	page = max(1, min(page, 100000))
	total, err := e.App.CountRecords("users", dbx.HashExp{"status": "pending"})
	if err != nil {
		return err
	}
	records, err := e.App.FindRecordsByFilter("users", "status = 'pending'", "created,id", 20, (page-1)*20)
	if err != nil {
		return err
	}
	type requestView struct {
		accountView
		Created      string `json:"created"`
		StarterWords bool   `json:"starterWords"`
	}
	items := make([]requestView, 0, len(records))
	for _, user := range records {
		items = append(items, requestView{account(user), user.GetString("created"), user.GetBool("starter_requested")})
	}
	return e.JSON(200, map[string]any{"items": items, "total": total, "page": page, "pageSize": 20})
}

func adminDecisionRoute(e *core.RequestEvent) error {
	approve := strings.HasSuffix(e.Request.URL.Path, "/approve")
	err := e.App.RunInTransaction(func(tx core.App) error {
		user, err := tx.FindRecordById("users", e.Request.PathValue("id"))
		if err != nil || user.GetString("status") != "pending" || user.GetString("role") == "admin" {
			return errWordNotFound
		}
		if !approve {
			return tx.Delete(user)
		}
		if user.GetBool("starter_requested") {
			templates, err := tx.FindAllRecords("starter_words")
			if err != nil {
				return err
			}
			if len(templates) == 0 {
				return errors.New("starter catalog unavailable")
			}
			words, err := tx.FindCollectionByNameOrId("words")
			if err != nil {
				return err
			}
			for _, template := range templates {
				word := core.NewRecord(words)
				en, tr := template.GetString("en"), template.GetString("tr")
				word.Set("owner", user.Id)
				word.Set("en", en)
				word.Set("tr", tr)
				word.Set("en_key", key(en))
				word.Set("state", WordState{ID: word.Id, En: en, Tr: tr})
				if err := tx.Save(word); err != nil {
					return err
				}
			}
		}
		user.Set("status", "approved")
		user.Set("starter_requested", false)
		return tx.Save(user)
	})
	if errors.Is(err, errWordNotFound) {
		return e.NotFoundError("Kayıt isteği bulunamadı.", nil)
	}
	if err != nil {
		return e.JSON(503, map[string]string{"error": "İstek işlenemedi. Hiçbir değişiklik kaydedilmedi."})
	}
	return e.JSON(200, map[string]bool{"ok": true})
}
