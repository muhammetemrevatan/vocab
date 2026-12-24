# Learning and product rules

[Developer guide](DEVELOPER_GUIDE.md) · [Data model](DATA_MODEL.md) · [API reference](API_REFERENCE.md)

Source references: `server/review.go`, `server/routes.go`, `server/phrases.go`, `server/sentences.go`, and `web/src/views.ts`. Reviewed on 27 October 2026; base application revision `3575e3a` plus local grammar practice changes. Thresholds are product decisions; update tests and user-facing `guide()` text whenever they change.

## 1. Practice modes are independent

| Mode | Pool | Completion prerequisite | Persistent effect |
| --- | --- | --- | --- |
| Normal words | User's words; both directions or a direction filter | Complete the mixed daily plan to add/edit words | Word state, daily results, progress, schedule, scores |
| Extra practice | Previously studied words (`asked > 0`) | UI and server require daily word completion | None; answer checking only |
| Hard words | Studied words with `difficulty >= 2.3` | UI and server require daily word completion | None; answer checking only |
| Phrases | Catalog of 255 initialized on first access | Independent of word completion | Phrase records only |
| Sentences | Approved sentence pair linked to a studied word | Optional; independent of word/phrase completion | Sentence records only |
| Grammar | AI-generated prompts using studied vocabulary and chosen tense/aspect forms | Optional at any time; 1–20 questions per round with no daily quota | Grammar sessions and receipts only |

Words, phrases, and sentences reuse core review functions but have separate collections, daily counters, and progress records. Extra/hard practice does not persist answers through `applyAnswer()`.

## 2. Day boundaries and new-item allowance

- The backend uses **Europe/Istanbul** and `YYYY-MM-DD`. The frontend also derives the study day in that timezone.
- Word practice starts with five new slots. A word’s first recorded answer in either direction earns one additional slot that day if it is correct and unaided. Replacement words qualify under the same rule. A wrong or supported first answer consumes a slot even if a retry succeeds. The word remains scheduled for ordinary reviews.
- Phrase and sentence practice each retain five new slots. Slots do not carry forward. Earlier records without a first-answer credit retain their original counts.
- Studying two directions of one word does not consume two new-word slots. `studyFor()` counts records whose `FirstStudyDate` is today.
- Displaying a new question reserves a slot by saving `FirstStudyDate`. Reloading must not consume a second slot or make a reserved, unanswered item inaccessible.
- Reviews precede new items. A quota of five cannot create questions when no eligible unstudied items remain. A pool of two permits only two new items.
- Tomorrow's summary is an estimate from current records. Review count means unique items with at least one direction due, not number of directions. Estimated new items are capped at five and available eligible stock.

## 3. Directions and first attempts

Normal words and phrases keep separate `en2tr` / `tr2en` histories. Each direction has its own counters, stage, review date, and first attempts. Unknown direction details from legacy desktop totals are not invented during migration.

`First` means that direction has no previous answer that day. `Learning` means the direction is not established yet or is still on its initial learning day. Initial learning is not a retention measurement.

Later answers on the same day affect overall correctness totals and daily workload, but do not replace that direction's first-attempt result. Getting an answer right after seeing it does not erase the initial failure.

## 4. A new word's first failure affects both directions

This exception is implemented by `applyWordAnswer()` in the **normal word** answer path only:

1. Before the answer, `word.Asked == 0` means the word has never been answered.
2. `applyAnswer()` evaluates the actual answer.
3. If incorrect, another `applyAnswer()` records an incorrect answer in the opposite direction.
4. Both directions receive same-day retries and a next-day review. Their retry targets are aligned to sequence + 3 after both records have been applied.
5. The response contains `pairedWrong: true`; the UI explains that both directions were affected.

Example: answering `miss → özlemek` incorrectly on the first attempt creates one EN→TR and one TR→EN failure. Word totals become `asked=2`, `incorrect=2`; daily incorrect and sequence each increase by two. New-word count increases by **one**. A later correct answer in the opposite direction adds a daily correct result but neither replaces the first failure nor advances the review stage again that day.

A correct first answer does not trigger this exception; a supported but correct first answer does not either. Existing words, later failures, phrases, sentences, and extra/hard practice do not use it. The first missing-hint request also counts as an initial failure. Reusing the same requestId returns its receipt without applying the pair again.

These are two directional assessments; analytics must not assume the user manually submitted two separate answers.

## 5. Question selection order

`selectQuestion()` builds candidates in this order:

1. Same-day retries whose sequence delay has elapsed.
2. Direction reviews whose date is due.
3. Mandatory same-day retries still cooling down may come early when no other cards remain. While waiting for a smart retry, an available new word within the allowance can fill the gap.
4. New items within the allowance. The longer smart checks are only eligible once their full gap has elapsed.

