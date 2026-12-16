# Vocab for Android

Kotlin and Jetpack Compose client for the existing Vocab service. The first version requires a network connection and Android 8 or newer. The app uses the production HTTPS endpoint. It contains no service credentials.

## Build

Install JDK 17, SDK Platform 35 and Build Tools 35.0.0. Set JAVA_HOME and ANDROID_HOME in the shell. From this directory on Windows, run

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:assembleRelease
.\sign-release.ps1
```

The unsigned build and signed APK are under `app/build/outputs/apk/release/`. The debug variant has a separate application ID ending in `.debug`.

The signing script creates a PKCS12 signing key outside Git on first use in `%LOCALAPPDATA%\VocabSigning`. It protects the random password with Windows DPAPI for the current Windows profile. Keep a secure, recoverable backup of the key **and** password before moving to a new Windows profile. The DPAPI file alone cannot serve as a portable password backup. Do not commit or share signing material. Use the same key and increase versionCode for subsequent releases.

## Client behavior

Deploy the shared Go API before distributing Android 0.2.0. It supplies the remaining count, practice permissions, extra word IDs, transcript normalization and optional spelling previews. Version 0.1.0 remains compatible with the new endpoints. The app never commits an automatic daily mismatch or an unconfirmed spelling preview.

- The main screen reads `/state`. Only starting or advancing daily practice requests `/next`. Daily answers use the existing review engine. A network retry keeps the original request ID.
- Extra and hard practice use the existing read-only answer endpoints. Sessions finish at the end of their shuffled list.
- The microphone requests permission on demand. The client sends up to 15 seconds of mono PCM to the server for transcription. Only automatic daily answers use `onlyIfCorrect`. Nonmatches wait for confirmation. Leaving the app stops listening.
- After a foreground refresh, the client checks the active word, direction, study day and sequence. Avoid working the same daily session simultaneously on multiple devices. The existing web API does not provide an atomic version check for manual answers.
- Local tests use synthetic data. Use a dedicated test account for device acceptance. Check both directions, both voice modes, network interruption, a repeated request, and cross-device refresh. Never use a real learner's daily progress as a test fixture.
