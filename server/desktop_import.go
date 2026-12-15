package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
)

const maxDesktopBackup = 32 << 20

var errImportConflict = errors.New("Bu hesapta zaten çalışma verileri var. Taşıma yalnızca boş hesaba yapılabilir.")

type desktopBackup struct {
	Words      []json.RawMessage `json:"words"`
	DailyStats []DailyStats      `json:"dailyStats"`
	Images     map[string]string `json:"images"`
	Study      struct {
		Day           string   `json:"day"`
		IntroducedIDs []string `json:"introducedIds"`
	} `json:"study"`
}
type desktopImportResult struct {
	Words           int  `json:"words"`
	Days            int  `json:"days"`
	Images          int  `json:"images"`
	AlreadyImported bool `json:"alreadyImported"`
}
type desktopImportPlan struct {
	Words  []WordState
	Days   []DailyStats
	Images map[string]*filesystem.File
	Hash   string
}

func prepareDesktopImport(payload []byte) (*desktopImportPlan, error) {
	if len(payload) == 0 || len(payload) > maxDesktopBackup {
		return nil, errors.New("JSON dosyası boş veya 32 MB sınırını aşıyor.")
	}
	var backup desktopBackup
	decoder := json.NewDecoder(bytes.NewReader(payload))
	if err := decoder.Decode(&backup); err != nil {
		return nil, errors.New("Masaüstü JSON dosyası okunamadı.")
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return nil, errors.New("Dosya tek bir JSON kaydı içermeli.")
	}
	if len(backup.Words) == 0 || len(backup.Words) > 10000 || len(backup.DailyStats) > 3660 {
		return nil, errors.New("Kelime veya günlük kayıt sayısı geçersiz.")
	}
	plan := &desktopImportPlan{Days: backup.DailyStats, Images: make(map[string]*filesystem.File), Hash: fmt.Sprintf("%x", sha256.Sum256(payload))}
	ids, keys := make(map[string]bool), make(map[string]bool)
	introduced := make(map[string]bool)
	for _, id := range backup.Study.IntroducedIDs {
		introduced[id] = true
	}
	day := today()
	for _, raw := range backup.Words {
		var word WordState
		if err := json.Unmarshal(raw, &word); err != nil {
			return nil, errors.New("Kelime verisi geçersiz.")
		}
		if word.ID == "" || len(word.ID) > 100 || ids[word.ID] || key(word.En) == "" || keys[key(word.En)] || len(word.En) > 100 || strings.TrimSpace(word.Tr) == "" || len(word.Tr) > 800 || len(word.Sentence) > 800 {
			return nil, errors.New("Dosyada geçersiz veya mükerrer kelime var.")
		}
		if len(raw) > 1<<18 || word.Asked < 0 || word.Correct < 0 || word.Incorrect < 0 || word.HintUsed < 0 {
			return nil, errors.New("Kelime istatistikleri geçersiz.")
		}
		for _, day := range []string{word.NextReviewDate, word.FirstStudyDate, word.LastAskedDate, word.LastPassedDate, word.RepeatDate} {
			if day != "" && !validDate(day) {
				return nil, errors.New("Kelime tekrar tarihi geçersiz.")
			}
		}
		if word.FirstStudyDate == "" && introduced[word.ID] && validDate(backup.Study.Day) {
			word.FirstStudyDate = backup.Study.Day
		}
		// Desktop repeatIn is a remaining question count; the server uses a sequence.
		var legacy struct {
			DirectionReview *struct {
				EnToTr struct {
					RepeatIn *int `json:"repeatIn"`
				} `json:"en2tr"`
				TrToEn struct {
					RepeatIn *int `json:"repeatIn"`
				} `json:"tr2en"`
			} `json:"directionReview"`
		}
		if err := json.Unmarshal(raw, &legacy); err != nil {
			return nil, err
		}
		if word.DirectionReview != nil && legacy.DirectionReview != nil {
			for i, track := range []*DirectionState{&word.DirectionReview.EnToTr, &word.DirectionReview.TrToEn} {
				remaining := legacy.DirectionReview.EnToTr.RepeatIn
				if i == 1 {
					remaining = legacy.DirectionReview.TrToEn.RepeatIn
				}
				if remaining != nil {
					track.RepeatAtSeq = 1 + max(0, *remaining)
				}
				for _, day := range []string{track.NextReviewDate, track.LastAskedDate, track.LastPassedDate, track.StartedDate, track.LastAttemptDate, track.RepeatDate} {
					if day != "" && !validDate(day) {
						return nil, errors.New("Yön bazlı tekrar tarihi geçersiz.")
					}
				}
			}
		}
		ids[word.ID], keys[key(word.En)] = true, true
		refreshWordDifficulty(&word, day)
		plan.Words = append(plan.Words, word)
	}
	days := make(map[string]bool)
	for _, day := range plan.Days {
		if !validDate(day.Date) || days[day.Date] || day.Correct < 0 || day.Incorrect < 0 || day.Hints < 0 {
			return nil, errors.New("Günlük çalışma kayıtları geçersiz veya mükerrer.")
		}
		days[day.Date] = true
	}
	for id, source := range backup.Images {
		if !ids[id] {
			continue
		} // Deleted words can leave an unused image in old exports.
		parts := strings.SplitN(source, ";base64,", 2)
		if len(parts) != 2 || !strings.HasPrefix(parts[0], "data:image/") || len(parts[1]) > 7<<20 {
			return nil, errors.New("Yedekteki görsel biçimi geçersiz.")
		}
		data, err := base64.StdEncoding.DecodeString(parts[1])
		if err != nil || len(data) > 5<<20 {
			return nil, errors.New("Yedekteki görsel okunamadı veya 5 MB sınırını aşıyor.")
		}
		extension := map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[http.DetectContentType(data)]
		if extension == "" {
			return nil, errors.New("Görsel JPG, PNG veya WebP olmalı.")
		}
		file, err := filesystem.NewFileFromBytes(data, "desktop."+extension)
		if err != nil {
			return nil, err
		}
		plan.Images[id] = file
	}
	return plan, nil
}

