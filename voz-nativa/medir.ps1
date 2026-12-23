# Compara la voz de la app (dentro de WebView2) con la voz en Rust (voz-nativa.exe), en una llamada real en este PC:
# 5 personas en el canal, 2 hablando sin parar, y un altavoz/micro virtual por el que suena otra voz.
$ErrorActionPreference = 'Stop'
$work = "$PWD\medir"; New-Item -Force -ItemType Directory $work | Out-Null
$env:LIVEKIT_API_KEY = 'devkey'; $env:LIVEKIT_API_SECRET = 'secret'
$rel = "$PWD\pruebas\voz-nativa\target\release"
$tabla = @('| Caso | Procesos | Memoria propia MB | Memoria reservada MB | CPU % de un nucleo |', '|---|---|---|---|---|')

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
  Start-Sleep 20 # que se asiente
  $ids = Arbol $id
  $c = Cpu $ids; $t = Get-Date
  Start-Sleep 40
  $cpu = 100 * ((Cpu $ids) - $c) / ((Get-Date) - $t).TotalSeconds
  $ps = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $ids -contains $_.IDProcess }
  $ps | ForEach-Object { "    $($_.Name): $([math]::Round($_.WorkingSetPrivate / 1MB)) MB" } | Out-Host
  $ws = [math]::Round(($ps | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB); $pb = [math]::Round(($ps | Measure-Object PrivateBytes -Sum).Sum / 1MB)
  $l = "| $caso | $($ids.Count) | $ws | $pb | $([math]::Round($cpu, 1)) |"; $l | Out-Host; $script:tabla += $l
}
function Fondo($exe, $arg, $log) { Start-Process $exe -ArgumentList $arg -PassThru -WorkingDirectory $work -RedirectStandardOutput "$work\$log.log" -RedirectStandardError "$work\$log.err.log" }

try {
  # Windows Server trae el micro prohibido para los programas (en un PC normal viene permitido)
  foreach ($r in 'HKLM:', 'HKCU:') { foreach ($k in 'microphone', 'microphone\NonPackaged') {
    $c = "$r\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$k"
    if (-not (Test-Path $c)) { New-Item -Force $c | Out-Null }
    "$c antes: $((Get-ItemProperty $c).Value)"; Set-ItemProperty $c Value Allow } }
  # Voz de prueba (48 kHz mono) y sonando por el altavoz virtual, que es también el micro
  Add-Type -AssemblyName System.Speech
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SetOutputToWaveFile("$work\voz.wav", (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 48000, 'Sixteen', 'Mono'))
  $s.Speak('We are hunting today in the soul war zone. Please bring enough potions and wait for the knight before you go down. Two enemies are online, so stay close to the group and call your target. The boss will spawn in ten minutes. ' * 2); $s.Dispose()
  $env:WAV = "$work\voz.wav"
  $son = Start-Process powershell -PassThru -ArgumentList '-NoProfile', '-Command', '(New-Object Media.SoundPlayer $env:WAV).PlayLooping(); Start-Sleep 3000'

  $lk = Fondo 'lk\livekit-server.exe' '--dev --bind 0.0.0.0' 'livekit'
  $env:PORT = '3000'; $env:DATA_FILE = "$work\state.json"; $env:OWNER = 'jefe'; $env:OWNER_KEY = 'creador-pruebas-1234567890'; $env:SESSION_SECRET = 'x'
  $env:LIVEKIT_HOST = 'http://127.0.0.1:7880'; $env:LIVEKIT_PUBLIC_URL = 'ws://127.0.0.1:7880'; $env:TIBIADATA_URL = 'http://127.0.0.1:1/v5'
  # La gente de prueba tiene cuenta en el mundo del canal: el servidor echa de la voz a quien no la tiene
  $u = [ordered]@{}; $m = [ordered]@{}; 1..5 | ForEach-Object { $u["prueba$_"] = 'x'; $m["prueba$_"] = @{ world = 'Vunira'; main = "Prueba $_"; chars = @() } }
  [IO.File]::WriteAllText($env:DATA_FILE, (@{ users = $u; members = $m } | ConvertTo-Json -Depth 5))
  $vs = Fondo 'node' "`"$PWD\server\server.js`"" 'voz-server'
  Start-Sleep 6
  (Invoke-RestMethod http://127.0.0.1:3000/health).ok

  # ---- 1. La app de verdad ----
  $app = Start-Process client\src-tauri\target\release\voz.exe -PassThru
  Start-Sleep 12
  $canal = node client\cdp.cjs entrar; if ($LASTEXITCODE) { throw "La app no entra: $canal" }
  "Canal: $canal"
  $tk = @(node server\tokens.mjs $canal 5)
  $g1 = Fondo "$rel\gente.exe" (@('ws://127.0.0.1:7880', "`"$work\voz.wav`"", '2') + $tk -join ' ') 'gente-app'
  Medir 'App, ventana abierta, escuchando' $app.Id
  $h = (Get-Process -Id $app.Id).MainWindowHandle; [Win]::ShowWindow($h, 6) | Out-Null
  Medir 'App, minimizada, escuchando' $app.Id
  [Win]::keybd_event(0xA3, 0, 1, [UIntPtr]::Zero) # PTT (Ctrl derecho) pulsado
  Medir 'App, minimizada, hablando' $app.Id
  "Hablando la app:"; Get-Content "$work\gente-app.log" -Tail 3
  [Win]::keybd_event(0xA3, 0, 3, [UIntPtr]::Zero)
  node client\cdp.cjs estado
  Stop-Process -Id (Arbol $app.Id) -Force -ErrorAction SilentlyContinue; Stop-Process -Id $g1.Id -Force
  Start-Sleep 5

  # ---- 2. Voz en Rust ----
  $tk = @(node server\tokens.mjs nativa 6)
  $g2 = Fondo "$rel\gente.exe" (@('ws://127.0.0.1:7880', "`"$work\voz.wav`"", '2') + $tk[0..4] -join ' ') 'gente-rust'
  $nat = Fondo "$rel\nativa.exe" "ws://127.0.0.1:7880 $($tk[5])" 'nativa'
  Medir 'Rust, ventana abierta, escuchando' $nat.Id
  New-Item "$work\cerrar" | Out-Null
  Medir 'Rust, ventana cerrada, escuchando' $nat.Id
  New-Item "$work\hablar" | Out-Null
  Medir 'Rust, ventana cerrada, hablando' $nat.Id
  New-Item "$work\abrir" | Out-Null; Start-Sleep 8
  Medir 'Rust, ventana abierta otra vez, hablando' $nat.Id
  "voz.exe: $([math]::Round((Get-Item client\src-tauri\target\release\voz.exe).Length / 1MB, 1)) MB, nativa.exe: $([math]::Round((Get-Item $rel\nativa.exe).Length / 1MB, 1)) MB"
} finally {
  foreach ($f in 'gente-app', 'gente-rust', 'nativa') { foreach ($x in '.log', '.err.log') { if (Test-Path "$work\$f$x") { "=== $f$x"; Get-Content "$work\$f$x" -TotalCount 9; '...'; Get-Content "$work\$f$x" -Tail 14 } } }
  foreach ($f in 'livekit', 'voz-server.err') { if (Test-Path "$work\$f.log") { "=== $f"; Get-Content "$work\$f.log" | Select-String -Pattern 'error|warn' | Select-Object -Last 8 } }
  $tabla -join "`n" | Tee-Object -Append $env:GITHUB_STEP_SUMMARY
}
