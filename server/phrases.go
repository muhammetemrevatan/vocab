package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"unicode"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

type phraseDefinition struct {
	En      string   `json:"en"`
	Tr      string   `json:"tr"`
	Aliases []string `json:"aliases,omitempty"`
}

func phraseCatalog() ([]phraseDefinition, error) {
	var catalog []phraseDefinition
	err := json.Unmarshal([]byte(phraseCatalogJSON), &catalog)
	return catalog, err
}

func phraseKey(value string) string {
	value = strings.ReplaceAll(normalEnglish(value), "’", "'")
	replacements := strings.NewReplacer("what's", "what is", "i'm", "i am", "i'll", "i will", "it's", "it is", "you're", "you are", "don't", "do not", "doesn't", "does not", "can't", "cannot", "let's", "let us", "that's", "that is", "time's", "time is", "isn't", "is not", "won't", "will not", "wanna", "want to")
	value = replacements.Replace(value)
	value = strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsSpace(r) {
			return r
		}
		return -1
	}, value)
	tokens := strings.Fields(value)
	contractions := map[string]string{"dont": "do not", "doesnt": "does not", "cant": "cannot", "im": "i am", "ill": "i will", "its": "it is", "whats": "what is", "youre": "you are", "lets": "let us", "thats": "that is", "times": "time is", "isnt": "is not", "wont": "will not"}
	for index, token := range tokens {
		if expanded, ok := contractions[token]; ok {
			tokens[index] = expanded
		}
	}
	return strings.Join(tokens, " ")
}

func matchesPhrase(word WordState, name, given string) bool {
	if name == "tr2en" {
		if phraseKey(given) == "" {
			return false
		}
		if phraseKey(given) == phraseKey(word.En) {
			return true
		}
		catalog, err := phraseCatalog()
		if err != nil {
			return false
		}
		for _, entry := range catalog {
			if phraseKey(entry.En) != phraseKey(word.En) {
				continue
			}
			for _, alias := range entry.Aliases {
				if phraseKey(given) == phraseKey(alias) {
					return true
				}
			}
		}
		return false
	}
	allowed := map[string]bool{}
	for _, meaning := range meanings(word.Tr) {
		allowed[phraseKey(normal(meaning))] = true
	}
	provided := meanings(given)
	if len(provided) == 0 {
		return false
	}
	for _, answer := range provided {
		if !allowed[phraseKey(normal(answer))] {
			return false
		}
	}
	return true
}

func phraseProgress(app core.App, owner string) (*core.Record, Progress, error) {
	records, err := allRecords(app, "phrase_progress", owner, "")
	if err != nil || len(records) == 0 {
		return nil, Progress{}, err
	}
	var progress Progress
	err = records[0].UnmarshalJSONField("state", &progress)
	return records[0], progress, err
}

func savePhraseProgress(app core.App, owner string, record *core.Record, progress Progress) error {
	if record == nil {
		collection, err := app.FindCollectionByNameOrId("phrase_progress")
		if err != nil {
			return err
		}
		record = core.NewRecord(collection)
		record.Set("owner", owner)
	}
	record.Set("state", progress)
	return app.Save(record)
}

func seedPhrases(app core.App, owner string) error {
	return app.RunInTransaction(func(tx core.App) error {
		records, err := allRecords(tx, "phrases", owner, "")
		if err != nil {
			return err
		}
		if len(records) > 0 {
			return nil
		}
		catalog, err := phraseCatalog()
		if err != nil {
			return err
		}
		collection, err := tx.FindCollectionByNameOrId("phrases")
		if err != nil {
			return err
		}
		for index, entry := range catalog {
			record := core.NewRecord(collection)
			record.Set("owner", owner)
			record.Set("en_key", phraseKey(entry.En))
			record.Set("en", entry.En)
			record.Set("tr", entry.Tr)
			record.Set("state", WordState{En: entry.En, Tr: entry.Tr, AddedAt: int64(index + 1), NextReviewDate: today(), Difficulty: 1})
			if err := tx.Save(record); err != nil {
				return err
			}
		}
		return nil
	})
}

func loadPhrases(app core.App, owner string) ([]*core.Record, []WordState, []DailyStats, Progress, error) {
	records, err := allRecords(app, "phrases", owner, "created")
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
	dailyRecords, err := allRecords(app, "phrase_daily_stats", owner, "-day")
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
	_, progress, err := phraseProgress(app, owner)
	return records, words, days, progress, err
}

func phraseStateRoute(event *core.RequestEvent) error {
	owner := currentUser(event)
	if err := seedPhrases(event.App, owner); err != nil {
		return err
	}
	_, words, days, progress, err := loadPhrases(event.App, owner)
	if err != nil {
		return err
	}
	views := make([]wordView, 0, len(words))
	for _, word := range words {
		views = append(views, wordView{WordState: word})
	}
	day := today()
	return event.JSON(http.StatusOK, stateResponse{Words: views, DailyStats: days, Study: studyFor(words, days, day), Progress: progress, Tomorrow: tomorrowSummary(words, days, day)})
}

