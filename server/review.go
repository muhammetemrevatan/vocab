package main

import (
	"math"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/muhammetemrevatan/vocab/server/internal/difficulty"
	"golang.org/x/text/cases"
	"golang.org/x/text/language"
	"golang.org/x/text/unicode/norm"
)

const dateLayout = "2006-01-02"

var (
	istanbul, _ = time.LoadLocation("Europe/Istanbul")
	space       = regexp.MustCompile(`\s+`)
	separator   = regexp.MustCompile(`[,/;\n]+`)
	intervals   = []int{1, 2, 3, 7, 14, 30}
)

type FirstAttempt = difficulty.Attempt

type AnswerHistory struct {
	Date    string `json:"date"`
	Correct bool   `json:"correct"`
	Hint    bool   `json:"hint"`
	Context bool   `json:"context"`
}

type DirectionState struct {
	Asked           int             `json:"asked"`
	Correct         int             `json:"correct"`
	Incorrect       int             `json:"incorrect"`
	HintUsed        int             `json:"hintUsed"`
	ContextAsked    int             `json:"contextAsked"`
	ContextCorrect  int             `json:"contextCorrect"`
	ContextRun      int             `json:"contextRun"`
	Streak          int             `json:"streak"`
	WrongStreak     int             `json:"wrongStreak"`
	Established     bool            `json:"established"`
	StartedDate     string          `json:"startedDate"`
	LastAttemptDate string          `json:"lastAttemptDate"`
	LastAskedDate   string          `json:"lastAskedDate"`
	LastPassedDate  string          `json:"lastPassedDate"`
	NextReviewDate  string          `json:"nextReviewDate"`
	ReviewStage     int             `json:"reviewStage"`
	RepeatAtSeq     int             `json:"repeatAtSeq,omitempty"`
	SmartStep       int             `json:"smartStep,omitempty"`
	PairedAtRepeat  int             `json:"pairedAtRepeat,omitempty"`
	RepeatDate      string          `json:"repeatDate,omitempty"`
	RecallAsked     int             `json:"recallAsked"`
	RecallCorrect   int             `json:"recallCorrect"`
	RecallSupported int             `json:"recallSupported"`
	RecallWrong     int             `json:"recallWrong"`
	FirstAttempts   []FirstAttempt  `json:"firstAttempts"`
	RecentAnswers   []AnswerHistory `json:"recentAnswers"`
}

type DirectionReview struct {
	Version int            `json:"version"`
	EnToTr  DirectionState `json:"en2tr"`
	TrToEn  DirectionState `json:"tr2en"`
}

type ContextExample struct {
	Sentence string   `json:"sentence"`
	Meanings []string `json:"meanings"`
}

type ContextPack struct {
	Version  int              `json:"version"`
	Word     string           `json:"word"`
	Examples []ContextExample `json:"examples"`
}

type MeaningCount struct {
	Asked     int `json:"asked"`
	Correct   int `json:"correct"`
	Incorrect int `json:"incorrect"`
	Supported int `json:"supported"`
}

type WordState struct {
	SentenceTr      string                  `json:"sentenceTr,omitempty"`
	ID              string                  `json:"id"`
	En              string                  `json:"en"`
	Tr              string                  `json:"tr"`
	Sentence        string                  `json:"sentence"`
	Asked           int                     `json:"asked"`
	Correct         int                     `json:"correct"`
	Incorrect       int                     `json:"incorrect"`
	HintUsed        int                     `json:"hintUsed"`
	Streak          int                     `json:"streak"`
	WrongStreak     int                     `json:"wrongStreak"`
	Difficulty      float64                 `json:"difficulty"`
	MeaningStats    map[string]MeaningCount `json:"meaningStats"`
	ContextPack     *ContextPack            `json:"contextPack"`
	Mnemonic        string                  `json:"mnemonic,omitempty"`
	ContextRun      int                     `json:"contextRun"`
	ContextAsked    int                     `json:"contextAsked"`
	ContextCorrect  int                     `json:"contextCorrect"`
	ContextSentence string                  `json:"contextSentence"`
	ContextAttempts int                     `json:"contextAttempts"`
	DirectionReview *DirectionReview        `json:"directionReview"`
	NextReviewDate  string                  `json:"nextReviewDate"`
	ReviewStage     int                     `json:"reviewStage"`
	FirstStudyDate  string                  `json:"firstStudyDate"`
	LastAskedDate   string                  `json:"lastAskedDate"`
	LastPassedDate  string                  `json:"lastPassedDate"`
	RecentAnswers   []AnswerHistory         `json:"recentAnswers"`
	RepeatIn        *int                    `json:"repeatIn"`
	RepeatDate      string                  `json:"repeatDate"`
	AddedAt         int64                   `json:"addedAt"`
	Learned         bool                    `json:"learned"`

	KnownOnFirstAnswer bool `json:"knownOnFirstAnswer,omitempty"`
}

