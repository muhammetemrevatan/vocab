# Vocab for Android

Kotlin and Jetpack Compose client for the existing Vocab service. The app requires a network connection and Android 8 or newer. The app uses the production HTTPS endpoint. It contains no service credentials.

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
- Both microphone modes use the same on-device detector. It ignores the opening cue, looks for sustained voice above room noise, and waits at least 1.6 seconds before automatically stopping. After speech, a 900 ms pause ends capture. Manual stop is available while listening. Settings → Voice practice → Noise reduction selects Off, Standard (default, Android noise suppression when available) or GTCRN (on-device filtering before detection). If the model cannot load, a notice indicates fallback to Standard. Both manual and automatic recording use the saved preference and apply limited gain to quiet recordings. The server still evaluates transcripts and answers.
- After a foreground refresh, the client checks the active word, direction, study day and sequence. Avoid working the same daily session simultaneously on multiple devices. The existing web API does not provide an atomic version check for manual answers.
- Local tests use synthetic data. Use a dedicated test account for device acceptance. Check both directions, both voice modes, network interruption, a repeated request, and cross-device refresh. Never use a real learner's daily progress as a test fixture.
