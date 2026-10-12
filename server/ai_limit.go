package main

import (
	"sync"
	"time"
)

var aiRequests = struct {
	sync.Mutex
	users map[string][]time.Time
}{users: make(map[string][]time.Time)}

// Limit both generation endpoints per account; cached contexts do not consume a slot.
func allowAIGeneration(owner string) bool {
	aiRequests.Lock()
	defer aiRequests.Unlock()
	cutoff := time.Now().Add(-time.Minute)
	for id, timestamps := range aiRequests.users {
		if len(timestamps) == 0 || timestamps[len(timestamps)-1].Before(cutoff) {
			delete(aiRequests.users, id)
		}
	}
	var recent []time.Time
	for _, timestamp := range aiRequests.users[owner] {
		if !timestamp.Before(cutoff) {
			recent = append(recent, timestamp)
		}
	}
	if len(recent) >= 6 {
		return false
	}
	aiRequests.users[owner] = append(recent, time.Now())
	return true
}
