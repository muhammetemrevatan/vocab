# Vocab — Developer handover guide

This guide helps a developer opening the repository for the first time run the application, understand its business rules, and continue development safely. It describes behavior implemented in the source, including current limitations.

- Source review date: **27 October 2026**.
- Base application revision: **`3575e3a`**, with the local grammar practice feature described below. This does not establish the production revision; deployment must be verified separately.
- Repository: `muhammetemrevatan/vocab`; default branch: `main`.
- Production URL: `https://vocab.muhammetemrevatan.com`.
- Communication with the product owner is in Turkish. Code identifiers, README, and developer documentation are in English.

## Reading order

1. This guide: purpose, setup, architecture, source map, and development workflow.
2. [Learning and product rules](LEARNING_RULES.md): question order, scores, allowances, and exceptions.
3. [Database and state model](DATA_MODEL.md): collections, JSON state, relations, and integrity.
4. [API reference](API_REFERENCE.md): endpoints, request/response examples, and errors.
5. [Grammar practice](GRAMMAR_PRACTICE.md): independent AI-generated tense rounds and assessment.
6. [Deployment and operations](deployment.md): Dokploy, Cloudflare, accounts, and persistent storage.

## 1. Product and scope

Vocab is an authenticated web application for studying a user's English vocabulary and example sentences. Learning data is saved in the server's PocketBase database. A user can sign in from multiple devices; accounts have separate data.

Main screens:

| Screen | Purpose | Primary source |
| --- | --- | --- |
| Sign in | Email/password authentication for administrator-created accounts; field-level errors | `web/src/main.ts`, `web/src/api.ts` |
| Practice | Daily word plan, two translation directions, hints, extra practice, and hard words | `web/src/views.ts`, `server/review.go`, `server/routes.go` |
| Phrase practice | Starter catalog of 255 phrases; independent learning plan | `server/phrases.go`, `server/phrase_catalog.go`, `web/src/phrase-views.ts` |
| Sentence practice | Translate examples from studied words from Turkish into English | `server/sentences.go`, `web/src/sentences.ts` |
| Grammar practice | Optional AI-generated Turkish-to-English rounds; 12 forms, chosen length, hidden target tense and feedback | `server/grammar.go`, `web/src/grammar.ts` |
| Add word | Meanings, English example, Turkish sentence translation, image, and AI suggestions | `web/src/views.ts`, `server/routes.go` |
| My words | Search, edit, delete, learned marker, and initial desktop migration | `web/src/views.ts`, `server/desktop_import.go` |
| Statistics | Words / Phrases / Sentences selection; daily and directional results | `web/src/views.ts`, `web/src/pagination.ts` |
| How it works | Current user-facing learning rules | `guide()` in `web/src/views.ts` |

The interface defaults to English and offers Turkish, light/dark themes, and responsive layouts. My words and daily statistics show at most 20 entries per page. At desktop widths of 1024 pixels or above, `.app` uses `zoom: 0.8`; the login screen and mobile layout do not use this scale.

This repository contains the web application. The earlier desktop application's `kelime-kutusu3.html`, `app/review.js`, `scripts/prepare-app.js`, and shortcut packaging workflow are not part of this repository's build chain. The desktop application is relevant to data migration only. The temporary design project is not a production source either.

There is no public registration screen, general user backup import/export workflow, AI image generation/search, offline answer queue, or real-time synchronization between devices.

## 2. Stack and runtime topology

| Layer | Current implementation |
| --- | --- |
| Web | TypeScript, HTML templates, CSS, Vite; no React/Vue |
| Server | Go 1.25.0, PocketBase **v0.39.7**, `dbx`, `golang.org/x/text` |
| Storage | PocketBase-managed SQLite, JSON state fields, and protected files |
| Authentication | PocketBase `users` auth collection; separate superuser account |
| AI | Gemini first, then a configured free OpenRouter model on failure |
| Deployment | Multi-stage Dockerfile, Compose, Dokploy / Traefik, Cloudflare |
| Tests | Go `testing` / `httptest`; `.mjs` frontend tests using Node's test runner |

