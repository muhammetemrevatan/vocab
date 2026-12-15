package difficulty

import (
	"fmt"
	"testing"
)

func TestScoreFirstAttempts(t *testing.T) {
	const day = "2026-10-12"
	correct := Attempt{Date: day, Result: "correct"}
	wrong := Attempt{Date: day, Result: "wrong", Learning: true}
	supported := Attempt{Date: day, Result: "supported"}
	for _, tc := range []struct {
		name string
		a, b []Attempt
		want float64
	}{
		{"learning day paired miss", []Attempt{wrong}, []Attempt{wrong}, 4.2},
		{"same date equal ranks", []Attempt{correct}, []Attempt{wrong}, 3},
		{"swapped directions", []Attempt{wrong}, []Attempt{correct}, 3},
		{"assistance gets half", []Attempt{supported}, nil, 3},
		{"first per direction only", []Attempt{wrong, correct}, []Attempt{supported, correct}, 3.6},
		{"sort across tracks", []Attempt{correct}, []Attempt{{Date: "2026-10-01", Result: "wrong"}}, 2.6},
		{"latest miss heavier", []Attempt{wrong, {Date: "2026-10-01", Result: "correct"}}, nil, 3.4},
		{"invalid and future ignored", []Attempt{{Date: "2026-02-31", Result: "wrong"}, {Date: "2026-10-13", Result: "wrong"}, {Date: day, Result: "bad"}, correct}, nil, 2.3},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got, ok := Score(tc.a, tc.b, day)
			if !ok || got != tc.want {
				t.Fatalf("got %v, %v; want %v", got, ok, tc.want)
			}
		})
	}
	if _, ok := Score(nil, nil, day); ok {
		t.Fatal("cannot score missing history")
	}
}

func TestOnlyLastTwentyAcrossBothDirections(t *testing.T) {
	var tracks [2][]Attempt
	for i := 1; i <= 30; i++ {
		result := "wrong"
		if i > 10 {
			result = "correct"
		}
		tracks[i%2] = append(tracks[i%2], Attempt{Date: fmt.Sprintf("2026-10-%02d", i), Result: result})
	}
	got, ok := Score(tracks[0], tracks[1], "2026-10-31")
	if !ok || got != 1 {
		t.Fatalf("older failures leaked into 20-attempt window: %v", got)
	}
}