Review candidates sort by oldest review date, then priority. The priority component is `(1 - accuracy) * 10 + min(5, wrongStreak)`. Item ID and direction provide deterministic tie-breaks. Mixed daily word practice prefers items outside the last four answered cards. When only recent words remain, the least recently seen item comes first. With equal recency, the other direction comes first when available, followed by the existing retry, date and priority order. The history resets at the study-day boundary.

New items prioritize already-reserved slots, then `AddedAt`. Mixed includes both directions; a single-direction filter selects that direction only. Finishing one direction does not necessarily finish the daily workload in the other.

## 6. Review dates

| Situation | Stage / scheduling effect |
| --- | --- |
| Correct during initial learning | Stage 0; that direction is due tomorrow |
| First unaided correct answer on a later day | Advance one stage; use the 1, 2, 3, 7, 14, 30-day interval sequence |
| Incorrect | Reset that direction's streak and stage to 0; same-day retry and next-day review |
| Correct with hint/context | Reset that direction's streak and stage to 0; same-day retry and next-day review |
| Later unaided correct answer on the same day | Clear the mandatory retry and advance any active smart sequence without changing the first attempt or calendar stage |

Intervals also depend on the direction's `trackAccuracy()`: below 0.6, cap the interval at one day; below 0.8, cap it at three days. This protection does not change the daily allowance of five new items.

The default retry target is the answer sequence plus 3. Normal word practice enables smart review on the first study day or when difficulty reaches 2.3 before or after scoring. A wrong or assisted answer starts the affected direction at 3. Each unaided success moves to the next gap of 10 and then 25 intervening answers. A final unaided success ends the chain. Another miss or assisted answer restarts at 3. Paired misses count as a single intervening answer. The 10 and 25 checks never force an immediate retry at session end. All steps expire at the Istanbul date boundary. Phrase and sentence practice keep their original retry rules.

After a miss, the daily word card offers a personal or AI-generated Turkish memory hook. The learner can edit the saved text. Later misses display it automatically, including in read-only extra practice. Hooks stay hidden before grading and never affect scoring. Editing the English word or Turkish meanings clears the hook.

## 7. Accuracy, retention score, and difficulty differ

### Overall accuracy

Total correct / total answers. This includes same-day retries and supported correct answers during normal practice. A paired initial word failure contributes both directional failures. Word, phrase, and sentence totals are separate. Extra/hard practice is excluded.

### Three-calendar-day learning score

`studyFor()` takes each item's first **retention** attempt per direction per day across today and the previous two calendar days. Initial-learning attempts and those marked `Learning` are excluded, as are invalid/future dates and duplicate entries for the same direction/day.

- Unaided correct: 1 point.
- Correct with hint/context: 0.5 points.
- Incorrect: 0 points.

`Rate = points earned / measured attempts`. The frontend multiplies by 100 and rounds for display. With no measurable attempts, `Rate=0` and `Total=0`; the new-item allowance remains five.

Example: two unaided correct answers, one supported correct answer, and one incorrect answer yield `2.5 / 4 = 62.5%`. Five later correct retries that day do not change the first-attempt score, although overall accuracy may change.

### Weighted directional accuracy

`trackAccuracy()` skips learning entries and weights the remaining first attempts from oldest to newest by `1,2,...`. Supported correct results earn half weight. The result is `(score + 1) / (weight + 2)`, or 0.5 with no history. It affects review priority and interval caps. The three-day percentage is calculated on demand from the same first-attempt history for display only. It does not control the new word limit, review intervals or hard practice eligibility.

### Word difficulty

For words, `difficulty.Score` merges the daily first attempts in both directions, including learning days and both recorded sides of a paired initial miss. Each date contributes at most one valid attempt per direction. Ignore future dates, invalid dates and unknown outcomes. Keep the newest 20 first attempts in total. Rank them from 1 (oldest) to N (newest). When both directions share a date in that window, each gets the average of their ranks.

Multiply each rank by 1 for an unaided correct answer, 0.5 for a supported correct answer or 0 for a miss. Divide the sum of these products plus 1 by the sum of the ranks plus 2 to obtain `accuracy`. Same-day retries in the same direction still affect daily workload and overall accuracy. They never change word difficulty. Extra and hard practice continue to leave all scores untouched.

`Difficulty = round(1 + 4 * (1 - accuracy), 1 decimal place)`.

For example, three correct first attempts on different days followed by a miss give 2.7. Same-day retries leave it at 2.7. An unaided correct answer the next day lowers it to 2.2. The separate `legacyAccuracy()` calculation still supports legacy scheduling, phrase and sentence practice.

