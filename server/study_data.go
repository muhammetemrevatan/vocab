package main

import (
	"encoding/json"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func loadWordRecords(app core.App, collection, owner string) ([]*core.Record, []WordState, error) {
	records, err := allRecords(app, collection, owner, "created")
	if err != nil {
		return nil, nil, err
	}
	words := make([]WordState, 0, len(records))
	for _, record := range records {
		word, err := loadWord(record)
		if err != nil {
			return nil, nil, err
		}
		words = append(words, word)
	}
	return records, words, nil
}

func answerWordStates(app core.App, collection, owner string) ([]WordState, error) {
	var rows []struct {
		ID    string `db:"id"`
		En    string `db:"en"`
		Tr    string `db:"tr"`
		State []byte `db:"state"`
	}
	err := app.DB().Select("id", "en", "tr", "state").From(collection).
		Where(dbx.HashExp{"owner": owner}).OrderBy("created ASC").Limit(10000).All(&rows)
	if err != nil {
		return nil, err
	}
	words := make([]WordState, len(rows))
	for i, row := range rows {
		word := &words[i]
		if err := json.Unmarshal(row.State, word); err != nil {
			return nil, err
		}
		word.ID, word.En, word.Tr = row.ID, row.En, row.Tr
	}
	return words, nil
}

func loadProgress(app core.App, collection, owner string) (*core.Record, Progress, error) {
	records, err := app.FindRecordsByFilter(collection, "owner = {:owner}", "", 1, 0, dbx.Params{"owner": owner})
	if err != nil || len(records) == 0 {
		return nil, Progress{}, err
	}
	var progress Progress
	err = records[0].UnmarshalJSONField("state", &progress)
	return records[0], progress, err
}

func loadStudy(app core.App, collection, progressCollection, owner string) ([]*core.Record, []WordState, *core.Record, Progress, error) {
	records, words, err := loadWordRecords(app, collection, owner)
	if err != nil {
		return nil, nil, nil, Progress{}, err
	}
	record, progress, err := loadProgress(app, progressCollection, owner)
	return records, words, record, progress, err
}

func wordViews(records []*core.Record, words []WordState) []wordView {
	views := make([]wordView, len(words))
	for i, word := range words {
		views[i] = wordView{WordState: word, Image: records[i].GetString("image")}
	}
	return views
}

func studyIncompleteWithStudy(words []WordState, study Study, progress Progress, day string) bool {
	return progress.CompletedDay != day && selectQuestion(words, study, progress, "mixed", day) != nil
}

func answerUpdateWithStudy(words []WordState, study Study, progress Progress, day string, locked bool) *AnswerUpdate {
	return &AnswerUpdate{Study: study, Progress: progress, Tomorrow: tomorrowSummary(words, day), WordEditingLocked: locked}
}

// Only the first answer of a day can extend the streak. Project dates
// instead of loading historical words and daily statistics on every card.
func streakAfterFirstAnswer(app core.App, owner, day string) (streakSummary, error) {
	var rows []struct{ Day string }
	err := app.DB().NewQuery("SELECT day FROM daily_stats WHERE owner = {:owner} AND day <= {:day} AND (json_extract(stats, '$.correct') > 0 OR json_extract(stats, '$.incorrect') > 0)").Bind(dbx.Params{"owner": owner, "day": day}).All(&rows)
	if err != nil {
		return streakSummary{}, err
	}
	active := make([]string, 0, len(rows))
	for _, row := range rows {
		active = append(active, row.Day)
	}
	return streakForDates(active, day), nil
}
