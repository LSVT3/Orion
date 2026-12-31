# Ponte da câmera ASCOM (Windows PowerShell 5.1). O servidor conversa com este script por linhas JSON:
#   entrada: {"id":1,"cmd":"conectar|expor|pronto|abortar|salvar|sair", ...}
#   saída:   {"id":1,"ok":true,"r":{...}}  ou  {"id":1,"ok":false,"erro":"..."}
# Todas as chamadas COM acontecem nesta única thread (STA). Use -Falsa para testar sem câmera.
param([switch]$Falsa)
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8

Add-Type -TypeDefinition @"
using System;
using System.Globalization;
using System.IO;
using System.Text;

public static class Fits {
    static string Cartao(string chave, string valor) {
        return (chave.PadRight(8) + "= " + valor.PadLeft(20)).PadRight(80);
    }
    static string Num(double v) { return v.ToString("0.0###############", CultureInfo.InvariantCulture); }

    // imagem vem do ASCOM como imagem[x,y] (ou imagem[x,y,cor], usa o canal 1)
    public static void Escrever(object imagem, string caminho, double focal, double pixX, double pixY) {
        Array a = (Array)imagem;
        bool cor = a.Rank == 3;
        int x0 = a.GetLowerBound(0), y0 = a.GetLowerBound(1);
        int largura = a.GetLength(0), altura = a.GetLength(1);
        StringBuilder cab = new StringBuilder();
        cab.Append(Cartao("SIMPLE", "T")).Append(Cartao("BITPIX", "32")).Append(Cartao("NAXIS", "2"));
        cab.Append(Cartao("NAXIS1", largura.ToString())).Append(Cartao("NAXIS2", altura.ToString()));
        if (focal > 0) {
            cab.Append(Cartao("FOCALLEN", Num(focal))).Append(Cartao("XPIXSZ", Num(pixX))).Append(Cartao("YPIXSZ", Num(pixY)));
        }
        cab.Append("END".PadRight(80));
        byte[] cabecalho = Encoding.ASCII.GetBytes(cab.ToString());
        int pad = (2880 - cabecalho.Length % 2880) % 2880;
        int[,] rapido = (!cor && a.GetType() == typeof(int[,]) && x0 == 0 && y0 == 0) ? (int[,])a : null;
        long bytesDados = (long)largura * altura * 4;
        int padDados = (int)((2880 - bytesDados % 2880) % 2880);
        using (FileStream f = new FileStream(caminho, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
        {
            f.Write(cabecalho, 0, cabecalho.Length);
            for (int i = 0; i < pad; i++) f.WriteByte(32);
            byte[] linha = new byte[largura * 4];
            for (int y = 0; y < altura; y++) {
                for (int x = 0; x < largura; x++) {
                    int v;
                    if (rapido != null) v = rapido[x, y];
                    else if (cor) v = Convert.ToInt32(a.GetValue(x0 + x, y0 + y, a.GetLowerBound(2) + 1));
                    else v = Convert.ToInt32(a.GetValue(x0 + x, y0 + y));
                    linha[x * 4] = (byte)(v >> 24); linha[x * 4 + 1] = (byte)(v >> 16);
                    linha[x * 4 + 2] = (byte)(v >> 8); linha[x * 4 + 3] = (byte)v;
                }
                f.Write(linha, 0, linha.Length);
            }
            for (int i = 0; i < padDados; i++) f.WriteByte(0);
        }
    }
}

public class CameraFalsa {
    public string Name = "Camera falsa (teste)";
    public bool Connected;
    public int CameraXSize = 64, CameraYSize = 48, BinX = 1, BinY = 1, StartX, StartY, NumX, NumY;
    public double PixelSizeX = 3.76, PixelSizeY = 3.76;
    public int MaxBinX = 4, SensorType = 1;
    public string Description = "Camera falsa para testes";
    DateTime fim = DateTime.MinValue; bool abortada;
    public void StartExposure(double s, bool luz) { fim = DateTime.UtcNow.AddSeconds(s); abortada = false; }
    public bool ImageReady { get { return !abortada && DateTime.UtcNow >= fim; } }
    public void AbortExposure() { abortada = true; }
    public object ImageArray {
        get { int[,] a = new int[NumX, NumY]; for (int x = 0; x < NumX; x++) for (int y = 0; y < NumY; y++) a[x, y] = x * 100 + y; return a; }
    }
}
"@

$cam = $null
$bin = 1

function Responder($objeto) { [Console]::Out.WriteLine((ConvertTo-Json -InputObject $objeto -Compress -Depth 5)); [Console]::Out.Flush() }

while ($null -ne ($linha = [Console]::In.ReadLine())) {
    $id = $null
    try {
        $p = $linha | ConvertFrom-Json
        $id = $p.id
        $r = @{}
        switch ($p.cmd) {
            "conectar" {
                if ($Falsa) { $c = New-Object CameraFalsa }
                else {
                    try { $escolha = New-Object -ComObject "ASCOM.Utilities.Chooser" }
                    catch { throw "Instale a plataforma ASCOM e o driver ASCOM da camera" }
                    $escolha.DeviceType = "Camera"
                    $ident = $escolha.Choose("")
                    if (-not $ident) { throw "Nenhuma camera escolhida" }
                    $c = New-Object -ComObject $ident
                }
                $c.Connected = $true
                $cam = $c
                # informações da câmera (cada uma pode não existir em drivers antigos)
                $info = @{}
                foreach ($par in @(@("resX", "CameraXSize"), @("resY", "CameraYSize"), @("pixX", "PixelSizeX"), @("pixY", "PixelSizeY"), @("maxBin", "MaxBinX"), @("tipo", "SensorType"), @("descricao", "Description"))) {
                    try { $v = $cam.($par[1]); if ($null -ne $v) { $info[$par[0]] = $v } } catch { }
                }
                $r = @{ nome = [string]$cam.Name; info = $info }
            }
            "expor" {
                if ($null -eq $cam) { throw "Conecte a camera primeiro" }
                $bin = 2
                try { $cam.BinX = 2; $cam.BinY = 2 } catch { $bin = 1 }
                $cam.StartX = 0; $cam.StartY = 0
                $cam.NumX = [int][math]::Floor($cam.CameraXSize / $bin)
                $cam.NumY = [int][math]::Floor($cam.CameraYSize / $bin)
                $cam.StartExposure([double]$p.segundos, $true)
            }
            "pronto" {
                if ($null -eq $cam) { throw "Conecte a camera primeiro" }
                $r = @{ pronto = [bool]$cam.ImageReady }
            }
            "abortar" {
                if ($null -ne $cam) { try { $cam.AbortExposure() } catch { } }
            }
            "salvar" {
                if ($null -eq $cam) { throw "Conecte a camera primeiro" }
                $focal = 0.0; $px = 0.0; $py = 0.0
                if ($p.focal -and [double]$p.focal -gt 0) {
                    try { $px = [double]$cam.PixelSizeX * $bin; $py = [double]$cam.PixelSizeY * $bin; $focal = [double]$p.focal }
                    catch { $focal = 0.0 }
                }
                [Fits]::Escrever($cam.ImageArray, [string]$p.caminho, $focal, $px, $py)
            }
            "estado" {
                $ligada = $false
                try { $ligada = [bool]$cam.Connected; if ($ligada -and -not $Falsa) { [void]$cam.CameraState } } catch { $ligada = $false }
                $r = @{ ligada = $ligada }
            }
            "sair" { Responder @{ id = $id; ok = $true; r = @{} }; exit }
            default { throw "Comando desconhecido" }
        }
        Responder @{ id = $id; ok = $true; r = $r }
    }
    catch {
        Responder @{ id = $id; ok = $false; erro = $_.Exception.Message }
    }
}