func importDesktopBackup(app core.App, owner string, payload []byte) (*desktopImportResult, error) {
	plan, err := prepareDesktopImport(payload)
	if err != nil {
		return nil, err
	}
	result := &desktopImportResult{Words: len(plan.Words), Days: len(plan.Days), Images: len(plan.Images)}
	err = app.RunInTransaction(func(tx core.App) error {
		records, _, days, progress, err := loadAll(tx, owner)
		if err != nil {
			return err
		}
		if progress.DesktopImportHash == plan.Hash {
			result.AlreadyImported = true
			return nil
		}
		if len(records) != 0 || len(days) != 0 || progress.DesktopImportHash != "" {
			return errImportConflict
		}
		collection, err := tx.FindCollectionByNameOrId("words")
		if err != nil {
			return err
		}
		idMap := make(map[string]string)
		for _, source := range plan.Words {
			record := core.NewRecord(collection)
			legacyID := source.ID
			source.ID = record.Id
			record.Set("owner", owner)
			record.Set("legacy_id", legacyID)
			record.Set("en_key", key(source.En))
			record.Set("en", source.En)
			record.Set("tr", source.Tr)
			record.Set("state", source)
			if image := plan.Images[legacyID]; image != nil {
				record.Set("image", image)
			}
			if err := tx.Save(record); err != nil {
				return err
			}
			idMap[legacyID] = record.Id
		}
		dailyCollection, err := tx.FindCollectionByNameOrId("daily_stats")
		if err != nil {
			return err
		}
		remap := func(id string) string {
			if mapped := idMap[id]; mapped != "" {
				return mapped
			}
			return id
		}
		for _, day := range plan.Days {
			for i := range day.OldIDs {
				day.OldIDs[i] = remap(day.OldIDs[i])
			}
			for i := range day.NewWords {
				day.NewWords[i].ID = remap(day.NewWords[i].ID)
			}
			record := core.NewRecord(dailyCollection)
			record.Set("owner", owner)
			record.Set("day", day.Date)
			record.Set("stats", day)
			if err := tx.Save(record); err != nil {
				return err
			}
		}
		previous, _, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		return saveProgress(tx, owner, previous, Progress{Sequence: 1, DesktopImportHash: plan.Hash})
	})
	return result, err
}

func desktopImportRoute(event *core.RequestEvent) error {
	if err := event.Request.ParseMultipartForm(maxDesktopBackup); err != nil {
		return bad(event, "JSON dosyası okunamadı veya çok büyük.")
	}
	defer event.Request.MultipartForm.RemoveAll()
	files := event.Request.MultipartForm.File["backup"]
	if len(files) != 1 || files[0].Size > maxDesktopBackup {
		return bad(event, "Tek bir JSON dosyası seçmelisin (en fazla 32 MB).")
	}
	file, err := files[0].Open()
	if err != nil {
		return bad(event, "Dosya açılamadı.")
	}
	defer file.Close()
	payload, err := io.ReadAll(io.LimitReader(file, maxDesktopBackup+1))
	if err != nil {
		return bad(event, "Dosya okunamadı.")
	}
	result, err := importDesktopBackup(event.App, currentUser(event), payload)
	if errors.Is(err, errImportConflict) {
		return event.JSON(http.StatusConflict, map[string]string{"error": err.Error()})
	}
	if err != nil {
		return bad(event, "Taşıma tamamlanamadı; mevcut veriler korunuyor. Dosyanın geçerli bir masaüstü JSON kaydı olduğunu kontrol et.")
	}
	return event.JSON(http.StatusOK, result)
}
