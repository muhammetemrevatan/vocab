# Performance audit — 27 October 2026

## Original audit scope and evidence

Reviewed source revision: `10fb88b`. This is a diagnostic report, not an implemented optimization. Application source, schema, production settings and learning rules were left unchanged. Local measurements used synthetic records in `testing.TempDir()` databases, never real user data. The temporary benchmark source was removed after the audit. This report records local diagnostics; production deployment is tracked separately.

Inspection covered word/phrase/sentence/grammar endpoints, frontend state/rendering/images, migration indexes, Docker/CI, PocketBase v0.39.7's installed source, and unauthenticated live HTTP headers. Private authenticated production answer/state timings were not measured.

## What already works well

- Normal word/phrase answers return compact updates instead of requiring a full state download after every answer. Preserve `applyAnswerUpdate()` and the older-response fallback.
- Responses are acknowledged after server persistence. Stable request IDs and receipts prevent double counting after lost responses.
- Images are cached as blob URLs within the open tab, keyed by word ID and filename. Logout clears completed entries.
- Optional screens retain state in their controllers. Not every tab visit downloads everything again.
- Generated grammar rounds are stored once; next-question navigation does not call AI. Assessment receipts reuse saved results.
- Sentence matching checks reference/accepted alternatives without AI; existing context packs are reused.
- Ownership/day/request indexes exist. SQLite already runs within PocketBase's storage model; the review is not evidence that the database engine needs replacing.
- Live JS/CSS were served with Cloudflare HIT and gzip. The general frontend bundle is small compared with full account state or original images.

## Local synthetic measurements

Each dataset contained 150 studied words, 75 due words, 365 historical daily records, and either 300 or 3,000 total words. Measurements are medians of five warm requests after one warm-up, through the existing httptest router. The benchmark performed normal next/answer operations only in its temporary database. These are local handler measurements, not end-user latency, VPS benchmarks, cold-start tests or concurrency/load tests.

| Dataset | GET state | POST next | POST answer | State response, uncompressed | Same response gzip-compressed offline |
| --- | ---: | ---: | ---: | ---: | ---: |
| 300 words | 29.38 ms | 18.53 ms | 13.32 ms | 396,848 B | 10,448 B |
| 3,000 words | 112.52 ms | 71.88 ms | 78.18 ms | 1,859,548 B | 64,810 B |

Synthetic text repeats heavily, so its compression ratio must not be projected onto real accounts. Offline gzip size is not a measured production API transfer size. The local application route returned `Cache-Control: no-store` and no `Content-Encoding` even when gzip was requested. Cloudflare may compress private API responses independently; inspect an authenticated production response before concluding compression is absent there.

The 3,000-word query plan was:

```text
SEARCH words USING INDEX idx_words_owner_en (owner=?)
USE TEMP B-TREE FOR ORDER BY
```

This supports a missing owner/created ordering index, but does not establish sorting as the dominant cost: decoding, calculations and JSON serialization also scale with the whole account. Local sub-120 ms medians do not explain previous multi-second waits by themselves; production queueing, network transport, stale clients and AI must be distinguished.

## Live HTTP observations

System curl requests validated HTTPS normally; no certificate validation bypass was used. Only public HTML, two referenced assets and health were requested. No user was signed in and no records were changed.

- Root HTML: HTTP 200, `CF-Cache-Status: DYNAMIC`, Last-Modified 23 October 2026, no explicit Cache-Control in the observed response.
- JS: HTTP 200, Cloudflare HIT, `Content-Encoding: gzip`, `Cache-Control: max-age=14400`, approximately 36,242 transferred bytes and 0.165 s for that request.
- CSS: HTTP 200, Cloudflare HIT, gzip, the same four-hour policy, approximately 7,500 transferred bytes and 0.121 s.
- Public health: HTTP 200, Cloudflare DYNAMIC, approximately 0.144 s. Health does not measure an authenticated answer transaction.
- Live JS was `/assets/index-BjQoPhjS.js`; it contained neither `/grammar/state` nor `spelling-warning`. The local current build referenced `/assets/index-D8rfxLsQ.js`. The inspected live client therefore does not contain the latest grammar/spelling features. This does not identify the exact deployed backend commit.

