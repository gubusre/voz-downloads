# Voz entre leaders con la voz en Rust: quién oye qué con cada tecla, también con la ventana dormida.
$ErrorActionPreference = 'Stop'
$aqui = "$PWD\..\aqui\voz-nativa"
$work = "$PWD\medir"; New-Item -Force -ItemType Directory $work | Out-Null
$env:LIVEKIT_API_KEY = 'devkey'; $env:LIVEKIT_API_SECRET = 'secret'
$tabla = @('| Caso | Procesos | Memoria propia MB | Memoria reservada MB | CPU % de un nucleo |', '|---|---|---|---|---|')
$script:fallos = @()

Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
'@
function Arbol($id) {
  $all = Get-CimInstance Win32_Process; $ids = @($id)
  do { $more = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId } | ForEach-Object ProcessId); $ids += $more } while ($more.Count)
  $ids
}
function Cpu($ids) { (Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum }
function Medir($caso, $id) {
  Start-Sleep 15
  $ids = Arbol $id
  $c = Cpu $ids; $t = Get-Date
  Start-Sleep 30
  $cpu = 100 * ((Cpu $ids) - $c) / ((Get-Date) - $t).TotalSeconds
  $ps = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $ids -contains $_.IDProcess }
  $ps | ForEach-Object { "    $($_.Name): $([math]::Round($_.WorkingSetPrivate / 1MB)) MB" } | Out-Host
  $ws = [math]::Round(($ps | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB); $pb = [math]::Round(($ps | Measure-Object PrivateBytes -Sum).Sum / 1MB)
  $l = "| $caso | $($ids.Count) | $ws | $pb | $([math]::Round($cpu, 1)) |"; $l | Out-Host; $script:tabla += $l
}
function Fondo($exe, $arg, $log) { Start-Process $exe -ArgumentList $arg -PassThru -WorkingDirectory $work -RedirectStandardOutput "$work\$log.log" -RedirectStandardError "$work\$log.err.log" }
function Ptt($abajo) { [Win]::keybd_event(0xA3, 0, $(if ($abajo) { 1 } else { 3 }), [UIntPtr]::Zero) }
function Bien($que, $ok) { "$(if ($ok) { 'BIEN' } else { 'MAL ' }): $que" | Out-Host; if (-not $ok) { $script:fallos += $que } }
function LiveKit { Fondo 'lk\livekit-server.exe' '--dev --bind 0.0.0.0' "livekit$([guid]::NewGuid().ToString().Substring(0, 4))" }
function Sala($orden) { node server\sala.mjs $orden $script:canal $args }

try {
  foreach ($r in 'HKLM:', 'HKCU:') { foreach ($k in 'microphone', 'microphone\NonPackaged') { # Windows Server trae el micro prohibido
    $c = "$r\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$k"
    if (-not (Test-Path $c)) { New-Item -Force $c | Out-Null }
    Set-ItemProperty $c Value Allow } }
  Add-Type -AssemblyName System.Speech
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SetOutputToWaveFile("$work\voz.wav", (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 48000, 'Sixteen', 'Mono'))
  $s.Speak('We are hunting today in the soul war zone. Please bring enough potions and wait for the knight before you go down. Two enemies are online, so stay close to the group and call your target. The boss will spawn in ten minutes. ' * 2); $s.Dispose()
  $env:WAV = "$work\voz.wav"
  $son = Start-Process powershell -PassThru -ArgumentList '-NoProfile', '-Command', '(New-Object Media.SoundPlayer $env:WAV).PlayLooping(); Start-Sleep 3000'
  $lk = LiveKit
  $env:PORT = '3000'; $env:DATA_FILE = "$work\state.json"; $env:OWNER = 'jefe'; $env:OWNER_KEY = 'creador-pruebas-1234567890'; $env:SESSION_SECRET = 'x'
  $env:LIVEKIT_HOST = 'http://127.0.0.1:7880'; $env:LIVEKIT_PUBLIC_URL = 'ws://127.0.0.1:7880'; $env:TIBIADATA_URL = 'http://127.0.0.1:1/v5'
  $u = [ordered]@{}; $m = [ordered]@{}; 1..5 | ForEach-Object { $u["prueba$_"] = 'x'; $m["prueba$_"] = @{ world = 'Vunira'; main = "Prueba $_"; chars = @() } }
  [IO.File]::WriteAllText($env:DATA_FILE, (@{ users = $u; members = $m; ranks = @{ prueba1 = 'leader'; prueba2 = 'leader' } } | ConvertTo-Json -Depth 5))
  $vs = Fondo 'node' "`"$PWD\server\server.js`"" 'voz-server'
  Start-Sleep 6

  $lead = 'leaders|alliance|Europe Alliance'
  function Tecla($abajo) { [Win]::keybd_event(0x77, 0, $(if ($abajo) { 0 } else { 2 }), [UIntPtr]::Zero) } # F8
  function Oido { $o = node server\oido.mjs $script:canal $lead | Where-Object { $_ -match '^\{"canal' }; "    $o" | Out-Host; $o | ConvertFrom-Json }
  $app = Start-Process client\src-tauri\target\release\voz.exe -PassThru
  Start-Sleep 12
  $script:canal = node client\cdp.cjs entrar rust; if ($LASTEXITCODE) { throw "La app no entra: $canal" }
  "Canal: $canal"
  Start-Sleep 5
  Bien 'jefe entra solo en la sala de leaders' ((node server\sala.mjs gente $lead) -match 'jefe')
  Bien 'con el micro cerrado ahí' ((node server\sala.mjs mic $lead) -eq 'silenciado')
  $h = (Get-Process -Id $app.Id).MainWindowHandle
  foreach ($caso in 'ventana abierta', 'minimizada y dormida') {
    if ($caso -ne 'ventana abierta') { [Win]::ShowWindow($h, 6) | Out-Null; Start-Sleep 20 }
    $o = Oido; Bien "${caso}, sin tecla: nadie oye" ($o.canal -lt -70 -and $o.leaders -lt -70)
    Tecla $true; Start-Sleep 1
    Bien "${caso}, tecla de leaders: micro abierto ahí y cerrado en el canal" ((node server\sala.mjs mic $lead) -eq 'abierto' -and (Sala 'mic') -eq 'silenciado')
    $o = Oido; Bien "${caso}, tecla de leaders: solo oyen los leaders" ($o.canal -lt -70 -and $o.leaders -gt -50)
    Ptt $true; Start-Sleep 1; $o = Oido; Bien "${caso}, las dos teclas a la vez: el canal sigue sin oír" ($o.canal -lt -70 -and $o.leaders -gt -50)
    Tecla $false; Start-Sleep 1; $o = Oido; Bien "${caso}, push-to-talk: solo oye el canal" ($o.canal -gt -50 -and $o.leaders -lt -70)
    Ptt $false; Start-Sleep 1
    Bien "${caso}, al soltar: cerrado en los dos" ((node server\sala.mjs mic $lead) -eq 'silenciado' -and (Sala 'mic') -eq 'silenciado')
  }
  node server\sala.mjs echar $lead
  Start-Sleep 9
  Bien 'dormida: si se corta la sala de leaders, vuelve sola' ((node server\sala.mjs gente $lead) -match 'jefe')
  Tecla $true; Start-Sleep 1; $o = Oido; Bien 'y se le oye otra vez' ($o.canal -lt -70 -and $o.leaders -gt -50); Tecla $false
  [Win]::ShowWindow($h, 9) | Out-Null; Start-Sleep 3
  # Ahora al revés: habla otro leader, solo en la sala de leaders, y sin más ruido que lo que saca la app
  $tk = @(node server\tokens.mjs $lead 1)
  $g = Fondo 'D:\g\release\gente.exe' (@('ws://127.0.0.1:7880', "`"$work\voz.wav`"", '1') + $tk -join ' ') 'gente'
  Start-Sleep 6
  $e = node client\cdp.cjs leaders; $e
  Bien 'la app enseña al otro leader' ($e -match 'prueba1')
  Stop-Process -Id $son.Id -Force; Start-Sleep 2
  $v = node client\cdp.cjs volumenleaders; $v; $v = $v | ConvertFrom-Json
  Bien 'se oye al otro leader' ($v.normal -gt -50)
  Bien 'su volumen a cero' ($v.cero -lt -80)
  Bien 'ensordecer' ($v.sordo -lt -80)
  node client\cdp.cjs ajuste modo vad; Start-Sleep 3
  $son = Start-Process powershell -PassThru -ArgumentList '-NoProfile', '-Command', '(New-Object Media.SoundPlayer $env:WAV).PlayLooping(); Start-Sleep 3000'
  Start-Sleep 2; $o = Oido; Bien 'activación por voz: solo oye el canal' ($o.canal -gt -50 -and $o.leaders -lt -70)
  Tecla $true; Start-Sleep 1; $o = Oido; Bien 'activación por voz con la tecla de leaders: solo ellos' ($o.canal -lt -70 -and $o.leaders -gt -50); Tecla $false
  Stop-Process -Id (Arbol $app.Id) -Force -ErrorAction SilentlyContinue; Stop-Process -Id $g.Id -Force
  "voz.exe: $([math]::Round((Get-Item client\src-tauri\target\release\voz.exe).Length / 1MB, 1)) MB"
} finally {
  Get-ChildItem $work -Filter '*.log' | Where-Object Length | ForEach-Object { "=== $($_.Name)"; if ($_.Name -like 'livekit*') { Get-Content $_.FullName | Select-String -Pattern 'error|warn' | Select-Object -Last 8 } else { Get-Content $_.FullName -Tail 14 } }
  $tabla -join "`n" | Tee-Object -Append $env:GITHUB_STEP_SUMMARY
}
if ($fallos) { throw "Falla: $($fallos -join '; ')" }
