# Grammar practice

[Developer guide](DEVELOPER_GUIDE.md) · [API reference](API_REFERENCE.md) · [Data model](DATA_MODEL.md)

## Product behavior

Grammar practice is an optional fourth practice domain, independent of the word, phrase and sentence learning plans. Users can enter at any time, including before finishing daily word practice. There is no daily new-item quota or spaced-repetition schedule for grammar. A round contains 1–20 questions, defaulting to five, and users can create further rounds freely. Existing application/provider AI rate limits still apply.

Before starting, users select from 12 conventional tense/aspect teaching forms: Present Simple, Present Continuous, Present Perfect, Present Perfect Continuous, Past Simple, Past Continuous, Past Perfect, Past Perfect Continuous, Future Simple, Future Continuous, Future Perfect, Future Perfect Continuous. Labels remain English in either interface language. This is a teaching grouping; it does not claim that English has 12 distinct inflectional tenses.

The server draws only the owner's studied vocabulary (`asked > 0`). It shuffles words and selected forms into a plan. If there are enough questions, every selected form is included; otherwise a random subset appears. Words can repeat when the studied pool is smaller than the requested count. AI uses these words naturally, including inflections, with supporting simple vocabulary. It receives instructions to include enough Turkish time context to distinguish the intended form without naming it, to avoid unnatural continuous stative verbs, and to mix statements, negatives and questions.

All prompts are Turkish, all answers English. Before assessment, the public question contains only `{id, tr}`. The English reference, source word, target tense and per-question grammar rule remain private to the session record. The options catalog contains all 12 names/rules but does not associate one with the active question. There is no pre-answer reference speech or reveal-answer action in this mode.

Every answer, including exact reference matches, is assessed by AI. Equivalent natural translations and contractions may be accepted; meaning, time/aspect, agreement, auxiliaries, negation and question order matter. The prompt asks the model not to penalize an otherwise valid alternative tense when Turkish is genuinely ambiguous. This remains advisory model judgment, not a deterministic grammar proof.

Incorrect results show the submitted text, saved English reference, tense name, formula, localized rule reminder and AI explanation. Correct results show a reference and feedback without requiring a rule panel. Provider, quota and malformed-output failures do not create a result. A lost network response does not establish whether the server committed the answer; retry with the same request ID. Draft text remains in the current controller, and a reload of the same active question preserves that draft within the open tab. Closing/reloading the browser does not persist an unsubmitted draft.

## Source map

| File | Responsibility |
| --- | --- |
| `server/grammar.go` | Tense catalog, question plan, AI validation, private/public DTOs, round state, grading and next |
| `server/migrations/004_grammar.go` | Two protected owner-scoped collections |
| `server/ai.go` | Shared Gemini → OpenRouter fallback; optional bounded generation output budget |
| `web/src/grammar.ts` | Bilingual setup, controller, resumed questions, answer feedback and round summary |
| `web/src/main.ts` | Tab entry, event delegation, busy checks and reset on account/source changes |
| `web/src/api.ts`, `web/src/types.ts` | Request and public-state contracts |
| `web/src/views.ts` | Navigation entry and How it works section 16 |
| `server/grammar_test.go`, `web/tests/grammar.test.mjs` | Isolated persistence, privacy, retries, failure and UI regression tests |

The tense catalog supplies bounded formulas and English/Turkish reminders. AI produces exercises and personalized assessment explanations; it does not define collection permissions or directly update learning records.

## Persistence and lifecycle

`grammar_sessions` has owner, unique `(owner, request_id)` and private `state` JSON up to 1 MiB. State contains selected forms, ordered questions and current index. A private question includes ID, source word ID/text snapshot, English/Turkish text, target form, and an optional saved result. Questions are generated once; next does not call AI. Source edits/deletions after creation do not rewrite a generated round.