Do not interpret a cache HIT as proof that the intended application revision is deployed. Confirm source revision/container deployment and the HTML-referenced asset before comparing a fix's timing.

## Findings and priorities

### 1. Reduce repeated work inside current requests — first implementation phase

Sources: `server/routes.go`, `server/review.go`, `server/phrases.go`, `server/sentences.go`.

- `stateRoute()` calls `loadAll()` to decode WordState for every record, then `wordAsView()` decodes those same records again. Reuse decoded values and attach image filenames from the matching records.
- `nextRoute()` loads every historical daily record through `loadAll()`, although the current `studyFor()` derives the retention score from directional first-attempt arrays and does not use its daily-history parameter. Build an explicit scheduling loader rather than paying to fetch/decode historical statistics on every next request. Audit callers before changing shared helpers.
- Next fetches progress again after loadAll already fetched it. Return/use the record and decoded state together.
- Study calculations and selection run repeatedly for completion/locking/response summaries. Compute request-local derived results once where their input state is identical; do not reuse a pre-mutation result after reserving a new item or recording an answer.
- Answer returns a small payload, but `answerWordStates()` still loads all words to recompute editing lock, study and tomorrow. First remove duplicate processing; optimizing this scan requires explicit summary/state design, not simply caching a stale score.
- Sentence state scans sources/existing sentences for synchronization, then `sentenceRecords()` scans sources again. Reuse a request-local source map while preserving source revision checks and GET synchronization writes.
- Phrase state/next call `seedPhrases()`, which loads the full catalog to establish that it exists, followed by another load for use. An indexed existence query with limit 1 avoids a redundant full catalog fetch.

These are behavior-preserving candidates. Compare exact response/state outcomes with existing review, missing-hint, quota, concurrency and receipt tests. Request-scoped reuse is safer than a long-lived cache of mutable review state.

### 2. Optimize private image loading — first implementation phase

Sources: `web/src/api.ts` (`imageUrl`), `web/src/main.ts` (`renderImages`), word templates.

- `renderImages()` awaits each image in sequence. A slow first image delays all subsequent uncached images on a list page.
- The image cache stores only completed URLs. Multiple renders while a fetch is pending can download the same image repeatedly.
- An obsolete render avoids assigning its result to a detached element, but its loop can continue fetching later images for that old screen.
- Each element searches the entire word array with `.find()`. Build a lookup once per render.
- Original uploads can be up to 5 MiB and there is no dedicated thumbnail route. A list of large originals can outweigh all HTML/JS/CSS by a wide margin.

Use a small bounded concurrent queue (for example four downloads), promise deduplication, a generation/account guard before further work, and a bounded memory cache. Revoke URLs after eviction/logout, including late completions. Lazy-load offscreen list images. Add generated thumbnails separately if needed, retaining originals and existing ownership checks. Do not publish protected images through a public CDN cache.

### 3. Add appropriate compound ordering indexes — low-risk, measure separately

The current owner-prefixed indexes help filtering but do not satisfy `ORDER BY created` in the measured words query. Candidate new indexes are `(owner, created)` on words, phrases and sentences; latest grammar-session lookup may benefit from the same index for `ORDER BY -created`.

Add indexes through a new migration, preserving existing unique indexes. Verify with EXPLAIN QUERY PLAN and measure before/after on an isolated copy. Indexes remove avoidable sorting but do not eliminate full-record loading/JSON decoding. They also add some storage/write cost; do not index every JSON field speculatively.

### 4. Make static caching explicit — low-risk, incremental benefit

Current live assets already have CDN caching/compression. Application source adds CSP but no explicit HTML/asset cache policy to its static route.

- Revalidate root/index HTML with an explicit `Cache-Control: no-cache` policy so it discovers the new asset URLs.
- Existing content-hashed JS/CSS can use long-lived `public, max-age=31536000, immutable` caching.
- Restrict immutable policy to actual hashed assets. Do not cache an SPA fallback HTML response as if it were a missing JS asset; missing assets should return an appropriate error.
- Handle stale open tabs gracefully. Do not reload in the middle of an unsaved/in-flight answer just to get a new bundle.
- Check live API Content-Encoding. Add origin compression only where needed and benchmark CPU cost; the public edge is already compressing assets.