type NewWord struct {
	ID      string `json:"id"`
	En      string `json:"en"`
	Tr      string `json:"tr"`
	Learned bool   `json:"learned"`
}

type DailyStats struct {
	Date           string    `json:"date"`
	Correct        int       `json:"correct"`
	Incorrect      int       `json:"incorrect"`
	Hints          int       `json:"hints"`
	HintedCorrect  int       `json:"hintedCorrect"`
	ContextAnswers int       `json:"contextAnswers"`
	ContextCorrect int       `json:"contextCorrect"`
	OldReviews     int       `json:"oldReviews"`
	OldIDs         []string  `json:"oldIds"`
	NewWords       []NewWord `json:"newWords"`
}

type Study struct {
	Day        string  `json:"day"`
	NewLimit   int     `json:"newLimit"`
	Total      int     `json:"total"`
	Rate       float64 `json:"rate"`
	Introduced int     `json:"introduced"`
}

type TomorrowSummary struct {
	Day         string  `json:"day"`
	ReviewCount int     `json:"reviewCount"`
	NewLimit    int     `json:"newLimit"`
	Rate        float64 `json:"rate"`
}

func tomorrowSummary(words []WordState, days []DailyStats, day string) TomorrowSummary {
	nextDay := addDays(day, 1)
	study := studyFor(words, days, nextDay)
	summary := TomorrowSummary{Day: nextDay, Rate: study.Rate}
	available := 0
	seen := make(map[string]bool)
	for _, word := range words {
		if word.Asked == 0 {
			if !word.Learned || word.NextReviewDate <= nextDay {
				available++
			}
			continue
		}
		due := word.NextReviewDate <= nextDay
		if word.DirectionReview != nil {
			due = word.DirectionReview.EnToTr.NextReviewDate <= nextDay || word.DirectionReview.TrToEn.NextReviewDate <= nextDay
		}
		if due && !seen[word.ID] {
			summary.ReviewCount++
			seen[word.ID] = true
		}
	}
	summary.NewLimit = min(available, study.NewLimit)
	return summary
}

type Progress struct {
	Turn              string    `json:"turn,omitempty"`
	HintsDay          string    `json:"hintsDay,omitempty"`
	Hinted            string    `json:"hinted,omitempty"`
	Supported         string    `json:"supported,omitempty"`
	CompletedDay      string    `json:"completedDay,omitempty"`
	ActiveWordID      string    `json:"activeWordId,omitempty"`
	ActiveDirection   string    `json:"activeDirection,omitempty"`
	ActiveDay         string    `json:"activeDay,omitempty"`
	HintEditWordID    string    `json:"hintEditWordId,omitempty"`
	HintEditDay       string    `json:"hintEditDay,omitempty"`
	HintEditSequence  int       `json:"hintEditSequence,omitempty"`
	DesktopImportHash string    `json:"desktopImportHash,omitempty"`
	Sequence          int       `json:"sequence"`
	PairedMisses      int       `json:"pairedMisses,omitempty"`
	LastWordID        string    `json:"lastWordId"`
	LastDirection     string    `json:"lastDirection"`
	RecentReviewDay   string    `json:"recentReviewDay,omitempty"`
	RecentReviewWords [4]string `json:"recentReviewWords,omitzero"`
}

type Question struct {
	Turn            string    `json:"turn,omitempty"`
	Sequence        int       `json:"sequence"`
	Hinted          bool      `json:"hinted,omitempty"`
	Supported       bool      `json:"supported,omitempty"`
	CanEditExample  bool      `json:"canEditExample,omitempty"`
	Word            WordState `json:"word"`
	Direction       string    `json:"direction"`
	ContextEligible bool      `json:"contextEligible"`
}

type AnswerUpdate struct {
	Practice          *WordPractice   `json:"practice,omitempty"`
	LearningStreak    *int            `json:"learningStreak,omitempty"`
	Study             Study           `json:"study"`
	Progress          Progress        `json:"progress"`
	Tomorrow          TomorrowSummary `json:"tomorrow"`
	WordEditingLocked bool            `json:"wordEditingLocked"`
}

