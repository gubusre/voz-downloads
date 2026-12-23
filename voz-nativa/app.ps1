# La app con la voz de siempre y con la voz en Rust (Settings → Advanced → Lighter voice), en una llamada real en este PC:
# cuánto gasta minimizada y si, dormida, sigue haciendo su trabajo (hablar, silenciar, pokes, reconectar, ponerse al día).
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
  [IO.File]::WriteAllText($env:DATA_FILE, (@{ users = $u; members = $m } | ConvertTo-Json -Depth 5))
  $vs = Fondo 'node' "`"$PWD\server\server.js`"" 'voz-server'
  Start-Sleep 6

  foreach ($modo in $(if ($env:MODOS) { $env:MODOS -split ',' } else { 'normal', 'rust' })) {
    "`n######## $modo"
    $app = Start-Process client\src-tauri\target\release\voz.exe -PassThru
    Start-Sleep 12
    $script:canal = node client\cdp.cjs entrar $modo; if ($LASTEXITCODE) { throw "La app no entra: $canal" }
    "Canal: $canal"
    $tk = @(node server\tokens.mjs $canal 5)
    $g = Fondo '..\gente\pruebas\voz-nativa\target\release\gente.exe' (@('ws://127.0.0.1:7880', "`"$work\voz.wav`"", '2') + $tk -join ' ') "gente-$modo"
    Medir "$modo, ventana abierta, escuchando" $app.Id
    node client\cdp.cjs estado
    $h = (Get-Process -Id $app.Id).MainWindowHandle; [Win]::ShowWindow($h, 6) | Out-Null
    Medir "$modo, minimizada, escuchando" $app.Id
    Bien "$modo callado: los demás lo ven silenciado" ((Sala 'mic') -eq 'silenciado')
    Ptt $true
    Medir "$modo, minimizada, hablando" $app.Id
    Bien "$modo hablando: los demás lo ven abierto" ((Sala 'mic') -eq 'abierto')
    Get-Content "$work\gente-$modo.log" -Tail 3
    Ptt $false; Start-Sleep 2
    Bien "$modo al soltar la tecla se silencia" ((Sala 'mic') -eq 'silenciado')
    Sala 'poke'; $av = $false
    foreach ($i in 1..8) { if ((Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9222/json).Content -match 'notif\.html') { $av = $true; break }; Start-Sleep -Milliseconds 500 }
    Bien "$modo minimizada: sale el aviso de un poke" $av
    if ($modo -eq 'rust') {
      Start-Sleep 25
      # Se cae LiveKit y vuelve: tiene que entrar sola
      Stop-Process -Id $g.Id, $lk.Id -Force; Start-Sleep 6; $lk = LiveKit
      $dentro = $false; foreach ($i in 1..60) { Start-Sleep 2; if ((Sala 'gente') -match 'jefe') { $dentro = $true; break } }
      Bien "dormida: vuelve sola al canal tras un corte ($($i * 2) s)" $dentro
      $g = Fondo '..\gente\pruebas\voz-nativa\target\release\gente.exe' (@('ws://127.0.0.1:7880', "`"$work\voz.wav`"", '2') + $tk -join ' ') 'gente-rust2'
      Start-Sleep 30
      [Win]::ShowWindow($h, 9) | Out-Null; Start-Sleep 3
      $e = node client\cdp.cjs estado; $e
      Bien 'al volver a verse, la lista de gente está al día' (@(1..5 | Where-Object { $e -match "prueba$_" }).Count -eq 5)
      # Sin la otra voz, el micro virtual solo oye lo que saca la app: sirve para medir los volúmenes
      Stop-Process -Id $son.Id -Force; Start-Sleep 2
      $v = node client\cdp.cjs volumen; $v; $v = $v | ConvertFrom-Json
      Bien 'se oye a la gente' ($v.normal -gt -50)
      Bien 'volumen de una persona a cero' ($v.cero -lt -80)
      Bien 'baja a los demás cuando habla alguien con prioridad' ($v.conPrioridad -gt $v.sinPrioridad + 15) # % del tiempo en silencio (medido: 26 y 56; no llega a más por las pausas y lo que tarda LiveKit en avisar)
      Bien 'suenan los pitidos' ($v.sirena -gt -50)
      Bien 'ensordecer' ($v.sordo -lt -80)
      node client\cdp.cjs ajuste modo vad; Start-Sleep 3
      Bien 'activación por voz: el micro queda abierto' ((Sala 'mic') -eq 'abierto')
      node client\cdp.cjs ajuste rust no; Start-Sleep 8
      Bien 'al apagarla en Ajustes sigue en el canal con la voz de antes' ((Sala 'gente') -match 'jefe' -and (node client\cdp.cjs estado) -match '"audios":2')
      node client\cdp.cjs foto "$work\ajustes.png"
    }
    Stop-Process -Id (Arbol $app.Id) -Force -ErrorAction SilentlyContinue; Stop-Process -Id $g.Id -Force
    Start-Sleep 5
  }
  "voz.exe: $([math]::Round((Get-Item client\src-tauri\target\release\voz.exe).Length / 1MB, 1)) MB"
} finally {
  Get-ChildItem $work -Filter '*.log' | Where-Object Length | ForEach-Object { "=== $($_.Name)"; if ($_.Name -like 'livekit*') { Get-Content $_.FullName | Select-String -Pattern 'error|warn' | Select-Object -Last 8 } else { Get-Content $_.FullName -Tail 14 } }
  $tabla -join "`n" | Tee-Object -Append $env:GITHUB_STEP_SUMMARY
}
if ($fallos) { throw "Falla: $($fallos -join '; ')" }
