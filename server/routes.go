package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/filesystem"
	"github.com/pocketbase/pocketbase/tools/router"
)

type wordView struct {
	WordState
	Image string `json:"image,omitempty"`
}

type stateResponse struct {
	WordEditingLocked bool            `json:"wordEditingLocked"`
	Words             []wordView      `json:"words"`
	DailyStats        []DailyStats    `json:"dailyStats"`
	Study             Study           `json:"study"`
	Progress          Progress        `json:"progress"`
	Tomorrow          TomorrowSummary `json:"tomorrow"`
}

var errWordNotFound = errors.New("kelime bulunamadı")
var errWordChanged = errors.New("kelime değiştirildi")
var errStudyIncomplete = errors.New("Kelime eklemek veya düzenlemek için önce günlük alıştırmayı iki yönde tamamla.")

func studyIncomplete(words []WordState, days []DailyStats, progress Progress, day string) bool {
	return progress.CompletedDay != day && selectQuestion(words, studyFor(words, days, day), progress, "mixed", day) != nil
}

func requireWordEditing(app core.App, owner, id string) error {
	_, words, days, progress, err := loadAll(app, owner)
	if err != nil {
		return err
	}
	day := today()
	if !studyIncomplete(words, days, progress, day) {
		return nil
	}
	if id != "" && progress.HintEditWordID == id && progress.HintEditDay == day && progress.HintEditSequence == progress.Sequence {
		return nil
	}
	return errStudyIncomplete
}

func registerRoutes(router *router.Router[*core.RequestEvent]) {
	group := router.Group("/api/wordbox")
	group.BindFunc(func(event *core.RequestEvent) error {
		event.Response.Header().Set("Cache-Control", "no-store")
		return event.Next()
	})
	group.Bind(apis.RequireAuth("users"))
	group.GET("/state", stateRoute)
	group.POST("/next", nextRoute)
	group.POST("/desktop-import", desktopImportRoute).Bind(apis.BodyLimit(34 << 20))
	group.POST("/answer", answerRoute)
	group.POST("/extra/answer", extraAnswerRoute)
	group.GET("/hard/words", hardWordsRoute)
	group.POST("/hard/answer", hardAnswerRoute)
	group.GET("/phrases/state", phraseStateRoute)
	group.POST("/phrases/next", phraseNextRoute)
	group.POST("/phrases/answer", phraseAnswerRoute)
	group.POST("/words", addWordRoute)
	group.PATCH("/words/{id}", editWordRoute)
	group.DELETE("/words/{id}", deleteWordRoute)
	group.POST("/words/{id}/learned", learnedRoute)
	group.POST("/words/{id}/image", imageRoute).Bind(apis.BodyLimit(6 << 20))
	group.GET("/words/{id}/image", readImageRoute)
	group.POST("/ai/word", aiWordRoute).Bind(apis.BodyLimit(8 << 10))
	group.POST("/words/{id}/context", contextRoute)
}

func decodeBody(request *http.Request, output any) error {
	// PocketBase rewinds the request body on EOF. Decode a bounded snapshot so
	// checking for a second JSON value never reads the same payload twice.
	const maxBodySize = 12 << 20
	body, err := io.ReadAll(io.LimitReader(request.Body, maxBodySize+1))
	if err != nil {
		return err
	}
	if len(body) > maxBodySize {
		return fmt.Errorf("istek gövdesi çok büyük")
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(output); err != nil {
		return err
	}
	var extra any
	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		return fmt.Errorf("birden fazla JSON değeri gönderildi")
	}
	return nil
}

func bad(event *core.RequestEvent, message string) error {
	return event.JSON(http.StatusBadRequest, map[string]string{"error": message})
}

func currentUser(event *core.RequestEvent) string { return event.Auth.Id }

func allRecords(app core.App, collection, owner, order string) ([]*core.Record, error) {
	return app.FindRecordsByFilter(collection, "owner = {:owner}", order, 10000, 0, dbx.Params{"owner": owner})
}

func loadWord(record *core.Record) (WordState, error) {
	var word WordState
	if err := record.UnmarshalJSONField("state", &word); err != nil {
		return word, err
	}
	word.ID = record.Id
	word.En, word.Tr = record.GetString("en"), record.GetString("tr")
	return word, nil
}

