package main

import (
	"regexp"
	"strings"
)

// WordPractice is derived from the current snapshot, never a second scheduler.
// Remaining counts distinct review words plus the unused daily allowance.
type WordPractice struct {
	Remaining     int  `json:"remaining"`
	ReviewCount   int  `json:"reviewCount"`
	CanStartExtra bool `json:"canStartExtra"`
	CanStartHard  bool `json:"canStartHard"`
}

type PracticeRules struct {
	ReviewIntervals []int   `json:"reviewIntervals"`
	HardThreshold   float64 `json:"hardThreshold"`
}

func practiceRules() *PracticeRules {
	return &PracticeRules{ReviewIntervals: intervals, HardThreshold: hardPracticeThreshold}
}

func eligibleForPractice(w *WordState, hard bool) bool {
	return w.Asked > 0 && (!hard || w.Difficulty >= hardPracticeThreshold)
}

func retryDelay(t *DirectionState, p Progress) int {
	delay := t.RepeatAtSeq - p.Sequence
	if t.SmartStep > 0 {
		delay += p.PairedMisses - t.PairedAtRepeat
	}
	return delay
}

func countedReview(t *DirectionState, p Progress, day string) bool {
	if t.NextReviewDate != "" && t.NextReviewDate <= day {
		return true
	}
	if t.RepeatDate != day {
		return false
	}
	return t.SmartStep < 2 || retryDelay(t, p) <= 0
}

func practiceSummary(words []WordState, study Study, p Progress, locked bool) *WordPractice {
	s := &WordPractice{}
	for i := range words {
		w := &words[i]
		if !eligibleForPractice(w, false) {
			continue
		}
		if !locked {
			s.CanStartExtra = true
			if eligibleForPractice(w, true) {
				s.CanStartHard = true
				break
			}
			continue
		}
		due := w.NextReviewDate <= study.Day
		if d := w.DirectionReview; d != nil {
			due = countedReview(&d.EnToTr, p, study.Day) || countedReview(&d.TrToEn, p, study.Day)
		}
		if due {
			s.ReviewCount++
		}
	}
	if locked {
		s.Remaining = s.ReviewCount + max(0, study.NewLimit-study.Introduced)
	}
	return s
}

func learningStreak(days []DailyStats, day string) int {
	active := make(map[string]bool, len(days))
	for _, d := range days {
		if d.Correct+d.Incorrect > 0 {
			active[d.Date] = true
		}
	}
	return streakForDates(active, day)
}

func streakForDates(active map[string]bool, day string) int {
	if !active[day] {
		day = addDays(day, -1)
	}
	count := 0
	for active[day] {
		count++
		day = addDays(day, -1)
	}
	return count
}

func normalizeQuotes(text string) string {
	return strings.NewReplacer("’", "'", "‘", "'").Replace(strings.TrimSpace(text))
}

func wordTranscript(text string) string {
	text = normalizeQuotes(text)
	return strings.TrimSpace(strings.TrimRight(text, ".!?…,"))
}

// Only suggest a retry. A near miss must never grant credit.
var singleWord = regexp.MustCompile("^[a-z]+$")
var wordSequence = regexp.MustCompile("^[a-z]+( [a-z]+)*$")

// Callers restrict both arguments to ASCII letters.
func oneEditApart(a, b string) bool {
	if len(a) > len(b) {
		a, b = b, a
	}
	if len(b)-len(a) > 1 || a == b {
		return false
	}
	i := 0
	for i < len(a) && a[i] == b[i] {
		i++
	}
	if len(a) != len(b) {
		return a[i:] == b[i+1:]
	}
	if a[i+1:] == b[i+1:] {
		return true
	}
	return i+1 < len(a) && a[i] == b[i+1] && a[i+1] == b[i] && a[i+2:] == b[i+2:]
}

func likelyTypo(w WordState, direction, given string) bool {
	if direction == "tr2en" {
		target, answer := normalEnglish(w.En), normalEnglish(given)
		return len(target) >= 5 && singleWord.MatchString(target) && singleWord.MatchString(answer) && oneEditApart(target, answer)
	}
	allowed := acceptedMeanings(w)
	unknown := ""
	for _, part := range meanings(given) {
		key := keyboardMeaning(part)
		if allowed[key] {
			continue
		}
		if unknown != "" && unknown != key {
			return false
		}
		unknown = key
	}
	if !wordSequence.MatchString(unknown) {
		return false
	}
	parts := strings.Split(unknown, " ")
	for target := range allowed {
		if !wordSequence.MatchString(target) || len(target)-strings.Count(target, " ") < 5 {
			continue
		}
		words := strings.Split(target, " ")
		if len(words) != len(parts) {
			continue
		}
		diffs := 0
		for i, part := range parts {
			if words[i] != part {
				if !oneEditApart(words[i], part) {
					diffs = 2
					break
				}
				diffs++
			}
		}
		if diffs == 1 {
			return true
		}
	}
	return false
}
