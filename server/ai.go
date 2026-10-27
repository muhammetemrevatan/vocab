package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

var aiHTTPClient = &http.Client{Timeout: 20 * time.Second}

func aiConfigured() bool {
	return strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) != "" || strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")) != ""
}

func askAI(ctx context.Context, prompt string, validate func(string) error) (string, error) {
	return askAIWithLimit(ctx, prompt, validate, 0)
}

func askAIWithLimit(ctx context.Context, prompt string, validate func(string) error, maxTokens int) (string, error) {
	providers := []struct {
		name, key string
		ask       func(context.Context, string) (string, error)
	}{
		{"Gemini", "GEMINI_API_KEY", func(ctx context.Context, prompt string) (string, error) { return askGemini(ctx, prompt, maxTokens) }},
		{"OpenRouter", "OPENROUTER_API_KEY", func(ctx context.Context, prompt string) (string, error) { return askOpenRouter(ctx, prompt, maxTokens) }},
	}
	var failures []string
	for _, provider := range providers {
		if ctx.Err() != nil {
			return "", errors.New("AI isteği iptal edildi.")
		}
		if strings.TrimSpace(os.Getenv(provider.key)) == "" {
			continue
		}
		attempt, cancel := context.WithTimeout(ctx, 20*time.Second)
		result, err := provider.ask(attempt, prompt)
		cancel()
		if err == nil {
			err = validate(result)
		}
		if err == nil {
			return result, nil
		}
		failures = append(failures, provider.name+": "+err.Error())
	}
	if len(failures) == 0 {
		return "", errors.New("AI API anahtarı ayarlanmamış.")
	}
	return "", errors.New(strings.Join(failures, "; "))
}

func aiRequest(ctx context.Context, url, header, key string, payload any, output any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return errors.New("AI isteği hazırlanamadı.")
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return errors.New("AI isteği hazırlanamadı.")
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set(header, key)
	response, err := aiHTTPClient.Do(request)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return errors.New("AI yanıtı zaman aşımına uğradı.")
		}
		return errors.New("AI servisine bağlanılamadı.")
	}
	defer response.Body.Close()
	if response.StatusCode < 200 || response.StatusCode >= 300 {
		return fmt.Errorf("HTTP %d", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, (1<<20)+1))
	if err != nil || len(data) > 1<<20 {
		return errors.New("AI yanıtı okunamadı.")
	}
	if json.Unmarshal(data, output) != nil {
		return errors.New("AI geçersiz yanıt döndürdü.")
	}
	return nil
}

func askGemini(ctx context.Context, prompt string, limits ...int) (string, error) {
	model := strings.TrimSpace(os.Getenv("GEMINI_TEXT_MODEL"))
	if model == "" {
		model = "gemini-3.1-flash-lite"
	}
	var output struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	config := map[string]any{"responseMimeType": "application/json"}
	if len(limits) > 0 && limits[0] > 0 {
		config["maxOutputTokens"] = limits[0]
	}
	err := aiRequest(ctx, "https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent", "x-goog-api-key", strings.TrimSpace(os.Getenv("GEMINI_API_KEY")), map[string]any{
		"contents":         []any{map[string]any{"parts": []any{map[string]string{"text": prompt}}}},
		"generationConfig": config,
	}, &output)
	if err != nil {
		return "", err
	}
	if len(output.Candidates) == 0 {
		return "", errors.New("AI boş yanıt döndürdü.")
	}
	var parts []string
	for _, part := range output.Candidates[0].Content.Parts {
		parts = append(parts, part.Text)
	}
	return strings.Join(parts, ""), nil
}

func askOpenRouter(ctx context.Context, prompt string, limits ...int) (string, error) {
	model := strings.TrimSpace(os.Getenv("OPENROUTER_TEXT_MODEL"))
	if model == "" {
		model = "openrouter/free"
	}
	if model != "openrouter/free" && !strings.HasSuffix(model, ":free") {
		return "", errors.New("Yalnızca ücretsiz OpenRouter modelleri kullanılabilir.")
	}
	var output struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	maxTokens := 1200
	if len(limits) > 0 && limits[0] > 0 {
		maxTokens = limits[0]
	}
	err := aiRequest(ctx, "https://openrouter.ai/api/v1/chat/completions", "Authorization", "Bearer "+strings.TrimSpace(os.Getenv("OPENROUTER_API_KEY")), map[string]any{
		"model": model, "messages": []map[string]string{{"role": "user", "content": prompt}},
		"response_format": map[string]string{"type": "json_object"}, "max_tokens": maxTokens, "stream": false,
	}, &output)
	if err != nil {
		return "", err
	}
	if len(output.Choices) == 0 {
		return "", errors.New("AI boş yanıt döndürdü.")
	}
	return output.Choices[0].Message.Content, nil
}

func validateSuggestion(result string) error {
	var value aiSuggestion
	if json.Unmarshal([]byte(result), &value) != nil || len(value.Meanings) == 0 || strings.TrimSpace(value.Sentence) == "" || len(value.Sentence) > 800 || strings.TrimSpace(value.SentenceTr) == "" || len(value.SentenceTr) > 2000 {
		return errors.New("AI geçerli anlam ve örnek cümle üretemedi.")
	}
	for _, meaning := range value.Meanings {
		if strings.TrimSpace(meaning) == "" || len(meaning) > 800 {
			return errors.New("AI geçerli anlam ve örnek cümle üretemedi.")
		}
	}
	return nil
}

func validateContext(result, word string) error {
	var value struct {
		Examples []ContextExample `json:"examples"`
	}
	if json.Unmarshal([]byte(result), &value) != nil || len(value.Examples) < 2 {
		return errors.New("AI iki geçerli cümle oluşturamadı.")
	}
	for _, example := range value.Examples[:2] {
		if strings.TrimSpace(example.Sentence) == "" || len(example.Sentence) > 800 || len(meanings(strings.Join(example.Meanings, "/"))) == 0 || !strings.Contains(normalEnglish(example.Sentence), normalEnglish(word)) {
			return errors.New("AI iki geçerli cümle oluşturamadı.")
		}
	}
	return nil
}