func phraseNextRoute(event *core.RequestEvent) error {
	var input struct {
		Direction string `json:"direction"`
	}
	if err := decodeBody(event.Request, &input); err != nil || (input.Direction != "mixed" && input.Direction != "en2tr" && input.Direction != "tr2en") {
		return bad(event, "Geçersiz yön.")
	}
	owner := currentUser(event)
	if err := seedPhrases(event.App, owner); err != nil {
		return err
	}
	var question *Question
	var study Study
	err := event.App.RunInTransaction(func(tx core.App) error {
		records, words, days, progress, err := loadPhrases(tx, owner)
		if err != nil {
			return err
		}
		day := today()
		study = studyFor(words, days, day)
		question = selectQuestion(words, study, progress, input.Direction, day)
		if question != nil {
			question.ContextEligible = false
			if question.Word.Asked == 0 && question.Word.FirstStudyDate == "" {
				question.Word.FirstStudyDate = day
				for index, record := range records {
					if record.Id == question.Word.ID {
						record.Set("state", question.Word)
						if err := tx.Save(record); err != nil {
							return err
						}
						words[index] = question.Word
						break
					}
				}
			}
		}
		record, _, err := phraseProgress(tx, owner)
		if err != nil {
			return err
		}
		progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = "", "", ""
		if question != nil {
			progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = question.Word.ID, question.Direction, day
		}
		study = studyFor(words, days, day)
		return savePhraseProgress(tx, owner, record, progress)
	})
	if err != nil {
		return bad(event, "Kalıp hazırlanamadı. Tekrar dene.")
	}
	return event.JSON(http.StatusOK, map[string]any{"question": question, "study": study})
}

func phraseAnswerRoute(event *core.RequestEvent) error {
	var input struct {
		RequestID string `json:"requestId"`
		WordID    string `json:"wordId"`
		Direction string `json:"direction"`
		Given     string `json:"given"`
		Hint      bool   `json:"hint"`
	}
	if err := decodeBody(event.Request, &input); err != nil || len(input.RequestID) < 16 || len(input.RequestID) > 80 || len(input.Given) > 2000 || strings.TrimSpace(input.Given) == "" || (input.Direction != "en2tr" && input.Direction != "tr2en") {
		return bad(event, "Geçersiz cevap.")
	}
	owner := currentUser(event)
	var outcome AnswerOutcome
	err := event.App.RunInTransaction(func(tx core.App) error {
		receipts, err := tx.FindRecordsByFilter("phrase_answer_receipts", "owner = {:owner} && request_id = {:id}", "", 1, 0, dbx.Params{"owner": owner, "id": input.RequestID})
		if err != nil {
			return err
		}
		if len(receipts) > 0 {
			return receipts[0].UnmarshalJSONField("result", &outcome)
		}
		record, err := tx.FindRecordById("phrases", input.WordID)
		if err != nil || record.GetString("owner") != owner {
			return errWordNotFound
		}
		word, err := loadWord(record)
		if err != nil {
			return err
		}
		progressRecord, progress, err := phraseProgress(tx, owner)
		if err != nil {
			return err
		}
		day := today()
		if progress.ActiveWordID != word.ID || progress.ActiveDirection != input.Direction || progress.ActiveDay != day {
			return fmt.Errorf("aktif kalıp değişti")
		}
		dailyRecords, err := tx.FindRecordsByFilter("phrase_daily_stats", "owner = {:owner} && day = {:day}", "", 1, 0, dbx.Params{"owner": owner, "day": day})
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
			collection, err := tx.FindCollectionByNameOrId("phrase_daily_stats")
			if err != nil {
				return err
			}
			dailyRecord = core.NewRecord(collection)
			dailyRecord.Set("owner", owner)
			dailyRecord.Set("day", day)
		}
		correct := matchesPhrase(word, input.Direction, input.Given)
		given := ""
		if correct {
			if input.Direction == "tr2en" {
				given = word.En
			} else {
				given = meanings(word.Tr)[0]
			}
		}
		outcome = applyAnswer(&word, &daily, &progress, input.Direction, given, input.Hint, false, 0, day)
		progress.ActiveWordID, progress.ActiveDirection, progress.ActiveDay = "", "", ""
		record.Set("state", word)
		if err := tx.Save(record); err != nil {
			return err
		}
		dailyRecord.Set("stats", daily)
		if err := tx.Save(dailyRecord); err != nil {
			return err
		}
		if err := savePhraseProgress(tx, owner, progressRecord, progress); err != nil {
			return err
		}
		words, err := answerWordStates(tx, "phrases", owner)
		if err != nil {
			return err
		}
		outcome.Update = answerUpdate(words, progress, day, false)
		collection, err := tx.FindCollectionByNameOrId("phrase_answer_receipts")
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
		return wordUpdateError(event, err, "Kalıp cevabı kaydedilemedi. Tekrar dene.")
	}
	return event.JSON(http.StatusOK, outcome)
}