func wordAsView(record *core.Record) (wordView, error) {
	word, err := loadWord(record)
	return wordView{WordState: word, Image: record.GetString("image")}, err
}

func loadDaily(record *core.Record) (DailyStats, error) {
	var daily DailyStats
	if err := record.UnmarshalJSONField("stats", &daily); err != nil {
		return daily, err
	}
	daily.Date = record.GetString("day")
	return daily, nil
}

func getProgress(app core.App, owner string) (*core.Record, Progress, error) {
	records, err := allRecords(app, "progress", owner, "")
	if err != nil {
		return nil, Progress{}, err
	}
	if len(records) == 0 {
		return nil, Progress{}, nil
	}
	var progress Progress
	if err := records[0].UnmarshalJSONField("state", &progress); err != nil {
		return nil, progress, err
	}
	return records[0], progress, nil
}

func saveProgress(app core.App, owner string, record *core.Record, state Progress) error {
	if record == nil {
		collection, err := app.FindCollectionByNameOrId("progress")
		if err != nil {
			return err
		}
		record = core.NewRecord(collection)
		record.Set("owner", owner)
	}
	record.Set("state", state)
	return app.Save(record)
}

func answerWordStates(app core.App, collection, owner string) ([]WordState, error) {
	records, err := allRecords(app, collection, owner, "created")
	if err != nil {
		return nil, err
	}
	words := make([]WordState, 0, len(records))
	for _, record := range records {
		word, err := loadWord(record)
		if err != nil {
			return nil, err
		}
		words = append(words, word)
	}
	return words, nil
}

func answerUpdate(words []WordState, progress Progress, day string, locked bool) *AnswerUpdate {
	return &AnswerUpdate{Study: studyFor(words, nil, day), Progress: progress, Tomorrow: tomorrowSummary(words, nil, day), WordEditingLocked: locked}
}

func loadAll(app core.App, owner string) ([]*core.Record, []WordState, []DailyStats, Progress, error) {
	records, err := allRecords(app, "words", owner, "created")
	if err != nil {
		return nil, nil, nil, Progress{}, err
	}
	words := make([]WordState, 0, len(records))
	for _, record := range records {
		word, err := loadWord(record)
		if err != nil {
			return nil, nil, nil, Progress{}, err
		}
		words = append(words, word)
	}
	dailyRecords, err := allRecords(app, "daily_stats", owner, "-day")
	if err != nil {
		return nil, nil, nil, Progress{}, err
	}
	days := make([]DailyStats, 0, len(dailyRecords))
	for _, record := range dailyRecords {
		day, err := loadDaily(record)
		if err != nil {
			return nil, nil, nil, Progress{}, err
		}
		days = append(days, day)
	}
	_, progress, err := getProgress(app, owner)
	return records, words, days, progress, err
}

func stateRoute(event *core.RequestEvent) error {
	records, words, days, progress, err := loadAll(event.App, currentUser(event))
	if err != nil {
		return err
	}
	views := make([]wordView, 0, len(records))
	for _, record := range records {
		view, err := wordAsView(record)
		if err != nil {
			return err
		}
		views = append(views, view)
	}
	day := today()
	return event.JSON(http.StatusOK, stateResponse{Words: views, DailyStats: days, Study: studyFor(words, days, day), Progress: progress, Tomorrow: tomorrowSummary(words, days, day), WordEditingLocked: studyIncomplete(words, days, progress, day)})
}

