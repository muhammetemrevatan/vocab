# Database and state model

[Developer guide](DEVELOPER_GUIDE.md) · [Learning rules](LEARNING_RULES.md) · [API reference](API_REFERENCE.md)

Sources: `server/migrations/`, `server/review.go`, `server/routes.go`, `server/phrases.go`, and `server/sentences.go`. This is a schema guide, not a live database export; it contains no real users, tokens, or keys.

## 1. Storage approach

PocketBase manages SQLite and uploaded files under `pb_data`. The application assumes one server and one PocketBase instance. Docker mounts a named volume at `/app/pb_data`; `/app/pb_public` contains built frontend assets, not user data.

Learning state lives in JSON fields. Ownership, source relations, day keys, and uniqueness constraints use separate columns. Updating only JSON or only top-level columns can therefore create inconsistent records.

## 2. Collections

Custom base collections include `owner`, `created`, and `updated`. PocketBase system collections such as `_superusers` are excluded from the application collection inventory below.

| Collection | Important fields | Uniqueness / relation |
| --- | --- | --- |
| `users` | PocketBase auth fields, email/password infrastructure | Pending registration requests and administrator-approved accounts |
| `words` | `en_key`, `en`, `tr`, `legacy_id`, `state`, protected `image` | `(owner,en_key)`; nonempty `(owner,legacy_id)` |
| `daily_stats` | `day`, `stats` | `(owner,day)` |
| `progress` | `state` | `owner` |
| `answer_receipts` | `request_id`, `result` | `(owner,request_id)` |
| `phrases` | `en_key`, `en`, `tr`, `state` | `(owner,en_key)` |
| `phrase_daily_stats` | `day`, `stats` | `(owner,day)` |
| `phrase_progress` | `state` | `owner` |
| `phrase_answer_receipts` | `request_id`, `result` | `(owner,request_id)` |
| `sentences` | `source_word`, `en`, `tr`, `revision`, `approved`, `aliases`, `state` | `(owner,source_word)`; relation to words with cascade deletion |
| `sentence_daily_stats` | `day`, `stats` | `(owner,day)` |
| `sentence_progress` | `state` | `owner` |
| `sentence_answer_receipts` | `request_id`, `result` | `(owner,request_id)` |
| `grammar_sessions` | `request_id`, private `state` (1 MiB) | `(owner,request_id)` |
| `grammar_answer_receipts` | `request_id`, `result` (64 KiB) | `(owner,request_id)` |

`words.en_key` normalizes English case and whitespace. Phrase keys use the broader `phraseKey()` normalization. Different users may have the same English word; duplicate words within one account are prevented.

`sentences.source_word` is a PocketBase relation to the word record. Deleting a source cascades to its sentence record. Historical daily text snapshots and receipts are not a complete foreign-key event log. The unique source index permits one sentence pair per word; multiple examples require a schema change.

## 3. Access rules

- `users` list/view is restricted to the approved current user; native create/update/delete is locked. Dedicated registration and avatar routes restrict writable fields. Superusers have separate privileges.
- `ownerCollection()` initially sets list/view to `owner = @request.auth.id`; migration 006 adds approved-status checks and cascading owner deletion. Direct create/update/delete remains disabled.
- `sentences`, `grammar_sessions` and `grammar_answer_receipts` also disable direct list/view. Access is through custom application routes.
- Custom practice/account routes require an authenticated, approved `users` account. `currentUser()` comes from the token; request JSON cannot select `owner`.
- Write paths use `ownedWord()` or equivalent ownership checks and transactions.
- Images are protected; use the application's ownership-checked image endpoint.

These are application access rules. Admin exposure, Cloudflare Access, TLS, and VPS access require separate operational configuration; source code cannot establish their live status.

## 4. WordState

The full type is in `server/review.go`; the frontend subset is in `web/src/types.ts`. This table uses Go field names; API JSON names come from their JSON tags.

