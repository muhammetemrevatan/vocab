package main

import (
	"net/http"
	"sort"

	"github.com/pocketbase/pocketbase/core"
)

const hardPracticeThreshold = 2.3

func requireFinishedStudy(app core.App, owner string) error {
	_, words, _, progress, err := loadStudy(app, "words", "progress", owner)
	if err != nil {
		return err
	}
	if studyIncomplete(words, nil, progress, today()) {
		return errStudyIncomplete
	}
	return nil
}

func hardWordsRoute(event *core.RequestEvent) error {
	owner := currentUser(event)
	records, states, _, progress, err := loadStudy(event.App, "words", "progress", owner)
	if err != nil {
		return err
	}
	if studyIncomplete(states, nil, progress, today()) {
		return wordUpdateError(event, errStudyIncomplete, "Günlük çalışma kontrol edilemedi.")
	}
	words := make([]wordView, 0)
	for i, word := range states {
		if word.Asked > 0 && word.Difficulty >= hardPracticeThreshold {
			words = append(words, wordView{WordState: word, Image: records[i].GetString("image")})
		}
	}
	sort.SliceStable(words, func(i, j int) bool { return words[i].Difficulty > words[j].Difficulty })
	return event.JSON(http.StatusOK, map[string]any{"words": words, "threshold": hardPracticeThreshold})
}
