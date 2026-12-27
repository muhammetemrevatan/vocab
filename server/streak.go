package main

import (
	"sort"
	"time"
)

const freezeCooldownDays = 7

type streakSummary struct {
	Days       int
	FrozenDays []string
}

func learningStreak(days []DailyStats, day string) streakSummary {
	active := make([]string, 0, len(days))
	for _, d := range days {
		if d.Correct+d.Incorrect > 0 {
			active = append(active, d.Date)
		}
	}
	return streakForDates(active, day)
}

// Replay study dates so a freeze is the same on every device. The first
// missed day of a gap can be frozen, even if a second miss later breaks it.
func streakForDates(active []string, day string) streakSummary {
	today, err := time.Parse(dateLayout, day)
	result := streakSummary{FrozenDays: []string{}}
	if err != nil {
		return result
	}
	sort.Strings(active)
	var lastStudy, lastFreeze time.Time
	continues := func(next time.Time) bool {
		missed := lastStudy.AddDate(0, 0, 1)
		if !missed.Before(next) {
			return true
		}
		if !lastFreeze.IsZero() && missed.Before(lastFreeze.AddDate(0, 0, freezeCooldownDays)) {
			return false
		}
		lastFreeze = missed
		result.FrozenDays = append(result.FrozenDays, missed.Format(dateLayout))
		return next.Equal(missed.AddDate(0, 0, 1))
	}
	for _, date := range active {
		studied, err := time.Parse(dateLayout, date)
		if err != nil || !studied.After(lastStudy) || studied.After(today) {
			continue
		}
		if !lastStudy.IsZero() && !continues(studied) {
			result.Days = 0
		}
		result.Days++
		lastStudy = studied
	}
	// Today is still open, so only evaluate gaps before it.
	if !lastStudy.IsZero() && lastStudy.Before(today) && !continues(today) {
		result.Days = 0
	}
	return result
}