type AnswerOutcome struct {
	SmartGap       int           `json:"smartGap,omitempty"`
	PairedWrong    bool          `json:"pairedWrong,omitempty"`
	Update         *AnswerUpdate `json:"update,omitempty"`
	Correct        bool          `json:"correct"`
	Expected       string        `json:"expected"`
	First          bool          `json:"first"`
	Learning       bool          `json:"learning"`
	Result         string        `json:"result"`
	NextReviewDate string        `json:"nextReviewDate"`
	ReviewStage    int           `json:"reviewStage"`
	Word           WordState     `json:"word"`
	Daily          DailyStats    `json:"daily"`
}

func today() string { return time.Now().In(istanbul).Format(dateLayout) }

func addDays(date string, days int) string {
	t, err := time.ParseInLocation(dateLayout, date, istanbul)
	if err != nil {
		t, _ = time.ParseInLocation(dateLayout, today(), istanbul)
	}
	return t.AddDate(0, 0, days).Format(dateLayout)
}

func validDate(value string) bool {
	t, err := time.ParseInLocation(dateLayout, value, istanbul)
	return err == nil && t.Format(dateLayout) == value
}

func normal(value string) string {
	return space.ReplaceAllString(strings.TrimSpace(cases.Lower(language.Turkish).String(value)), " ")
}

func normalEnglish(value string) string {
	return space.ReplaceAllString(strings.TrimSpace(cases.Lower(language.English).String(value)), " ")
}

func meanings(value string) []string {
	parts, unique := separator.Split(value, -1), make(map[string]bool)
	var out []string
	for _, part := range parts {
		part = normal(part)
		if part != "" && !unique[part] {
			unique[part] = true
			out = append(out, part)
		}
	}
	return out
}

var turkishKeyboardLetters = strings.NewReplacer("ç", "c", "ğ", "g", "ı", "i", "ö", "o", "ş", "s", "ü", "u")

// Meanings passed here are already lowercased by meanings().
func keyboardMeaning(meaning string) string {
	return turkishKeyboardLetters.Replace(norm.NFC.String(meaning))
}

func acceptedMeanings(w WordState) map[string]bool {
	accepted := meanings(w.Tr)
	if w.ContextPack != nil && normalEnglish(w.ContextPack.Word) == normalEnglish(w.En) {
		for _, example := range w.ContextPack.Examples {
			for _, meaning := range example.Meanings {
				accepted = append(accepted, meanings(meaning)...)
			}
		}
	}
	allowed := make(map[string]bool, len(accepted))
	for _, meaning := range accepted {
		allowed[keyboardMeaning(meaning)] = true
	}
	return allowed
}

func matchesAnswer(w WordState, direction, given string) bool {
	if direction == "tr2en" {
		return normalEnglish(given) != "" && normalEnglish(given) == normalEnglish(w.En)
	}
	allowed := acceptedMeanings(w)
	provided := meanings(given)
	if len(provided) == 0 {
		return false
	}
	for _, answer := range provided {
		if !allowed[keyboardMeaning(answer)] {
			return false
		}
	}
	return true
}

func recalledMeanings(saved, direction, given string) []string {
	if direction != "en2tr" {
		return nil
	}
	originals := meanings(saved)
	credited := make(map[string]bool)
	var result []string
	for _, answer := range meanings(given) {
		key := keyboardMeaning(answer)
		match := ""
		count := 0
		for _, original := range originals {
			if original == answer {
				match, count = original, 1
				break
			}
			if keyboardMeaning(original) == key {
				match = original
				count++
			}
		}
		if count == 1 && !credited[match] {
			credited[match] = true
			result = append(result, match)
		}
	}
	return result
}

func matchesContextAnswer(w WordState, exampleIndex int, given string) bool {
	if w.ContextPack == nil || normalEnglish(w.ContextPack.Word) != normalEnglish(w.En) || exampleIndex < 0 || exampleIndex >= len(w.ContextPack.Examples) {
		return false
	}
	// Context is a learning aid; every saved meaning of the word remains valid.
	return matchesAnswer(w, "en2tr", given)
}

func direction(w *WordState, name string) *DirectionState {
	if name == "tr2en" {
		return &w.DirectionReview.TrToEn
	}
	return &w.DirectionReview.EnToTr
}