Dependency version sources are `server/go.mod`, `server/go.sum`, `web/package.json`, and `web/package-lock.json`. Version ranges in `package.json` are not the resolved versions in the lockfile.

```mermaid
flowchart LR
    Browser[Browser: static web and user token] --> CF[Cloudflare: DNS / HTTPS proxy]
    CF --> Proxy[Dokploy / Traefik: TLS and routing]
    Proxy --> App[Go / PocketBase :8080]
    App --> Static[pb_public: built frontend]
    App --> Volume[pb_data: SQLite and files]
    App --> Gemini[Gemini: optional]
    App --> Router[OpenRouter: free models]
```

Web and API share an origin in production. A separate frontend server requiring CORS/proxy configuration is not part of the current deployment. AI keys remain on the server; provider requests originate there.

## 3. Initial local setup

Requirements: Git, Go 1.25, Node.js 22.12 or a later Node 22 release, and npm. The container workflow also requires Docker/Compose. Use synthetic local records, not real accounts, production `pb_data`, or personal desktop exports as test fixtures.

### Windows / PowerShell

Replace `<repo>` with the local Vocab checkout. `pb_public` holds built static assets; `pb_data` is the local database directory.

```powershell
Set-Location '<repo>\web'
npm ci
npm run build
Set-Location '..\server'
go mod download
go build -o vocab.exe .
New-Item -ItemType Directory -Force pb_public | Out-Null
Copy-Item -Path '..\web\dist\*' -Destination '.\pb_public' -Recurse -Force
.\vocab.exe serve --http=127.0.0.1:8080
```

### Linux / macOS

From the repository root:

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

The `server/` working directory matters: `main.go` serves `./pb_public`, and PocketBase opens its default local data directory. The application is at `http://127.0.0.1:8080`; administration is at `http://127.0.0.1:8080/_/`. Complete local superuser setup, then create a separate `users` record in the admin panel. The superuser and daily practice account serve different purposes. Never put accounts, passwords, or API keys in source, logs, or documentation.

`npm run dev` starts Vite on `127.0.0.1`. No Vite API proxy is configured in this repository. Running Vite alone does not route relative `/api/...` requests to Go automatically. Build + `pb_public` + Go is the simplest complete local workflow. A separate frontend development server needs deliberate proxy and CSP configuration.

### Local Docker

Production Compose does not publish a host port; Dokploy routes internally to `8080`. For local browser access, create a separate `compose.local.yaml`:

```yaml
services:
  vocab:
    ports:
      - "127.0.0.1:8080:8080"
```

```sh
docker compose -f compose.yaml -f compose.local.yaml up --build
```

This override is for local access. Deterministic word, phrase, and prepared sentence checks work without AI keys; actions requiring AI return configuration errors.

## 4. Source map

