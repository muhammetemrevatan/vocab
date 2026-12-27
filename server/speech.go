package main

import (
	"context"
	"encoding/binary"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

const speechSampleRate = 16000
const maxSpeechBytes = 2 * speechSampleRate * 15

var cloudflareAccountID = regexp.MustCompile("^[0-9a-fA-F]{32}$")
var speechRequests = newRequestWindow(20)

func speechConfigured() bool {
	return cloudflareAccountID.MatchString(strings.TrimSpace(os.Getenv("CLOUDFLARE_ACCOUNT_ID"))) &&
		strings.TrimSpace(os.Getenv("CLOUDFLARE_API_TOKEN")) != ""
}

// Clients send mono 16-bit PCM. Construct the container here so duration
// and format are bounded independently of any client-supplied metadata.
func speechWAV(pcm []byte) []byte {
	wav := make([]byte, 44+len(pcm))
	copy(wav, "RIFF")
	binary.LittleEndian.PutUint32(wav[4:], uint32(36+len(pcm)))
	copy(wav[8:], "WAVEfmt ")
	binary.LittleEndian.PutUint32(wav[16:], 16)
	binary.LittleEndian.PutUint16(wav[20:], 1)
	binary.LittleEndian.PutUint16(wav[22:], 1)
	binary.LittleEndian.PutUint32(wav[24:], speechSampleRate)
	binary.LittleEndian.PutUint32(wav[28:], 2*speechSampleRate)
	binary.LittleEndian.PutUint16(wav[32:], 2)
	binary.LittleEndian.PutUint16(wav[34:], 16)
	copy(wav[36:], "data")
	binary.LittleEndian.PutUint32(wav[40:], uint32(len(pcm)))
	copy(wav[44:], pcm)
	return wav
}

func transcribeRoute(event *core.RequestEvent) error {
	if !speechConfigured() {
		return event.JSON(http.StatusServiceUnavailable, map[string]string{"error": "Sesli cevap şu anda kullanılamıyor."})
	}
	language := event.Request.URL.Query().Get("language")
	if (language != "tr" && language != "en") || event.Request.Header.Get("Content-Type") != "application/octet-stream" {
		return bad(event, "Geçersiz istek.")
	}
	pcm, err := io.ReadAll(io.LimitReader(event.Request.Body, maxSpeechBytes+1))
	if err != nil || len(pcm) < speechSampleRate/5 || len(pcm) > maxSpeechBytes || len(pcm)%2 != 0 {
		return bad(event, "Geçersiz ses kaydı.")
	}
	if !speechRequests.allow(currentUser(event)) {
		return event.JSON(http.StatusTooManyRequests, map[string]string{"error": "Çok fazla sesli deneme yaptın. Biraz bekleyip tekrar dene."})
	}
	ctx, cancel := context.WithTimeout(event.Request.Context(), 12*time.Second)
	defer cancel()
	endpoint := "https://api.cloudflare.com/client/v4/accounts/" + strings.TrimSpace(os.Getenv("CLOUDFLARE_ACCOUNT_ID")) + "/ai/run/@cf/openai/whisper-large-v3-turbo"
	var reply struct {
		Success bool
		Result  struct{ Text string }
	}
	query := event.Request.URL.Query()
	// A second speech gate can discard short words that already passed the
	// on-device detector. Keep cloud filtering for other recording paths.
	wordMode := query.Get("mode") == "word"
	localGate := wordMode && query.Get("capture") == "local-vad"
	input := map[string]any{
		"audio": speechWAV(pcm), "language": language, "task": "transcribe", "vad_filter": !localGate,
	}
	if wordMode {
		// Short replies are independent. Hint at the spelling conventions
		// of the selected language without giving the model the answer.
		input["condition_on_previous_text"] = false
		prompt := "English spelling:"
		if language == "tr" {
			prompt = "Türkçe yazım:"
		}
		input["initial_prompt"] = prompt
	}
	err = aiRequest(ctx, endpoint, "Authorization", "Bearer "+strings.TrimSpace(os.Getenv("CLOUDFLARE_API_TOKEN")), input, &reply)
	if err != nil || !reply.Success {
		return event.JSON(http.StatusBadGateway, map[string]string{"error": "Ses yazıya çevrilemedi. Tekrar dene veya cevabını yaz."})
	}
	text := strings.Join(strings.Fields(reply.Result.Text), " ")
	switch query.Get("mode") {
	case "word":
		text = wordTranscript(text)
	case "sentence":
		text = normalizeQuotes(text)
	}
	if text == "" || len(text) > 2000 {
		return event.JSON(http.StatusUnprocessableEntity, map[string]string{"error": "Sesini anlayamadım. Tekrar dene."})
	}
	return event.JSON(http.StatusOK, map[string]string{"text": text})
}
