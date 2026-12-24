package main

import (
	"crypto/rand"
	"errors"
	"net/http"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

var errTurnChanged = errors.New("Soru başka bir cihazda cevaplandı veya değişti. Güncel soruyu aç.")

// Reopening the same unanswered card shares one turn across devices. A later
// repetition of that card gets a new turn, even if the direction is unchanged.
func (p *Progress) issue(q *Question, day string) {
	if p.HintsDay != day {
		p.HintsDay, p.Hinted, p.Supported = day, "", ""
	}
	if q == nil {
		p.ActiveWordID, p.ActiveDirection, p.ActiveDay = "", "", ""
		return
	}
	if p.Turn == "" || !p.current(q.Word.ID, q.Direction, day, "") {
		p.Turn = rand.Text()
	}
	p.ActiveWordID, p.ActiveDirection, p.ActiveDay = q.Word.ID, q.Direction, day
	q.Turn, q.Sequence = p.Turn, p.Sequence
	q.Hinted = strings.Contains(p.Hinted, p.hintKey())
	q.Supported = strings.Contains(p.Supported, p.hintKey())
}

func (p Progress) current(id, dir, day, turn string) bool {
	return id != "" && p.ActiveWordID == id && p.ActiveDirection == dir && p.ActiveDay == day && (turn == "" || p.Turn == turn)
}

// Keys are generated from server-owned record IDs and directions. Keep the
// marker through a direction switch, then consume it on the first graded reply.
func (p Progress) hintKey() string { return "|" + p.ActiveWordID + "/" + p.ActiveDirection + "|" }
func (p *Progress) consumeHint(hint, context bool, day string) bool {
	key := p.hintKey()
	if p.HintsDay == day {
		hint = hint || strings.Contains(p.Hinted, key) || (!context && strings.Contains(p.Supported, key))
		p.Hinted = strings.ReplaceAll(p.Hinted, key, "")
		p.Supported = strings.ReplaceAll(p.Supported, key, "")
	}
	return hint
}

func hintRoute(phrases bool) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		var in struct {
			WordID    string `json:"wordId"`
			Direction string `json:"direction"`
			Turn      string `json:"turn"`
			Context   bool   `json:"context"`
		}
		if decodeBody(e.Request, &in) != nil || in.Turn == "" || (phrases && in.Context) {
			return bad(e, "Geçersiz ipucu isteği.")
		}
		get, save := getProgress, saveProgress
		if phrases {
			get, save = phraseProgress, savePhraseProgress
		}
		owner := currentUser(e)
		err := e.App.RunInTransaction(func(tx core.App) error {
			record, p, err := get(tx, owner)
			if err != nil {
				return err
			}
			if !p.current(in.WordID, in.Direction, today(), in.Turn) {
				return errTurnChanged
			}
			keys := &p.Hinted
			if in.Context {
				keys = &p.Supported
			}
			key := p.hintKey()
			if strings.Contains(*keys, key) {
				return nil
			}
			*keys += key
			return save(tx, owner, record, p)
		})
		if err != nil {
			return wordUpdateError(e, err, "İpucu kaydedilemedi.")
		}
		return e.JSON(http.StatusOK, map[string]bool{"saved": true})
	}
}
