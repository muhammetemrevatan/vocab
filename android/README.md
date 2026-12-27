# Vocab for Android

Kotlin and Jetpack Compose client for the existing Vocab service. The app requires a network connection and Android 8 or newer. The app uses the production HTTPS endpoint. It contains no service credentials.

## Streak freeze

The server calculates the daily word streak for Android and web. One missed day can be frozen automatically, at least seven calendar days after the previous freeze. Two consecutive missed days break the streak. Today shows a message when yesterday was frozen, and the calendar and Stats history mark frozen dates.

## Daily practice reminder

Android 1.6.0 adds a device-local reminder in Settings. It starts off, uses the selected local time and asks for notification permission when enabled. Android can defer delivery. The app checks the signed-in account through the read-only daily word status endpoint before posting. It skips the notification if the account has finished today's words on web or Android, no words are due, or the check cannot be confirmed. Tap the notification to open Today. Signing out turns the reminder off.

## Word library sorting

Android 1.5.0 adds A–Z, Last studied, Next review, and Difficulty. Search and filters work with each order. The earliest valid review date across the two directions comes first, with unstudied words and words without a scheduled review at the end. Returning from details restores the first visible word and its scroll offset when it remains in the filtered list.

## Word details

Android 1.4.0 opens a detail page when you tap a word or Details in My words. It shows the English pronunciation, Turkish meanings, the example and its translation, any saved image, and each direction's review stage and next due date. Edit uses the existing editor and daily editing lock. The detail page reflects saved edits and returning to the library keeps the search, filters and scroll position. Imported answers with no direction keep their overall review history.

## Practice controls

Android 1.8.0 adds Settings → Voice practice → Microphone control. Tap to start/stop is the default. In Hold to talk, press while speaking and release to transcribe. Cancelling the gesture discards the recording. Audio stays local while the button is held, and the existing 15-second recording cap still applies. The manual control preference applies to words, phrases, sentences and grammar. Automatic Speaking mode keeps its existing behavior.

Android 1.3.0 keeps the microphone and primary answer action in a bar below the scrollable word or phrase card. The existing keyboard insets lift both controls above the keyboard. The bar reports microphone preparation, listening and transcription, and keeps the same rules for sending, confirming, retrying or advancing a card. Keyboard submission follows the same availability rules as tapping the primary button.

## Today and startup

Android 1.2.0 opens with the Vocab mark while restoring the account. Today shows the server's remaining word count and distinguishes a fresh session, an ongoing session, a local draft, a completed day, an empty library, and a day with no reviews due. Resume opens the saved card through the existing server validation. The completed card puts results and available free practice together. A failed first load shows Retry.

## Word images

In the word editor, Search Google Images opens the browser using the English word. Share a single JPG, PNG or WebP to Vocab from Android and tap Use shared image in the editor. If the editor is closed, choose a word from the library first. Check the preview and tap Save to upload. Image files can also be picked in the editor. The limit is 5 MiB per image. A received image stays in memory until used or discarded.

## Practice modes

- 1.0.0 offers to resume the last exercise after reopening the app. A local draft is encrypted with Android Keystore and bound to the current login. Signing out clears it. Resume checks the server and keeps the microphone off. If a submission response was lost, retry the same answer to recover its receipt. A connection is still required.

Choose a mode at the top of Today or Stats. Words, Phrases and Sentences use separate daily plans and histories on the same account. Grammar shows only the latest round. The backend owns scheduling and grading across Android and web.

- 0.6.0 adds two-way phrase practice. A hint reveals the translation and a usage example. An automatic transcript that fails the server match waits for confirmation, leaving the active question and history unchanged.
- 0.7.0 adds sentence practice for studied words with approved example translations. Listen, type or dictate an English sentence. For a non-match, edit the draft, request AI review or explicitly mark it incorrect. Changing an approved translation restarts that sentence's review.
- 0.8.0 adds grammar rounds. Choose tenses, level and question count, then resume the latest server round from either client. AI checks the English answer before revealing the reference and tense. The server provides explanations in Turkish. Microphone input for full sentences always waits for submission.

- 0.9.0 exposes the four modes directly on Today and Stats. Search and filters survive tab changes within the session. Sentence search can be restricted to translations awaiting approval. Grammar setup shows a compact summary of selected tenses. Completed sessions reuse the summary on exit. Manual refresh and foreground checks still fetch server state.

## Word statistics

Stats → Overview shows study days and total answers. The chart uses all normal answers from the seven most recent study days. Tap a bar or open History for any recorded day. Translation summaries use the direction counters on current words and exclude undirected legacy answers.

History lists the words first studied each day. A check means the learner got the word right without a hint at least once that day. Edit and Delete are available here after today's practice in both directions. Only the original word ID is actionable. When a word has been removed, its historical label and daily totals remain.

