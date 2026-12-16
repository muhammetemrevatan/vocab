param(
    [ValidateLength(1,500)][string]$NotesTr = 'Vocab açılışta güncellemeleri kontrol eder. İndirdiğin paketin imzasını doğrular ve kurulum için onayını ister.',
    [ValidateLength(1,500)][string]$NotesEn = 'Vocab checks for updates on launch, verifies the downloaded package and asks you to confirm installation.'
)
$ErrorActionPreference = 'Stop'
$signing = Join-Path $env:LOCALAPPDATA 'VocabSigning'
$tool = Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\apksigner.bat'
$apkDir = Join-Path $PSScriptRoot 'app\build\outputs\apk\release'
$unsigned = Join-Path $apkDir 'app-release-unsigned.apk'
if (!(Test-Path $unsigned)) { throw 'Build :app:assembleRelease first.' }
$key = Join-Path $signing 'vocab.p12'
$secretFile = Join-Path $signing 'password.dpapi'
if (!(Test-Path $key) -or !(Test-Path $secretFile)) {
    throw 'Existing signing material incomplete. Restore the original key and password.'
}
try {
    $secret = ConvertTo-SecureString (Get-Content -LiteralPath $secretFile -Raw).Trim()
    $env:VOCAB_APK_PASS = [Net.NetworkCredential]::new('', $secret).Password
    $out = Join-Path $apkDir 'Vocab.apk'
    & $tool sign --ks $key --ks-key-alias vocab --ks-pass env:VOCAB_APK_PASS --out $out $unsigned
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed' }
    & $tool verify --verbose $out
    if ($LASTEXITCODE -ne 0) { throw 'APK verification failed' }
    # The offline Android signer also authenticates the release metadata.
    $metadata = Get-Content -LiteralPath (Join-Path $apkDir 'output-metadata.json') -Raw | ConvertFrom-Json
    $version = $metadata.elements[0]
    if ($metadata.applicationId -ne 'com.muhammetemrevatan.vocab' -or $version.outputFile -ne 'app-release-unsigned.apk') {
        throw 'Unexpected release target'
    }
    $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
        $key, $env:VOCAB_APK_PASS, [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
    try {
        $fingerprint = $cert.GetCertHashString([Security.Cryptography.HashAlgorithmName]::SHA256)
        if ($fingerprint -ne '9A438C201636F1B0B55C006EF85F7E85D18D30B9D37B1C9383A63D2DF077E007') {
            throw 'Not the original Vocab release certificate.'
        }
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $out).Hash.ToLowerInvariant()
        $payload = [ordered]@{
            schema = 1
            app = $metadata.applicationId
            version = $version.versionName
            code = $version.versionCode
            bytes = (Get-Item -LiteralPath $out).Length
            sha256 = $hash
            tr = $NotesTr
            en = $NotesEn
        }
        $raw = [Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Compress))
        $rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
        try {
            $sig = $rsa.SignData($raw, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
        } finally { $rsa.Dispose() }
        $envelope = [ordered]@{
            payload = [Convert]::ToBase64String($raw)
            signature = [Convert]::ToBase64String($sig)
            certificate = [Convert]::ToBase64String($cert.RawData)
        }
        $envelope | ConvertTo-Json -Compress | Set-Content -Encoding ascii -LiteralPath (Join-Path $apkDir 'latest.json')
        Write-Output "Signed Vocab $($version.versionName) SHA-256 $hash"
    } finally { $cert.Dispose() }
} finally {
    Remove-Item Env:VOCAB_APK_PASS -ErrorAction SilentlyContinue
}