func ensureDirections(w *WordState, day string, sequence int) {
	if w.DirectionReview != nil && w.DirectionReview.Version == 1 {
		return
	}
	seed := func() DirectionState {
		date := w.NextReviewDate
		if !validDate(date) {
			date = day
		}
		stage := max(0, min(len(intervals), w.ReviewStage))
		track := DirectionState{NextReviewDate: date, ReviewStage: stage, Established: w.Asked > 0, StartedDate: w.FirstStudyDate}
		if w.RepeatDate == day && w.RepeatIn != nil {
			track.RepeatAtSeq = sequence + max(0, *w.RepeatIn) + 1
			track.RepeatDate = day
		}
		return track
	}
	w.DirectionReview = &DirectionReview{Version: 1, EnToTr: seed(), TrToEn: seed()}
}

func trackAccuracy(track *DirectionState) float64 {
	var weight, score float64
	index := 0
	for _, first := range track.FirstAttempts {
		if first.Learning {
			continue
		}
		index++
		w := float64(index)
		weight += w
		switch first.Result {
		case "correct":
			score += w
		case "supported":
			score += w * .5
		}
	}
	if weight == 0 {
		return .5
	}
	return (score + 1) / (weight + 2)
}

func legacyAccuracy(w *WordState) float64 {
	if len(w.RecentAnswers) == 0 {
		if w.Asked == 0 {
			return .5
		}
		return float64(w.Correct+2) / float64(w.Asked+4)
	}
	var weight, score float64
	for i, answer := range w.RecentAnswers {
		part := float64(i + 1)
		weight += part
		if answer.Correct {
			if answer.Hint || answer.Context {
				score += part * .5
			} else {
				score += part
			}
		}
	}
	return (score + 1) / (weight + 2)
}

func cappedHistory[T any](items []T) []T {
	if len(items) > 20 {
		return items[len(items)-20:]
	}
	return items
}

func syncDirections(w *WordState) {
	a, b := &w.DirectionReview.EnToTr, &w.DirectionReview.TrToEn
	w.NextReviewDate = a.NextReviewDate
	if b.NextReviewDate < w.NextReviewDate {
		w.NextReviewDate = b.NextReviewDate
	}
	w.ReviewStage = min(a.ReviewStage, b.ReviewStage)
}

func recordDaily(daily *DailyStats, w *WordState, correct, hint, context bool) {
	if correct {
		daily.Correct++
	} else {
		daily.Incorrect++
	}
	if hint {
		daily.Hints++
		if correct {
			daily.HintedCorrect++
		}
	}
	if context {
		daily.ContextAnswers++
		if correct && !hint {
			daily.ContextCorrect++
		}
	}
	var fresh *NewWord
	for i := range daily.NewWords {
		if daily.NewWords[i].ID == w.ID {
			fresh = &daily.NewWords[i]
			break
		}
	}
	if fresh == nil && (w.Asked == 0 || w.FirstStudyDate == daily.Date) {
		daily.NewWords = append(daily.NewWords, NewWord{ID: w.ID, En: w.En, Tr: w.Tr})
		fresh = &daily.NewWords[len(daily.NewWords)-1]
	}
	if fresh != nil {
		if correct && !hint && !context {
			fresh.Learned = true
		}
		return
	}
	daily.OldReviews++
	for _, id := range daily.OldIDs {
		if id == w.ID {
			return
		}
	}
	daily.OldIDs = append(daily.OldIDs, w.ID)
}

func refreshWordDifficulty(w *WordState, day string) {
	d := w.DirectionReview
	if w.Asked == 0 || d == nil {
		return
	}
	if score, ok := difficulty.Score(d.EnToTr.FirstAttempts, d.TrToEn.FirstAttempts, day); ok {
		w.Difficulty = score
	}
}