| Field group | Fields / purpose |
| --- | --- |
| Content | `ID`, `En`, `Tr`, `Sentence`, `SentenceTr`, `ContextPack` |
| Totals | `Asked`, `Correct`, `Incorrect`, `HintUsed`, `Difficulty`, `WrongStreak`, `Streak` |
| Meaning details | `MeaningStats`: counts for recorded meaning matches |
| Context | `ContextRun`, `ContextAsked`, `ContextCorrect`, `ContextSentence`, `ContextAttempts` |
| Directions | `DirectionReview.Version`, `EnToTr`, `TrToEn` |
| Dates | `FirstStudyDate`, `LastAskedDate`, `LastPassedDate`, `NextReviewDate`, `ReviewStage` |
| Legacy / general history | `RepeatIn`, `RepeatDate`, `RecentAnswers`, `AddedAt`, `Learned` |
| Optional word memory hook | `Mnemonic` stores a personal or generated Turkish association |

After decoding JSON, `loadWord()` takes ID from the actual record ID and `En`/`Tr` from top-level columns. Do not assume JSON duplicates are independently canonical. `wordAsView()` adds the image filename; image binary data is not embedded in normal state JSON.

General `NextReviewDate` projects the earliest directional date; general `ReviewStage` projects the lower directional stage. `syncDirections()` updates these projections. Scheduling should use actual directional state.

`ensureDirections()` can initialize directional structures for legacy records without inventing allocations of unknown historical correct/incorrect totals. Consequently, migrated word accuracy totals need not equal the sum of directional counters.

## 5. DirectionState and history

Each direction stores:

- Asked/correct/incorrect/hint/context counters.
- `Established`, `StartedDate`, `LastAttemptDate`, `LastAskedDate`, `LastPassedDate`.
- `ReviewStage`, `NextReviewDate`, `Streak`, `WrongStreak`.
- `RepeatAtSeq`, `RepeatDate`: same-day retry target.
- `SmartStep` selects the 3, 10 or 25 gap (1–3). Zero keeps legacy behavior. `PairedAtRepeat` is the count of paired misses when the gap started.
- `RecallAsked`, `RecallCorrect`, `RecallSupported`, `RecallWrong`: retention aggregates.
- `FirstAttempts`: `date`, `result` (`correct`, `supported`, `wrong`), `learning`.
- `RecentAnswers`: `date`, `correct`, `hint`, `context`.

First-attempt and recent-answer arrays retain the last **20** entries. Do not reset cumulative counters to their lengths. Misinterpreting `StartedDate`/`Learning` can include initial learning answers in directional recall totals.

Sentences reuse WordState. Their unused EN→TR direction is scheduled at `9999-12-31`; sentence statistics display TR→EN only. A word's ContextPack and an independent sentence-practice record are different features.

## 6. DailyStats and Progress

`DailyStats` contains `Date`, `Correct`, `Incorrect`, `Hints`, `HintedCorrect`, `ContextAnswers`, `ContextCorrect`, `OldReviews`, unique `OldIDs`, and `NewWords`. Each NewWord holds an ID, that day's `en/tr`, and a `learned` flag: a text snapshot for historical display.

Although `Progress` is a shared Go type, each practice domain stores it in a separate collection:

| Field | Purpose |
| --- | --- |
| `Sequence` | Persistent answer sequence within the domain; retry timing and permission token |
| `PairedMisses` | Count of synthetic opposite-direction failures. Smart retries add the increase since `PairedAtRepeat` to their target so each submitted answer advances spacing once. |
| `LastWordID`, `LastDirection` | Selection history used to reduce immediate repetition |
| `ActiveWordID`, `ActiveDirection`, `ActiveDay` | Active question; validated by phrase/sentence and missing-hint paths |
| `CompletedDay` | Remembers daily word completion |
| `HintEditWordID`, `HintEditDay`, `HintEditSequence` | Current-word-only hint-edit permission |
| `DesktopImportHash` | SHA-256 identifying a previously imported desktop file |

In sentence mode, `HintEditWordID` also marks that the written reference was revealed for the active sentence. The same field name has a different purpose in that domain; it does not share the normal word permission record.

## 7. Sentence source synchronization and revisions

The word's `sentence` is the English source; `sentenceTr` is its full Turkish translation. A sentence record holds that pair and independent learning state. `sentenceStateRoute()` scans studied sources and can create/update sentence rows when both languages were saved through the word form. This GET therefore has a synchronization write side effect.

