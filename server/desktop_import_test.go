package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
)

func importFixturePayload(t *testing.T) []byte {
	t.Helper()
	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	source := map[string]any{
		"words":      []any{map[string]any{"id": "legacy-one", "en": "miss", "tr": "özlemek / kaçırmak", "sentence": "I miss home.", "asked": 9, "correct": 7, "incorrect": 2, "hintUsed": 1, "difficulty": 4.9, "nextReviewDate": "2026-10-15", "directionReview": map[string]any{"version": 1, "en2tr": map[string]any{"asked": 4, "correct": 3, "incorrect": 1, "recallAsked": 2, "recallCorrect": 1, "nextReviewDate": "2026-10-15", "repeatIn": 3, "repeatDate": "2026-10-12", "firstAttempts": []any{map[string]any{"date": "2026-10-11", "result": "correct", "learning": false}}}, "tr2en": map[string]any{"asked": 5, "correct": 4, "nextReviewDate": "2026-10-16"}}}},
		"dailyStats": []any{map[string]any{"date": "2026-10-12", "correct": 7, "incorrect": 2, "oldReviews": 9, "oldIds": []string{"legacy-one"}, "newWords": []any{map[string]any{"id": "legacy-one", "en": "miss", "tr": "özlemek / kaçırmak", "learned": true}}}},
		"images":     map[string]string{"legacy-one": "data:image/png;base64," + base64.StdEncoding.EncodeToString(picture.Bytes())},
	}
	payload, err := json.Marshal(source)
	if err != nil {
		t.Fatal(err)
	}
	return payload
}

func TestDesktopImportPreservesProgressAndIsIdempotent(t *testing.T) {
	f := newRouteFixture(t)
	payload := importFixturePayload(t)
	result, err := importDesktopBackup(f.app, f.owner.Id, payload)
	if err != nil {
		t.Fatal(err)
	}
	if result.Words != 1 || result.Days != 1 || result.Images != 1 {
		t.Fatalf("result: %+v", result)
	}
	records, words, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	if words[0].Difficulty != 2.3 {
		t.Fatalf("expected difficulty from imported first attempts, got %v", words[0].Difficulty)
	}
	if words[0].Asked != 9 || words[0].Correct != 7 || words[0].DirectionReview.EnToTr.RecallAsked != 2 || words[0].DirectionReview.EnToTr.RepeatAtSeq != 4 || records[0].GetString("image") == "" {
		t.Fatalf("progress or image lost: %+v", words[0])
	}
	if days[0].OldIDs[0] != words[0].ID || days[0].NewWords[0].ID != words[0].ID || days[0].Correct != 7 || progress.DesktopImportHash == "" {
		t.Fatal("daily references or progress lost")
	}
	other, _, _, _, err := loadAll(f.app, f.other.Id)
	if err != nil || len(other) != 0 {
		t.Fatal("another account was affected")
	}
	result, err = importDesktopBackup(f.app, f.owner.Id, payload)
	if err != nil || !result.AlreadyImported {
		t.Fatalf("retry: %+v %v", result, err)
	}
	_, err = importDesktopBackup(f.app, f.owner.Id, append(payload, ' '))
	if !errors.Is(err, errImportConflict) {
		t.Fatalf("must reject a different import into a nonempty account: %v", err)
	}
}

func TestDesktopImportRollsBackOnDatabaseFailure(t *testing.T) {
	f := newRouteFixture(t)
	var backup map[string]any
	if err := json.Unmarshal(importFixturePayload(t), &backup); err != nil {
		t.Fatal(err)
	}
	backup["images"] = map[string]string{}
	backup["dailyStats"] = []any{map[string]any{"date": "2026-10-12", "oldIds": []string{strings.Repeat("x", 1<<20)}}}
	payload, err := json.Marshal(backup)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := importDesktopBackup(f.app, f.owner.Id, payload); err == nil {
		t.Fatal("expected database JSON-size validation to reject import")
	}
	records, _, days, progress, err := loadAll(f.app, f.owner.Id)
	if err != nil || len(records) != 0 || len(days) != 0 || progress.DesktopImportHash != "" {
		t.Fatal("failed import left partial data")
	}
}

// Optional local compatibility check; the real backup never enters Git.
func TestDesktopBackupCompatibility(t *testing.T) {
	path := os.Getenv("VOCAB_TEST_BACKUP")
	if path == "" {
		t.Skip("no desktop backup supplied")
	}
	payload, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	plan, err := prepareDesktopImport(payload)
	if err != nil {
		t.Fatal(err)
	}
	f := newRouteFixture(t)
	result, err := importDesktopBackup(f.app, f.owner.Id, payload)
	if err != nil {
		t.Fatal(err)
	}
	records, words, days, _, err := loadAll(f.app, f.owner.Id)
	if err != nil {
		t.Fatal(err)
	}
	if len(words) != len(plan.Words) || len(days) != len(plan.Days) || result.Images != len(plan.Images) {
		t.Fatal("counts differ")
	}
	expected := make(map[string]WordState)
	for _, word := range plan.Words {
		expected[word.ID] = word
	}
	imageCount := 0
	for index, record := range records {
		source := expected[record.GetString("legacy_id")]
		source.ID = words[index].ID
		if !reflect.DeepEqual(source, words[index]) {
			t.Fatalf("word history differs for %s", source.En)
		}
		if record.GetString("image") != "" {
			imageCount++
		}
	}
	if imageCount != len(plan.Images) {
		t.Fatal("images missing")
	}
	t.Logf("preserved %d words, %d days, %d images", len(words), len(days), imageCount)
}

func TestDesktopImportHTTPRequiresUserAndScopesOwnership(t *testing.T) {
	f := newRouteFixture(t)
	var backup map[string]any
	if err := json.Unmarshal(importFixturePayload(t), &backup); err != nil {
		t.Fatal(err)
	}
	backup["owner"] = f.other.Id
	payload, err := json.Marshal(backup)
	if err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("backup", "desktop.json")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(payload); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	call := func(token string) *httptest.ResponseRecorder {
		request := httptest.NewRequest("POST", "/api/wordbox/desktop-import", bytes.NewReader(body.Bytes()))
		request.Header.Set("Content-Type", writer.FormDataContentType())
		request.Header.Set("Authorization", token)
		response := httptest.NewRecorder()
		f.handler.ServeHTTP(response, request)
		return response
	}
	requireStatus(t, call(""), http.StatusUnauthorized)
	requireStatus(t, call(f.ownerToken), http.StatusOK)
	requireStatus(t, call(f.ownerToken), http.StatusOK)
	other, _, _, _, err := loadAll(f.app, f.other.Id)
	if err != nil || len(other) != 0 {
		t.Fatal("backup owner field escaped account scope")
	}
}
