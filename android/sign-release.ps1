param([string]$OutputName = 'Vocab-0.2.0.apk')
$ErrorActionPreference = 'Stop'
$signing = Join-Path $env:LOCALAPPDATA 'VocabSigning'
$tool = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\apksigner.bat'
$keytool = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$apkDir = Join-Path $PSScriptRoot 'app\build\outputs\apk\release'
$unsigned = Join-Path $apkDir 'app-release-unsigned.apk'
if (!(Test-Path $unsigned)) { throw 'Build :app:assembleRelease first.' }
if ($OutputName -notmatch '^[A-Za-z0-9._-]+\.apk$') { throw 'Use an APK filename.' }
$key = Join-Path $signing 'vocab.p12'
$secretFile = Join-Path $signing 'password.dpapi'
if (!(Test-Path $signing)) {
    New-Item -ItemType Directory -Path $signing | Out-Null
    $random = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($random)
    $rng.Dispose()
    $secret = ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force
    ConvertFrom-SecureString $secret | Set-Content -LiteralPath $secretFile
} elseif (!(Test-Path $key) -or !(Test-Path $secretFile)) {
    throw 'Existing signing material incomplete. Restore the original key and password.'
}
try {
    $secret = ConvertTo-SecureString (Get-Content -LiteralPath $secretFile -Raw).Trim()
    $env:VOCAB_APK_PASS = [Net.NetworkCredential]::new('', $secret).Password
    if (!(Test-Path $key)) {
        & $keytool -genkeypair -alias vocab -keyalg RSA -keysize 3072 -validity 10000 -storetype PKCS12 -keystore $key -storepass:env VOCAB_APK_PASS -keypass:env VOCAB_APK_PASS -dname 'CN=Vocab Android'
        if ($LASTEXITCODE -ne 0) { throw 'Signing key generation failed' }
    }
    $out = Join-Path $apkDir $OutputName
    & $tool sign --ks $key --ks-key-alias vocab --ks-pass env:VOCAB_APK_PASS --out $out $unsigned
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed' }
    & $tool verify --verbose $out
    if ($LASTEXITCODE -ne 0) { throw 'APK verification failed' }
    Get-FileHash -Algorithm SHA256 -LiteralPath $out
} finally {
    Remove-Item Env:VOCAB_APK_PASS -ErrorAction SilentlyContinue
}
