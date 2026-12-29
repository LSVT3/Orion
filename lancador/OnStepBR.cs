// Lançador do OnStepBR: inicia o servidor Node escondido (sem janela preta) e sai.
// O servidor abre a janela do aplicativo e se encerra sozinho quando ela é fechada.
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class OnStepBR
{
    static string AcharNode()
    {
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
        MessageBox.Show(texto, "OnStepBR", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }

    [STAThread]
    static int Main()
    {
        string pasta = AppDomain.CurrentDomain.BaseDirectory;
        string servidor = Path.Combine(pasta, "servidor.cjs");
        if (!File.Exists(servidor)) { Aviso("Não encontrei o arquivo servidor.cjs ao lado do OnStepBR.exe."); return 1; }
        string node = AcharNode();
        if (node == null)
        {
            Aviso("O Node.js não foi encontrado.\n\nInstale a versão LTS em https://nodejs.org e abra o OnStepBR de novo.");
            return 1;
        }
        ProcessStartInfo psi = new ProcessStartInfo(node, "\"" + servidor + "\"");
        psi.WorkingDirectory = pasta;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        Process p = Process.Start(psi);
        // se o servidor cair logo ao iniciar, avisa onde olhar (se já estava rodando, ele só reabre a janela e sai com 0)
        if (p.WaitForExit(4000) && p.ExitCode != 0)
        {
            Aviso("O OnStepBR não conseguiu iniciar.\n\nConfira se o Node.js é a versão 18 ou mais nova e veja os detalhes em:\n" +
                  Path.Combine(pasta, "logs", "servidor.log"));
            return 1;
        }
        return 0;
    }
}