`grammar_answer_receipts` has owner, unique `(owner, request_id)` and `result` JSON up to 64 KiB. All direct collection list/view/create/update/delete rules are locked; custom authenticated routes are required. Historical rounds remain stored, but the UI resumes only the newest round and shows its totals. There is no global grammar statistics selector or history browser yet.

1. State loads options, eligible word count, maximum round size and the newest round.
2. Start validates selection/count and checks the start request ID before AI. Existing IDs return the existing round. Generation runs outside a transaction.
3. Generated JSON must contain exactly the planned count/order/source IDs/forms, bounded nonempty texts, unique normalized Turkish prompts and no explicit catalog tense labels inside prompts. Semantic accuracy and natural use of the target word remain AI responsibilities.
4. Before saving, source ownership, studied status and source text snapshots are revalidated in a transaction. A changed source rejects the stale generation.
5. Answer checks the owner/request receipt first, then active session/question and absence of a result. AI runs outside a transaction. Its `correct` field must be an explicit boolean (false is valid) and explanation must be nonempty/bounded.
6. Save revalidates the active index and ungraded status, then writes result and receipt transactionally. A concurrent answer/advance rejects the stale assessment. Word/phrase/sentence state is untouched.
7. Next requires an assessed current question. Its question ID makes an immediate retry idempotent: replaying the previous ID returns current progress rather than skipping another question.
8. After the final next, the session is complete and exposes totals with no active question. A new request ID can start another round that day.

The browser keeps stable start/answer request IDs for manual retry after uncertain transport failures. It does not automatically retry AI requests. Changing answer text creates a new request ID; completed results cannot be rescored by submitting another answer for the same question. Logout/reset ignores delayed client responses. A new round uses a new start ID even with identical settings.

## AI and limits

No new key is required. Existing server `GEMINI_API_KEY` / `OPENROUTER_API_KEY` settings and free OpenRouter model restrictions apply. Grammar shares the per-user six-operations-per-rolling-minute application limiter. Creating a round consumes one AI operation; each assessment consumes one. Navigating next, loading state and reading receipts do not call AI. There is no daily grammar allowance, but rapid practice can hit provider/application throttling.

Generation uses `askAIWithLimit()` with `min(6000, 800 + count * 240)` output tokens to fit a complete round. Existing `askAI()` callers preserve their previous Gemini default and OpenRouter 1200-token behavior. Provider attempts retain 20-second timeouts and fallback on invalid JSON/content. The browser retains the general 60-second timeout. Requests can fail or require a smaller round if a free model cannot return the full set in time.

Reference English is bounded to 500 bytes, Turkish to 800, user answers to 2000, and assessment explanation to 1600. requestId is 16–80 bytes. JSON decoding rejects unknown request fields. User vocabulary and answers are treated as untrusted data in prompts, and AI text is escaped in HTML. These controls do not eliminate model mistakes or all prompt-injection risk.

## Grammar references

Rules and generation instructions follow standard teaching uses of time/aspect. See [British Council: present forms](https://learnenglish.britishcouncil.org/free-resources/grammar/english-grammar-reference/present-tense), [British Council: perfect aspect](https://learnenglish.britishcouncil.org/free-resources/grammar/english-grammar-reference/perfect-aspect), and [Cambridge: future perfect continuous](https://dictionary.cambridge.org/uk/grammar/british-grammar/future-perfect-continuous).

## Deployment and validation

Migration `004_grammar.go` creates the new collections on startup without changing existing practice records. It has no down migration. Rebuild frontend/backend and preserve the database volume. No environment changes are required when an existing AI provider works. Git push/CI alone does not establish production deployment.

Run Go tests/build/vet from `server/`, and npm test/build from `web/`. Regression tests use temporary PocketBase databases and mocked providers; they do not consume real quota or prove a live free model's availability or teaching quality. Manual acceptance should include all 12 options, both languages/themes, narrow screens, invalid settings, an empty studied pool, incorrect-answer teaching, resuming a graded/ungraded question, provider failure with stable retry, and separate-account isolation.
