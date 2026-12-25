package main

import (
	"net/http"

	"github.com/pocketbase/pocketbase/core"
)

type reminderStatus struct {
	Day     string `json:"day"`
	Pending bool   `json:"pending"`
}

func reminderStatusRoute(event *core.RequestEvent) error {
	owner := currentUser(event)
	words, err := answerWordStates(event.App, "words", owner)
	if err != nil {
		return err
	}
	_, progress, err := getProgress(event.App, owner)
	if err != nil {
		return err
	}
	day := today()
	return event.JSON(http.StatusOK, reminderStatus{Day: day, Pending: studyIncomplete(words, progress, day)})
}
