package main

import (
	"context"
	"sync"
)

type grammarStartKey struct{ dataDir, owner, requestID string }
type grammarStartGate struct {
	mu      sync.Mutex
	pending map[grammarStartKey]chan struct{}
}

var grammarStarts grammarStartGate

func (gate *grammarStartGate) acquire(ctx context.Context, key grammarStartKey) (func(), error) {
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		gate.mu.Lock()
		if gate.pending == nil {
			gate.pending = make(map[grammarStartKey]chan struct{})
		}
		done, exists := gate.pending[key]
		if !exists {
			done = make(chan struct{})
			gate.pending[key] = done
			gate.mu.Unlock()
			return func() {
				gate.mu.Lock()
				defer gate.mu.Unlock()
				if gate.pending[key] == done {
					delete(gate.pending, key)
					close(done)
				}
			}, nil
		}
		gate.mu.Unlock()
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-done:
		}
	}
}