func applyWordAnswer(w *WordState, daily *DailyStats, progress *Progress, name, given string, hint, context bool, contextIndex int, day string) AnswerOutcome {
	newWord := w.Asked == 0
	previousDifficulty := w.Difficulty
	ensureDirections(w, day, progress.Sequence)
	track := direction(w, name)
	step := 0
	if track.RepeatDate == day {
		step = track.SmartStep
	}
	outcome := applyAnswer(w, daily, progress, name, given, hint, context, contextIndex, day)
	if newWord && outcome.Result == "correct" {
		w.KnownOnFirstAnswer = true
	}
	if newWord && !outcome.Correct {
		other := "en2tr"
		if name == other {
			other = "tr2en"
		}
		applyAnswer(w, daily, progress, other, "", false, false, 0, day)
		// Both directions count in statistics, but only one card was answered.
		progress.PairedMisses++
		scheduleSmartRetry(direction(w, other), *progress, day, 1)
		outcome.PairedWrong = true
		outcome.Daily = *daily
	}
	// Score once after both sides of a paired miss. The shared answer path
	// keeps its existing scoring for phrase and sentence practice.
	w.Difficulty = previousDifficulty
	if outcome.First || outcome.PairedWrong {
		refreshWordDifficulty(w, day)
	}
	track.SmartStep, track.PairedAtRepeat = 0, 0
	if outcome.Result != "correct" {
		if step > 0 || w.FirstStudyDate == day || previousDifficulty >= hardPracticeThreshold || w.Difficulty >= hardPracticeThreshold {
			scheduleSmartRetry(track, *progress, day, 1)
		}
	} else if step > 0 && step < len(smartGaps) {
		scheduleSmartRetry(track, *progress, day, step+1)
	}
	if track.SmartStep > 0 {
		outcome.SmartGap = smartGaps[track.SmartStep-1]
	}
	// Remember the card that was shown, including when the first wrong
	// answer also grades the other direction.
	progress.LastDirection = name
	if progress.RecentReviewDay != day {
		progress.RecentReviewDay = day
		progress.RecentReviewWords = [4]string{}
	}
	recent := progress.RecentReviewWords[:]
	copy(recent, recent[1:])
	recent[len(recent)-1] = w.ID
	outcome.Word = *w
	return outcome
}

// Only the first retry is mandatory. Longer gaps use other available cards
// and never change the calendar schedule or bypass the daily new-word limit.
var smartGaps = [...]int{3, 10, 25}

func scheduleSmartRetry(track *DirectionState, progress Progress, day string, step int) {
	track.SmartStep = step
	track.RepeatDate = day
	track.RepeatAtSeq = progress.Sequence + smartGaps[step-1]
	track.PairedAtRepeat = progress.PairedMisses
}

func correctWordAnswer(w WordState, name, given string, context bool, contextIndex int) bool {
	if context {
		return name == "en2tr" && matchesContextAnswer(w, contextIndex, given)
	}
	return matchesAnswer(w, name, given)
}

