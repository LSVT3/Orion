# Gera lancador\OnStepBR.ico (um telescópio simples sobre fundo verde-petróleo). Rode só se quiser mudar o ícone.
Add-Type -AssemblyName System.Drawing
$tam = 256
$bmp = New-Object System.Drawing.Bitmap $tam, $tam
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = "AntiAlias"
$g.Clear([System.Drawing.Color]::Transparent)

# fundo arredondado
$fundo = New-Object System.Drawing.Drawing2D.GraphicsPath
$r = 56
$fundo.AddArc(0, 0, $r, $r, 180, 90); $fundo.AddArc($tam - $r - 1, 0, $r, $r, 270, 90)
$fundo.AddArc($tam - $r - 1, $tam - $r - 1, $r, $r, 0, 90); $fundo.AddArc(0, $tam - $r - 1, $r, $r, 90, 90); $fundo.CloseFigure()
$grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.Point]::new(0, 0)), ([System.Drawing.Point]::new(0, $tam)), ([System.Drawing.Color]::FromArgb(11, 61, 69)), ([System.Drawing.Color]::FromArgb(8, 42, 49))
$g.FillPath($grad, $fundo)

# montanhas
$montanha = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(16, 102, 92))
$g.FillPolygon($montanha, [System.Drawing.Point[]]@([System.Drawing.Point]::new(0, 215), [System.Drawing.Point]::new(70, 175), [System.Drawing.Point]::new(130, 205), [System.Drawing.Point]::new(190, 165), [System.Drawing.Point]::new($tam, 200), [System.Drawing.Point]::new($tam, $tam), [System.Drawing.Point]::new(0, $tam)))

# tripé
$perna = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(241, 255, 250)), 9
$perna.StartCap = "Round"; $perna.EndCap = "Round"
$g.DrawLine($perna, 128, 150, 90, 225); $g.DrawLine($perna, 128, 150, 166, 225); $g.DrawLine($perna, 128, 150, 128, 228)

# tubo do telescópio (inclinado)
$g.TranslateTransform(128, 120); $g.RotateTransform(-35)
$tubo = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(125, 240, 193))
$g.FillRectangle($tubo, -22, -62, 44, 120)
$borda = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(241, 255, 250))
$g.FillRectangle($borda, -26, -70, 52, 14)
$vermelho = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 132, 104))
$g.FillRectangle($vermelho, -12, 58, 24, 18)
$g.ResetTransform()

# grava o .ico com PNGs de vários tamanhos (mantém cores e transparência)
$tamanhos = 16, 32, 48, 256
$imagens = foreach ($t in $tamanhos) {
    $m = New-Object System.Drawing.Bitmap $t, $t
    $gm = [System.Drawing.Graphics]::FromImage($m)
    $gm.InterpolationMode = "HighQualityBicubic"; $gm.SmoothingMode = "AntiAlias"; $gm.PixelOffsetMode = "HighQuality"
    $gm.DrawImage($bmp, 0, 0, $t, $t); $gm.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $m.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    ,@($t, $ms.ToArray())
}
$saida = Join-Path $PSScriptRoot "OnStepBR.ico"
$fs = [System.IO.File]::Create($saida)
$w = New-Object System.IO.BinaryWriter $fs
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$imagens.Count)
$desloc = 6 + 16 * $imagens.Count
foreach ($im in $imagens) {
    $t = $im[0]; $dados = $im[1]
    $w.Write([byte]($t % 256)); $w.Write([byte]($t % 256)); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$dados.Length); $w.Write([uint32]$desloc)
    $desloc += $dados.Length
}
foreach ($im in $imagens) { $w.Write([byte[]]$im[1]) }
$w.Close()
Write-Output "Icone gerado: $saida"
