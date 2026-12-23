# Prepara la prueba con cascos (carpeta cascos\) y la ejecuta sola una vez, con altavoz y micro virtuales.
$ErrorActionPreference = 'Stop'
$out = "$PWD\cascos"; New-Item -Force -ItemType Directory $out | Out-Null
Copy-Item pruebas\voz-nativa\target\release\voz-prueba.exe $out
Copy-Item lk\livekit-server.exe $out
Add-Type -AssemblyName System.Speech
function Voz($file, $text, $n) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $v = @($s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name }); $s.SelectVoice($v[$n % $v.Count]); "$file : $($v[$n % $v.Count])" | Out-Host
  $s.SetOutputToWaveFile($file, (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 48000, 'Sixteen', 'Mono'))
  $s.Speak($text); $s.Dispose()
}
Voz "$out\voz1.wav" 'I am on the way with the druid. Give me two minutes to buy potions and I will meet you at the entrance. Somebody saw enemies near the north side, so please keep your eyes open and call it if you see them.' 0
Voz "$out\voz2.wav" 'We should start on the second floor and move clockwise. The boss is not up yet. When it spawns, wait for the knight to challenge it first. After that we split the loot and go again.' 1
$env:WAV = "$PWD\micro.wav"
Voz $env:WAV 'Good evening everybody, this is the voice in the microphone. I will keep talking for a while so that you can hear if any word is missing or if it is cut. ' 0
foreach ($r in 'HKLM:', 'HKCU:') { foreach ($k in 'microphone', 'microphone\NonPackaged') {
  $c = "$r\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$k"
  if (-not (Test-Path $c)) { New-Item -Force $c | Out-Null }
  Set-ItemProperty $c Value Allow } }
$son = Start-Process powershell -PassThru -ArgumentList '-NoProfile', '-Command', '(New-Object Media.SoundPlayer $env:WAV).PlayLooping(); Start-Sleep 3000'
$env:VOZ_AUTO = '1'
$p = Start-Process "$out\voz-prueba.exe" -PassThru -RedirectStandardOutput auto.log -RedirectStandardError auto.err.log
for ($i = 0; $i -lt 70 -and -not (Select-String -Quiet -Path auto.log -Pattern '^FIN|^FALLO' -ErrorAction SilentlyContinue); $i++) { Start-Sleep 5 }
'| Voz | Otros hablan | Volumen de lo que se oye de ti (por segundos) |', '|---|---|---|' + (Get-Content auto.log) | Tee-Object -Append $env:GITHUB_STEP_SUMMARY
Get-Content auto.err.log -Tail 15
Get-Content "$env:TEMP\voz-prueba-livekit.log" -ErrorAction SilentlyContinue | Select-String 'ERROR|WARN' | ForEach-Object { $_.Line.Substring(0, [Math]::Min(250, $_.Line.Length)) } | Select-Object -Last 8
Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep 4
"Quedan abiertos: $((Get-Process livekit-server, voz-prueba -ErrorAction SilentlyContinue | ForEach-Object Name) -join ', ')"
if (-not (Select-String -Quiet -Path auto.log -Pattern '^FIN') -or (Select-String -Quiet -Path auto.log -Pattern 'FALLO')) { throw 'La prueba no ha llegado al final' }
Get-ChildItem $out | Format-Table Name, Length