func nextRoute(event *core.RequestEvent) error {
	var input struct {
		Direction string `json:"direction"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz istek.")
	}
	if input.Direction != "mixed" && input.Direction != "en2tr" && input.Direction != "tr2en" {
		return bad(event, "Geçersiz yön.")
	}
	owner := currentUser(event)
	day := today()
	var question *Question
	var study Study
	var editingLocked bool
	err := event.App.RunInTransaction(func(tx core.App) error {
		records, words, days, progress, err := loadAll(tx, owner)
		if err != nil {
			return err
		}
		study = studyFor(words, days, day)
		question = selectQuestion(words, study, progress, input.Direction, day)
		progressRecord, _, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		progress.HintEditWordID, progress.HintEditDay = "", ""
		progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = "", "", ""
		if question != nil {
			progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = question.Word.ID, question.Direction, day
		}
		if len(words) > 0 && !studyIncomplete(words, days, progress, day) {
			progress.CompletedDay = day
		}
		editingLocked = studyIncomplete(words, days, progress, day)
		if err := saveProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		if question == nil || question.Word.Asked != 0 || question.Word.FirstStudyDate != "" {
			return nil
		}
		question.Word.FirstStudyDate = day
		for i, record := range records {
			if record.Id != question.Word.ID {
				continue
			}
			record.Set("state", question.Word)
			if err := tx.Save(record); err != nil {
				return err
			}
			words[i] = question.Word
			break
		}
		study = studyFor(words, days, day)
		return nil
	})
	if err != nil {
		return bad(event, "Sıradaki kelime hazırlanamadı. Tekrar deneyebilirsin.")
	}
	return event.JSON(http.StatusOK, map[string]any{"question": question, "study": study, "wordEditingLocked": editingLocked})
}

func ownedWord(app core.App, owner, id string) (*core.Record, error) {
	record, err := app.FindRecordById("words", id)
	if err != nil {
		return nil, errWordNotFound
	}
	if record.GetString("owner") != owner {
		return nil, errWordNotFound
	}
	return record, nil
}

// Reload and update the owner record inside the same transaction as answers.
// Slow work (AI and multipart parsing) must happen before entering this helper.
func updateOwnedWord(app core.App, owner, id string, mutate func(core.App, *core.Record, *WordState) error) (wordView, error) {
	var view wordView
	err := app.RunInTransaction(func(tx core.App) error {
		record, err := ownedWord(tx, owner, id)
		if err != nil {
			return err
		}
		word, err := loadWord(record)
		if err != nil {
			return err
		}
		if err := mutate(tx, record, &word); err != nil {
			return err
		}
		record.Set("state", word)
		if err := tx.Save(record); err != nil {
			return err
		}
		view, err = wordAsView(record)
		return err
	})
	return view, err
}

func wordUpdateError(event *core.RequestEvent, err error, fallback string) error {
	if errors.Is(err, errStudyIncomplete) {
		return event.JSON(http.StatusForbidden, map[string]string{"error": errStudyIncomplete.Error()})
	}
	if errors.Is(err, errWordNotFound) {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Kelime bulunamadı."})
	}
	if errors.Is(err, errWordChanged) {
		return event.JSON(http.StatusConflict, map[string]string{"error": "Kelime değiştirilmiş. Yeni kelime için cümle oluşturmayı tekrar dene."})
	}
	return bad(event, fallback)
}

func answerRoute(event *core.RequestEvent) error {
	var input struct {
		RequestID    string `json:"requestId"`
		WordID       string `json:"wordId"`
		Direction    string `json:"direction"`
		Given        string `json:"given"`
		Hint         bool   `json:"hint"`
		Context      bool   `json:"context"`
		ContextIndex int    `json:"contextIndex"`
		MissingHint  bool   `json:"missingHint"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz cevap.")
	}
	if len(input.RequestID) < 16 || len(input.RequestID) > 80 || len(input.Given) > 800 || (input.Direction != "en2tr" && input.Direction != "tr2en") {
		return bad(event, "Cevap alanları geçersiz.")
	}
	owner := currentUser(event)
	var outcome AnswerOutcome
	err := event.App.RunInTransaction(func(tx core.App) error {
		receipts, err := tx.FindRecordsByFilter("answer_receipts", "owner = {:owner} && request_id = {:id}", "", 1, 0, dbx.Params{"owner": owner, "id": input.RequestID})
		if err != nil {
			return err
		}
		if len(receipts) > 0 {
			return receipts[0].UnmarshalJSONField("result", &outcome)
		}
		record, err := ownedWord(tx, owner, input.WordID)
		if err != nil {
			return err
		}
		word, err := loadWord(record)
		if err != nil {
			return err
		}
		if input.MissingHint && (record.GetString("image") != "" || strings.TrimSpace(word.Sentence) != "" || input.Given != "" || input.Context || input.Hint) {
			return errors.New("ipucu mevcut veya istek geçersiz")
		}
		progressRecord, progress, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		day := today()
		if input.MissingHint && (progress.ActiveWordID != word.ID || progress.ActiveDirection != input.Direction || progress.ActiveDay != day) {
			return errors.New("aktif soru değişti")
		}
		dailyRecords, err := tx.FindRecordsByFilter("daily_stats", "owner = {:owner} && day = {:day}", "", 1, 0, dbx.Params{"owner": owner, "day": day})
		if err != nil {
			return err
		}
		var dailyRecord *core.Record
		daily := DailyStats{Date: day}
		if len(dailyRecords) > 0 {
			dailyRecord = dailyRecords[0]
			daily, err = loadDaily(dailyRecord)
			if err != nil {
				return err
			}
		} else {
			collection, err := tx.FindCollectionByNameOrId("daily_stats")
			if err != nil {
				return err
			}
			dailyRecord = core.NewRecord(collection)
			dailyRecord.Set("owner", owner)
			dailyRecord.Set("day", day)
		}
		outcome = applyAnswer(&word, &daily, &progress, input.Direction, input.Given, input.Hint, input.Context, input.ContextIndex, day)
		progress.HintEditWordID, progress.HintEditDay = "", ""
		progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = "", "", ""
		if !outcome.Correct {
			progress.HintEditWordID, progress.HintEditDay, progress.HintEditSequence = word.ID, day, progress.Sequence
		}
		record.Set("state", word)
		if err := tx.Save(record); err != nil {
			return err
		}
		dailyRecord.Set("stats", daily)
		if err := tx.Save(dailyRecord); err != nil {
			return err
		}
		allWords, err := answerWordStates(tx, "words", owner)
		if err != nil {
			return err
		}
		locked := studyIncomplete(allWords, nil, progress, day)
		if !locked {
			progress.CompletedDay = day
		}
		if err := saveProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		outcome.Update = answerUpdate(allWords, progress, day, locked)
		collection, err := tx.FindCollectionByNameOrId("answer_receipts")
		if err != nil {
			return err
		}
		receipt := core.NewRecord(collection)
		receipt.Set("owner", owner)
		receipt.Set("request_id", input.RequestID)
		receipt.Set("result", outcome)
		return tx.Save(receipt)
	})
	if err != nil {
		return wordUpdateError(event, err, "Cevap kaydedilemedi. Tekrar deneyebilirsin.")
	}
	return event.JSON(http.StatusOK, outcome)
}