func applyAnswer(w *WordState, d *DailyStats, progress *Progress, name, given string, hint, context bool, contextIndex int, day string) AnswerOutcome {
	ensureDirections(w, day, progress.Sequence)
	track := direction(w, name)
	correct := correctWordAnswer(*w, name, given, context, contextIndex)
	first := track.LastAttemptDate != day
	learning := !track.Established || track.StartedDate == day
	result := "wrong"
	if correct {
		result = "correct"
		if hint || context {
			result = "supported"
		}
	}
	if track.StartedDate == "" && !track.Established {
		track.StartedDate = day
	}
	track.Established, track.LastAttemptDate, track.LastAskedDate = true, day, day
	track.Asked++
	if correct {
		track.Correct++
	} else {
		track.Incorrect++
	}
	if hint {
		track.HintUsed++
	}
	if context {
		track.ContextAsked++
		if correct {
			track.ContextCorrect++
		}
		track.ContextRun = min(2, track.ContextRun+1)
	} else {
		track.ContextRun = 0
	}
	if correct {
		track.WrongStreak = 0
	} else {
		track.WrongStreak++
	}
	answer := AnswerHistory{Date: day, Correct: correct, Hint: hint, Context: context}
	track.RecentAnswers = cappedHistory(append(track.RecentAnswers, answer))
	if first {
		track.FirstAttempts = cappedHistory(append(track.FirstAttempts, FirstAttempt{Date: day, Result: result, Learning: learning}))
		if !learning {
			track.RecallAsked++
			switch result {
			case "correct":
				track.RecallCorrect++
			case "supported":
				track.RecallSupported++
			default:
				track.RecallWrong++
			}
		}
	}
	progress.Sequence++
	if result != "correct" {
		track.Streak, track.ReviewStage = 0, 0
		track.RepeatAtSeq = progress.Sequence + 3
		track.RepeatDate = day
		track.NextReviewDate = addDays(day, 1)
	} else {
		track.RepeatAtSeq = 0
		track.RepeatDate = ""
		if first {
			if learning {
				track.ReviewStage = 0
				track.NextReviewDate = addDays(day, 1)
			} else {
				track.Streak++
				track.ReviewStage = min(len(intervals), track.ReviewStage+1)
				track.LastPassedDate = day
				w.LastPassedDate = day
				interval := intervals[max(0, track.ReviewStage-1)]
				if trackAccuracy(track) < .6 {
					interval = min(interval, 1)
				} else if trackAccuracy(track) < .8 {
					interval = min(interval, 3)
				}
				track.NextReviewDate = addDays(day, interval)
			}
		}
	}
	recordDaily(d, w, correct, hint, context)
	if w.Asked == 0 {
		w.FirstStudyDate = day
	}
	w.Asked++
	if correct {
		w.Correct++
	} else {
		w.Incorrect++
	}
	if hint {
		w.HintUsed++
	}
	if context {
		w.ContextAsked++
		if correct {
			w.ContextCorrect++
		}
		w.ContextRun = min(2, w.ContextRun+1)
	} else if name == "en2tr" {
		w.ContextRun = 0
	}
	w.RecentAnswers = cappedHistory(append(w.RecentAnswers, answer))
	w.LastAskedDate = day
	if correct {
		w.WrongStreak = 0
	} else {
		w.WrongStreak++
	}
	if correct && !hint && !context {
		w.Streak++
	} else {
		w.Streak = 0
	}
	w.Difficulty = math.Round((1+4*(1-legacyAccuracy(w)))*10) / 10
	if w.MeaningStats == nil {
		w.MeaningStats = make(map[string]MeaningCount)
	}
	for _, meaning := range recalledMeanings(w.Tr, name, given) {
		stat := w.MeaningStats[meaning]
		stat.Asked++
		if correct && !hint && !context {
			stat.Correct++
		} else if correct {
			stat.Supported++
		} else {
			stat.Incorrect++
		}
		w.MeaningStats[meaning] = stat
	}
	syncDirections(w)
	progress.LastWordID, progress.LastDirection = w.ID, name
	expected := w.Tr
	if name == "tr2en" {
		expected = w.En
	}
	return AnswerOutcome{Correct: correct, Expected: expected, First: first, Learning: learning, Result: result, NextReviewDate: track.NextReviewDate, ReviewStage: track.ReviewStage, Word: *w, Daily: *d}
}

func studyFor(words []WordState, days []DailyStats, day string) Study {
	start := addDays(day, -2)
	study := Study{Day: day, NewLimit: 5}
	// Daily workload includes retries; only the first recall per direction/day
	// measures retention. Never infer historical recalls from aggregate totals.
	for _, word := range words {
		if word.DirectionReview == nil {
			continue
		}
		for _, track := range []DirectionState{word.DirectionReview.EnToTr, word.DirectionReview.TrToEn} {
			seen := make(map[string]bool)
			for _, attempt := range track.FirstAttempts {
				if attempt.Learning || !validDate(attempt.Date) || attempt.Date < start || attempt.Date > day || seen[attempt.Date] {
					continue
				}
				seen[attempt.Date] = true
				study.Total++
				if attempt.Result == "correct" {
					study.Rate++
				} else if attempt.Result == "supported" {
					study.Rate += .5
				}
			}
		}
	}
	if study.Total > 0 {
		study.Rate /= float64(study.Total)
	}
	for _, w := range words {
		if w.FirstStudyDate == day {
			study.Introduced++
			if w.KnownOnFirstAnswer {
				study.NewLimit++
			}
		}
	}
	return study
}