See [MDN caching guidance](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching) and [Cache-Control](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control). Hashed immutable assets and personalized learning responses need different policies.

### 5. Return less data at initial load — larger follow-up change

The first `/state` returns all word states and historical daily records. UI pagination at 20 is client-side slicing, not API pagination. Each answer also rerenders the main HTML subtree; summaries/filtering can repeatedly scan the full arrays.

Introduce a lightweight bootstrap/practice summary, load My words pages/search from the server when needed, and fetch dated statistics on demand. Keep overview totals computed over all records, not only the visible page. Extra/hard practice currently chooses from full client arrays, so it needs an equivalent server queue/pool contract. Maintain old endpoint compatibility during deployment transitions.

This can reduce first-load latency and memory substantially, but requires coordinated frontend/API changes and broader tests. It should follow small measured optimizations rather than be mixed into the first patch.

### 6. Add request-stage measurements — first implementation phase

Track total handler time, database loading, rule calculations, serialization and response bytes. Compare p50/p95 and errors, not a single health ping. Sentence answer has limited Server-Timing today; other paths need similar visibility. Time each AI provider attempt separately.

Keep vocabulary, answer text, tokens and provider keys out of performance logs. Keep instrumentation light. This will distinguish actual server/DB delay from network/Cloudflare transport, stale client behavior or provider latency.

### 7. Preserve existing AI caching and measure provider latency

Grammar already generates a round once and persists it. Receipts avoid regrading an already committed request. Sentence aliases/context reuse avoid some existing calls. Ordinary cache cannot remove a new grammar assessment's provider latency while preserving the requested AI-based grading behavior.

Measure generation versus assessment and each provider's fallback time. Do not add unsolicited background AI generation/prefetch that spends quota, silently accept answers without assessment, or replace precise revision-scoped receipts with a loose global text cache. A provider cooldown/circuit breaker is a possible later design after measured recurring failures, not a prerequisite for this pass.

### 8. Avoid deployment resource spikes

Compose builds the multi-stage image on the VPS; CI currently tests/builds but does not publish an image. Building a tested image in CI and having Dokploy pull it can reduce CPU/RAM spikes during deployments. This affects deployment contention, not necessarily steady-state answer latency. It requires a separate registry/credentials/workflow change and should be handled independently.

## Cache safety boundaries

Keep authoritative answer/progress writes in the existing transactions. Do not return a speculative saved score. Do not apply public/shared caching to authenticated `/api/wordbox` responses. Read-only frontend memory reuse and request-local server calculations are appropriate early targets.

A long-lived user-state cache would need invalidation for every answer, word edit/delete/learned/image change, import, sentence approval/revision, account switch, other-device/admin mutation and the Europe/Istanbul midnight boundary. Without that design, a short TTL can still show a wrong next question, allowance or editing permission. Do not introduce a shared Redis/user-state cache merely to hide avoidable queries.

## Suggested rollout

1. Confirm the deployed revision and establish authenticated request timings.
2. First patch: remove duplicate per-request decoding/loads, add image promise deduplication/bounded concurrency and request timing. Preserve API shapes and all learning rules.
3. Add measured compound indexes and explicit static caching separately.
4. Compare timings/bytes and run existing functional/isolation/retry tests.
5. Only then consider lightweight bootstrap/server pagination and broader render changes.

No speedup percentage is promised before before/after production-equivalent measurements. No application change or deployment was performed during this audit.


## Local implementation — first optimization pass

The sections above record the original audit. The subsequent local patch implements request-scoped reuse, private image loading improvements and compound ordering indexes. It does not add a long-lived review-state cache, change learning rules, change API response shapes, implement server pagination, add thumbnails, alter static cache headers, deploy a container or publish code.

A closer template check found that the current My words list does **not** render thumbnails. Images currently appear in the practice hint and editing form. The image changes primarily avoid duplicate downloads during rerenders and keep account/memory boundaries safe; bounded parallel loading also supports multiple targets when present. The earlier list-image discussion describes a potential future workload, not an observed current list of 20 images. Lazy list thumbnails are therefore not part of this patch.

Implemented server changes:

