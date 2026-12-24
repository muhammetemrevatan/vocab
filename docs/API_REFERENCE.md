# Vocab — API reference

This document summarizes the contracts implemented in `server/routes.go`, `server/phrases.go`, `server/sentences.go`, and `web/src/api.ts`. Go JSON tags and `web/src/types.ts` are the detailed type sources. IDs and tokens in examples are placeholders; do not exercise these routes against production users as tests.

[Developer guide](DEVELOPER_GUIDE.md) · [Learning rules](LEARNING_RULES.md) · [Data model](DATA_MODEL.md)

## 1. Shared conventions and authentication

- Practice/profile/admin paths below are prefixed with **`/api/wordbox`** and require an approved PocketBase `users` account. Public `/api/accounts/*` registration routes are listed separately in section 10.
- The client sends `Authorization: <USER_TOKEN>`. The current application client uses the token directly.
- Send JSON with `Content-Type: application/json`. Let the browser generate multipart boundaries.
- `decodeBody()` rejects unknown fields and a second JSON value in the body. Do not copy one endpoint's complete payload into another endpoint.
- The application route group returns `Cache-Control: no-store`. Private images also require authentication.
- Dates use `YYYY-MM-DD` and **Europe/Istanbul** day boundaries. Clients cannot override the study day through request data.
- `wordId` identifies the current domain's record: `words`, `phrases`, or `sentences`. Sentence preparation/save instead takes the **source word** ID.
- Go `len(string)` checks bytes; Turkish and other multibyte text can reach limits before the same number of Unicode characters.

Separate built-in PocketBase endpoints:

| Method / path | Purpose |
| --- | --- |
| `POST /api/collections/users/auth-with-password` | Sign in with `{ "identity": "learner_7", "password": "<PASSWORD>" }`; returns `token` and `record` |
| `GET /api/health` | General health; does not establish fast answer transactions |
| `/_/` | Separate superuser administration; not an application user account |

Public registration accepts pending account requests through the dedicated `/api/accounts/register` route. Direct PocketBase users collection registration is disabled. Direct collection writes for the practice domains are blocked; do not bypass custom routes with PocketBase REST CRUD.

## 2. Endpoint inventory

Paths below omit `/api/wordbox`. Normal success is HTTP 200; creating a word returns 201.

