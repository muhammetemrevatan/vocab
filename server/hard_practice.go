package main

import (
	"net/http"
	"sort"

	"github.com/pocketbase/pocketbase/core"
)

func requireFinishedStudy(app core.App, owner string) error {
	_, words, days, progress, err := loadAll(app, owner)
	if err != nil {
		return err
	}
	if studyIncomplete(words, days, progress, today()) {
		return errStudyIncomplete
	}
	return nil
}

func hardWordsRoute(event *core.RequestEvent) error {
	owner := currentUser(event)
	if err := requireFinishedStudy(event.App, owner); err != nil {
		return wordUpdateError(event, err, "Günlük çalışma kontrol edilemedi.")
	}
	records, _, _, _, err := loadAll(event.App, owner)
	if err != nil {
		return err
	}
	words := make([]wordView, 0)
	for _, record := range records {
		word, err := wordAsView(record)
		if err != nil {
			return err
		}
		if word.Asked > 0 && word.Difficulty >= 3 {
			words = append(words, word)
		}
	}
	sort.SliceStable(words, func(i, j int) bool { return words[i].Difficulty > words[j].Difficulty })
	return event.JSON(http.StatusOK, map[string]any{"words": words, "threshold": 3})
}
