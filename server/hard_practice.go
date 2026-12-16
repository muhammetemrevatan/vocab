package main

import (
	"net/http"
	"sort"

	"github.com/pocketbase/pocketbase/core"
)

const hardPracticeThreshold = 2.3

func requireFinishedStudy(app core.App, owner string) error {
	_, progress, err := getProgress(app, owner)
	if err != nil {
		return err
	}
	day := today()
	if progress.CompletedDay == day {
		return nil
	}
	words, err := answerWordStates(app, "words", owner)
	if err != nil {
		return err
	}
	if studyIncomplete(words, nil, progress, day) {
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
		if eligibleForPractice(&word, true) {
			words = append(words, wordView{WordState: word, Image: records[i].GetString("image")})
		}
	}
	sort.SliceStable(words, func(i, j int) bool { return words[i].Difficulty > words[j].Difficulty })
	return event.JSON(http.StatusOK, map[string]any{"words": words, "threshold": hardPracticeThreshold})
}

// Return IDs only: both clients already have the complete word list.
func extraWordsRoute(event *core.RequestEvent) error {
	owner := currentUser(event)
	words, err := answerWordStates(event.App, "words", owner)
	if err != nil {
		return err
	}
	_, progress, err := getProgress(event.App, owner)
	if err != nil {
		return err
	}
	if studyIncomplete(words, nil, progress, today()) {
		return wordUpdateError(event, errStudyIncomplete, "Günlük çalışma kontrol edilemedi.")
	}
	ids := make([]string, 0)
	for i := range words {
		if eligibleForPractice(&words[i], false) {
			ids = append(ids, words[i].ID)
		}
	}
	return event.JSON(http.StatusOK, map[string]any{"ids": ids})
}