| Method | Path | Request / operation | Successful response |
| --- | --- | --- | --- |
| GET | `/grammar/state` | Options and latest round | `{tenses, eligibleWords, maxCount: 20, session}` |
| POST | `/grammar/start` | `{requestId, tenses: string[], count, difficulty?}` | `GrammarSession` |
| POST | `/grammar/answer` | `{requestId, sessionId, questionId, given, language}` | `GrammarSession` with assessed result |
| POST | `/grammar/next` | `{sessionId, questionId}` | `GrammarSession` |
| GET | `/state` | Full word-domain state | `State` |
| POST | `/hint`, `/phrases/hint` | `{wordId, direction, turn, context?}` before showing help. Context is words only. | `{saved: true}` |
| POST | `/next` | `{direction}` | `{question, study, wordEditingLocked, practice}` |
| POST | `/answer` | Word answer; contract below | `AnswerOutcome` or `{needsConfirmation: true}` in automatic speaking mode |
| GET | `/extra/words` | Requires completed daily word practice | `{ids: string[]}` for the current owner |
| POST | `/extra/answer` | Answer for a studied word after daily completion | `{correct, expected, word}`; no writes |
| GET | `/hard/words` | Requires completed daily word practice | `{words, threshold: 2.3}` |
| POST | `/hard/answer` | Answer for studied word with difficulty ≥ 2.3 | `{correct, expected, word}`; no writes |
| GET | `/phrases/state` | Initialize user catalog if needed | `State` |
| POST | `/phrases/next` | `{direction}` | `{question, study}` |
| POST | `/phrases/answer` | `{requestId, wordId, direction, given, hint, turn}` | `AnswerOutcome` |
| GET | `/sentences/state` | Synchronize source sentences; may write | `{data: State, candidates}` |
| POST | `/sentences/prepare` | `{wordId}` source word for AI translation draft | `{tr}` |
| POST | `/sentences/save` | `{wordId, en, tr}` approve source word's sentence pair | `{saved: true}` |
| POST | `/sentences/next` | No JSON body required | `{question, study, hint, audio}` |
| POST | `/sentences/hint` | `{wordId}` active sentence ID | `{hint}`; persists hint use |
| POST | `/sentences/answer` | Sentence answer; staged contract below | `{pending: true}` or `AnswerOutcome` plus optional `feedback` |
| POST | `/words` | `{en, tr, sentence, sentenceTr?}` | Saved `wordView` |
| PATCH | `/words/{id}` | Same fields; omission semantics below | Saved `wordView` |
| DELETE | `/words/{id}` | Delete the user's word | `{deleted: true}` |
| POST | `/words/{id}/learned` | `{learned: boolean}` | Updated `WordState` |
| POST | `/words/{id}/image` | Multipart `image` file | `{image: "<FILE_NAME>"}` |
| GET | `/words/{id}/image` | User-owned image | Binary file, not JSON |
| POST | `/ai/word` | `{word, wordId?}` | `{meanings: string[], sentence, sentenceTr}` |
| POST | `/words/{id}/context` | No body required; two context examples | `ContextPack` |
| POST | `/words/{id}/mnemonic` | `{en, tr, text?}` for an owned word with a recorded miss | `{mnemonic: string}` |
| POST | `/desktop-import` | Multipart `backup` JSON file | Import summary; see [desktop migration](DATA_MODEL.md#10-desktop-migration) |

Next accepts `direction: mixed | en2tr | tr2en`; answers accept `en2tr | tr2en`. Sentence practice supports only `tr2en` and does not accept a direction field in its answer payload.

## 3. State and question responses

The word state includes `rules: {reviewIntervals, hardThreshold}`, `learningStreak` and `practice: {remaining, reviewCount, canStartExtra, canStartHard}`. Word next and daily answer updates also return practice. Merge the optional learningStreak when present on the first answer of a day. The remaining count combines distinct review words and unused new-word allowance. It is not a prediction of the number of attempts.

`State` contains:

```text
{
  words: wordView[],
  dailyStats: DailyStats[],
  study: Study,
  progress: Progress,
  tomorrow: TomorrowSummary,
  wordEditingLocked: boolean
}
```

`wordView` is `WordState` plus an optional `image` filename, not a public URL. The [data model](DATA_MODEL.md) describes Study/Progress/daily fields and JSON histories.

Next request:

```json
{"direction":"mixed"}
```

```text
{
  question: {
    word: WordState,
    direction: "en2tr" | "tr2en",
    contextEligible: boolean
  } | null,
  study: Study,
  wordEditingLocked: boolean
}
```

`question: null` means no eligible question for that selection; it is not an error. Completing one direction does not complete the mixed plan. Next is not read-only: it records the active question and reserves `firstStudyDate` for newly displayed items. Do not prefetch word/phrase next without accounting for these writes. Sentence next preserves the same day's active question.

Sentence next supplies the English reference in `audio`. It clears `question.word.en`, `sentence`, and `contextPack` to avoid rendering the written reference. `hint` is populated only if the written answer was previously revealed. `audio` is explicitly available for playback, not a secret, and does not itself trigger supported-answer scoring.

## 4. Daily word and phrase answers

Daily, extra and hard clients send `checkSpelling: true` for typed submissions. A response of `{spellingWarning:true}` is a preview only. Omit the flag on explicit confirmation. Older clients that omit the flag receive ordinary grading. Automatic daily answers use `onlyIfCorrect: true` instead. For speech, POST PCM to `/transcribe?language=en&mode=word` (or tr). Word mode removes terminal punctuation, sentence mode preserves it, and requests without a mode retain the legacy format.

Word practice can pause submission for a likely single-edit typo in either direction. The warning writes nothing. EN→TR accepts English-keyboard equivalents of Turkish letters in each supplied meaning. Submitting a remaining typo as written uses ordinary answer scoring.

Word request:

```json
{
  "requestId":"0a2d4f6b-1234-4000-8000-123456789abc",
  "wordId":"<WORD_ID>",
  "direction":"en2tr",
  "given":"ev",
  "hint":false,
  "context":false,
  "contextIndex":0,
  "missingHint":false,
  "onlyIfCorrect":false
}
```

- `requestId`: 16–80 bytes; the client generates a UUID. Repeating a committed answer with this ID returns its stored receipt without scoring it twice.
- `given`: up to 800 bytes for words; up to 2000 and nonempty for phrases.
- `onlyIfCorrect` is optional for daily word answers and defaults to false. Automatic voice submissions set it to true. The server checks the active word, direction and day, then evaluates the transcript in the saving transaction. A mismatch returns HTTP 200 with `{"needsConfirmation":true}` without recording an attempt or a receipt. Explicit confirmation submits an ordinary answer.
- `hint`: the user revealed saved image/example support; a correct answer is supported.
- `context`/`contextIndex`: identify an actually shown context example. Merely offering support does not mean it was used.
- Phrase answer accepts only the five fields in the inventory. Do not send context/missingHint. Active ID, direction, and day must match.

The missing-hint editing path sends `missingHint: true`, `given: ""`, `hint: false`, and `context: false`. The server checks the active question and rejects this path if the word already has an image or English example. It records a failure and current-word edit permission together. Normal incorrect answers can also grant the same permission; do not submit a second failure simply to open the editor.

Outcome shape:

```text
{
  correct: boolean,
  expected: string,
  first: boolean,
  learning: boolean,
  result: "correct" | "wrong" | "supported",
  smartGap?: 3 | 10 | 25,
  nextReviewDate: "YYYY-MM-DD",
  reviewStage: number,
  word: WordState,
  daily: DailyStats,
  update?: {
    study: Study,
    progress: Progress,
    tomorrow: TomorrowSummary,
    wordEditingLocked: boolean
  },
  pairedWrong?: true
}
```

`pairedWrong` marks the initial new-word failure recorded in both directions. Returned word/daily/update values already include both records; the client must not add another failure. This exception does not apply to phrases, sentences, or extra practice.

The frontend merges this compact response with `applyAnswerUpdate()`. Missing required fields trigger a full-state refresh fallback. Do not unconditionally reintroduce a large state download after every answer.

Extra/hard endpoints accept the same word-answer fields but only check correctness; they write no receipt/daily/review data. The server checks daily completion for both pools and their answer endpoints. Hard practice additionally checks the difficulty threshold. Clients shuffle the eligible pool and choose the direction of free practice.

## 5. Sentence preparation and assessment

### Preparation

`GET /sentences/state` candidates have `{wordId, word, en, tr, approved}`. Here wordId is the source word ID, not the sentence question ID. Sources must be studied (`asked > 0`) and have an English example.

1. Request an AI translation draft with `POST /sentences/prepare` and source `wordId`. Drafts are not automatically eligible for practice.
2. The user reviews the draft or enters a translation manually.
3. Send `{wordId, en, tr}` to `/sentences/save`. English must match the current source. The server saves the approved pair and source word's `sentenceTr`.
4. Changing either language changes the revision and can reset sentence progress/aliases/active state. Word and phrase results remain separate.

### Answer

```json
{
  "requestId":"1b3d5f7a-1234-4000-8000-123456789abc",
  "wordId":"<SENTENCE_ID>",
  "given":"I hurt my ankle while playing football.",
  "evaluate":false,
  "finish":false,
  "language":"en"
}
```

1. **Initial check:** `evaluate: false, finish: false`. A normalized reference/accepted-alias match is saved. An unmatched answer returns HTTP 200 **`{"pending":true}`**. Pending is not incorrect: no daily record or receipt is created, and the reference is not revealed.
2. **Optional AI assessment:** `evaluate: true, finish: false`. The provider assesses meaning/grammar. `language: "en"` requests English feedback; other values request Turkish. A natural alternative accepted as correct may be cached for future deterministic matching. Provider failure does not save a result.
3. **Finish without AI:** `evaluate: false, finish: true`. An unmatched answer is recorded as incorrect. This flag does not force an actually matching answer to be incorrect.

Call `/sentences/hint` to reveal written English. Hint use is persisted across reloads; do not send `hint` in the final sentence-answer body. Automatic audio is separate.

The final response contains AnswerOutcome plus optional feedback. After a saved correct result, the web client reads `expected` once through browser speech; pending/incorrect/error responses do not trigger result audio. External AI runs outside the database transaction; source revision and active question are revalidated inside the saving transaction. Another device's answer or source edit can invalidate a delayed result. The pending requestId may be reused for final evaluation of that same text. Never reuse a completed receipt ID for a new answer.

## 6. Words, images, and AI operations

Creating/editing requires nonempty English up to 100 bytes and Turkish meaning up to 800. English example is limited to 800; full Turkish translation to 2000. Normalized English is unique per user.

`PATCH /words/{id}` is not generic JSON Merge Patch; the current form submits required word fields together. If an older client omits `sentenceTr`, the existing translation is preserved when English is unchanged; changing English clears stale Turkish. Explicit empty `sentenceTr` differs from omitting it.

Adding/editing/images/AI suggestions use the daily word editing lock. A current-day, current-sequence hint-edit exception can unlock one word. Current delete and learned-marker routes do not invoke that same guard; account for this when changing anti-cheat behavior.

Image upload uses multipart `image`, supports JPG/PNG/WebP up to 5 MiB, and has a 6 MiB route body limit. Fetch `/words/{id}/image` with the user token and display a blob URL; ownership is checked. The client deduplicates in-flight downloads and keeps an account/word/filename-scoped LRU URL cache. At most four transfers run concurrently. Logout/login abort pending work and release URLs; obsolete render workers stop before fetching further targets. Server ownership checks and no-store behavior remain unchanged.

`/ai/word` suggests meanings and bilingual example sentences; it does not automatically save a word or image. Editing supplies `wordId` for the corresponding permission. `/words/{id}/context` returns two English context examples and appropriate meanings, not full Turkish translations. An existing valid ContextPack is reused.

AI routes share a process-local allowance of six operations per user per minute. Gemini is followed by configured OpenRouter on failure; each provider has a 20-second timeout. Never expose keys, raw upstream bodies, or provider Authorization headers in client responses/logs. See [AI integration](DEVELOPER_GUIDE.md#7-ai-integration).

For memory hooks, omit `text` to reuse a saved hook or request generation. Passing `text` saves a personal hook without contacting a provider. The route accepts up to 8 KiB and requires 1–240 characters of plain text after whitespace normalization. Changing either side of the word pair during generation returns 409. A personal hook saved while generation is in progress wins.

## 7. Initial desktop migration

`POST /desktop-import` accepts multipart `backup` JSON up to 32 MiB; total route limit is 34 MiB. The target account must be empty. Resubmitting the same raw file is recognized by SHA-256 and returns the previous migration outcome; this is not a general merge endpoint for nonempty accounts. Words, directional history, daily records, and images migrate transactionally, with legacy IDs mapped to new records. The summary is `{words: number, days: number, images: number, alreadyImported: boolean}`. Never use production exports as test inputs.

## 8. Errors, retries, and diagnostics

Application errors generally use `{"error":"..."}`; PocketBase middleware uses its own `message`/`data` format. The client handles both and non-JSON gateway responses. Not every error body is application JSON.

| HTTP | Possible meaning |
| --- | --- |
| 400 | Invalid/missing fields, unknown JSON fields, active-question mismatch, some AI configuration errors |
| 401 | Missing/invalid token; client clears the session and returns to sign-in |
| 403 | Restricted writes or hard practice before daily completion |
| 404 | Missing record or record not owned by the user |
| 409 | Source word/sentence changed during an operation |
| 413 | HTTP body limit; some file/field validation failures may instead return 400 |
| 429 | User AI limit or PocketBase rate limit |
| 502 / 503 | Provider/output/configuration failure; Cloudflare 502 can also be HTML |
| 500 | Unexpected database/application failure; inspect server diagnostics |

The general client timeout is 60 seconds; login uses 30 seconds. Normal word/phrase answers and sentence answers with `evaluate: false` use an **8-second attempt timeout and one automatic retry for network failures only**, preserving body/requestId. HTTP 4xx/5xx are not automatically retried. AI assessment, extra/hard, and other mutations do not share this short-timeout retry policy. Grammar round creation has its own bounded network retry described below.

A missing response does not prove a failed commit. Sending the same answer with a new requestId before resolving its status can count twice. Completed receipt IDs return their stored result; do not assign a new meaning to an ID after changing content or day.

For daily words, phrases and sentences, echo the question's `turn` in answers and hint requests. The same active question shares one turn across clients. A stale turn returns 409. Reload the current question before submitting a fresh answer. Retry an interrupted submission with its original request ID and payload to retrieve an existing receipt. Daily word and phrase hints are scoped to day, item and direction until the first graded answer. Extra and hard practice remain ungraded.

Successful word `POST /next` and `POST /answer` responses and sentence answer responses using `replyJSON` include `Server-Timing: app;dur=...`. The value reports milliseconds from handler entry through transaction completion and response preparation. Compare it with the browser’s request duration to distinguish handler time from time outside the handler. Diagnose request IDs, status, Timing, and asset hashes. Do not put tokens or private user sentences in public issue reports.

## 9. Grammar rounds

Grammar routes require normal user authentication but no daily completion. Start accepts 1–12 distinct supported tense IDs and count 1–20. Default UI count is five. Tense IDs and English names/formulas/localized reminders come from state. Only the owner's vocabulary with `asked > 0` is eligible (one answer of either outcome is enough). Start accepts optional `difficulty: "beginner" | "normal"`, defaulting to `normal` for old clients; other values return 400. Beginner asks AI for simpler targets from at most 80 studied candidates and shorter sentences; selected tense rules still apply. Start uses a 16–80-byte requestId; replay returns the existing round without another generation call.

GrammarSession contains `{id, difficulty, total, position, answered, correct, incorrect, completed, question, result?}`. Difficulty is persisted in session JSON; old sessions without it return `normal`. An ungraded question is `{id, tr}` only. English, source word and target tense are not sent with the prompt. An assessed result contains `{correct, given, expected, tense, formula, rule, explanation}`. State resumes the latest round, including already assessed feedback, with no writes to other learning domains.

Every answer calls AI unless a saved receipt already exists. `given` must be nonempty and at most 2000 bytes. Feedback/rule reminders are currently always requested in Turkish, independent of interface language. The optional `language` field remains accepted for legacy clients but does not override this policy. Existing saved results keep their original explanations. A provider failure returns 503 without an answer/receipt. Active-question conflicts return 409 and foreign sessions 404. Next requires a saved result; replaying the immediately previous question ID does not skip another question. Final next returns completed totals with `question: null`.

Grammar requests use a 60-second timeout per attempt. `/grammar/start` retries once on a network failure or timeout with the same body/requestId (at most two attempts, up to 120 seconds total), and shows a modal progress overlay. HTTP/provider/quota errors are not automatically retried. Answer assessment has no automatic retry. Preserve start/answer request IDs across manual retry after uncertain network failure. Concurrent duplicate starts are serialized per application/owner/request ID within one server process, then replay the saved round receipt. A new round needs a new start ID even with identical settings. Existing provider fallback, free-model restrictions and rate limits apply. Full lifecycle: [Grammar practice](GRAMMAR_PRACTICE.md).


## 10. Registration, profile and administrative approval

Public routes:

- `GET /api/accounts/options` → `{avatars: string[], starterCount: number, minimumPasswordLength: 12}`.
- `POST /api/accounts/register` accepts exactly `{username, password, avatarId, starterWords?}` with a 4 KiB body limit. A new account is pending. Valid existing-username requests return the same generic 202 response without changing that account. Invalid fields return 400; unavailable starter templates or persistence failures return 503. No token is returned.

Standard PocketBase password login remains `/api/collections/users/auth-with-password`. Correct pending credentials receive 403 with `code: "approval_required"`; incorrect credentials remain generic. New app routes require approved status as well as authentication:

- `GET /api/wordbox/account` → `{id, username, email?, role, avatarId}` for the signed-in user only.
- `PATCH /api/wordbox/account/avatar` accepts exactly `{avatarId}` from the ten provided IDs. Generic user-record updates and photo uploads are locked.
- Admin-only `GET /api/wordbox/admin/requests?page=1` → `{items, total, page, pageSize: 20}`. Each pending item contains `{id,username,role,avatarId,created,starterWords}`.
- Admin-only `POST /api/wordbox/admin/requests/{id}/approve` activates a pending regular account and transactionally seeds requested starter words.
- Admin-only `POST /api/wordbox/admin/requests/{id}/reject` deletes a pending regular account and related live application records. Both decisions return `{ok:true}`; a missing/already-decided/approved/admin target returns 404. A failed transaction returns 503 with no partial change.

Anonymous app API access is denied; approved non-admin access to admin endpoints returns 403. Unknown avatar IDs, arbitrary URLs and extra fields such as `role` are rejected. Full bootstrap, migration and security details: [Accounts](ACCOUNTS.md).

Public usernames are lowercase-normalized and unique case-insensitively: 3–32 ASCII letters/digits/underscores, starting with a letter. Email fields in registration payloads are rejected. Normal sign-in uses username; only administrator records may authenticate with email. The account DTO includes `email` only for an admin with a stored email. Migration 007 preserves the initial owner's email while removing regular-user emails and assigning legacy usernames. The PocketBase login example in section 1 uses a username as `identity`; administrators may instead provide their stored email.


## 11. Admin-managed approved accounts

All routes below require an approved application admin and use `/api/wordbox` prefix:

- `GET /admin/users?page=1&role=all&search=` → `{items,total,page,pageSize:20,adminCount}`. `role` accepts `all|admin|user`; search is a literal case-normalized username substring up to 32 bytes. Page is clamped to available results. Items contain `{id,username,email?,role,avatarId,created,updated}`; regular email, passwords, token keys and practice histories are excluded.
- `PATCH /admin/users/{id}` accepts `{role,avatarId,expectedUpdated}`. For older clients, an optional `username` must exactly match the existing value. Only an approved target can be edited; `role` is `user|admin`. Unknown fields, including password/email/status, are rejected. The response is the updated item, optionally including `sessionInvalidated:true` when email removal revoked its tokens.

409 indicates the last active admin would be removed, the source `updated` no longer matches, or a username change was requested. 403 indicates missing/currently lost admin privilege; 404 indicates a missing or non-approved target. Role and avatar update together transactionally. The actor is reauthorized in the transaction, so an earlier middleware check does not permit a concurrent demotion race. Removing email on demotion invalidates old tokens; the edited user signs in with username. The client does not automatically retry these writes.


## 12. Password and recovery

- `POST /api/wordbox/account/password` accepts `{currentPassword,newPassword}` for the signed-in user. A 200 `{ok:true}` invalidates all existing sessions for the account. Input or credential mismatch returns 400. The password change is not retried automatically.
- `POST /api/accounts/password-recovery` accepts `{username,studiedCount?,lastStudyDay?}`. The count is a nonnegative integer and the optional date is `YYYY-MM-DD`. A well-formed submission receives a generic 202 for all account states. Approved accounts have a 15-minute duplicate submission window. Both public recovery and password change have 2 KiB bodies and rate limits of five calls per 15 minutes.
- Admin-only `GET /api/wordbox/admin/password-recovery?page=1` returns `{items,total,page,pageSize}`. Items include `{id,username,created,studiedCount,lastStudyDay,recordedCount,recordedLastStudyDay}`. The reported count is nullable.
- Admin-only `POST /api/wordbox/admin/password-recovery/{id}/close` closes a recovery request and returns `{ok:true}`. Closure does not modify account credentials.