`sentencePrepareRoute()` translates one selected English example and stores an unapproved draft. `sentenceSaveRoute()` verifies the English source has not changed, approves the user's translation, and saves it with the source word's `SentenceTr`. This controlled translation-only path is outside the normal word editing lock; it is not unrestricted word-meaning editing.

Revision is the hexadecimal `SHA-256(en + NUL + tr)`. When it changes:

1. Sentence learning state is recreated.
2. Aliases are cleared.
3. That sentence's active question/revealed hint is cleared.
4. A new-item slot already reserved today is preserved when applicable.

Question/answer validation checks that the source is still studied, the pair remains approved, and both texts match the source. An AI result may be rejected with 409 if the source changes while the provider request is pending. Aliases belong to one revision; at most 50 alternatives are retained.

The word PATCH `sentenceTr` pointer is intentional. An older client omitting the field preserves the existing translation if the English sentence is unchanged. If English changes without a supplied translation, stale Turkish is cleared. Explicitly sending an empty string requests clearing. Omitted and empty fields are not equivalent.

## 8. Transactions and receipts

Normal word, phrase, and completed sentence answers save the item, daily results, progress, and receipt together. Look up `(owner,request_id)` before applying a result again. The unique index also protects integrity during races.

Receipt JSON can contain the result, changed item, daily record, and summary; it has a size limit. It is not an unlimited audit log of user answer text. Consider DTO compatibility and maximum size when adding fields.

Sentence `pending:true` does not create an answer or receipt. The same question/answer can later use `evaluate:true` or `finish:true`. After the final result is saved, that requestId is fixed. AI runs outside the transaction; revalidation and persistence run inside it.

Do not cache an unsaved result as though a database receipt exists. Losing the HTTP response does not mean the database write failed.

## 9. Size and volume limits

| Data | Current limit / note |
| --- | --- |
| Word English | 100; meaning 800; English example 800; full Turkish translation 2000 |
| Normal word answer `given` | 800 |
| Phrase/sentence answer `given` | 2000; nonempty |
| Receipt `requestId` | 16–80 bytes; client generates a UUID |
| Learning state JSON | Usually `1 << 18` bytes |
| Daily stats JSON | `1 << 20` bytes |
| Progress JSON | `1 << 16` bytes |
| Sentence aliases JSON | `1 << 16` bytes; at most 50 aliases in application logic |
| Image | 5 MiB; JPG, PNG, WebP |
| Desktop file | 32 MiB; at most 10,000 words and 3660 daily rows |
| General collection loading | At most 10,000 records per `allRecords()` call |

Go `len(string)` measures UTF-8 bytes, not Unicode character count. PocketBase field maximums also apply separately.

## 10. Desktop migration

The source format supports `words`, `dailyStats`, `images`, `study.day`, and `study.introducedIds`. Migration:

1. Validates bounded JSON, record counts, dates/IDs/counters, duplicate English keys, and images.
2. Computes SHA-256 of the raw file.
3. Recognizes a previously imported hash without duplicating records.
4. Rejects a different import when word/daily study data already exists.
5. Creates PocketBase IDs and remaps daily `newWords` / `oldIds` relationships.
6. Writes words, daily records, images, and progress transactionally; errors roll back.
7. Stores `DesktopImportHash` and the initial sequence in progress.

This is not general synchronization, daily backup restoration, or merging of phrase/sentence pools. Do not commit real exports or use them as automated fixtures.

## 11. Migrations and schema changes

| File | Responsibility |
| --- | --- |
| `001_initial.go` | Users, word/daily/progress/receipt collections, ownership rules |
| `002_phrases.go` | Separate phrase collections |
| `002_security.go` | Enable PocketBase rate-limit settings |
| `003_sentences.go` | Sentence source relation and separate sentence collections |
| `004_grammar.go` | Private grammar sessions and answer receipts |
| `005_query_indexes.go` | Nonunique `(owner, created)` ordering indexes on words, phrases, sentences and grammar_sessions |