func key(en string) string {
	return normalEnglish(en)
}

func addWordRoute(event *core.RequestEvent) error {
	var input struct {
		En       string `json:"en"`
		Tr       string `json:"tr"`
		Sentence string `json:"sentence"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz kelime.")
	}
	input.En = strings.TrimSpace(input.En)
	input.Tr = strings.TrimSpace(input.Tr)
	input.Sentence = strings.TrimSpace(input.Sentence)
	if input.En == "" || len(input.En) > 100 || input.Tr == "" || len(input.Tr) > 800 || len(input.Sentence) > 800 {
		return bad(event, "Kelime alanları geçersiz.")
	}
	owner := currentUser(event)
	collection, err := event.App.FindCollectionByNameOrId("words")
	if err != nil {
		return err
	}
	record := core.NewRecord(collection)
	word := WordState{En: input.En, Tr: input.Tr, Sentence: input.Sentence, AddedAt: time.Now().UnixMilli(), NextReviewDate: today(), Difficulty: 1}
	record.Set("owner", owner)
	record.Set("en_key", key(input.En))
	record.Set("en", input.En)
	record.Set("tr", input.Tr)
	record.Set("state", word)
	err = event.App.RunInTransaction(func(tx core.App) error {
		if err := requireWordEditing(tx, owner, ""); err != nil {
			return err
		}
		progressRecord, progress, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		progress.CompletedDay = today()
		if err := saveProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		return tx.Save(record)
	})
	if err != nil {
		return wordUpdateError(event, err, "Bu kelime zaten kayıtlı veya geçersiz.")
	}
	view, err := wordAsView(record)
	if err != nil {
		return err
	}
	return event.JSON(http.StatusCreated, view)
}

func editWordRoute(event *core.RequestEvent) error {
	var input struct {
		En       string `json:"en"`
		Tr       string `json:"tr"`
		Sentence string `json:"sentence"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz kelime.")
	}
	input.En = strings.TrimSpace(input.En)
	input.Tr = strings.TrimSpace(input.Tr)
	input.Sentence = strings.TrimSpace(input.Sentence)
	if input.En == "" || len(input.En) > 100 || input.Tr == "" || len(input.Tr) > 800 || len(input.Sentence) > 800 {
		return bad(event, "Kelime alanları geçersiz.")
	}
	view, err := updateOwnedWord(event.App, currentUser(event), event.Request.PathValue("id"), func(tx core.App, record *core.Record, word *WordState) error {
		if err := requireWordEditing(tx, currentUser(event), record.Id); err != nil {
			return err
		}
		if key(word.En) != key(input.En) {
			word.ContextPack = nil
			word.ContextRun = 0
		}
		word.En, word.Tr, word.Sentence = input.En, input.Tr, input.Sentence
		record.Set("en_key", key(input.En))
		record.Set("en", input.En)
		record.Set("tr", input.Tr)
		return nil
	})
	if err != nil {
		return wordUpdateError(event, err, "Bu kelime zaten kayıtlı veya geçersiz.")
	}
	return event.JSON(http.StatusOK, view)
}

