# Optional local fixtures for noise_benchmark.py. Run from android/ in Windows PowerShell.
# Windows PowerShell 5.1 needs UTF-8 with BOM for Turkish strings.
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath '.\noise_benchmark.py')) { throw 'Run from android/' }
Add-Type -AssemblyName System.Speech
$folder=Join-Path (Get-Location) 'app\build\speech-fixtures'
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$synth=[System.Speech.Synthesis.SpeechSynthesizer]::new()
$synth.Voice.Name
$format=[System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
try {
    foreach ($word in 'bond','bridge','tea','at','yes','I','tree','apple','chess','butter','study room','book','it','a','take','fish','duck','milk','no','three'){
        $stream=[System.IO.MemoryStream]::new()
        $synth.SetOutputToAudioStream($stream,$format)
        $synth.Speak($word)
        $synth.SetOutputToNull()
        [IO.File]::WriteAllBytes((Join-Path $folder "$word.pcm"), $stream.ToArray())
        $stream.Dispose()
    }
} finally { $synth.Dispose() }

$v=New-Object -ComObject SAPI.SpVoice
$token=New-Object -ComObject SAPI.SpObjectToken
$token.SetId('HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices\Tokens\MSTTS_V110_trTR_Tolga')
$v.Voice=$token
$v.Voice.GetDescription()
function Get-TurkishSpeechBytes([string]$Word){
    $memory = New-Object -ComObject SAPI.SpMemoryStream
    $memory.Format.Type=18
    $v.AllowAudioOutputFormatChangesOnNextSet=$false
    $v.AudioOutputStream=$memory
    $null=$v.Speak($Word,0)
    $data=$memory.GetData()
    if ($memory.Format.Type -ne 18 -or $data.Length -lt 3200) {throw "Invalid PCM"}
    return ,$data
}
foreach($word in 'bağ','köprü','gündem','çalışma odası','tereyağı','su','at','üç','göz','yol','bağ kurmak','kaçış','iş','çay','ses','süt','ev','evet','hayır','yatak odası') {
    [IO.File]::WriteAllBytes((Join-Path $folder "tr-$word.pcm"),(Get-TurkishSpeechBytes $word))
}