- `loadWordRecords`, `loadProgress` and `loadStudy` in `server/study_data.go` share decoded records within a request. Scheduling reads words/progress without historical daily statistics.
- State builds image-bearing word views from the already decoded WordState values. Study/locking reuse a calculated Study only where input state is unchanged.
- Word/phrase next reuse the progress record already loaded. New-item reservation still recalculates Study afterward. CompletedDay, first attempts, retries and receipts retain their existing behavior.
- Hard-practice pool loading validates completion and filters the same loaded data, instead of loading the account twice.
- Phrase seeding tests existence with a limit-one query rather than loading the whole catalog.
- Sentence state reuses a decoded source map inside one transaction, including synchronization, eligible sentence filtering, daily records and progress. Other sentence routes still load current source data and perform revision checks.
- Migration `005_query_indexes.go` adds nonunique `(owner, created)` indexes on words, phrases, sentences and grammar_sessions, preserving existing uniqueness/access rules.

Implemented image changes:

- `web/src/image-cache.ts` owns pending promises and completed URLs, scoped by account/word/filename. It limits simultaneous downloads to four and uses LRU eviction, normally capped at 64 completed images and 128 MiB of blob data. A single over-budget blob is retained until replacement/clear rather than returning an immediately revoked URL; accepted application images are at most 5 MiB, below the default budget.
- Logout and successful login clear completed URLs, abort pending transfers, skip queued stale work and ignore late completions. Failures can be retried rather than being cached permanently.
- `web/src/image-loader.ts` builds an ID lookup once, schedules up to four elements and stops obsolete render workers before fetching further targets. It checks generation/connectivity again before assigning a URL or showing an error. Current transfers can still complete for reuse after a non-auth rerender.
- Browser image decoding is asynchronous. Authentication and `no-store` server image responses remain unchanged. No public/private HTTP cache rules were loosened.

### Before/after local probe

Same synthetic dataset and five-warm-request median method as the original audit:

| Dataset | Endpoint | Before | After |
| --- | --- | ---: | ---: |
| 300 words | State | 29.38 ms | 13.25 ms |
| 300 words | Next | 18.53 ms | 17.71 ms |
| 300 words | Answer | 13.32 ms | 12.17 ms |
| 3,000 words | State | 112.52 ms | 79.94 ms |
| 3,000 words | Next | 71.88 ms | 61.93 ms |
| 3,000 words | Answer | 78.18 ms | 63.05 ms |

The 3,000-word response remains exactly 1,859,548 bytes uncompressed in this fixture. This pass reduces processing, not the initial data transfer. The new query plan uses `idx_words_owner_created` with no temporary ordering B-tree. These short local samples are subject to machine noise and are not production p95 measurements or a promised speedup.

The reproducible probe now lives in `server/performance_probe_test.go` and is skipped unless explicitly enabled. From `server/`:

```powershell
$env:VOCAB_PERF_PROBE = '1'
go test -run '^TestPerformanceProbe$' -v -count=1
Remove-Item Env:VOCAB_PERF_PROBE
```

```sh
VOCAB_PERF_PROBE=1 go test -run '^TestPerformanceProbe$' -v -count=1
```

Regression coverage includes absence of history reads in next requests, full-state compatibility including image metadata, one source scan in sentence state, stale-pair rejection, query plans, promise deduplication, global image concurrency, LRU/byte eviction, retries after failures, account reset/late responses and obsolete renders. Existing learning, isolation, import, grammar and idempotency tests must also continue to pass.


## Grammar query index verification

Vocab uses PocketBase with SQLite. Dokploy's own PostgreSQL service is a different application's database. Migration `004_grammar.go` already creates unique `(owner, request_id)` indexes on both grammar collections, and `005_query_indexes.go` adds `(owner, created)` to grammar sessions and the other practice collections. The current grammar state query uses the owner/created path; receipt replay uses owner/request. Regression tests run SQLite `EXPLAIN QUERY PLAN` for these paths and require the corresponding existing indexes, with no temporary ordering tree for the chronological queries. No redundant index or database-engine migration is needed for this change.

Generation still decodes the current owner's word state to select `asked > 0`. An owner/created index accelerates record lookup/order but does not avoid JSON decoding. Extra indexing cannot shorten the external AI request. Beginner sampling is capped at 80 eligible targets to bound added prompt size and uses the same generation call. Verification uses an isolated local database; it does not certify which migrations are currently installed on the VPS.