Difficulty determines hard-word eligibility (`>= 2.3`). Directional scheduling priority uses its own accuracy/wrongStreak calculation. Aggregate wrongStreak remains internal state and is not a standalone consecutive-failures metric in the statistics table. History arrays retain at most 20 entries.

## 8. Daily statistics semantics

| Field / display | Meaning |
| --- | --- |
| New | Unique items introduced today; two directions are not two new items |
| Learned | Today's new items answered unaided correctly at least once; not a guarantee of long-term retention |
| Old reviews | Answers to non-new items; not the same as unique word count |
| Distinct words / oldIds | Unique old items reviewed |
| Correct / Incorrect | All persistent daily practice answers, including the automatic paired word assessment |
| Hints | Attempts recorded with hint use |
| Learning streak | Consecutive days with at least one recorded answer; start from yesterday if today has none |
| Daily goal | That domain's `introduced / newLimit`, not completion percentage of all reviews |

Preserving the first failure in both directions and marking a new item Learned after any unaided correct answer are separate rules. A later correct answer can mark Learned without erasing the direction's initial failure. The user's learned-star marker is also separate from daily Learned.

## 9. Word management and hint-edit exception

Adding, editing, and image upload normally remain locked until daily word practice is complete in **both directions**. An empty account can add its initial words. The server enforces this through `requireWordEditing()` too.

Show hint reveals the saved image and/or English example. If both are absent:

1. Submit the active word/direction with `missingHint: true`, empty `given`, `hint: false`, and `context: false`.
2. The server verifies that no hint exists and the active question matches.
3. An incorrect result is recorded; paired wrong applies to a new word's first answer.
4. Editing permission is granted for that word only.

A normal incorrect answer also enables the current word's add/edit hint action. Opening, saving, or canceling the editor neither adds another failure nor undoes the existing one. Permission is scoped by `HintEditWordID + HintEditDay + HintEditSequence` and cleared when moving to another question. It does not unlock another word, a new word, or another word's image.

