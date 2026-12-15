# Vocab

An account-based web application for learning English vocabulary, everyday phrases, and example sentences through spaced repetition. Learning records and private images are stored on the server in PocketBase. The responsive interface supports English (default), Turkish, and light/dark themes.

## Developer handover

Start with the [Developer guide](docs/DEVELOPER_GUIDE.md). The handover documents, this README, and code identifiers are written in English. They describe the implementation as reviewed on **27 October 2026**, including its limitations rather than assuming every UI restriction is enforced by every API route.

| Document | Contents |
| --- | --- |
| [Developer guide](docs/DEVELOPER_GUIDE.md) | Architecture, local setup, source map, request flows, security, AI, tests, CI, diagnostics, and change checklist |
| [Grammar practice](docs/GRAMMAR_PRACTICE.md) | Optional AI-generated tense exercises, private questions, grading, sessions, and limits |
| [Learning rules](docs/LEARNING_RULES.md) | Daily allowances, independent translation directions, review scheduling, scoring, hints, and practice modes |
| [Data model](docs/DATA_MODEL.md) | Collections, ownership, JSON state, indexes, transactions, migrations, and desktop migration |
| [API reference](docs/API_REFERENCE.md) | Complete custom route inventory, payloads, answer lifecycle, errors, limits, and retries |
| [Deployment guide](docs/deployment.md) | Dokploy, Cloudflare HTTPS, environment variables, accounts, and persistent storage |

## Features

- **Daily word practice:** five new word slots per day plus due reviews. Each new word answered correctly without support on its first encounter opens one more slot that day. English-to-Turkish and Turkish-to-English retain separate first-attempt histories and schedules. A new word's first incorrect answer records one failure in each direction, once only. Turkish answers accept English-keyboard spellings, including multiword meanings. Likely typos in either direction prompt an unscored review before submission.
- **Extra and hard word practice:** available through the daily completion screen. Hard practice selects studied words with difficulty at least 2.3. Both modes check answers without changing learning records.
- **Phrase practice:** a separate daily plan, allowance of five new phrases, direction histories, and statistics. A versioned starter catalog contains 255 phrases.
- **Sentence practice:** optional Turkish-to-English translation using studied words' approved example sentence pairs. Five new sentences per day plus reviews, independent of word/phrase records. English reference audio plays on new questions and after saved correct answers. Known answers are checked locally on the server; unmatched answers await explicit AI evaluation or confirmation as incorrect.
- **Grammar practice:** choose from 12 English tense/aspect forms and 1–20 Turkish-to-English sentences per round. AI generates prompts from studied vocabulary and assesses answers. The tense stays hidden until assessment; incorrect results show a reference and rule reminder. Rounds are resumable, independent of existing scores, and have no daily quota. Provider rate limits still apply.
- **Word management:** meanings, examples in both languages, private images, clipboard image previews, search, editing, and learned markers. Daily practice restricts adding/editing, with a specific hint-edit exception for the current word.
- **Statistics:** Words/Phrases/Sentences selection, started/total coverage for words and phrases, direction totals, daily results, and a separate three-day retention score. The top bar shows total words and overall accuracy. Word lists and daily statistics paginate at 20 entries.
- **AI assistance:** meaning/example suggestions, optional context examples, sentence translation drafts, and explicit sentence assessment. Gemini can fall back to OpenRouter. AI does not add images.

Accounts are created by a PocketBase administrator; there is no public registration. User records are owner-scoped. There is no offline answer queue or real-time synchronization between open devices. Changes are persisted through the API; see the guide for client cache and retry behavior.

## Stack and repository

- Frontend: TypeScript, HTML/CSS, Vite; no UI framework.
- Backend: Go 1.25, PocketBase v0.39.7, SQLite.
- Hosting: Docker Compose, Dokploy/Traefik, Cloudflare.
- Tests: Go testing/httptest and Node's test runner.

