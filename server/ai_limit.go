package main

import (
	"sync"
	"time"
)

type requestWindow struct {
	sync.Mutex
	users     map[string][]time.Time
	perMinute int
}

func newRequestWindow(perMinute int) *requestWindow {
	return &requestWindow{users: make(map[string][]time.Time), perMinute: perMinute}
}

var aiRequests = newRequestWindow(6)

func allowAIGeneration(owner string) bool {
	return aiRequests.allow(owner)
}

func (window *requestWindow) allow(owner string) bool {
	window.Lock()
	defer window.Unlock()
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	for id, timestamps := range window.users {
		if len(timestamps) == 0 || timestamps[len(timestamps)-1].Before(cutoff) {
			delete(window.users, id)
		}
	}
	recent := window.users[owner]
	for len(recent) > 0 && recent[0].Before(cutoff) {
		recent = recent[1:]
	}
	if len(recent) >= window.perMinute {
		return false
	}
	window.users[owner] = append(recent, now)
	return true
}
