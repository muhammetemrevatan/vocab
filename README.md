# Vocab

An account-based web application for learning English vocabulary and everyday phrases through spaced repetition. Words, images, progress in both translation directions, and daily statistics are stored in a PocketBase database on the server. The interface supports English (default) and Turkish, with a language selector on the sign-in screen and in the header.

## Practice modes

- Daily word practice uses independent English-to-Turkish and Turkish-to-English review histories, with a fixed daily limit of five new words.
- Extra practice reviews previously studied words without changing scores, statistics or review dates.
- Hard word practice unlocks after daily word practice and includes studied words with a difficulty score of 3 or higher. Rounds are shuffled and answers do not modify saved learning data.
- Phrase practice has its own daily plan, new-phrase allowance, translation-direction histories and statistics. The initial catalog contains 255 unique phrases from the supplied learning document, with repeated entries merged and clear spelling errors corrected. Case, punctuation, apostrophes and supported contraction forms are normalized when checking phrase answers.

The Statistics page has a Words/Phrases selector. Phrase data is stored in separate `phrases`, `phrase_daily_stats`, `phrase_progress` and `phrase_answer_receipts` collections, scoped to each user. The catalog is initialized when a user first opens phrase practice or phrase statistics.

Adding and editing words unlocks after daily word practice is complete. If Show hint is used on a word without saved hint content, an incorrect answer is recorded before editing that word is allowed. An incorrect answer also allows hint editing on that word without recording another incorrect answer. The exception expires at the next question.

## Technology stack

- Frontend: TypeScript, HTML/CSS, and Vite.
- Backend: Go 1.25 and PocketBase 0.39.
- Deployment: Docker Compose, Dokploy, and Cloudflare DNS.
- Optional sentence support: server-side Gemini API integration.

## Project structure

```text
web/                 TypeScript frontend
server/              API and review scheduling
server/migrations/   Collections and access rules
compose.yaml         Deployment with persistent database storage
Dockerfile           Frontend and backend build
docs/deployment.md   Deployment and server operations
```

## Running locally

Requires Go 1.25 and Node.js 22.12 or a later release of Node.js 22.

```sh
cd web
npm ci
npm run build
cd ../server
go build -o vocab .
```

Copy the contents of `web/dist` into a `pb_public` directory in the server's working directory. Start the server from that directory:

```sh
./vocab serve --http=127.0.0.1:8080
```

Alternatively, build and start the application with Docker:

```sh
docker compose up --build -d
```

The Compose service does not publish a host port; Dokploy's reverse proxy routes traffic to port 8080. For local browser access, add a `127.0.0.1:8080:8080` port mapping in a separate development override file.

## Accounts and data

Accounts are created by a PocketBase administrator; public registration is not available. Each user can access only their own words, images, and study data. There is no general-purpose backup import/export workflow in the user interface. Changes are saved automatically on the server.

The `pb_data` directory provides persistent storage. Real user records, API keys and desktop backups are excluded from the source repository. The initial phrase catalog is versioned with the application; the original Word document is not included.

## Deployment

Follow the [deployment guide](docs/deployment.md) to configure Dokploy, the domain, the initial administrator account, and protection of server data. The Gemini API key is stored only in a server environment variable.

## Initial migration from the desktop app

An empty account can select a desktop JSON file in the My Words (`Kelimelerim`) tab. Words, review history for both directions, daily statistics, example sentences, and images are migrated in a single transaction. Legacy IDs are mapped to new server IDs while preserving links in daily records. Data is written only to the signed-in user's account.

Imports into nonempty accounts are rejected. Resubmitting the same file returns the previous migration result without duplicating records. This is a one-time migration feature, rather than an ongoing backup management workflow. The file size limit is 32 MB, and the individual image size limit is 5 MB.

## AI providers

Set `GEMINI_API_KEY` and/or `OPENROUTER_API_KEY` in Dokploy's server environment, then redeploy. Keys stay on the server. Gemini is attempted first; failed requests, timeouts, empty responses and invalid generated content fall back to OpenRouter when its key is configured. With only one key, only that provider is called. Each provider has a 20-second timeout, within the browser's 60-second request limit. `GEMINI_TEXT_MODEL` and `OPENROUTER_TEXT_MODEL` override the defaults. OpenRouter defaults to `openrouter/free`; only that router or model IDs ending in `:free` are accepted. No paid OpenRouter model is selected. Gemini usage remains subject to the Google project's quota and billing settings; omit its key to use OpenRouter exclusively. OpenRouter free requests are limited by the account's quota and model availability. No background retries or parallel calls are made. See [OpenRouter free models](https://openrouter.ai/openrouter/free) and [pricing](https://openrouter.ai/pricing).

## Sentence practice

Sentence Practice is optional and accessible before completing daily word practice. It uses studied words with an English example and an approved full Turkish translation. Users can enter translations manually or prepare one with AI, review it and save it. New AI word suggestions include both English and Turkish sentences. The initial implementation stores one sentence pair per source word; the schema keeps sentence content and progress separate from word and phrase history.

Each day allows five new sentences plus due reviews in Turkish-to-English. Reference answers and saved alternatives are checked without AI; punctuation, case and unambiguous contractions are normalized. Unmatched answers remain ungraded until the user explicitly requests AI evaluation or records an incorrect answer. AI failures do not create practice results. Showing the answer is persisted as hint use; accepted AI alternatives are cached for future checks. AI grading is advisory and can make mistakes. Sentence statistics, receipts and progress use separate owner-scoped collections. Text edits reset sentence progress and invalidate the active question; existing word and phrase results remain unchanged. Migration `003_sentences.go` creates the new collections automatically on deployment. No extra API keys are needed.

New words in regular word practice record a first incorrect response in both directions, once only, including the missing-hint flow. The two incorrect direction records count in daily totals while the word consumes one new-word slot. Subsequent answers cannot overwrite either initial failure; existing words, phrases and extra practice retain their existing rules. Sentence practice automatically plays the English reference on each new question and provides a replay button before submission. The written answer stays hidden until explicitly revealed; revealing text retains the supported-answer rule.

Regular word/phrase answers and sentence answers without AI use an eight-second attempt timeout and one automatic retry for network interruptions only. Retries keep the original request ID so a saved answer cannot be counted twice. AI evaluation is not automatically retried. Sentence answer responses include `Server-Timing: app;dur=...` to distinguish server processing from transport delay. If both network attempts fail, the typed answer and request ID remain available for a manual retry; a failed response does not prove that the server did not save the answer.