func deleteWordRoute(event *core.RequestEvent) error {
	record, err := ownedWord(event.App, currentUser(event), event.Request.PathValue("id"))
	if err != nil {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Kelime bulunamadı."})
	}
	if err := event.App.Delete(record); err != nil {
		return err
	}
	return event.JSON(http.StatusOK, map[string]bool{"deleted": true})
}

func learnedRoute(event *core.RequestEvent) error {
	var input struct {
		Learned bool `json:"learned"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz seçim.")
	}
	owner := currentUser(event)
	view, err := updateOwnedWord(event.App, owner, event.Request.PathValue("id"), func(tx core.App, record *core.Record, word *WordState) error {
		_, progress, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		day := today()
		ensureDirections(word, day, progress.Sequence)
		word.Learned = input.Learned
		date := day
		if input.Learned {
			date = addDays(day, 14)
		}
		for _, track := range []*DirectionState{&word.DirectionReview.EnToTr, &word.DirectionReview.TrToEn} {
			track.NextReviewDate = date
			track.RepeatAtSeq = 0
			track.RepeatDate = ""
		}
		syncDirections(word)
		return nil
	})
	if err != nil {
		return wordUpdateError(event, err, "Öğrenildi bilgisi kaydedilemedi.")
	}
	return event.JSON(http.StatusOK, view.WordState)
}

func imageRoute(event *core.RequestEvent) error {
	_, err := ownedWord(event.App, currentUser(event), event.Request.PathValue("id"))
	if err != nil {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Kelime bulunamadı."})
	}
	if err := event.Request.ParseMultipartForm(6 << 20); err != nil {
		return bad(event, "Görsel okunamadı.")
	}
	defer event.Request.MultipartForm.RemoveAll()
	files := event.Request.MultipartForm.File["image"]
	if len(files) != 1 || files[0].Size > 5<<20 {
		return bad(event, "Tek bir küçük görsel seç.")
	}
	file, err := filesystem.NewFileFromMultipart(files[0])
	if err != nil {
		return bad(event, "Görsel okunamadı.")
	}
	view, err := updateOwnedWord(event.App, currentUser(event), event.Request.PathValue("id"), func(tx core.App, record *core.Record, word *WordState) error {
		if err := requireWordEditing(tx, currentUser(event), record.Id); err != nil {
			return err
		}
		record.Set("image", file)
		return nil
	})
	if err != nil {
		return wordUpdateError(event, err, "Görsel kaydedilemedi.")
	}
	return event.JSON(http.StatusOK, map[string]string{"image": view.Image})
}

// Images use authenticated requests; no login token is placed in an image URL.
func readImageRoute(event *core.RequestEvent) error {
	record, err := ownedWord(event.App, currentUser(event), event.Request.PathValue("id"))
	if err != nil || record.GetString("image") == "" {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Görsel bulunamadı."})
	}
	storage, err := event.App.NewFilesystem()
	if err != nil {
		return err
	}
	defer storage.Close()
	reader, err := storage.GetReader(record.BaseFilesPath() + "/" + record.GetString("image"))
	if err != nil {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Görsel bulunamadı."})
	}
	defer reader.Close()
	event.Response.Header().Set("Cache-Control", "private, no-store")
	event.Response.Header().Set("Content-Type", reader.ContentType())
	event.Response.Header().Set("X-Content-Type-Options", "nosniff")
	_, err = io.Copy(event.Response, reader)
	return err
}

// Extra practice evaluates answers but never changes any saved study data.
func extraAnswerRoute(event *core.RequestEvent) error {
	return practiceAnswerRoute(event, false)
}

func hardAnswerRoute(event *core.RequestEvent) error {
	return practiceAnswerRoute(event, true)
}

func practiceAnswerRoute(event *core.RequestEvent, hard bool) error {
	if hard {
		if err := requireFinishedStudy(event.App, currentUser(event)); err != nil {
			return wordUpdateError(event, err, "Günlük çalışma kontrol edilemedi.")
		}
	}
	var input struct {
		MissingHint  bool   `json:"missingHint"`
		RequestID    string `json:"requestId"`
		WordID       string `json:"wordId"`
		Direction    string `json:"direction"`
		Given        string `json:"given"`
		Hint         bool   `json:"hint"`
		Context      bool   `json:"context"`
		ContextIndex int    `json:"contextIndex"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz cevap.")
	}
	if len(input.Given) > 800 || (input.Direction != "en2tr" && input.Direction != "tr2en") {
		return bad(event, "Cevap alanları geçersiz.")
	}
	record, err := ownedWord(event.App, currentUser(event), input.WordID)
	if err != nil {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Kelime bulunamadı."})
	}
	word, err := loadWord(record)
	if err != nil {
		return err
	}
	if word.Asked == 0 {
		return bad(event, "Ek çalışma yalnızca önceden çalışılan kelimeler içindir.")
	}
	if hard && word.Difficulty < 3 {
		return bad(event, "Zor kelime alıştırması için zorluk en az 3 olmalı.")
	}
	expected := word.Tr
	if input.Direction == "tr2en" {
		expected = word.En
	}
	return event.JSON(http.StatusOK, map[string]any{"correct": matchesAnswer(word, input.Direction, input.Given), "expected": expected, "word": word})
}