Turning on the learned marker schedules both directions 14 days ahead; turning it off schedules them today. Short retry flags are cleared. Current delete/learned routes do not share the daily editing lock; see [known limitations](DEVELOPER_GUIDE.md#11-known-limitations-and-implementation-cautions).

## 10. Word matching, context, and speech

In word EN→TR, meanings may be separated by commas, `/`, `;`, or newlines. One saved meaning is sufficient. If the user supplies multiple meanings, every supplied meaning must be allowed. A valid context pack matching the target word can add accepted meanings.

Word TR→EN compares the saved English after case/whitespace normalization. It does not apply generic synonym acceptance, semantic sentence analysis, or punctuation tolerance. Phrase/sentence matching uses different rules.

Turkish meanings accept case and keyboard variants of ç/c, ğ/g, ı/i, ö/o, ş/s and ü/u, including in multiword answers. For example, GUNDEM matches gündem and yatak odasi matches yatak odası. Meaning statistics retain the saved Turkish spelling.

In daily, extra and hard word practice, one added, missing, substituted or transposed adjacent letter can trigger a spelling review before scoring. The reference needs at least five letters. English targets must be single words. Turkish meanings may contain multiple words, with the typo in one word. When submitting alternatives, at most one distinct meaning may need correction and every other meaning must match. Editing or explicitly submitting the answer resolves the warning.

Context support is offered in EN→TR after at least two failures and weighted accuracy below 70%; those failures need not be consecutive. After two context attempts, an attempt without context is needed. AI is not called until the offer is accepted. Two saved examples are reused if they still match the target. An answer becomes supported when the example is actually shown; an offer or AI error alone does not imply support.

Speech uses the device's `SpeechSynthesis` engine with `en-US` and an English voice when available. Starting another utterance cancels the previous one. Normal word TR→EN must not reveal the English answer through speech before answering. Sentence practice's requested automatic English audio is a separate rule.

Speaking mode is opt-in for daily, extra and hard word practice. Listening starts after prompt audio on each fresh question. In confirmation mode, Enter checks the transcript and a second Enter advances. In automatic mode, only matching spoken answers advance automatically. A mismatch waits for a retry, an edit or explicit confirmation and costs no attempt until submitted. Typed answers still require submission. Leaving practice or hiding the page turns speaking mode off.

## 11. Phrase practice

First state/next access initializes 255 records transactionally when the user's catalog is absent. Reopening must not duplicate it. Editing the versioned catalog later does not automatically update existing user records; upgrades need an explicit design.

Phrases use five new items per day and separate directional histories. `phraseKey()` normalizes punctuation, apostrophes, and defined contractions; catalog aliases are accepted. The normal word paired-initial-failure exception is not applied. Phrase progress, daily statistics, and receipts have separate collections.

## 12. Sentence practice

### Preparation and data

The source word must have `asked > 0` and a `sentence`. The current version allows one pair per source word. `sentenceTr` is the complete Turkish translation, not the `meanings` in context examples.

In sentence preparation, users enter the existing example's translation manually or request an AI draft. Preparation applies to one selected source; there is no automatic background translation of all words. Drafts must be approved and saved before practice. Normal AI word suggestions also generate both sentence languages; saving the form constitutes approval.

### Question and audio

Only TR→EN is supported. Turkish is the prompt. Each new question automatically reads the English reference aloud; a saved correct answer also automatically reads the reference once. Pending answers, incorrect answers, failed requests, stale responses after reset, and rerenders do not trigger result audio. AI-accepted alternatives play the saved reference rather than the user's wording. Replay is available. This audio is part of the exercise and does not incur a support penalty. Written English remains hidden in the normal question view. Show answer persists hint use on the server; the client cannot undo it by later claiming `hint: false`.

### Assessment

1. Compare normalized English against the saved reference and previously AI-accepted aliases.
2. Ignore case, punctuation, whitespace, and supported unambiguous contractions. Do not treat changed negation/tense/words as correct merely through a similarity percentage.
3. An unmatched answer returns `{pending:true}`. Daily results, sequence, and incorrect count remain unchanged.
4. Explicit AI evaluation requests semantic/grammar assessment. A valid JSON decision is saved only if the active sentence remains unchanged.
5. AI/network/quota failure does not automatically mark the answer incorrect. The user can retry, change the answer, or choose to record it as incorrect.
6. Accepted alternatives are cached as up to 50 aliases for that sentence; future matching answers do not wait for AI.
7. The result view shows the saved English reference, any feedback, and replay controls.

Sentences have their own five-new-item allowance and review history. To reuse the shared review type, the unused EN→TR direction has a `9999-12-31` review date. This is not a second supported sentence direction.

### Text changes

Revision is `SHA-256(English + NUL + Turkish)`. Changing either text resets sentence review state, clears aliases, and invalidates its active question/hint. Today's reserved `FirstStudyDate` can be preserved to prevent repeatedly reopening new-item slots through edits. Historical daily results are not moved into word/phrase history or rescored retroactively.

While AI runs, another device may edit or answer the sentence. AI runs outside the database transaction; ownership, active question, and revision are checked again before saving. Never apply a delayed result for an old revision to the current record.

## 13. Invariants to preserve

- Records belong to the correct user and practice domain.
- One requestId cannot create multiple persistent results for the same user/domain.
- Direction counts and retries do not multiply new-item slots.
- Initial learning and same-day corrections are not retention first attempts.
- Only a new word's initial failure affects both directions; later failures do not.
- Extra/hard practice writes no scores, dates, or receipts.
- AI failure, pending answers, and unshown context do not create support scores.
- Changed sentence text invalidates old aliases and active questions.
- Hint-edit permission cannot extend to another word or day.
- Hiding a UI button does not replace server authorization.

Choose relevant tests from the [test map](DEVELOPER_GUIDE.md#8-tests-and-validation). Update this document and the user-facing `guide()` whenever a business rule changes.

## 14. Grammar practice

Grammar is an independent Turkish-to-English exercise. Users choose from 12 tense/aspect forms and a round length of 1–20, default five. Rounds can be repeated without a daily quota, including before word practice is complete. Only studied words (`asked > 0`) are used as target vocabulary. When there are enough questions, every selected form is included; smaller rounds use a random subset. Word reuse is allowed when the studied pool is small.

AI creates a complete round and assesses every answer. Before assessment, the active prompt reveals neither English nor its target form. Incorrect answers show the reference translation, form name, structure, localized reminder and AI feedback. Natural valid alternatives can be accepted; genuine ambiguity in Turkish should not be penalized solely because the reference chose another form. Provider errors do not create wrong answers, and lost responses must be retried with the same request ID.

Grammar has no first-retention history, new-item daily allowance, paired-word failure or spaced-repetition schedule. It never changes existing word/phrase/sentence scores or review dates. The latest round and its assessed answers can be resumed. AI service quotas and the shared application rate limiter still apply. See [grammar practice](GRAMMAR_PRACTICE.md) for lifecycle and limitations.

## 15. Started vocabulary coverage

Word and phrase Statistics show started / total records and the number not yet started for the selected domain. Started means `asked > 0`: at least one saved answer, correct or incorrect, in either direction. Each current record counts once, even if both directions have answers or a new word's initial failure records two incorrect answers. A Learned marker or future review date alone does not count as a first answer. Legacy imported answer counts are included. Deleted records are excluded from both numerator and denominator. This is a coverage count, not mastery or accuracy, and does not change scheduling or scoring. The top bar displays total words and overall accuracy; the three-day learning score remains available in Statistics.
