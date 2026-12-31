// Lançador do Orion: inicia o servidor Node escondido (sem janela preta) e mostra uma telinha de abertura, que é SÓ o logo,
// sem fundo (janela com transparência por pixel), até a janela do aplicativo aparecer. O servidor abre a janela do aplicativo
// e se encerra sozinho quando ela é fechada.
//   TELESCOPIO_SEM_NAVEGADOR=1  : modo de teste, sem janela do aplicativo e sem telinha
//   ORION_SPLASH_FORCAR=N    : modo de teste, mostra a telinha por até N segundos mesmo sem janela do aplicativo
//   ORION_SPLASH_SALVAR=arq  : modo de teste, grava a imagem da telinha (com a transparência) nesse arquivo PNG
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class Abertura : Form
{
    [StructLayout(LayoutKind.Sequential)] struct Ponto { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Tamanho { public int Cx, Cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)] struct Mistura { public byte Operacao, Flags, Alfa, Formato; }
    [DllImport("user32.dll", SetLastError = true)] static extern bool UpdateLayeredWindow(IntPtr janela, IntPtr dcDestino, ref Ponto posicao, ref Tamanho tamanho, IntPtr dcOrigem, ref Ponto origem, int corChave, ref Mistura mistura, int flags);
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr janela);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr janela, IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr objeto);
    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr objeto);

    const int LADO = 260, LOGO = 220;
    readonly Process servidor;
    readonly int porta, limiteSeg;
    readonly Stopwatch relogio = Stopwatch.StartNew();
    readonly Timer timer = new Timer();
    readonly Bitmap quadro = new Bitmap(LADO, LADO, PixelFormat.Format32bppPArgb);
    int ticks = 0;
    bool servidorNoAr = false;
    long saindoDesde = -1;
    public int Codigo = 0;

    public Abertura(Process servidor, int porta, int limiteSeg)
    {
        this.servidor = servidor; this.porta = porta; this.limiteSeg = limiteSeg;
        Text = "Orion";
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false; TopMost = true;
        Size = new Size(LADO, LADO);
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        Location = new Point(area.X + (area.Width - LADO) / 2, area.Y + (area.Height - LADO) / 2);
        using (Graphics g = Graphics.FromImage(quadro))
        {
            g.Clear(Color.Transparent);
            g.SmoothingMode = SmoothingMode.AntiAlias; g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            Stream r = Assembly.GetExecutingAssembly().GetManifestResourceStream("logo.png");
            if (r != null) using (Bitmap logo = new Bitmap(r)) g.DrawImage(logo, (LADO - LOGO) / 2, (LADO - LOGO) / 2, LOGO, LOGO);
        }
        string salvar = Environment.GetEnvironmentVariable("ORION_SPLASH_SALVAR");
        if (!string.IsNullOrEmpty(salvar)) { try { quadro.Save(salvar, ImageFormat.Png); } catch { } }
        timer.Interval = 33; timer.Tick += Tique;
    }

    // janela "em camadas": o Windows usa o canal de transparência da imagem, então só o logo aparece
    protected override CreateParams CreateParams { get { CreateParams cp = base.CreateParams; cp.ExStyle |= 0x80000 /* WS_EX_LAYERED */ | 0x80 /* WS_EX_TOOLWINDOW */; return cp; } }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override void OnShown(EventArgs e) { base.OnShown(e); Desenhar(0); timer.Start(); }

    void Desenhar(byte alfa)
    {
        IntPtr tela = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(tela), hb = quadro.GetHbitmap(Color.FromArgb(0)), antigo = SelectObject(mem, hb);
        Ponto pos = new Ponto(); pos.X = Left; pos.Y = Top;
        Tamanho tam = new Tamanho(); tam.Cx = LADO; tam.Cy = LADO;
        Ponto orig = new Ponto();
        Mistura m = new Mistura(); m.Operacao = 0; m.Flags = 0; m.Alfa = alfa; m.Formato = 1; // AC_SRC_OVER, canal alfa da imagem
        UpdateLayeredWindow(Handle, tela, ref pos, ref tam, mem, ref orig, 0, ref m, 2);
        SelectObject(mem, antigo); DeleteObject(hb); DeleteDC(mem); ReleaseDC(IntPtr.Zero, tela);
    }

    static bool JanelaDoAppAberta()
    {
        foreach (string nome in new string[] { "msedge", "chrome" })
        {
            foreach (Process q in Process.GetProcessesByName(nome))
            {
                try { if (q.MainWindowTitle.StartsWith("Orion")) return true; } catch { } finally { q.Dispose(); }
            }
        }
        return false;
    }

    bool PortaAberta()
    {
        try
        {
            using (TcpClient c = new TcpClient())
            {
                IAsyncResult ar = c.BeginConnect("127.0.0.1", porta, null, null);
                return ar.AsyncWaitHandle.WaitOne(80) && c.Connected;
            }
        }
        catch { return false; }
    }

    void Tique(object o, EventArgs e)
    {
        ticks++;
        long t = relogio.ElapsedMilliseconds;
        if (saindoDesde < 0 && ticks % 8 == 0)
        {
            if (!servidorNoAr && PortaAberta()) servidorNoAr = true;
            if (servidor != null && servidor.HasExited && servidor.ExitCode != 0 && !servidorNoAr) { Codigo = 1; saindoDesde = t; }
            else if (servidorNoAr && JanelaDoAppAberta()) saindoDesde = t + 250;
            else if (t > limiteSeg * 1000L) saindoDesde = t;
        }
        double a;
        if (saindoDesde >= 0 && t >= saindoDesde)
        {
            double f = (t - saindoDesde) / 300.0;               // some devagar (fade-out)
            if (f >= 1) { timer.Stop(); Close(); return; }
            a = 255 * (1 - f);
        }
        else
        {
            double entra = Math.Min(1.0, t / 350.0);            // aparece devagar (fade-in)
            a = 255 * entra * (0.82 + 0.18 * Math.Sin(t / 260.0)); // e "respira" enquanto carrega
        }
        Desenhar((byte)Math.Max(0, Math.Min(255, a)));
    }
}

