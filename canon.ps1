# Ponte para cameras Canon EOS pelo SDK da Canon (EDSDK.dll), sem ASCOM. Mesmo protocolo do camera.ps1:
#   entrada: {"id":1,"cmd":"conectar|expor|pronto|abortar|salvar|sair", ...}
#   saída:   {"id":1,"ok":true,"r":{...}}  ou  {"id":1,"ok":false,"erro":"..."}
# A foto é um JPEG grande, baixado direto para o computador (não usa o cartão). Use -Falsa para testar sem câmera.
param([switch]$Falsa, [string]$Dll = "")
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
Add-Type -AssemblyName System.Drawing, System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class Canon {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DeviceInfo {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string porta;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string nome;
        public uint subTipo; public uint reservado;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct ItemInfo {
        public ulong tamanho; public int pasta; public uint grupo; public uint opcao;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string nome;
        public uint formato; public uint data;
    }
    [StructLayout(LayoutKind.Sequential)]
    public struct Capacidade { public int clusters; public int bytesPorSetor; public int reiniciar; }
    [StructLayout(LayoutKind.Sequential)]
    public struct Opcoes { public int forma; public int acesso; public int n; [MarshalAs(UnmanagedType.ByValArray, SizeConst = 128)] public int[] valores; }

    public delegate uint Evento(uint evento, IntPtr objeto, IntPtr contexto);

    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern bool SetDllDirectory(string pasta);
    [DllImport("EDSDK.dll")] static extern uint EdsInitializeSDK();
    [DllImport("EDSDK.dll")] static extern uint EdsTerminateSDK();
    [DllImport("EDSDK.dll")] static extern uint EdsGetCameraList(out IntPtr lista);
    [DllImport("EDSDK.dll")] static extern uint EdsGetChildCount(IntPtr r, out int n);
    [DllImport("EDSDK.dll")] static extern uint EdsGetChildAtIndex(IntPtr r, int i, out IntPtr filho);
    [DllImport("EDSDK.dll")] static extern uint EdsGetDeviceInfo(IntPtr camera, out DeviceInfo info);
    [DllImport("EDSDK.dll")] static extern uint EdsRelease(IntPtr r);
    [DllImport("EDSDK.dll")] static extern uint EdsOpenSession(IntPtr camera);
    [DllImport("EDSDK.dll")] static extern uint EdsCloseSession(IntPtr camera);
    [DllImport("EDSDK.dll")] static extern uint EdsGetPropertyData(IntPtr r, uint prop, int param, int tamanho, out int valor);
    [DllImport("EDSDK.dll")] static extern uint EdsSetPropertyData(IntPtr r, uint prop, int param, int tamanho, ref int valor);
    [DllImport("EDSDK.dll")] static extern uint EdsGetPropertyDesc(IntPtr r, uint prop, out Opcoes opcoes);
    [DllImport("EDSDK.dll")] static extern uint EdsSetCapacity(IntPtr camera, Capacidade c);
    [DllImport("EDSDK.dll")] static extern uint EdsSendCommand(IntPtr camera, uint comando, int param);
    [DllImport("EDSDK.dll")] static extern uint EdsSetObjectEventHandler(IntPtr camera, uint evento, Evento h, IntPtr contexto);
    [DllImport("EDSDK.dll")] static extern uint EdsGetEvent();
    [DllImport("EDSDK.dll")] static extern uint EdsGetDirectoryItemInfo(IntPtr item, out ItemInfo info);
    [DllImport("EDSDK.dll", CharSet = CharSet.Ansi)] static extern uint EdsCreateFileStream(string caminho, int criacao, int acesso, out IntPtr fluxo);
    [DllImport("EDSDK.dll")] static extern uint EdsDownload(IntPtr item, ulong tamanho, IntPtr fluxo);
    [DllImport("EDSDK.dll")] static extern uint EdsDownloadComplete(IntPtr item);
    [DllImport("EDSDK.dll")] static extern uint EdsDownloadCancel(IntPtr item);

    const uint SALVAR_EM = 0x0B, QUALIDADE = 0x100, ISO = 0x402, TV = 0x406, DISPARO = 0x401;
    static int disparoAntes = 0; /* temporizador ou continuo: volta como estava ao desconectar */
    const uint APERTAR = 4, PEDIU_TRANSFERENCIA = 0x208, TODOS = 0x200;
    const int SOLTO = 0, APERTADO_SEM_AF = 0x10003, BULB = 0x0C, JPEG_GRANDE = 0x0013ff0f;

    static IntPtr camera = IntPtr.Zero, item = IntPtr.Zero;
    static bool iniciado = false;
    static Evento guardado; /* o coletor de lixo não pode levar o delegate enquanto o SDK o usa */

    static void Conferir(uint e, string oque) {
        if (e == 0) return;
        string motivo = e == 0x81 ? "camera ocupada" : e == 0x8D01 ? "nao conseguiu focar" : e == 0xC0 || e == 0x2003 ? "a camera nao esta respondendo" : "erro 0x" + e.ToString("X");
        throw new Exception("Canon: " + oque + " (" + motivo + ")");
    }
    static uint Tentar(Func<uint> f) { /* a camera as vezes responde "ocupada" por um instante */
        uint e = 0;
        for (int i = 0; i < 20; i++) { e = f(); if (e != 0x81) return e; Thread.Sleep(100); EdsGetEvent(); }
        return e;
    }

    static uint AoReceber(uint evento, IntPtr objeto, IntPtr contexto) {
        if (evento == PEDIU_TRANSFERENCIA) { if (item != IntPtr.Zero) EdsRelease(item); item = objeto; }
        else if (objeto != IntPtr.Zero) EdsRelease(objeto);
        return 0;
    }

    /* abre a primeira Canon ligada e devolve o nome; "" se nao houver nenhuma */
    public static string Conectar() {
        Fechar();
        Conferir(EdsInitializeSDK(), "iniciar o SDK"); iniciado = true;
        IntPtr lista; Conferir(EdsGetCameraList(out lista), "listar cameras");
        int n; Conferir(EdsGetChildCount(lista, out n), "contar cameras");
        if (n == 0) { EdsRelease(lista); Fechar(); return ""; }
        IntPtr c; Conferir(EdsGetChildAtIndex(lista, 0, out c), "pegar a camera"); EdsRelease(lista);
        DeviceInfo info; Conferir(EdsGetDeviceInfo(c, out info), "ler a camera");
        Conferir(EdsOpenSession(c), "abrir a camera. Feche o EOS Utility, o Lightroom e o NINA");
        camera = c;
        guardado = new Evento(AoReceber);
        Conferir(EdsSetObjectEventHandler(camera, TODOS, guardado, IntPtr.Zero), "ouvir a camera");
        int host = 2; /* salvar no computador */
        Conferir(Tentar(() => EdsSetPropertyData(camera, SALVAR_EM, 0, 4, ref host)), "salvar no computador");
        Capacidade cap = new Capacidade(); cap.clusters = 0x7FFFFFFF; cap.bytesPorSetor = 0x1000; cap.reiniciar = 1;
        Conferir(Tentar(() => EdsSetCapacity(camera, cap)), "informar o espaco livre");
        if (EdsGetPropertyData(camera, DISPARO, 0, 4, out disparoAntes) != 0) disparoAntes = 0;
        return info.nome;
    }

    public static int[] Valores(uint prop) {
        Opcoes o; if (EdsGetPropertyDesc(camera, prop, out o) != 0) return new int[0];
        int[] r = new int[o.n]; Array.Copy(o.valores, r, o.n); return r;
    }
    public static int[] Velocidades() { return Valores(TV); }
    public static int Ler(uint prop) { int v; Conferir(EdsGetPropertyData(camera, prop, 0, 4, out v), "ler ajuste"); return v; }
    public static int Modo() { int v; return EdsGetPropertyData(camera, 0x400, 0, 4, out v) == 0 ? v : -1; } /* 3 = M */

    /* tv = codigo da velocidade (0x0C = bulb); iso = codigo (0 = nao mexer) */
    public static void Disparar(int tv, int iso) {
        if (camera == IntPtr.Zero) throw new Exception("Conecte a camera primeiro");
        if (item != IntPtr.Zero) { EdsDownloadCancel(item); EdsRelease(item); item = IntPtr.Zero; }
        int unica = 0; /* com o temporizador de 10 s ligado a foto atrasa: usa disparo unico */
        Tentar(() => EdsSetPropertyData(camera, DISPARO, 0, 4, ref unica));
        int q = JPEG_GRANDE;
        Conferir(Tentar(() => EdsSetPropertyData(camera, QUALIDADE, 0, 4, ref q)), "pedir JPEG");
        if (iso > 0) Conferir(Tentar(() => EdsSetPropertyData(camera, ISO, 0, 4, ref iso)), "ajustar o ISO");
        Conferir(Tentar(() => EdsSetPropertyData(camera, TV, 0, 4, ref tv)), "ajustar o tempo. Deixe o seletor da camera em M");
        Conferir(Tentar(() => EdsSendCommand(camera, APERTAR, APERTADO_SEM_AF)), "disparar");
        if (tv != BULB) Soltar();
    }
    public static void Soltar() { if (camera != IntPtr.Zero) Tentar(() => EdsSendCommand(camera, APERTAR, SOLTO)); }
    public static bool Presente() { IntPtr lista; if (EdsGetCameraList(out lista) != 0) return false; int n; uint e = EdsGetChildCount(lista, out n); EdsRelease(lista); return e == 0 && n > 0; }
    public static bool Pronto() { EdsGetEvent(); return item != IntPtr.Zero; }

    public static void Salvar(string caminho) {
        if (item == IntPtr.Zero) throw new Exception("Canon: nenhuma foto para baixar");
        ItemInfo info; Conferir(EdsGetDirectoryItemInfo(item, out info), "ler a foto");
        IntPtr fluxo; Conferir(EdsCreateFileStream(caminho, 1, 2, out fluxo), "criar o arquivo");
        try { Conferir(EdsDownload(item, info.tamanho, fluxo), "baixar a foto"); Conferir(EdsDownloadComplete(item), "terminar o download"); }
        finally { EdsRelease(fluxo); EdsRelease(item); item = IntPtr.Zero; }
    }

    public static void Fechar() {
        if (camera != IntPtr.Zero && disparoAntes != 0) { EdsSetPropertyData(camera, DISPARO, 0, 4, ref disparoAntes); disparoAntes = 0; }
        if (camera != IntPtr.Zero) { EdsCloseSession(camera); EdsRelease(camera); camera = IntPtr.Zero; }
        item = IntPtr.Zero;
        if (iniciado) { EdsTerminateSDK(); iniciado = false; }
    }
}
"@

# tempos (segundos) de cada código de velocidade do SDK, de 30 s a 1/125
$TEMPOS = @{ 0x10 = 30; 0x13 = 25; 0x14 = 20; 0x15 = 20; 0x18 = 15; 0x1B = 13; 0x1C = 10; 0x1D = 10; 0x20 = 8; 0x23 = 6; 0x24 = 6; 0x25 = 5; 0x28 = 4; 0x2B = 3.2; 0x2C = 3;
    0x2D = 2.5; 0x30 = 2; 0x33 = 1.6; 0x34 = 1.5; 0x35 = 1.3; 0x38 = 1; 0x3B = 0.8; 0x3C = 0.7; 0x3D = 0.6; 0x40 = 0.5; 0x43 = 0.4; 0x44 = 0.3; 0x45 = 0.3; 0x48 = 0.25; 0x50 = 0.125; 0x58 = 0.0667; 0x60 = 0.0333; 0x68 = 0.0167; 0x70 = 0.008 }
$ISOS = @{ 100 = 0x48; 200 = 0x50; 400 = 0x58; 800 = 0x60; 1600 = 0x68; 3200 = 0x70; 6400 = 0x78 }
# resolução e tamanho do pixel (µm) por modelo: o SDK não informa
$SENSORES = @(
    @("600D|T3i|X5", 5184, 3456, 4.3), @("550D|T2i|X4", 5184, 3456, 4.3), @("650D|T4i|X6|700D|T5i|X7", 5184, 3456, 4.3), @("60D", 5184, 3456, 4.3),
    @("1100D|T3$|X50", 4272, 2848, 5.19), @("1200D|T5$|1300D|T6$", 5184, 3456, 4.3), @("500D|T1i|X3", 4752, 3168, 4.7), @("450D|XSi|X2", 4272, 2848, 5.19)
)

$conectada = $false
$fimBulb = $null
$fimFalso = $null

function Responder($objeto) { [Console]::Out.WriteLine((ConvertTo-Json -InputObject $objeto -Compress -Depth 5)); [Console]::Out.Flush() }

# reduz o JPEG para a prévia da tela (lado maior de 1000 px)
function Reduzir($origem, $destino) {
    $img = [System.Drawing.Image]::FromFile($origem)
    try {
        $k = [math]::Min(1.0, 1000.0 / [math]::Max($img.Width, $img.Height))
        $mini = New-Object System.Drawing.Bitmap($img, [int]($img.Width * $k), [int]($img.Height * $k))
        try { $mini.Save($destino, [System.Drawing.Imaging.ImageFormat]::Jpeg) } finally { $mini.Dispose() }
    } finally { $img.Dispose() }
}

try {
while ($null -ne ($linha = [Console]::In.ReadLine())) {
    $id = $null
    try {
        $p = $linha | ConvertFrom-Json
        $id = $p.id
        $r = @{}
        switch ($p.cmd) {
            "conectar" {
                if ($Falsa) { $nome = "Canon EOS REBEL T3i (falsa)" }
                else {
                    if (-not $Dll -or -not (Test-Path -LiteralPath $Dll)) { throw "sem-sdk" }
                    [Canon]::SetDllDirectory((Split-Path -Parent $Dll)) | Out-Null
                    $nome = [Canon]::Conectar()
                    if (-not $nome) { throw "sem-canon" }
                }
                $conectada = $true
                $info = @{ tipo = 2; descricao = "Canon direta, sem ASCOM" }
                foreach ($s in $SENSORES) { if ($nome -match $s[0]) { $info.resX = $s[1]; $info.resY = $s[2]; $info.pixX = $s[3]; $info.pixY = $s[3]; break } }
                $r = @{ nome = $nome; info = $info }
            }
            "expor" {
                if (-not $conectada) { throw "Conecte a camera primeiro" }
                $seg = [double]$p.segundos
                if ($Falsa) { $fimFalso = [DateTime]::UtcNow.AddSeconds($seg) }
                else {
                    $iso = 0; if ($p.iso -and $ISOS.ContainsKey([int]$p.iso)) { $iso = $ISOS[[int]$p.iso] }
                    $fimBulb = $null
                    if ($seg -gt 30) { $tv = 0x0C; $usado = $seg }
                    else {
                        $tv = 0; $melhor = [double]::MaxValue
                        foreach ($c in [Canon]::Velocidades()) {
                            if ($TEMPOS.ContainsKey([int]$c)) { $d = [math]::Abs([math]::Log($TEMPOS[[int]$c] / $seg)); if ($d -lt $melhor) { $melhor = $d; $tv = [int]$c } }
                        }
                        if ($tv -eq 0) { throw "Canon: nao deu para ajustar o tempo. Deixe o seletor da camera em M" }
                        $usado = $TEMPOS[$tv]
                    }
                    [Canon]::Disparar($tv, $iso)
                    if ($tv -eq 0x0C) { $fimBulb = [DateTime]::UtcNow.AddSeconds($seg) }
                    $r = @{ segundos = $usado }
                }
            }
            "pronto" {
                if ($Falsa) { $ok = [DateTime]::UtcNow -ge $fimFalso }
                else {
                    if ($null -ne $fimBulb -and [DateTime]::UtcNow -ge $fimBulb) { [Canon]::Soltar(); $fimBulb = $null }
                    [System.Windows.Forms.Application]::DoEvents() # o aviso de foto nova chega pela fila de mensagens do Windows
                    $ok = [Canon]::Pronto()
                }
                $r = @{ pronto = [bool]$ok }
            }
            "abortar" { if (-not $Falsa) { [Canon]::Soltar() }; $fimBulb = $null }
            "salvar" {
                if ($Falsa) {
                    $b = New-Object System.Drawing.Bitmap(960, 640); $g = [System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::FromArgb(5, 8, 12))
                    $rnd = New-Object System.Random; $g.SmoothingMode = "AntiAlias" # campo de estrelas de mentira, para a prévia ter o que mostrar
                    foreach ($i in 1..260) { $d = [Math]::Pow($rnd.NextDouble(), 4) * 6 + 1; $c = 90 + $rnd.Next(166); $br = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($c, $c, $c)); $g.FillEllipse($br, [single]$rnd.Next(960), [single]$rnd.Next(640), [single]$d, [single]$d); $br.Dispose() }
                    $g.Dispose(); $b.Save([string]$p.caminho, [System.Drawing.Imaging.ImageFormat]::Jpeg); $b.Dispose()
                } else { [Canon]::Salvar([string]$p.caminho) }
                Reduzir ([string]$p.caminho) ([string]$p.previa)
            }
            "estado" { $r = @{ ligada = [bool]($conectada -and ($Falsa -or [Canon]::Presente())) } }
            "sair" { Responder @{ id = $id; ok = $true; r = @{} }; return }
            default { throw "Comando desconhecido" }
        }
        Responder @{ id = $id; ok = $true; r = $r }
    }
    catch {
        $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
        Responder @{ id = $id; ok = $false; erro = $e.Message }
    }
}
}
finally { if (-not $Falsa) { try { [Canon]::Fechar() } catch { } } }