type aiSuggestion struct {
	Meanings []string `json:"meanings"`
	Sentence string   `json:"sentence"`
}

func aiWordRoute(event *core.RequestEvent) error {
	var input struct {
		Word   string `json:"word"`
		WordID string `json:"wordId,omitempty"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz kelime.")
	}
	input.Word = strings.TrimSpace(input.Word)
	if input.Word == "" || len(input.Word) > 100 {
		return bad(event, "İngilizce kelime alanı geçersiz.")
	}
	if input.WordID != "" {
		if _, err := ownedWord(event.App, currentUser(event), input.WordID); err != nil {
			return wordUpdateError(event, err, "Kelime bulunamadı.")
		}
	}
	if err := requireWordEditing(event.App, currentUser(event), input.WordID); err != nil {
		return wordUpdateError(event, err, "Günlük çalışma kontrol edilemedi.")
	}
	if strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) == "" {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI özelliği için sunucuda Gemini API anahtarı ayarlanmamış."})
	}
	if !allowAIGeneration(currentUser(event)) {
		return event.JSON(http.StatusTooManyRequests, map[string]string{"error": "Çok sık AI isteği gönderdin. Bir dakika sonra tekrar dene."})
	}
	result, err := askGemini(event, "Bu İngilizce kelime için Türkçe karşılıkları ve A1-A2 seviyesinde tek kısa İngilizce örnek cümle üret. Kelime cümlede doğal biçimde geçsin. Yalnızca JSON döndür: {\"meanings\":[\"...\"],\"sentence\":\"...\"}. Kelime: "+input.Word)
	if err != nil {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI önerisi alınamadı: " + err.Error()})
	}
	var suggestion aiSuggestion
	if err := json.Unmarshal([]byte(result), &suggestion); err != nil || len(suggestion.Meanings) == 0 || suggestion.Sentence == "" {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "AI geçerli anlam ve örnek cümle üretemedi. Tekrar deneyebilirsin."})
	}
	return event.JSON(http.StatusOK, suggestion)
}

func askGemini(event *core.RequestEvent, prompt string) (string, error) {
	key := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
	if key == "" {
		return "", fmt.Errorf("sunucuda Gemini API anahtarı ayarlanmamış")
	}
	model := strings.TrimSpace(os.Getenv("GEMINI_TEXT_MODEL"))
	if model == "" {
		model = "gemini-3.1-flash-lite"
	}
	body, _ := json.Marshal(map[string]any{
		"contents":         []any{map[string]any{"parts": []any{map[string]string{"text": prompt}}}},
		"generationConfig": map[string]any{"responseMimeType": "application/json"},
	})
	ctx, cancel := context.WithTimeout(event.Request.Context(), 35*time.Second)
	defer cancel()
	url := "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("x-goog-api-key", key)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	responseBytes, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return "", fmt.Errorf("Gemini isteği başarısız oldu (%d)", response.StatusCode)
	}
	var output struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(responseBytes, &output); err != nil {
		return "", err
	}
	if len(output.Candidates) == 0 || len(output.Candidates[0].Content.Parts) == 0 {
		return "", fmt.Errorf("Gemini boş yanıt döndürdü")
	}
	return output.Candidates[0].Content.Parts[0].Text, nil
}

func contextRoute(event *core.RequestEvent) error {
	record, err := ownedWord(event.App, currentUser(event), event.Request.PathValue("id"))
	if err != nil {
		return event.JSON(http.StatusNotFound, map[string]string{"error": "Kelime bulunamadı."})
	}
	word, err := loadWord(record)
	if err != nil {
		return err
	}
	if word.ContextPack != nil && normalEnglish(word.ContextPack.Word) == normalEnglish(word.En) && len(word.ContextPack.Examples) >= 2 {
		return event.JSON(http.StatusOK, word.ContextPack)
	}
	prompt := "İngilizce kelime için iki farklı kısa A1-A2 İngilizce cümle yaz. Present simple veya present continuous kullan. Her cümlede hedef kelimeyi aynen kullan. Her cümle hedef kelimenin Türkçe anlamlarından yalnızca birini ölçsün; o cümlede uygun Türkçe karşılığı meanings alanında verilsin. Yalnızca JSON: {\"examples\":[{\"sentence\":\"...\",\"meanings\":[\"...\"]},{\"sentence\":\"...\",\"meanings\":[\"...\"]}]}. Kelime: " + word.En + ". Türkçe anlamları: " + word.Tr
	if strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) == "" {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI özelliği için sunucuda Gemini API anahtarı ayarlanmamış."})
	}
	if !allowAIGeneration(currentUser(event)) {
		return event.JSON(http.StatusTooManyRequests, map[string]string{"error": "Çok sık AI isteği gönderdin. Bir dakika sonra tekrar dene."})
	}
	result, err := askGemini(event, prompt)
	if err != nil {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "Cümle oluşturulamadı. Tekrar deneyebilirsin."})
	}
	var generated struct {
		Examples []ContextExample `json:"examples"`
	}
	if err := json.Unmarshal([]byte(result), &generated); err != nil || len(generated.Examples) < 2 {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "AI iki geçerli cümle oluşturamadı. Tekrar deneyebilirsin."})
	}
	for index, example := range generated.Examples[:2] {
		accepted := meanings(strings.Join(example.Meanings, "/"))
		if strings.TrimSpace(example.Sentence) == "" || len(example.Sentence) > 800 || len(accepted) == 0 || !strings.Contains(normalEnglish(example.Sentence), normalEnglish(word.En)) {
			return event.JSON(http.StatusBadGateway, map[string]string{"error": "AI iki geçerli cümle oluşturamadı. Tekrar deneyebilirsin."})
		}
		generated.Examples[index].Meanings = accepted
	}
	pack := &ContextPack{Version: 1, Word: word.En, Examples: generated.Examples[:2]}
	saved, err := saveGeneratedContext(event.App, currentUser(event), record.Id, word.En, pack)
	if err != nil {
		return wordUpdateError(event, err, "Cümleler kaydedilemedi. Tekrar deneyebilirsin.")
	}
	return event.JSON(http.StatusOK, saved)
}

// AI may finish after another device has answered or edited the word. Attach
// only its new pack to the latest state, and reject a renamed target.
func saveGeneratedContext(app core.App, owner, id, originalEnglish string, pack *ContextPack) (*ContextPack, error) {
	view, err := updateOwnedWord(app, owner, id, func(tx core.App, record *core.Record, word *WordState) error {
		if normalEnglish(word.En) != normalEnglish(originalEnglish) {
			return errWordChanged
		}
		if word.ContextPack != nil && normalEnglish(word.ContextPack.Word) == normalEnglish(word.En) && len(word.ContextPack.Examples) >= 2 {
			return nil
		}
		word.ContextPack = pack
		return nil
	})
	if err != nil {
		return nil, err
	}
	return view.ContextPack, nil
}
