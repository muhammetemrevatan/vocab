package main

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

var errCurrentPassword = errors.New("current password did not match")
var errSamePassword = errors.New("new password must differ")
var errPasswordSessionChanged = errors.New("password session changed")

func changePasswordRoute(e *core.RequestEvent) error {
	var input struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if decodeBody(e.Request, &input) != nil || input.CurrentPassword == "" || len(input.CurrentPassword) > 72 {
		return bad(e, "Mevcut şifreni kontrol et.")
	}
	if len(input.NewPassword) > 72 || utf8.RuneCountInString(input.NewPassword) < 12 {
		return bad(e, "Yeni şifre en az 12 karakter ve en fazla 72 UTF-8 baytı olmalıdır.")
	}
	err := e.App.RunInTransaction(func(tx core.App) error {
		user, err := tx.FindRecordById("users", e.Auth.Id)
		if err != nil || user.GetString("status") != "approved" || user.TokenKey() != e.Auth.TokenKey() {
			return errPasswordSessionChanged
		}
		if !user.ValidatePassword(input.CurrentPassword) {
			return errCurrentPassword
		}
		if input.NewPassword == input.CurrentPassword {
			return errSamePassword
		}
		user.SetPassword(input.NewPassword)
		user.RefreshTokenKey()
		return tx.Save(user)
	})
	switch {
	case errors.Is(err, errPasswordSessionChanged):
		return e.UnauthorizedError("", nil)
	case errors.Is(err, errCurrentPassword):
		return bad(e, "Mevcut şifren eşleşmedi.")
	case errors.Is(err, errSamePassword):
		return bad(e, "Yeni şifre mevcut şifrenden farklı olmalıdır.")
	case err != nil:
		return e.JSON(503, map[string]string{"error": "Şifre değiştirilemedi. Daha sonra yeniden dene."})
	}
	return e.JSON(200, map[string]bool{"ok": true})
}

const recoveryCollection = "password_recovery_requests"
const recoveryDateTimeLayout = "2006-01-02 15:04:05.000Z"

func recoveryCutoff(age time.Duration) string {
	return time.Now().UTC().Add(-age).Format(recoveryDateTimeLayout)
}

func requestPasswordRecoveryRoute(e *core.RequestEvent) error {
	e.Response.Header().Set("Cache-Control", "no-store")
	var input struct {
		Username     string `json:"username"`
		StudiedCount *int   `json:"studiedCount"`
		LastStudyDay string `json:"lastStudyDay"`
	}
	if decodeBody(e.Request, &input) != nil {
		return bad(e, "Geçersiz şifre yenileme isteği.")
	}
	input.Username = strings.ToLower(strings.TrimSpace(input.Username))
	if !usernamePattern.MatchString(input.Username) ||
		(input.StudiedCount != nil && (*input.StudiedCount < 0 || *input.StudiedCount > 10000000)) ||
		(input.LastStudyDay != "" && (!validDate(input.LastStudyDay) || input.LastStudyDay > today())) {
		return bad(e, "Kullanıcı adını ve çalışma bilgilerini kontrol et.")
	}
	err := e.App.RunInTransaction(func(tx core.App) error {
		user, err := tx.FindFirstRecordByData("users", "username", input.Username)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && user.GetString("status") != "approved") {
			return nil
		}
		if err != nil {
			return err
		}
		recent, err := tx.CountRecords(recoveryCollection, dbx.HashExp{"owner": user.Id}, dbx.NewExp("created >= {:cutoff}", dbx.Params{"cutoff": recoveryCutoff(15 * time.Minute)}))
		if err != nil || recent > 0 {
			return err
		}
		collection, err := tx.FindCollectionByNameOrId(recoveryCollection)
		if err != nil {
			return err
		}
		request := core.NewRecord(collection)
		request.Set("owner", user.Id)
		request.Set("last_study_day", input.LastStudyDay)
		if input.StudiedCount != nil {
			request.Set("count_provided", true)
			request.Set("studied_count", *input.StudiedCount)
		}
		return tx.Save(request)
	})
	if err != nil {
		return e.JSON(503, map[string]string{"error": "Şifre yenileme isteği gönderilemedi. Daha sonra yeniden dene."})
	}
	return e.JSON(http.StatusAccepted, map[string]string{"message": "Bilgiler gönderildi. Talebin takibi için yöneticinle iletişime geç."})
}