## Account requests

On the sign-in screen, Request an account opens the same approval flow as the web app. Registration loads the available avatars, minimum password length and starter word count from the service. The starter pack is optional. A successful request returns to sign-in after the user dismisses the confirmation. Access still requires admin approval.

Forgot password sends a request to the existing admin queue. The username is required. The approximate number of distinct words studied and the last study date are optional. Leaving the count blank omits it, while entering zero sends an explicit zero. The user follows up with the administrator. The request itself leaves credentials and sessions unchanged.

## Profile

Tap the avatar in the top bar or open Settings → My profile. The username is read-only. Android loads the account again when opening the profile or refreshing the dashboard. Saving an avatar updates the same account as the web app. Gradle converts the SVG files in `../web/public/avatars` to Android vector resources at build time.

Changing a password requires the current password and matching new entries. A successful change ends all sessions and returns to sign-in.

## Build

On Windows with PowerShell 7, install JDK 17, SDK Platform 35 and Build Tools 35.0.0. Set JAVA_HOME and ANDROID_HOME in the shell. From this directory on Windows, run

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:assembleRelease
.\sign-release.ps1
```

The unsigned build and signed APK are under `app/build/outputs/apk/release/`. The debug variant has a separate application ID ending in `.debug`.

Use the original RSA key and its DPAPI-protected password from the current Windows profile under `%LOCALAPPDATA%\VocabSigning`. The signer refuses missing credentials or a different certificate. Back up the original key and password securely outside Git. Do not upload them to CI or the server.

## Updates from 0.3.0

Approved users can download the signed APK from Settings on the web. Install it over the existing app to keep local data. Devices running 0.2.0 or older need this one-time upgrade. Starting with 0.3.0, the release app checks after login and on resume (at most once per six hours per process). Active practice defers the prompt. Later postpones that version for 24 hours. Settings always allows a manual check.

On acceptance Android may prompt for permission to install apps from Vocab. The installer still asks for confirmation. This permission can be revoked after installation. No accessibility, storage or silent install privileges are needed.

The release image contains the signed package and its metadata outside the static web root. Both GET endpoints under `/api/wordbox/android/` require an approved account. The server validates the pinned production certificate, RSA signature and SHA-256 before serving either file. The app verifies the signed payload with its own installed certificate, only fetches from the fixed HTTPS origin, rejects redirects, limits file size to 64 MiB and verifies the APK identity, higher version and signing certificate before granting the Android system installer temporary read access.

## Publishing a new Android version

1. Increase both version fields in `app/build.gradle.kts`. Build and test the release. Run `./sign-release.ps1 -NotesTr "..." -NotesEn "..."` with short localized notes.
2. Copy only `Vocab.apk` and `latest.json` from `app/build/outputs/apk/release/` to `../android-release/` as a pair. The private repository supplies the signed artifacts to the Docker build. Never copy the unsigned build, signing files or passwords.
3. Run the Android unit tests again (including verification of the published pair) and run `go test -count=1 ./...` from the server directory. Push the pair with the version change. The existing production job deploys the files. A web or server change alone does not produce a mobile release.
4. Check both routes return 401 without credentials. Use an isolated approved test account for a full previous-version upgrade. Check deferral, revoked install access, cancellation and the installed version after confirmation.

## Android microphone evaluation

See [the 0.4.2 noise comparison](noise-0.4.2.md) for model provenance, reproducible tests and limitations. Use a current JDK 17 patch release for host tests. On Windows, old JDKs bundling an outdated Visual C++ runtime may fail to load the native ONNX DLL.

## Client behavior

Deploy the shared Go API before distributing Android 0.2.0. It supplies the remaining count, practice permissions, extra word IDs, transcript normalization and optional spelling previews. Version 0.1.0 remains compatible with the new endpoints. The app never commits an automatic daily mismatch or an unconfirmed spelling preview.

- The main screen reads `/state`. Only starting or advancing daily practice requests `/next`. Daily answers use the existing review engine. A network retry keeps the original request ID.
- Extra and hard practice use the existing read-only answer endpoints. Sessions finish at the end of their shuffled list.
- The microphone requests permission on demand. The client sends up to 15 seconds of mono PCM to the server for transcription. Only automatic daily answers use `onlyIfCorrect`. Nonmatches wait for confirmation. Leaving the app stops listening.
- Speaking mode is a switch. When enabled, the microphone waits on the current card until speech starts. A bounded local buffer keeps the onset and discards older silence. After a 900 ms pause the client ends capture, with a minimum listening time of 1.6 seconds. An empty transcription can start up to two new recordings, then the app offers a manual retry. Stopping the microphone, typing, turning the switch off or leaving the session cancels automatic retries. With the switch off, tap the microphone for one recording with a 15-second timeout and check the transcript manually.
- Both paths use [Silero VAD at 16 kHz](https://github.com/snakers4/silero-vad/blob/446da2ad95fc90d67a3b12e12ea3f5410b9b3ec4/src/silero_vad/data/silero_vad_16k_op15.onnx) on the device. The model and MIT license are in `app/src/main/assets`. SHA-256 `59892301a48e373121ff29ef512598b4e5ff7ebba1a461e05d490fb3c21b354b`. Settings → Voice practice → Noise reduction selects Off, Standard (default, Android noise suppression when available) or GTCRN. Speech detection operates before GTCRN, with decisions aligned to filtered frames. If GTCRN cannot load the app falls back to Standard. If Silero cannot load the app uses its previous signal detector and retains server-side speech filtering.
- The answer direction sets the [Whisper transcription language](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/) to Turkish or English. For independent word replies, the server supplies a generic spelling prompt in the selected language and disables previous-text conditioning. Only locally gated word clips send `capture=local-vad` and skip the duplicate cloud speech filter. The model receives no expected answer.
- For paired local evaluation, copy the `pairs` directory prepared by the noise benchmark to a separate test folder and set `VOCAB_SPEECH_PAIRS` to the copy. Run `.\gradlew.bat :app:testDebugUnitTest --tests "*SpeechComparison" --rerun`. The test writes old and new PCM clips and a `capture.tsv` file with input samples consumed, clip size in bytes and elapsed nanoseconds for each method. An empty clip means no speech was captured.
- My words → Add uses the same editor as Edit. Both unlock after daily practice in both directions. New words can include a suggested translation, example and picture. If the image upload fails, retry with Save to keep the original word ID.
- Cards include difficulty, hint count and last question date. The star asks for confirmation because marking a word as learned sets both directions to review in 14 days. Removing the mark sets both dates to today. Delete requires separate confirmation and keeps daily history. The server manages scheduling and the editing lock.
- Review stages separates overall accuracy from unassisted first-try accuracy for each direction. Missing attempts show a dash.
- My words → Review stages shows each direction's current interval and scheduled date even while editing is locked. Earlier stages are light green and the current one is solid green. Both the intervals and the dates come from the server. Viewing them does not submit an answer.
- My words → Edit becomes available after completing both directions for the day. During daily practice, new cards retain the example-only editor before answering. After a wrong answer, the server grants full editing for that word until the next question. Save a sentence or image for the hint. In extra and hard practice the editor is available after an answer while editing is unlocked.
- The editor previews AI suggestions before applying them to the draft. Save sends only the word, meanings and both sentence fields. An optional image (JPEG, PNG or WebP up to 5 MiB) is uploaded separately. If it fails, retry with Save. Text that was already saved remains on the server.
- Settings → Voice practice → Answer sounds controls short ascending and descending tones on final answers. Spelling checks and speech mismatches awaiting review stay silent. Microphone cues use a separate setting-independent sound.
- After a foreground refresh, the client checks the active word, direction, study day and sequence. Web and Android share a server-issued turn. A second submission for the same turn with another request ID returns 409. Refresh before continuing.
- Local tests use synthetic data. Use a dedicated test account for device acceptance. Check both directions, both voice modes, network interruption, a repeated request, and cross-device refresh. Never use a real learner's daily progress as a test fixture.

### Speech checks before publishing

Local fixtures use synthetic speech and the three noise sources from the 0.4.2 comparison. The Android detector was tested without platform effects. The baseline uses the previous energy detector. Capture counts measure whether a clip was produced, independently of what text it contains.

| Scenario | Previous | Local speech detector |
| --- | ---: | ---: |
| Noise alone, unwanted clips | 29/30 | 1/30 |
| Speech mixed with noise, clips captured | 238/240 | 236/240 |
| Clean speech, clips captured | 40/40 | 40/40 |
| Speech after 17 seconds of silence, clips captured | 0/29 | 29/29 |

For local transcription, use faster-whisper tiny on CPU in int8 mode with beam size 5, temperature 0, no previous text, no timestamps and 14 new tokens. Compare VAD enabled with no prompt against VAD disabled with `English spelling:` for English only. The 20 English clips plus 29 additional English clips (including repeated words) yielded 37 → 40 exact normalized matches. The 20 Turkish clips yielded 8 → 9. The same samples were used to select settings. Production accuracy still needs device testing with Cloudflare.

On a device, check that silence over 17 seconds produces no upload, that speaking still works afterwards and that turning off the switch or backgrounding stops capture. Try *annoy*, *enjoy*, *announce*, *annoying*, *tree* and *three* in extra practice. The last two sometimes produced the digit 3 locally. Verify mismatches wait for review.
