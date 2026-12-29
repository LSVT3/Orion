// Abre a tela numa janela de aplicativo (Edge ou Chrome em modo --app: sem barra de endereço nem abas).
// O USB (Web Serial) continua funcionando porque é o mesmo navegador. Sem Edge/Chrome, usa o navegador padrão.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const CANDIDATOS = [
  ["Microsoft", "Edge", "Application", "msedge.exe"],
  ["Google", "Chrome", "Application", "chrome.exe"],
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

export function abrirTela(url: string) {
  const exe = acharNavegador();
  if (exe) {
    /* TELESCOPIO_NAVEGADOR_EXTRA: argumentos a mais (usado nos testes) */
    const extra = (process.env.TELESCOPIO_NAVEGADOR_EXTRA ?? "").split(" ").filter(Boolean);
    spawn(exe, [`--app=${url}`, "--window-size=1440,900", ...extra], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  }
}
