package main

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestGrammarStartGateSerializesOnlyIdenticalRequests(t *testing.T) {
	var gate grammarStartGate
	key := grammarStartKey{"db-one", "owner-one", "request-one"}
	release, err := gate.acquire(context.Background(), key)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	for _, other := range []grammarStartKey{
		{"db-two", key.owner, key.requestID},
		{key.dataDir, "owner-two", key.requestID},
		{key.dataDir, key.owner, "request-two"},
	} {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		unlock, err := gate.acquire(ctx, other)
		cancel()
		if err != nil {
			t.Fatal("Unrelated request blocked:", err)
		}
		unlock()
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	waiting := make(chan func(), 1)
	go func() {
		unlock, err := gate.acquire(ctx, key)
		if err == nil {
			waiting <- unlock
		}
	}()
	select {
	case unlock := <-waiting:
		unlock()
		t.Fatal("Duplicate acquired an active gate")
	case <-time.After(20 * time.Millisecond):
	}
	release()
	select {
	case unlock := <-waiting:
		unlock()
	case <-ctx.Done():
		t.Fatal("Duplicate did not resume after release")
	}
	if len(gate.pending) != 0 {
		t.Fatal("Completed gates were retained")
	}
}

func TestGrammarStartGateCancellationPreservesActiveRequest(t *testing.T) {
	var gate grammarStartGate
	key := grammarStartKey{"db", "owner", "request"}
	release, err := gate.acquire(context.Background(), key)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if _, err := gate.acquire(ctx, key); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("Waiting context was ignored: %v", err)
	}
	if len(gate.pending) != 1 {
		t.Fatal("Canceled waiter removed the active request")
	}
	release()
	if len(gate.pending) != 0 {
		t.Fatal("Active gate not cleaned up")
	}
	if _, err := gate.acquire(ctx, key); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatal("Already canceled request acquired a gate")
	}
}