Existing migration registrations use `nil` rollback functions; do not assume automatic down migrations. Files register during Go package initialization and integrate with PocketBase's migration infrastructure. The two `002_` prefixes are current names; add a migration rather than editing/renaming already-applied files. A local file's presence does not establish that production applied it.

For schema changes, consider older JSON with absent fields, frontend DTOs, compact answer updates, desktop import, and requests from old open tabs together. Examples: old word PATCH compatibility in `sentences_test.go`, ID remapping in `desktop_import_test.go`, and idempotent/concurrent answers in `routes_test.go`.

## 12. Grammar sessions

Grammar does not reuse WordState, DailyStats or directional review history. Its private session JSON stores selected tense IDs, ordered generated questions, current index, and optional question results. Each question snapshots source word ID/text, Turkish prompt, English reference and target form. Public ungraded questions contain only ID/Turkish. Feedback is exposed only after assessment.

Creating a round revalidates source ownership/studied status/text after AI, then saves the session with a unique start request ID. Assessment revalidates the active ungraded index after AI and saves result plus receipt transactionally. Next advances only assessed questions and treats an immediate retry of the previous question ID as idempotent. The latest round is resumable; older rounds remain stored without a history browser or retention policy. Source changes after creation do not rewrite existing rounds. See [grammar persistence](GRAMMAR_PRACTICE.md#persistence-and-lifecycle).


The ordering-index migration adds no collections or fields, changes no unique constraints and rewrites no learning records. Next-question scheduling loads word/progress state without historical DailyStats. Full state and statistics still return daily history. Sentence state synchronization and filtering share one transaction-local source map; no source snapshot is cached across requests or substituted for answer-time revision checks.

Grammar round JSON also stores `difficulty` (`beginner` or `normal`). Missing values in existing sessions are read as `normal`; no collection/schema migration is needed for this JSON addition. Both modes use only owner words with `asked > 0`, and selected source words are checked again before commit. Feedback on new grammar answers is requested in Turkish; old saved explanations are not translated or regenerated.

## Account approval additions (migration 006)

`users` adds required enum fields `role` (`user|admin`), `status` (`pending|approved`), `avatar_id` (ten allowed cartoon IDs), `starter_requested` and creation/update timestamps. `(status,created,id)` indexes pending-request listing. Native creates/updates/deletes are locked, authentication requires approved status, and self-read rules require approved status. Existing users are upgraded without altering passwords or progress. Only the preexisting initial owner email is promoted during the one-time migration.

`starter_words` is a server-private snapshot with only `en` and `tr`, unique by English term, copied from the initial owner during upgrade. It contains no scores, owner history or images. Approval copies fresh records with the new user as owner. Owner relations cascade on user deletion. Rejected users are deleted rather than retained with a rejected status. See [Accounts](ACCOUNTS.md) for lifecycle and rollout limits.

## Username identities (migration 007)

`users.username` is a required 3–32 character lowercase ASCII identifier, unique under `NOCASE` collation. Password identities include username and email; the password hook restricts email identity to admin records. The email field is optional and left empty by public registration. Legacy regular accounts receive `member_<id>` usernames and lose their stored emails without changing IDs, passwords, roles or learning records; the initial admin retains email and receives `vatanemre123`. Other preexisting admins retain their email. Role changes performed later by a trusted PocketBase superuser persist; neither migration is reapplied on ordinary deployment.

## Approved-user administration index (migration 008)

`idx_users_status_role_username` indexes `(status,role,username,id)` for approved-account listing and role counts. No new personal-data fields or collection are added. Admin edits use `updated` as an optimistic version and recheck active-admin count and actor permissions inside a transaction. Role demotion clears any email and PocketBase consequently invalidates auth tokens. Account IDs, ownership, password hashes and learning state are preserved.


## Password recovery (migration 009)

The server-private `password_recovery_requests` collection relates each request to an approved account via `owner` (cascade-delete). It stores whether a studied count was supplied, the count, an optional last study date, creation timestamp and closure flag. Closed requests leave the open queue. The daily cleanup removes requests older than 30 days. Usernames are read from the account relation and are fixed after initial assignment. Password changes use PocketBase's existing hash and token-key fields.