func selectQuestion(words []WordState, study Study, progress Progress, filter, day string) *Question {
	type candidate struct {
		index    int
		name     string
		next     string
		priority float64
		cooling  int
	}
	var ready, due, cooling []candidate
	var fresh []int
	waitingSmart := false
	for i := range words {
		w := &words[i]
		if w.Asked == 0 {
			if !w.Learned || w.NextReviewDate <= day {
				fresh = append(fresh, i)
			}
			continue
		}
		for _, name := range []string{"en2tr", "tr2en"} {
			if filter != "mixed" && filter != name {
				continue
			}
			track := &DirectionState{NextReviewDate: w.NextReviewDate, WrongStreak: w.WrongStreak}
			accuracy := legacyAccuracy(w)
			if w.DirectionReview != nil {
				track = direction(w, name)
				if track.Asked > 0 {
					accuracy = trackAccuracy(track)
				}
			}
			if track.NextReviewDate == "" {
				track.NextReviewDate = day
			}
			repeatToday := track.RepeatDate == day
			repeatDelay := 0
			if repeatToday {
				remaining := retryDelay(track, progress)
				if track.SmartStep > 0 {
					if remaining > 0 {
						if track.SmartStep > 1 {
							continue
						}
						waitingSmart = true
					}
				}
				repeatDelay = max(0, remaining)
			}
			entry := candidate{index: i, name: name, next: track.NextReviewDate, priority: (1-accuracy)*10 + float64(min(5, track.WrongStreak)), cooling: repeatDelay}
			if entry.cooling > 0 {
				cooling = append(cooling, entry)
			} else if repeatToday && track.RepeatAtSeq > 0 {
				ready = append(ready, entry)
			} else if track.NextReviewDate <= day {
				due = append(due, entry)
			}
		}
	}
	compare := func(entries []candidate) {
		sort.SliceStable(entries, func(i, j int) bool {
			a, b := entries[i], entries[j]
			if a.next != b.next {
				return a.next < b.next
			}
			if a.priority != b.priority {
				return a.priority > b.priority
			}
			if words[a.index].ID != words[b.index].ID {
				return words[a.index].ID < words[b.index].ID
			}
			return a.name < b.name
		})
	}
	compare(ready)
	compare(due)
	compare(cooling)
	options := append(ready, due...)
	canIntroduce := len(fresh) > 0 && study.Introduced < study.NewLimit
	if len(options) == 0 && len(cooling) > 0 && !(waitingSmart && canIntroduce) {
		sort.SliceStable(cooling, func(i, j int) bool { return cooling[i].cooling < cooling[j].cooling })
		options = cooling
	}
	if len(options) > 0 {
		chosen := 0
		if filter == "mixed" && progress.RecentReviewDay == day {
			// Prefer a word outside the last four cards. If the pool is small,
			// pick the least recently seen word. For equal recency prefer the
			// other direction, then use the existing retry/date/priority order.
			lastSeen := func(id string) int {
				for i := len(progress.RecentReviewWords) - 1; i >= 0; i-- {
					if progress.RecentReviewWords[i] == id {
						return i
					}
				}
				return -1
			}
			best := lastSeen(words[options[0].index].ID)
			for i, entry := range options[1:] {
				seen := lastSeen(words[entry.index].ID)
				alternates := entry.name != progress.LastDirection && options[chosen].name == progress.LastDirection
				if seen < best || (seen == best && alternates) {
					chosen, best = i+1, seen
				}
			}
		} else if words[options[0].index].ID == progress.LastWordID {
			for i := 1; i < len(options); i++ {
				if words[options[i].index].ID != progress.LastWordID {
					chosen = i
					break
				}
			}
			if chosen == 0 && options[0].name == progress.LastDirection {
				for i := 1; i < len(options); i++ {
					if options[i].name != progress.LastDirection {
						chosen = i
						break
					}
				}
			}
		}
		q := options[chosen]
		w := words[q.index]
		return &Question{Word: w, Direction: q.name, ContextEligible: contextEligible(&w, q.name)}
	}
	sort.SliceStable(fresh, func(i, j int) bool {
		a, b := words[fresh[i]], words[fresh[j]]
		if (a.FirstStudyDate != "") != (b.FirstStudyDate != "") {
			return a.FirstStudyDate != ""
		}
		return a.AddedAt < b.AddedAt
	})
	if len(fresh) == 0 {
		return nil
	}
	w := words[fresh[0]]
	// A displayed card has already reserved its daily slot. Reloading must
	// resume that card rather than consume a second slot or strand the first.
	if w.FirstStudyDate == "" && study.Introduced >= study.NewLimit {
		return nil
	}
	name := "en2tr"
	if filter == "tr2en" {
		name = filter
	}
	return &Question{Word: w, Direction: name}
}

func contextEligible(w *WordState, name string) bool {
	if name != "en2tr" {
		return false
	}
	if w.DirectionReview == nil {
		return w.Incorrect >= 2 && legacyAccuracy(w) < .7 && w.ContextRun < 2
	}
	t := &w.DirectionReview.EnToTr
	if t.Asked == 0 {
		return w.Incorrect >= 2 && legacyAccuracy(w) < .7 && w.ContextRun < 2
	}
	return t.Incorrect >= 2 && trackAccuracy(t) < .7 && t.ContextRun < 2
}
