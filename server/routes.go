package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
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
	Practice          *WordPractice   `json:"practice,omitempty"`
	Rules             *PracticeRules  `json:"rules,omitempty"`
	LearningStreak    int             `json:"learningStreak"`
	FrozenStreakDays  []string        `json:"frozenStreakDays,omitempty"`
	SpeechEnabled     bool            `json:"speechEnabled,omitempty"`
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

func studyIncomplete(words []WordState, progress Progress, day string) bool {
	if progress.CompletedDay == day {
		return false
	}
	return studyIncompleteWithStudy(words, studyFor(words, day), progress, day)
}

func requireWordEditing(app core.App, owner, id string) error {
	_, words, _, progress, err := loadStudy(app, "words", "progress", owner)
	if err != nil {
		return err
	}
	day := today()
	if !studyIncomplete(words, progress, day) {
		return nil
	}
	if id != "" && progress.HintEditWordID == id && progress.HintEditDay == day && progress.HintEditSequence == progress.Sequence {
		return nil
	}
	return errStudyIncomplete
}

func registerRoutes(router *router.Router[*core.RequestEvent]) {
	router.GET("/api/accounts/options", accountOptionsRoute)
	router.POST("/api/accounts/password-recovery", requestPasswordRecoveryRoute).Bind(apis.BodyLimit(2 << 10))
	router.POST("/api/accounts/register", registerAccountRoute).Bind(apis.BodyLimit(4 << 10))
	group := router.Group("/api/wordbox")
	group.BindFunc(func(event *core.RequestEvent) error {
		event.Response.Header().Set("Cache-Control", "no-store")
		return event.Next()
	})
	group.Bind(apis.RequireAuth("users"))
	group.BindFunc(requireApproved)
	group.GET("/android/latest", serveAndroid(false))
	group.GET("/android/apk", serveAndroid(true))
	group.GET("/account", accountRoute)
	group.POST("/account/password", changePasswordRoute).Bind(apis.BodyLimit(2 << 10))
	group.PATCH("/account/avatar", avatarRoute).Bind(apis.BodyLimit(2 << 10))
	admin := group.Group("/admin")
	admin.BindFunc(requireAdmin)
	admin.GET("/requests", adminRequestsRoute)
	admin.GET("/password-recovery", adminPasswordRecoveryRoute)
	admin.POST("/password-recovery/{id}/close", closePasswordRecoveryRoute)
	admin.GET("/users", adminUsersRoute)
	admin.PATCH("/users/{id}", adminUpdateUserRoute).Bind(apis.BodyLimit(2 << 10))
	admin.POST("/requests/{id}/approve", adminDecisionRoute)
	admin.POST("/requests/{id}/reject", adminDecisionRoute)
	group.GET("/grammar/state", grammarStateRoute)
	group.POST("/grammar/start", grammarStartRoute)
	group.POST("/grammar/answer", grammarAnswerRoute)
	group.POST("/grammar/next", grammarNextRoute)
	group.GET("/state", stateRoute)
	group.GET("/reminder-status", reminderStatusRoute)
	group.POST("/transcribe", transcribeRoute).Bind(apis.BodyLimit(maxSpeechBytes))
	group.POST("/next", nextRoute)
	group.POST("/hint", hintRoute(false))
	group.POST("/phrases/hint", hintRoute(true))
	group.POST("/desktop-import", desktopImportRoute).Bind(apis.BodyLimit(34 << 20))
	group.POST("/answer", answerRoute)
	group.GET("/extra/words", extraWordsRoute)
	group.POST("/extra/answer", extraAnswerRoute)
	group.GET("/hard/words", hardWordsRoute)
	group.POST("/hard/answer", hardAnswerRoute)
	group.GET("/phrases/state", phraseStateRoute)
	group.POST("/phrases/next", phraseNextRoute)
	group.POST("/phrases/answer", phraseAnswerRoute)
	group.GET("/sentences/state", sentenceStateRoute)
	group.POST("/sentences/prepare", sentencePrepareRoute)
	group.POST("/sentences/save", sentenceSaveRoute)
	group.POST("/sentences/next", sentenceNextRoute)
	group.POST("/sentences/hint", sentenceHintRoute)
	group.POST("/sentences/answer", sentenceAnswerRoute)
	group.POST("/words", addWordRoute)
	group.PATCH("/words/{id}", editWordRoute)
	group.DELETE("/words/{id}", deleteWordRoute)
	group.POST("/words/{id}/learned", learnedRoute)
	group.POST("/words/{id}/image", imageRoute).Bind(apis.BodyLimit(6 << 20))
	group.GET("/words/{id}/image", readImageRoute)
	group.POST("/ai/word", aiWordRoute).Bind(apis.BodyLimit(8 << 10))
	group.POST("/words/{id}/context", contextRoute)
	group.POST("/words/{id}/example", cardExampleRoute).Bind(apis.BodyLimit(32 << 10))
	group.POST("/words/{id}/mnemonic", mnemonicRoute).Bind(apis.BodyLimit(8 << 10))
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
	return loadProgress(app, "progress", owner)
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

func answerUpdate(words []WordState, progress Progress, day string, locked bool) *AnswerUpdate {
	return answerUpdateWithStudy(words, studyFor(words, day), progress, day, locked)
}

func loadAll(app core.App, owner string) ([]*core.Record, []WordState, []DailyStats, Progress, error) {
	records, words, err := loadWordRecords(app, "words", owner)
	if err != nil {
		return nil, nil, nil, Progress{}, err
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
	day := today()
	study := studyFor(words, day)
	locked := studyIncompleteWithStudy(words, study, progress, day)
	streak := learningStreak(days, day)
	return event.JSON(http.StatusOK, stateResponse{
		Practice: practiceSummary(words, study, progress, locked), Rules: practiceRules(),
		LearningStreak: streak.Days, FrozenStreakDays: streak.FrozenDays, SpeechEnabled: speechConfigured(),
		Words: wordViews(records, words), DailyStats: days, Study: study, Progress: progress,
		Tomorrow: tomorrowSummary(words, day), WordEditingLocked: locked,
	})
}

func nextRoute(event *core.RequestEvent) error {
	started := time.Now()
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
	var practice *WordPractice
	err := event.App.RunInTransaction(func(tx core.App) error {
		words, err := answerWordStates(tx, "words", owner)
		if err != nil {
			return err
		}
		progressRecord, progress, err := getProgress(tx, owner)
		if err != nil {
			return err
		}
		study = studyFor(words, day)
		question = selectQuestion(words, study, progress, input.Direction, day)
		progress.HintEditWordID, progress.HintEditDay = "", ""
		progress.issue(question, day)
		if input.Direction == "mixed" {
			editingLocked = progress.CompletedDay != day && question != nil
		} else {
			editingLocked = studyIncompleteWithStudy(words, study, progress, day)
		}
		if len(words) > 0 && !editingLocked {
			progress.CompletedDay = day
		}
		if err := saveProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		if question == nil || question.Word.Asked != 0 || question.Word.FirstStudyDate != "" {
			practice = practiceSummary(words, study, progress, editingLocked)
			return nil
		}
		record, err := ownedWord(tx, owner, question.Word.ID)
		if err != nil {
			return err
		}
		question.Word.FirstStudyDate = day
		record.Set("state", question.Word)
		study.Introduced++
		practice = practiceSummary(words, study, progress, editingLocked)
		return tx.Save(record)
	})
	if err != nil {
		return bad(event, "Sıradaki kelime hazırlanamadı. Tekrar deneyebilirsin.")
	}
	if question != nil {
		question.CanEditExample = question.Word.FirstStudyDate == day
	}
	return timedStudyJSON(event, started, http.StatusOK, map[string]any{"practice": practice, "question": question, "study": study, "wordEditingLocked": editingLocked})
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
	if errors.Is(err, errTurnChanged) {
		return event.JSON(http.StatusConflict, map[string]string{"error": errTurnChanged.Error(), "code": "stale_turn"})
	}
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
	started := time.Now()
	var input struct {
		RequestID     string `json:"requestId"`
		WordID        string `json:"wordId"`
		Direction     string `json:"direction"`
		Given         string `json:"given"`
		Hint          bool   `json:"hint"`
		Context       bool   `json:"context"`
		ContextIndex  int    `json:"contextIndex"`
		MissingHint   bool   `json:"missingHint"`
		Turn          string `json:"turn"`
		OnlyIfCorrect bool   `json:"onlyIfCorrect"`
		CheckSpelling bool   `json:"checkSpelling"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz cevap.")
	}
	if len(input.RequestID) < 16 || len(input.RequestID) > 80 || len(input.Given) > 800 || (input.Direction != "en2tr" && input.Direction != "tr2en") {
		return bad(event, "Cevap alanları geçersiz.")
	}
	owner := currentUser(event)
	var outcome AnswerOutcome
	needsConfirmation := false
	spellingWarning := false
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
		if (input.MissingHint || input.OnlyIfCorrect) && (progress.ActiveWordID != word.ID || progress.ActiveDirection != input.Direction || progress.ActiveDay != day) {
			return errors.New("aktif soru değişti")
		}
		if (progress.Turn != "" || input.Turn != "") && !progress.current(word.ID, input.Direction, day, input.Turn) {
			return errTurnChanged
		}
		// Recheck the authoritative word inside the transaction. A mismatched
		// transcript must not consume an attempt, even after a concurrent edit.
		if input.OnlyIfCorrect && !correctWordAnswer(word, input.Direction, input.Given, input.Context, input.ContextIndex) {
			needsConfirmation = true
			return nil
		}
		if input.CheckSpelling && !input.OnlyIfCorrect && !input.MissingHint && likelyTypo(word, input.Direction, input.Given) {
			spellingWarning = true
			return nil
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
		firstToday := daily.Correct+daily.Incorrect == 0
		input.Hint = progress.consumeHint(input.Hint, input.Context, day)
		outcome = applyWordAnswer(&word, &daily, &progress, input.Direction, input.Given, input.Hint, input.Context, input.ContextIndex, day)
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
		study := studyFor(allWords, day)
		locked := studyIncompleteWithStudy(allWords, study, progress, day)
		if !locked {
			progress.CompletedDay = day
		}
		if err := saveProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		outcome.Update = answerUpdateWithStudy(allWords, study, progress, day, locked)
		outcome.Update.Practice = practiceSummary(allWords, study, progress, locked)
		if firstToday {
			streak, err := streakAfterFirstAnswer(tx, owner, day)
			if err != nil {
				return err
			}
			outcome.Update.LearningStreak = &streak.Days
			outcome.Update.FrozenStreakDays = &streak.FrozenDays
		}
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
	if spellingWarning {
		return timedStudyJSON(event, started, http.StatusOK, map[string]bool{"spellingWarning": true})
	}
	if needsConfirmation {
		return timedStudyJSON(event, started, http.StatusOK, map[string]bool{"needsConfirmation": true})
	}
	return timedStudyJSON(event, started, http.StatusOK, outcome)
}

func timedStudyJSON(event *core.RequestEvent, started time.Time, status int, body any) error {
	duration := float64(time.Since(started).Microseconds()) / 1000
	event.Response.Header().Set("Server-Timing", fmt.Sprintf("app;dur=%.1f", duration))
	return event.JSON(status, body)
}

func key(en string) string {
	return normalEnglish(en)
}

func addWordRoute(event *core.RequestEvent) error {
	var input struct {
		En         string `json:"en"`
		Tr         string `json:"tr"`
		Sentence   string `json:"sentence"`
		SentenceTr string `json:"sentenceTr"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz kelime.")
	}
	input.En = strings.TrimSpace(input.En)
	input.Tr = strings.TrimSpace(input.Tr)
	input.Sentence = strings.TrimSpace(input.Sentence)
	if input.En == "" || len(input.En) > 100 || input.Tr == "" || len(input.Tr) > 800 || len(input.Sentence) > 800 || len(input.SentenceTr) > 2000 {
		return bad(event, "Kelime alanları geçersiz.")
	}
	owner := currentUser(event)
	collection, err := event.App.FindCollectionByNameOrId("words")
	if err != nil {
		return err
	}
	record := core.NewRecord(collection)
	word := WordState{En: input.En, Tr: input.Tr, Sentence: input.Sentence, SentenceTr: strings.TrimSpace(input.SentenceTr), AddedAt: time.Now().UnixMilli(), NextReviewDate: today(), Difficulty: 1}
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
		En         string  `json:"en"`
		Tr         string  `json:"tr"`
		Sentence   string  `json:"sentence"`
		SentenceTr *string `json:"sentenceTr"`
	}
	if err := decodeBody(event.Request, &input); err != nil {
		return bad(event, "Geçersiz kelime.")
	}
	input.En = strings.TrimSpace(input.En)
	input.Tr = strings.TrimSpace(input.Tr)
	input.Sentence = strings.TrimSpace(input.Sentence)
	if input.En == "" || len(input.En) > 100 || input.Tr == "" || len(input.Tr) > 800 || len(input.Sentence) > 800 || (input.SentenceTr != nil && len(*input.SentenceTr) > 2000) {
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
		if word.En != input.En || word.Tr != input.Tr {
			word.Mnemonic = ""
		}
		if input.SentenceTr != nil {
			word.SentenceTr = strings.TrimSpace(*input.SentenceTr)
		} else if word.Sentence != input.Sentence {
			word.SentenceTr = ""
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
			track.SmartStep, track.PairedAtRepeat = 0, 0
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
	var input struct {
		CheckSpelling bool   `json:"checkSpelling"`
		MissingHint   bool   `json:"missingHint"`
		RequestID     string `json:"requestId"`
		WordID        string `json:"wordId"`
		Direction     string `json:"direction"`
		Given         string `json:"given"`
		Hint          bool   `json:"hint"`
		Context       bool   `json:"context"`
		ContextIndex  int    `json:"contextIndex"`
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
	if err := requireFinishedStudy(event.App, currentUser(event)); err != nil {
		return wordUpdateError(event, err, "Günlük çalışma kontrol edilemedi.")
	}
	if !eligibleForPractice(&word, false) {
		return bad(event, "Ek çalışma yalnızca önceden çalışılan kelimeler içindir.")
	}
	if !eligibleForPractice(&word, hard) {
		return bad(event, "Kelime şu anda zor kelime alıştırmasına uygun değil.")
	}
	if input.CheckSpelling && likelyTypo(word, input.Direction, input.Given) {
		return event.JSON(http.StatusOK, map[string]bool{"spellingWarning": true})
	}
	expected := word.Tr
	if input.Direction == "tr2en" {
		expected = word.En
	}
	return event.JSON(http.StatusOK, map[string]any{"correct": matchesAnswer(word, input.Direction, input.Given), "expected": expected, "word": word})
}

type aiSuggestion struct {
	Meanings   []string `json:"meanings"`
	Sentence   string   `json:"sentence"`
	SentenceTr string   `json:"sentenceTr"`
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
	if !aiConfigured() {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI özelliği için sunucuda Gemini veya OpenRouter API anahtarı ayarlanmamış."})
	}
	if !allowAIGeneration(currentUser(event)) {
		return event.JSON(http.StatusTooManyRequests, map[string]string{"error": "Çok sık AI isteği gönderdin. Bir dakika sonra tekrar dene."})
	}
	result, err := askAI(event.Request.Context(), "Bu İngilizce kelime için Türkçe karşılıkları ve A1-A2 seviyesinde tek kısa İngilizce örnek cümle üret. Kelime cümlede doğal biçimde geçsin. sentenceTr alanında cümlenin tam Türkçe çevirisini ver. Yalnızca JSON döndür: {\"meanings\":[\"...\"],\"sentence\":\"...\",\"sentenceTr\":\"...\"}. Kelime: "+input.Word, validateSuggestion)
	if err != nil {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI önerisi alınamadı: " + err.Error()})
	}
	var suggestion aiSuggestion
	if err := json.Unmarshal([]byte(result), &suggestion); err != nil || len(suggestion.Meanings) == 0 || suggestion.Sentence == "" {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "AI geçerli anlam ve örnek cümle üretemedi. Tekrar deneyebilirsin."})
	}
	return event.JSON(http.StatusOK, suggestion)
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
	if !aiConfigured() {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "AI özelliği için sunucuda Gemini veya OpenRouter API anahtarı ayarlanmamış."})
	}
	if !allowAIGeneration(currentUser(event)) {
		return event.JSON(http.StatusTooManyRequests, map[string]string{"error": "Çok sık AI isteği gönderdin. Bir dakika sonra tekrar dene."})
	}
	result, err := askAI(event.Request.Context(), prompt, func(result string) error { return validateContext(result, word.En) })
	if err != nil {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "AI önerisi alınamadı: " + err.Error()})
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
