// Package difficulty scores normal word practice from saved daily first attempts.
package difficulty

import (
	"math"
	"sort"
	"time"
)

type Attempt struct {
	Date     string `json:"date"`
	Result   string `json:"result"`
	Learning bool   `json:"learning"`
}

// Score includes the learning day. An absent history is not evidence of a miss.
func Score(enToTr, trToEn []Attempt, through string) (float64, bool) {
	const window = 20
	attempts := make([]Attempt, 0, len(enToTr)+len(trToEn))
	for _, track := range [][]Attempt{enToTr, trToEn} {
		seen := make(map[string]bool)
		for _, a := range track {
			if seen[a.Date] || a.Date > through {
				continue
			}
			if _, err := time.Parse(time.DateOnly, a.Date); err != nil {
				continue
			}
			if a.Result != "correct" && a.Result != "supported" && a.Result != "wrong" {
				continue
			}
			seen[a.Date] = true
			attempts = append(attempts, a)
		}
	}
	if len(attempts) == 0 {
		return 0, false
	}
	sort.SliceStable(attempts, func(i, j int) bool { return attempts[i].Date < attempts[j].Date })
	if len(attempts) > window {
		attempts = attempts[len(attempts)-window:]
	}

	// Only dates are stored. Share the two ranks for a day so neither direction
	// gets more weight just because it was read second.
	var points, weight float64
	for i, a := range attempts {
		rank := float64(i + 1)
		if i+1 < len(attempts) && a.Date == attempts[i+1].Date {
			rank += 0.5
		} else if i > 0 && a.Date == attempts[i-1].Date {
			rank -= 0.5
		}
		weight += rank
		switch a.Result {
		case "correct":
			points += rank
		case "supported":
			points += rank / 2
		}
	}
	accuracy := (points + 1) / (weight + 2)
	return math.Round((1+4*(1-accuracy))*10) / 10, true
}
