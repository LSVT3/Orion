# Ferramentas de teste para janelas do Windows (usadas por teste/lancador-splash.mjs e teste/manual-janela.mjs).
#   -Acao captura -ProcessoId N -Saida arq.png   : fotografa a janela do processo e conta cores do logo
#   -Acao titulo  -Titulo "Orion"             : acha janela do Edge/Chrome com esse título e imprime o identificador (hwnd)
#   -Acao icone   -Hwnd H -Saida arq.png         : salva o ícone que o Windows associa à janela (é o da barra de tarefas) e conta cores
param([string]$Acao, [int]$ProcessoId = 0, [string]$Saida = "", [string]$Titulo = "", [long]$Hwnd = 0)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rt, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")] public static extern IntPtr GetClassLongPtr(IntPtr h, int i);
  delegate bool Enum(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Enum f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
  // primeira janela visível do processo (a telinha de abertura não é a "janela principal", pois não aparece na barra de tarefas)
  public static IntPtr JanelaDoProcesso(int pid) {
    IntPtr achou = IntPtr.Zero;
    EnumWindows(delegate (IntPtr h, IntPtr l) { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { achou = h; return false; } return true; }, IntPtr.Zero);
    return achou;
  }
  public static string Titulo(IntPtr h) { var sb = new System.Text.StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
}
"@
function Cores($bmp) {
  # conta pixels do fundo azul-petróleo do céu do logo e do verde-menta da constelação
  $fundo = 0; $menta = 0; $total = 0
  for ($y = 0; $y -lt $bmp.Height; $y += 2) { for ($x = 0; $x -lt $bmp.Width; $x += 2) {
    $c = $bmp.GetPixel($x, $y); $total++
    if ($c.A -gt 200) {
      if ([math]::Abs($c.R - 23) -lt 18 -and [math]::Abs($c.G - 74) -lt 22 -and [math]::Abs($c.B - 80) -lt 22) { $fundo++ }
      if ([math]::Abs($c.R - 99) -lt 30 -and [math]::Abs($c.G - 198) -lt 25 -and [math]::Abs($c.B - 163) -lt 30) { $menta++ }
    } } }
  return @{ fundo = $fundo; menta = $menta; total = $total }
}
if ($Acao -eq "captura") {
  $hw = [W]::JanelaDoProcesso($ProcessoId)
  if ($hw -eq [IntPtr]::Zero) { Write-Output (@{ erro = "sem janela" } | ConvertTo-Json -Compress); exit 0 }
  $r = New-Object W+R; [void][W]::GetWindowRect($hw, [ref]$r)
  $larg = $r.Rt - $r.L; $alt = $r.B - $r.T
  $bmp = New-Object System.Drawing.Bitmap $larg, $alt
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size); $g.Dispose()
  $bmp.Save($Saida, [System.Drawing.Imaging.ImageFormat]::Png)
  $tela = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea   # área útil (sem a barra de tarefas): é nela que o Windows centraliza
  $c = Cores $bmp
  Write-Output (@{ titulo = [W]::Titulo($hw); esq = $r.L; topo = $r.T; larg = $larg; alt = $alt; telaX = $tela.X; telaY = $tela.Y; telaLarg = $tela.Width; telaAlt = $tela.Height; fundo = $c.fundo; menta = $c.menta; total = $c.total } | ConvertTo-Json -Compress)
}
elseif ($Acao -eq "titulo") {
  $achou = $null
  foreach ($nome in @("msedge", "chrome")) { foreach ($q in (Get-Process $nome -ErrorAction SilentlyContinue)) { if ($q.MainWindowTitle -like "$Titulo*" -and $q.MainWindowHandle -ne 0) { $achou = $q } } }
  if ($achou) { Write-Output (@{ hwnd = [long]$achou.MainWindowHandle; pid = $achou.Id; titulo = $achou.MainWindowTitle } | ConvertTo-Json -Compress) } else { Write-Output "{}" }
}
elseif ($Acao -eq "icone") {
  $h = [IntPtr]$Hwnd
  $resultado = @{}
  foreach ($par in @(@("grande", 1, -14), @("pequeno", 0, -34))) {   # WM_GETICON (ICON_BIG=1, ICON_SMALL=0) e o ícone da classe da janela
    $hi = [W]::SendMessage($h, 0x7F, [IntPtr]$par[1], [IntPtr]0)
    if ($hi -eq [IntPtr]::Zero) { $hi = [W]::GetClassLongPtr($h, $(if ($par[0] -eq "grande") { -14 } else { -34 })) }
    if ($hi -ne [IntPtr]::Zero) {
      $ic = [System.Drawing.Icon]::FromHandle($hi); $bmp = $ic.ToBitmap()
      $arq = $Saida -replace "\.png$", "-$($par[0]).png"; $bmp.Save($arq, [System.Drawing.Imaging.ImageFormat]::Png)
      $c = Cores $bmp
      $resultado[$par[0]] = @{ larg = $bmp.Width; alt = $bmp.Height; fundo = $c.fundo; menta = $c.menta; arquivo = $arq }
    } else { $resultado[$par[0]] = @{ erro = "sem ícone" } }
  }
  Write-Output ($resultado | ConvertTo-Json -Compress -Depth 4)
}