```text
web/src/             UI, controllers, API client, styles, and translations
web/tests/           Frontend behavior and contract tests
server/              API, learning engine, AI, and persistence
server/migrations/   Versioned collection schema and access rules
docs/                Developer handover and operations
.github/workflows/   Build/test CI
Dockerfile           Multi-stage web and backend build
compose.yaml         Service and persistent database volume
.env.example         Server environment variable names only
```

## Run locally

Requires Go 1.25 and Node.js 22.12 or a later Node 22 release. From the repository root on Linux/macOS:

```sh
cd web
npm ci
npm run build
cd ../server
go mod download
go build -o vocab .
mkdir -p pb_public
cp -R ../web/dist/. pb_public/
./vocab serve --http=127.0.0.1:8080
```

Open `http://127.0.0.1:8080`; set up a local PocketBase superuser at `http://127.0.0.1:8080/_/` and create a separate `users` account. See the [Windows and Docker instructions](docs/DEVELOPER_GUIDE.md#3-initial-local-setup). Vite development mode has no API proxy configured; a standalone Vite server does not provide the Go routes.

Use a separate local database and synthetic records. Never use production user data as a test fixture.

## Validation

Frontend:

```sh
cd web
npm ci
npm test
npm run build
```

Backend, from `server/`:

```sh
go build ./...
go test ./...
go vet ./...
```

CI runs frontend and backend checks on pushes to `main` and pull requests. It does not publish a container image or deploy production. Tests do not establish live DNS, TLS, provider quota, or production health.

## AI configuration

Configure server environment variables and recreate/redeploy the service:

```dotenv
GEMINI_API_KEY=
GEMINI_TEXT_MODEL=gemini-3.1-flash-lite
OPENROUTER_API_KEY=
OPENROUTER_TEXT_MODEL=openrouter/free
```

With only one key, only that provider is used. With both, Gemini is attempted first and failures, timeouts, or invalid output can fall back to OpenRouter. Each provider has a 20-second timeout. OpenRouter accepts only `openrouter/free` or model IDs ending in `:free`; external quotas and availability still apply. Gemini billing depends on the Google project's settings. Keys remain on the server; never use `VITE_` variables for secrets.

Existing data and deterministic practice work without an AI key. AI generation and optional assessment require a configured provider. See the developer guide for validation, rate limiting, and failure behavior.

## Deployment and data

Follow the [deployment guide](docs/deployment.md). The Compose service listens internally on port 8080 and does not publish a host port. Dokploy routes the domain to that service; local Docker browser access needs a separate port-mapping override.

Keep the `vocab_data:/app/pb_data` volume across deployments. It contains SQLite data and uploaded files; replacing it can erase user data. Build output in `pb_public` is separate from persisted data. Git pushes and successful CI runs do not prove that production has been deployed.

Public registration is disabled. Real databases, API keys, and personal desktop exports are excluded from source control. The initial phrase catalog is versioned; the original supplied document is not included.

An empty account can perform a **one-time desktop JSON migration** from My Words. It migrates words, direction histories, daily results, examples, and images atomically, maps legacy IDs, rejects nonempty targets, and recognizes repeat submissions of the same file. Limits are 32 MiB per JSON file and 5 MiB per image. This is not a general backup import/export feature.

## Development conventions

Use English identifiers and readable, focused code. Keep business logic on the server and update TypeScript contracts together with Go JSON fields. When behavior changes, update **How it works** in `web/src/views.ts`, the relevant tests, and these handover documents in the same change. Do not edit generated bundles as the implementation source. Preserve separate histories and receipt namespaces for words, phrases, and sentences.

Username/password account requests require administrator approval; normal users do not provide email. The existing admin can retain email sign-in. The Profile menu contains utility pages, ten bundled cartoon avatars and the admin-only request panel. See [account lifecycle and security](docs/ACCOUNTS.md) before deploying migrations 006–007.
