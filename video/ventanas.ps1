# Dice dónde están las ventanas de Voz y Eclipse (en JSON). -Mover x,y: antes mueve la de Voz. -Foto: guarda la pantalla.
param([string]$Mover, [string]$Foto)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public struct R { public int L, T, Ri, B; } public struct P { public int X, Y; }
public static class W {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP p, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref P p);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  // La mayor ventana visible del proceso
  public static IntPtr Of(int pid) {
    IntPtr best = IntPtr.Zero; long area = 0;
    EnumWindows((h, x) => { uint p; GetWindowThreadProcessId(h, out p); R r; if (p == pid && IsWindowVisible(h) && GetWindowRect(h, out r)) { long a = (long)(r.Ri - r.L) * (r.B - r.T); if (a > area) { area = a; best = h; } } return true; }, IntPtr.Zero);
    return best;
  }
}
'@
[void][W]::SetProcessDPIAware()
$voz = [W]::Of((Get-Process voz).Id)
if ($Mover) { $x, $y = $Mover -split ','; [void][W]::SetWindowPos($voz, [IntPtr]::Zero, $x, $y, 0, 0, 0x15); Start-Sleep -Milliseconds 800 }
$p = New-Object P; [void][W]::ClientToScreen($voz, [ref]$p)
$o = @{ voz = @($p.X, $p.Y); eclipse = $null; procesos = @(Get-Process eclipse, yt-dlp -ErrorAction SilentlyContinue).Count }
$e = Get-Process eclipse -ErrorAction SilentlyContinue | Select-Object -First 1
if ($e) { $h = [W]::Of($e.Id); if ($h -ne [IntPtr]::Zero) { $r = New-Object R; [void][W]::GetWindowRect($h, [ref]$r); $o.eclipse = @($r.L, $r.T, ($r.Ri - $r.L), ($r.B - $r.T)) } }
if ($Foto) {
  $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $s.Width, $s.Height
  $g = [Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(0, 0, 0, 0, $b.Size); $b.Save("$PWD\$Foto.png"); $g.Dispose(); $b.Dispose()
}
$o | ConvertTo-Json -Compress