| File | Responsibility / when to inspect |
| --- | --- |
| `server/main.go` | PocketBase startup, migration registration, static serving, and CSP |
| `server/routes.go` | Shared auth/no-store middleware; word CRUD, daily next/answer, images, AI suggestions, and context |
| `server/study_data.go` | Request-local word/progress loading, decoded views and derived-summary reuse; no long-lived review-state cache |
| `server/review.go` | Core business rules: types, normalization, first attempts, reviews, scores, difficulty, and selection |
| `server/phrases.go` | Phrase matching, catalog initialization, and independent state/next/answer |
| `server/phrase_catalog.go` | Versioned starter phrases and accepted alternatives |
| `server/sentences.go` | Sentence pairs, draft/approval, source synchronization, revisions, audio data, active questions, and optional AI assessment |
| `server/grammar.go` | Tense catalog, AI generation/assessment, private round state and receipt-based grading |
| `server/hard_practice.go` | Daily completion check and difficulty >= 2.3 pool |
| `server/grammar_start_gate.go` | Process-local serialization of duplicate round-creation requests; owner-scoped database receipts remain the durable source |
| `server/ai.go` | Provider order, timeouts, HTTP requests, JSON validation, and free-model restriction |
| `server/ai_limit.go` | Six AI operations per user per rolling minute; process-local mutex/map |
| `server/desktop_import.go` | One-time desktop JSON validation, import plan, ID mapping, and atomic migration |
| `server/migrations/` | Collections, relations, unique indexes, access rules, and rate-limit setup |
| `web/src/main.ts` | Main state, rendering, authentication, navigation, word/phrase controllers, and event binding |
| `web/src/views.ts` | HTML templates for practice, forms, lists, statistics, and `guide()` |
| `web/src/sentences.ts` | `SentencePractice` controller and sentence screen template |
| `web/src/grammar.ts` | Grammar setup, controller, question, feedback and resumed round |
| `web/src/phrase-views.ts` | Phrase screen and statistics source selector |
| `web/src/practice-intro.ts` | Shared responsive heading for word, phrase, sentence and grammar practice |
| `web/src/api.ts` | Auth storage, shared HTTP layer, timeouts/network retries, and image object-URL cache |
| `server/word_practice.go` | Shared word summary, eligibility, streak, server spelling previews and transcript normalization |
| `web/src/image-cache.ts`, `web/src/image-loader.ts` | Owner-scoped promise/URL cache, bounded concurrency/LRU, cancellation and stale-render guards |
| `web/src/answer-state.ts` | Merge compact answer updates into in-memory state |
| `web/src/types.ts` | TypeScript DTOs: the subset of backend types needed by the client |
| `web/src/i18n.ts` | Language state, translation registry, `html` / `translate`; preserve user content |
| `web/src/api-messages.ts` | English translations of server and connection errors |
| `web/src/ui.ts` | HTML escaping, date/percentage formatting, highlighted examples, and browser speech |
| `web/src/pagination.ts` | Client-side pages of 20, filtering, page bounds, and navigation |
| `web/src/style.css` | Theme variables, responsive rules, desktop scaling, and components |
| `web/src/overrides.css` | Older helper CSS; not imported by the main entry point |
| `web/index.html`, `web/public/` | Vite entry, favicon, and static assets |
| `.github/workflows/build.yml` | Frontend/backend CI jobs |
| `Dockerfile`, `compose.yaml`, `.env.example` | Build, runtime configuration, and environment examples |

`style.css` contains historical layers and later overrides for repeated selectors. Check the winning rule and media queries before editing; changing the first match may have no effect.

## 5. End-to-end data flow

### Sign-in and initial loading

1. `main.ts` reads theme/language preferences and renders the initial view.
2. `api.login()` calls PocketBase `users/auth-with-password`.
3. The token and user record are saved under `vocab_auth` in `localStorage`. This is not an encrypted password vault or HttpOnly cookie; XSS prevention matters.
4. `refresh()` loads word state; `next()` asks the server to select a question.
5. Language/theme persist under `vocab-language` / `vocab-theme`. Word records themselves are not stored in localStorage.
6. An API 401 clears the token, resets controllers, and returns to sign-in. There is no custom silent token-refresh flow.

### Normal answer

