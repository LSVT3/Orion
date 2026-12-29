// O servidor abre a tela em janela de aplicativo (Edge --app). Aqui roda invisível (headless) só para conferir.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";

const PORTA = 8798, DEPURACAO = 9333;
const perfil = mkdtempSync(path.join(tmpdir(), "perfil-app-"));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));

const env = { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_NAVEGADOR_EXTRA: `--headless=new --remote-debugging-port=${DEPURACAO} --user-data-dir=${perfil}` };
delete env.TELESCOPIO_SEM_NAVEGADOR;
const srv = spawn("node", ["servidor.cjs"], { env, stdio: "ignore" });
let navegador;
try {
  let paginas = [];
  for (let i = 0; i < 30 && !paginas.length; i++) {
    await espera(500);
    try { paginas = (await (await fetch(`http://127.0.0.1:${DEPURACAO}/json`)).json()).filter(p => p.type === "page"); } catch {}
  }
  ok("o servidor abriu uma janela do navegador", paginas.length > 0);
  ok("a janela aponta para a tela", paginas.some(p => p.url === `http://127.0.0.1:${PORTA}/`), JSON.stringify(paginas.map(p => p.url)));
  navegador = await puppeteer.connect({ browserURL: `http://127.0.0.1:${DEPURACAO}` });
  let pag;
  for (let i = 0; i < 20 && !pag; i++) { pag = (await navegador.pages()).find(p => p.url().startsWith("http://127.0.0.1:" + PORTA)); if (!pag) await espera(250); }
  if (pag) await pag.waitForFunction(() => document.readyState === "complete", { timeout: 8000 }).catch(() => {});
  ok("a tela carregou (título)", pag && (await pag.title()) === "Meu Telescópio");
  ok("Web Serial (USB) disponível nessa janela", pag && (await pag.evaluate(() => !!navigator.serial)));
  const consulta = "(Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*--app=http://127.0.0.1:" + PORTA + "*' } | Select-Object -First 1).CommandLine";
  const linhas = execFileSync("powershell", ["-NoProfile", "-Command", consulta], { encoding: "utf8" });
  ok("aberto em modo aplicativo (--app, sem abas)", linhas.includes(`--app=http://127.0.0.1:${PORTA}`), linhas.slice(0, 200));
} finally {
  try { await navegador?.close(); } catch {}
  srv.kill();
  await espera(800);
  try { rmSync(perfil, { recursive: true, force: true }); } catch {}
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
