package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSpeechTranscription(t *testing.T) {
	f := newRouteFixture(t)
	const account = "0123456789abcdef0123456789abcdef"
	t.Setenv("CLOUDFLARE_ACCOUNT_ID", account)
	t.Setenv("CLOUDFLARE_API_TOKEN", "")
	send := func(token, lang string, pcm []byte) *httptest.ResponseRecorder {
		request := httptest.NewRequest("POST", "/api/wordbox/transcribe?language="+lang, bytes.NewReader(pcm))
		request.Header.Set("Content-Type", "application/octet-stream")
		request.Header.Set("Authorization", token)
		response := httptest.NewRecorder()
		f.handler.ServeHTTP(response, request)
		return response
	}
	audio := bytes.Repeat([]byte{32, 13}, speechSampleRate)
	requireStatus(t, send("", "en", audio), 401)
	requireStatus(t, send(f.ownerToken, "tr", audio), 503)
	t.Setenv("CLOUDFLARE_API_TOKEN", "test-secret")
	state := decodeRoute[stateResponse](t, f.request(t, "GET", "/api/wordbox/state", f.ownerToken, nil))
	if !state.SpeechEnabled {
		t.Fatal("Missing speech switch")
	}
	requireStatus(t, send(f.ownerToken, "fr", audio), 400)
	requireStatus(t, send(f.ownerToken, "tr", audio[:5]), 400)
	requireStatus(t, send(f.ownerToken, "tr", make([]byte, maxSpeechBytes+1)), 413)
	original := aiHTTPClient
	t.Cleanup(func() { aiHTTPClient = original })
	var expectedLanguage string
	upstream := `{"success":true,"result":{"text":"  Yatak odası. "}}`
	aiHTTPClient = &http.Client{Transport: aiTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/@cf/openai/whisper-large-v3-turbo" || r.Header.Get("Authorization") != "Bearer test-secret" {
			t.Fatal("Invalid Cloudflare request")
		}
		var payload struct {
			Language, Task string
			Audio          []byte
			VAD            bool `json:"vad_filter"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Fatal(err)
		}
		if payload.Language != expectedLanguage || payload.Task != "transcribe" || !payload.VAD {
			t.Fatal("Wrong transcription settings")
		}
		wav := payload.Audio
		if len(wav) != len(audio)+44 || string(wav[:4]) != "RIFF" || string(wav[8:12]) != "WAVE" || binary.LittleEndian.Uint32(wav[24:]) != 16000 || !bytes.Equal(wav[44:], audio) {
			t.Fatal("Invalid audio encoding")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(upstream))}, nil
	})}
	for _, language := range []string{"tr", "en"} {
		expectedLanguage = language
		response := send(f.ownerToken, language, audio)
		requireStatus(t, response, 200)
		if decodeRoute[map[string]string](t, response)["text"] != "Yatak odası." {
			t.Fatal("Unexpected transcript")
		}
	}
	expectedLanguage = "en"
	upstream = `{"success":true,"result":{"text":"Butter,"}}`
	for mode, want := range map[string]string{"word": "Butter", "sentence": "Butter,"} {
		response := send(f.ownerToken, "en&mode="+mode, audio)
		requireStatus(t, response, 200)
		if decodeRoute[map[string]string](t, response)["text"] != want {
			t.Fatal(mode)
		}
	}
	upstream = `{"success":true,"result":{"text":" "}}`
	requireStatus(t, send(f.ownerToken, "en", audio), 422)
	upstream = `{"success":false,"errors":[{"message":"test-secret"}]}`
	reply := send(f.ownerToken, "en", audio)
	requireStatus(t, reply, 502)
	if strings.Contains(reply.Body.String(), "test-secret") {
		t.Fatal("Leaked upstream response")
	}
	if _, _, days, progress, err := loadAll(f.app, f.owner.Id); err != nil || len(days) != 0 || progress.Sequence != 0 {
		t.Fatal("Transcription wrote study data")
	}
}

func TestVoiceRequestWindow(t *testing.T) {
	window := newRequestWindow(20)
	for i := 0; i < 20; i++ {
		if !window.allow("first") {
			t.Fatal("Early rate limit")
		}
	}
	if window.allow("first") || !window.allow("second") {
		t.Fatal("Limit must be per user")
	}
}