Word practice checks for likely typos in both directions before submission. EN→TR accepts English-keyboard equivalents of Turkish letters, including multiword meanings. A warning sends no request. See [matching rules](LEARNING_RULES.md#10-word-matching-context-and-speech).

```mermaid
sequenceDiagram
    participant UI as main.ts / SentencePractice
    participant API as Go API
    participant DB as PocketBase / SQLite
    UI->>API: answer + requestId
    API->>DB: Look up owner + requestId receipt
    alt Previously saved
        DB-->>API: Stored result
    else New answer
        API->>DB: Read current record and apply rules
        API->>DB: Save item + daily stats + progress + receipt in transaction
    end
    API-->>UI: Result + changed item + daily record + compact summary
    UI->>UI: Merge with applyAnswerUpdate and display result
```

The normal flow does not download the entire word list with `GET /state` after every answer. `applyAnswerUpdate()` preserves existing image metadata, upserts the dated daily record, and updates study/progress/tomorrow summaries. Missing fields from older response formats or unknown items trigger a full-state fallback. Consider old open tabs and deployment transitions before removing that compatibility path.

### Devices, caching, and network failures

- Lists and summaries live in the open tab's memory. Private images share pending promises and completed blob URLs per account/word/filename. The cache limits downloads to four and completed entries to 64/128 MiB under normal image limits, evicts old URLs and resets on logout/login.
- Changes on another device are not pushed to the first tab through WebSockets or polling. A new load or relevant state request is needed.
- Correct/incorrect feedback is not invented before server persistence. There is no offline answer queue.
- Normal word/phrase answers and sentence answers without AI use an 8-second attempt timeout and **one** automatic retry for network failures only. Body, `requestId`, and answer remain unchanged.
- `TypeError`, `NetworkError`, `TimeoutError`, and `AbortError` are recognized in that path. HTTP validation, auth, rate-limit, and server errors are not automatically retried.
- Grammar round creation uses a 60-second attempt budget and one automatic network-only retry with the same request ID. Its modal overlay explains AI latency; duplicate concurrent starts are serialized in the Go process before checking saved receipts. HTTP/provider/quota errors and grammar answer assessment are not automatically retried.
- AI sentence assessment is not automatically retried. The general API timeout is 60 seconds; login uses 30 seconds. Extra/hard answers do not use the short-timeout path.
- A lost response may still correspond to a committed answer. Keep the same requestId for a manual retry; changing the answer text or item creates a new ID.
- Draft answers exist only in the open tab; they are not autosaved across reloads or closing the page.

## 6. Security and data boundaries

All `/api/wordbox` routes require `users` authentication and return `Cache-Control: no-store`. The server derives ownership from the token and does not accept a client-selected `owner`. Direct collection writes through standard PocketBase REST are disabled; custom routes perform owner checks and transactional updates. Direct list/view access to sentences is also disabled. See the [data model](DATA_MODEL.md).

Apply `escape()` before interpolating user content into `html` templates. `html` does not escape automatically; it translates static segments. AI output is untrusted HTML too. The static entry response's CSP primarily allows same-origin resources, plus `blob:` for images. Do not log auth tokens or expose API keys through `VITE_` variables.

Images are protected JPG/PNG/WebP files, at most 5 MiB. `GET /words/{id}/image` checks ownership and sends the content type and `nosniff`. The Google image button opens external search; AI does not download or generate images. File selection, drag-and-drop, and clipboard images are supported, with an object-URL preview before saving.

The daily editing lock is not an exam security system. A user can read their own words; sentence preparation state may contain reference texts, and English audio is explicitly supplied with sentence questions. Text hidden in the interface is not necessarily absent from the API.

## 7. AI integration

Keys and models:

| Variable | Default / behavior |
| --- | --- |
| `GEMINI_API_KEY` | Skip Gemini when empty |
| `GEMINI_TEXT_MODEL` | `gemini-3.1-flash-lite` |
| `OPENROUTER_API_KEY` | Skip OpenRouter when empty |
| `OPENROUTER_TEXT_MODEL` | `openrouter/free`; only this value or IDs ending in `:free` are accepted |

Provider order is Gemini → OpenRouter; only configured keys are used. HTTP/network errors, timeouts, empty/malformed JSON, or invalid generated content can trigger fallback. Each provider is limited to 20 seconds; calls are sequential. Provider keys, raw upstream bodies, and sensitive failure details are not exposed; limited diagnostics such as provider name and HTTP status may be returned.

AI use cases:

- Word suggestion: `meanings`, `sentence`, and the full translation `sentenceTr`.
- Optional context: two English examples and target-word meanings appropriate to them. `ContextExample.meanings` is not a full sentence translation.
- Sentence preparation: a Turkish draft of an existing English example; approval is required before practice.
- Grammar rounds: generate questions from studied words and assess every answer with AI. Grammar shares the limiter, but has independent sessions and no daily quota; see [grammar practice](GRAMMAR_PRACTICE.md).
- Sentence assessment: evaluate an alternative English translation only when requested. The prompt checks negation, tense, missing clauses, and material grammar errors. AI judgments are not guaranteed correct.

`allowAIGeneration()` permits at most six operations per user per rolling minute; restarting the process resets this in-memory limit. A migration also configures a PocketBase rate limit for `/api/wordbox/ai/`; that prefix alone does not cover all other AI routes. Cached context is reused without generation. External OpenRouter quotas, availability, and access are separate from this application limit; the application does not guarantee a fixed free daily allowance. Gemini billing depends on the Google project.

## 8. Tests and validation

Run commands inside each module; there is no root Go workspace or npm package.

```sh
cd web
npm ci
npm test
npm run build
cd ../server
go build ./...
go test ./...
go vet ./...
```

The frontend build runs strict TypeScript checks and Vite. `noUncheckedIndexedAccess` and unused-local/parameter checks are enabled. Node tests load erasable TypeScript types directly; avoid runtime TypeScript constructs incompatible with Node's strip-types mode. Some `.ts` import extensions are intentional for the test runner.

| Test file | Behavior protected |
| --- | --- |
| `server/review_test.go` | First retention attempts, daily five, independent directions, intervals, paired wrong |
| `server/routes_test.go` | Auth/ownership, transactions, idempotency, concurrent updates, and images |
| `server/word_editing_test.go` | Daily lock, missing hints, current-word-only exception |
| `server/phrases_test.go` | Catalog of 255, normalization, separate phrase history |
| `server/sentences_test.go` | Allowance, approval, active questions, revisions, AI failures, supported answers, older clients |
| `server/grammar_test.go`, `web/tests/grammar.test.mjs` | Selected tense coverage, hidden references, account isolation, resumed rounds, AI failure and idempotency |
| `server/performance_regression_test.go`, `web/tests/images.test.mjs` | Scheduling without daily-history reads, wire compatibility, revision filtering, index plans, bounded image loading and account-safe cleanup |
| `server/performance_probe_test.go` | Opt-in synthetic before/after route measurements; uses temporary data only |
| `server/ai_test.go` | Provider fallback, timeout/network failures, key secrecy, paid-model rejection |
| `server/desktop_import_test.go` | Atomic migration, repeat file handling, compatibility |
| `server/hard_practice_test.go`, `server/http_flow_test.go` | Hard-practice conditions, real HTTP login, strict JSON |
| `web/tests/answer-state.test.mjs` | Compact updates, image/date preservation, repeated merges |
| `web/tests/spelling.test.mjs` | Typed and confirmed API requests in each word mode |
| `server/word_practice_test.go` | Single edits, multiword answers, keyboard variants, summaries and parity across clients |
| `web/tests/grammar.test.mjs` | Round loading and EN/TR guidance, bounded start retries, stable IDs, reset handling, and no automatic AI grading retry |
| `server/grammar_start_gate_test.go` | Duplicate serialization, owner/application isolation, cancellation and gate cleanup |
| `web/tests/network-retry.test.mjs` | Lost response/body, stable requestId, attempt limit, no automatic sentence assessment retry |
| `web/tests/sentences.test.mjs` | Optional tab, text visibility, audio, translation preparation, separate statistics |
| `web/tests/phrase-views.test.mjs`, `web/tests/pagination.test.mjs` | Phrase controls and pages of 20 |
| `web/tests/i18n.test.mjs`, `web/tests/views.test.mjs`, `web/tests/ui.test.mjs` | Languages, critical controls, escaping, sentence highlighting |

Go route tests create PocketBase instances in `t.TempDir()`; `newRouteFixture()` creates two isolated users. AI tests mock HTTP transport and do not spend provider quota or money. They do not establish live provider model access or production health. The base revision had 50 top-level Go test functions and 45 web tests; additional local regression tests cover spelling warnings and correct-answer audio. These counts can change.

Manual acceptance should cover desktop/mobile, both themes/languages, two-user isolation, paired initial failures, missing-hint editing, sentence approval, stable-ID retries after network loss, and reloads. Do not submit real user answers solely for testing.

## 9. CI and deployment

`.github/workflows/build.yml` runs two independent jobs for `main` pushes and pull requests. Frontend: npm ci/test/build. Backend: go build/test/vet. Previous runs on the same ref are canceled; permissions are limited to `contents: read`. The workflow does not publish a Docker image or deploy production.

The Dockerfile builds the frontend with Node 22 Alpine and backend with Go 1.25 Alpine. The final image uses Alpine 3.22 with `tzdata` and certificates, running as the non-root `vocab` user. Compose uses `build: .`, so Dokploy may build on the VPS during deployment. Consuming CI-built registry images is a possible improvement, not an implemented feature.

Persistent data lives in `vocab_data:/app/pb_data`. Preserve the existing volume during deployment. Do not attach the same SQLite directory to multiple application instances. PocketBase applies migrations at startup; do not rename applied migration files or silently modify historical schemas. Add a new migration for schema changes. Reverting an image does not automatically revert the database schema; compatibility must be assessed separately.

The project workflow is to push code to GitHub and deploy separately through Dokploy. A successful `git push` or CI run does not establish that production is updated. See [deployment.md](deployment.md). Documented domains describe the intended setup; repository source cannot establish whether production Cloudflare Access, backups, or firewall rules are active.

## 10. Performance and troubleshooting

| Symptom | Inspect | Interpretation / approach |
| --- | --- | --- |
| Every answer triggers a large state request | Network Initiator and the asset hash referenced by live HTML | An open tab may run an old bundle; reload with Ctrl+Shift+R after pending saves finish |
| Long Checking, then NetworkError / unclean shutdown | Network Timing, presence of HTTP status, transport error | One screenshot does not establish insufficient VPS capacity; use bounded stable-ID retries |
| Sentence answer is fast but screen remains waiting | Additional requests, JSON processing, stale client | Check that unnecessary full refreshes have not replaced `applyAnswerUpdate` |
| AI suggestion fails | Variables passed into container, provider status, model, limits | Configure Compose Environment and redeploy; do not log keys or bypass 429 with a paid model |
| Sentence unavailable | Source `asked > 0`, English example, approved Turkish translation, revision match | Drafts, unstudied sources, or changed sources are not practice candidates |
| Adding/editing remains locked | `wordEditingLocked`, mixed questions, CompletedDay, exception sequence | Completing one direction is not completing the entire daily plan |
| No sentence audio | Browser SpeechSynthesis, English voice, user interaction | Speech comes from the device/browser; there is no AI TTS service; try replay |
| 404 after deployment | Traefik domain/service/8080, container health, pb_public | Inspect origin routing and the image before assuming Cloudflare cache is responsible |

Word next and answer responses, and sentence answer responses using `Server-Timing: app;dur=...`, report handler processing time in milliseconds. This is not global instrumentation or total network time. A fast `/api/health` does not prove fast answer transactions. Public curl from the VPS does not measure the user's computer-to-server path either.

Initial read-only server measurements: `uptime`, `free -h`, `df -h /`, `vmstat 1 5`, and `docker stats --no-stream`. Disk capacity is not disk latency. Low load in one snapshot does not exclude intermittent problems. Measure before deciding to upgrade the VPS, replace the database, or reboot.

## 11. Known limitations and implementation cautions

Do not present the following as completed capabilities:

- `allRecords()` loads at most **10,000** records. Pages of 20 are client-side pagination; large datasets and old daily records need a different API design.
- Some screen loads still fetch full state. Compact answer updates do not eliminate all server-side collection scans.
- The server enforces the daily lock for adding/editing/images/AI suggestions. Current `DELETE /words/{id}` and learned-marker routes do not invoke that same lock. Normal extra answer also does not invoke hard practice's completion guard; the UI places extra practice after completion.
- Normal word answer does not enforce global active-question matching for every answer; the missing-hint path does. Phrase and sentence answers validate the active question. This is not a general anti-cheat system.
- `progress.CompletedDay` remembers completion for the day and can affect behavior after subsequent changes that day; it is not merely a UI flag.
- Sentence state GET can synchronize saved/approved source translations into the sentence collection. Preserve this write side effect when designing caching or read-only assumptions.
- There is one sentence pair per source word. Multiple examples require changes to the unique index and source/revision relationship.
- AI-approved sentence alternatives are accepted deterministically later. Consider the lasting effect of a mistaken acceptance; this is not a full grammar engine.
- Sentence loading can build a map of all source words. Avoid reintroducing per-record queries or full-state downloads after every answer.
- `firstAttempts` and `recentAnswers` keep the last 20 entries. They are not unlimited attempt logs. Receipts are not full answer-text audit records either.
- The AI limiter is process-local. There is no distributed limiter, operational health dashboard, continuous performance monitoring, or complete tracing infrastructure.
- Tokens in `localStorage` are exposed to XSS. Moving to HttpOnly cookies requires a separate auth/CSP/CSRF design.
- Live DNS, certificates, provider quota, secrets, backup schedules, and VPS state are not stored as live configuration evidence in this repository.

## 12. Making changes

| Requested change | Start here | Preserve |
| --- | --- | --- |
| Daily new-item count | `studyFor`, `selectQuestion`, guide, review/route tests | Shared word/phrase core; sentences also use the study calculation |
| Review intervals / scoring | `applyAnswer`, `trackAccuracy`, `studyFor` | Exclude initial learning and same-day retries from retention first attempts |
| Initial failure in both directions | `applyWordAnswer`, normal answer route | Changing generic `applyAnswer` could unintentionally affect phrases/sentences |
| Hint editing | `requireWordEditing`, progress permission fields, `hint` / `edit-current` actions | Current word only, same day/sequence, no second failure |
| New word field | `WordState`, validation/CRUD, TypeScript types, form, AI, import | Omitted fields from old clients must not erase existing data |
| Sentence translation / assessment | `sentences.go`, `SentencePractice`, migration 003 | Approval, revision/active checks, AI outside transactions |
| AI provider | `ai.go`, Compose, env example, mock transport | Time limits, validation, free OpenRouter restriction |
| New UI text | Relevant view + i18n/API messages | Preserve user text, escape HTML, cover both languages |
| Images / responsive layout | `style.css`, form picker, ui | Mobile overflow, 80% desktop scale, blob URL cleanup |
| New practice domain | Separate collections/receipts/progress, Tab, StatsKind, API, guide | Independent word/phrase/sentence histories |

Code conventions: English identifiers, readable HTML/CSS/TypeScript, focused responsibilities, and shared logic instead of duplication. Keep rationale in documentation rather than adding explanatory code comments. Update TypeScript DTOs and Go JSON tags together. Test the changed invariant rather than weakening existing assertions.

When a business rule changes, update **How it works** in the same change. Its web source is `guide()` in `web/src/views.ts`; do not edit the old desktop HTML or generated `web/dist` as implementation sources.

A complete delivery includes relevant tests and build/CI, isolated browser checks when needed, updated handover/API/data-model documentation, migration implications, and separate reporting of commit and deployment status. Add new environment variables to Compose, `.env.example`, and operations documentation. Never commit real keys.


Performance implementation and measurements are recorded in [Performance audit](PERFORMANCE_AUDIT.md#local-implementation--first-optimization-pass). This pass preserves API response shapes and learning rules. Initial state is still a full-account download; server pagination, static cache-policy changes and long-lived review-state caching are separate work.

Grammar rounds support Beginner/Normal difficulty in session JSON without a new migration. Both require `asked > 0` owner vocabulary; Beginner provides at most 80 studied candidates to the existing generation call. New grammar feedback is requested in Turkish even when UI language is English. See [Grammar practice](GRAMMAR_PRACTICE.md) for validation, retry behavior and legacy-session handling.

## Account approval and profile navigation

See [Accounts, profile and approval security](ACCOUNTS.md) for migration 006, the preexisting initial-admin assignment, the private starter catalog, minimal registration fields, approval/rejection APIs, native PocketBase restrictions and security tests. `server/accounts.go` owns route guards and account lifecycle; `web/src/accounts.ts` owns profile navigation, avatar selection, registration and pending-request views. All four utility pages moved under Profile; main navigation contains the four practice domains.

Migration 007 switches public registration to username/password, preserving initial-admin email sign-in. Normal-user email fields are cleared, including legacy records; ensure existing regular users know their generated usernames before rollout. The app admin screen now grants/removes roles for approved users through transactional server checks in `server/admin_users.go`; trusted PocketBase-superuser operations remain separate. See [Accounts](ACCOUNTS.md).

Migration 008 adds the approved-user listing index. `server/admin_users.go` implements listing, search and optimistic account editing with the last-approved-admin invariant. Profile → Admin panel uses a review-before-save dialog in `web/src/accounts.ts`. See [Accounts](ACCOUNTS.md) for self-demotion/session invalidation behavior and concurrency coverage.