type recoveryRequestView struct {
	ID                   string `db:"id" json:"id"`
	Username             string `db:"username" json:"username"`
	Created              string `db:"created" json:"created"`
	StudiedCount         *int   `db:"studied_count" json:"studiedCount"`
	LastStudyDay         string `db:"last_study_day" json:"lastStudyDay"`
	RecordedCount        int    `db:"recorded_count" json:"recordedCount"`
	RecordedLastStudyDay string `db:"recorded_last_study_day" json:"recordedLastStudyDay"`
}

func adminPasswordRecoveryRoute(e *core.RequestEvent) error {
	const pageSize = 20
	cutoff := recoveryCutoff(30 * 24 * time.Hour)
	total, err := e.App.CountRecords(recoveryCollection, dbx.HashExp{"closed": false}, dbx.NewExp("created >= {:cutoff}", dbx.Params{"cutoff": cutoff}))
	if err != nil {
		return err
	}
	page, _ := strconv.Atoi(e.Request.URL.Query().Get("page"))
	page = max(1, min(page, max(1, int((total+pageSize-1)/pageSize))))
	items := []recoveryRequestView{}
	err = e.App.DB().NewQuery(`
		SELECT request.id, account.username, request.created,
			CASE WHEN request.count_provided THEN request.studied_count END AS studied_count,
			request.last_study_day,
			(SELECT count(*) FROM words WHERE owner = request.owner AND json_extract(state, '$.asked') > 0) AS recorded_count,
			(SELECT coalesce(max(json_extract(state, '$.lastAskedDate')), '') FROM words WHERE owner = request.owner) AS recorded_last_study_day
		FROM password_recovery_requests AS request
		JOIN users AS account ON account.id = request.owner
		WHERE request.closed = 0 AND request.created >= {:cutoff}
		ORDER BY request.created DESC, request.id DESC
		LIMIT {:limit} OFFSET {:offset}
	`).Bind(dbx.Params{"cutoff": cutoff, "limit": pageSize, "offset": (page - 1) * pageSize}).All(&items)
	if err != nil {
		return err
	}
	return e.JSON(200, map[string]any{"items": items, "total": total, "page": page, "pageSize": pageSize})
}

func closePasswordRecoveryRoute(e *core.RequestEvent) error {
	err := e.App.RunInTransaction(func(tx core.App) error {
		actor, err := tx.FindRecordById("users", e.Auth.Id)
		if err != nil || actor.GetString("status") != "approved" || actor.GetString("role") != "admin" {
			return errAdminRequired
		}
		request, err := tx.FindRecordById(recoveryCollection, e.Request.PathValue("id"))
		if err != nil {
			return err
		}
		request.Set("closed", true)
		return tx.Save(request)
	})
	switch {
	case errors.Is(err, errAdminRequired):
		return e.ForbiddenError("", nil)
	case errors.Is(err, sql.ErrNoRows):
		return e.NotFoundError("", nil)
	case err != nil:
		return err
	}
	return e.JSON(200, map[string]bool{"ok": true})
}

func prunePasswordRecoveryRequests(app core.App) {
	_, err := app.DB().Delete(recoveryCollection, dbx.NewExp("created < {:cutoff}", dbx.Params{"cutoff": recoveryCutoff(30 * 24 * time.Hour)})).Execute()
	if err != nil {
		app.Logger().Error("Failed to prune expired password recovery requests", "error", err)
	}
}
