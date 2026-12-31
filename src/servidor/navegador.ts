// Abre a tela numa janela de aplicativo (Edge ou Chrome em modo --app: sem barra de endereço nem abas).
// O USB (Web Serial) continua funcionando porque é o mesmo navegador. Sem Edge/Chrome, usa o navegador padrão.
// A janela usa um perfil só do Orion: assim o processo dela vive até a janela fechar e o servidor sabe quando encerrar.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CANDIDATOS = [
  ["Google", "Chrome", "Application", "chrome.exe"],
  ["Microsoft", "Edge", "Application", "msedge.exe"], /* reserva para quem não tem o Chrome */
];

export function acharNavegador(): string | null {
  const pastas = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA];
  for (const c of CANDIDATOS)
    for (const pasta of pastas) {
      const exe = pasta && path.join(pasta, ...c);
      if (exe && existsSync(exe)) return exe;
    }
  return null;
}

/** devolve o processo da janela (ou null se usou o navegador padrão). desanexar: não prende o programa a ela. */
export function abrirTela(url: string, desanexar = false): ChildProcess | null {
  const exe = acharNavegador();
  if (!exe) {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return null;
  }
  const perfil = process.env.TELESCOPIO_PERFIL || path.join(process.env.LOCALAPPDATA || tmpdir(), "OnStepBR", /chrome\.exe$/i.test(exe) ? "perfil-chrome" : "perfil");
  /* TELESCOPIO_NAVEGADOR_EXTRA: argumentos a mais (usado nos testes) */
  const extra = (process.env.TELESCOPIO_NAVEGADOR_EXTRA ?? "").split(" ").filter(Boolean);
  const filho = spawn(exe, [`--app=${url}`, "--window-size=1440,900", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${perfil}`, ...extra],
    { detached: desanexar, stdio: "ignore" });
  if (desanexar) filho.unref();
  return filho;
}