static class Orion
{
    static string AcharNode()
    {
        // o instalador traz o node.exe junto: ele vale mais que o do sistema
        string junto = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "node.exe");
        if (File.Exists(junto)) return junto;
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string pasta in path.Split(';'))
        {
            string p = pasta.Trim().Trim('"');
            try { if (p.Length > 0 && File.Exists(Path.Combine(p, "node.exe"))) return Path.Combine(p, "node.exe"); } catch { }
        }
        string[] fixos = {
            Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles") ?? "", "nodejs", "node.exe"),
            Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "", "nodejs", "node.exe"),
            Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? "", "Programs", "nodejs", "node.exe")
        };
        foreach (string f in fixos) { try { if (File.Exists(f)) return f; } catch { } }
        return null;
    }

    static void Aviso(string texto)
    {
        MessageBox.Show(texto, "Orion", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }

    static string Falha(string pasta)
    {
        return "O Orion não conseguiu iniciar.\n\nConfira se o Node.js é a versão 18 ou mais nova e veja os detalhes em:\n" +
               Path.Combine(pasta, "logs", "servidor.log");
    }

    [STAThread]
    static int Main()
    {
        string pasta = AppDomain.CurrentDomain.BaseDirectory;
        string servidor = Path.Combine(pasta, "servidor.cjs");
        if (!File.Exists(servidor)) { Aviso("Não encontrei o arquivo servidor.cjs ao lado do Orion.exe."); return 1; }
        string node = AcharNode();
        if (node == null)
        {
            Aviso("O Node.js não foi encontrado.\n\nInstale a versão LTS em https://nodejs.org e abra o Orion de novo.");
            return 1;
        }
        ProcessStartInfo psi = new ProcessStartInfo(node, "\"" + servidor + "\"");
        psi.WorkingDirectory = pasta;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        Process p = Process.Start(psi);

        bool semNavegador = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("TELESCOPIO_SEM_NAVEGADOR"));
        int forcar = 0; int.TryParse(Environment.GetEnvironmentVariable("ORION_SPLASH_FORCAR") ?? "", out forcar);
        if (semNavegador && forcar <= 0)
        {
            // modo de teste: sem telinha. Se o servidor cair logo ao iniciar, avisa onde olhar (se já estava rodando, ele só reabre a janela e sai com 0)
            if (p.WaitForExit(4000) && p.ExitCode != 0) { Aviso(Falha(pasta)); return 1; }
            return 0;
        }

        int porta = 8765; int.TryParse(Environment.GetEnvironmentVariable("TELESCOPIO_PORTA") ?? "", out porta);
        if (porta <= 0) porta = 8765;
        Application.EnableVisualStyles();
        Abertura a = new Abertura(p, porta, forcar > 0 ? forcar : 25);
        Application.Run(a);
        if (a.Codigo != 0) { Aviso(Falha(pasta)); return 1; }
        return 0;
    }
}
