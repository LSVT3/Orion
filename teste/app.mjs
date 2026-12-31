// O Orion como aplicativo (Electron): abre maximizado, mostra a tela, tem o USB, e fechar a janela encerra o servidor
// mandando o telescópio parar. Usa uma placa falsa por Wi-Fi.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { iniciarPlaca } from "./placa-falsa.mjs";

const PORTA = 8797, DEP = 9347;
const eletron = createRequire(import.meta.url)("electron");
const perfil = mkdtempSync(path.join(tmpdir(), "orion-app-"));
const espera = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0, total = 0;
const ok = (nome, cond, extra = "") => { total++; if (!cond) falhas++; console.log((cond ? "ok     " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const aguardar = async (f, ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { try { if (await f()) return true; } catch {} await espera(200); } return false; };
const noAr = async () => (await (await fetch(`http://127.0.0.1:${PORTA}/`)).text()).includes("<title>Orion</title>");

const placa = await iniciarPlaca();
const env = { ...process.env, TELESCOPIO_PORTA: String(PORTA), ORION_PERFIL: perfil, CLIMA_URL: "http://127.0.0.1:1/" };
delete env.ELECTRON_RUN_AS_NODE; delete env.TELESCOPIO_SEM_NAVEGADOR;
const abrir = () => spawn(eletron, ["app", `--remote-debugging-port=${DEP}`], { env, stdio: "ignore" });
const app = abrir();
let nav;
try {
  ok("o aplicativo ligou o servidor", await aguardar(noAr, 30000));
  let pag;
  await aguardar(async () => {
    nav ??= await puppeteer.connect({ browserURL: `http://127.0.0.1:${DEP}`, defaultViewport: null });
    pag = (await nav.pages()).find(p => p.url() === `http://127.0.0.1:${PORTA}/`);
    return !!pag;
  }, 30000);
  ok("abriu a janela na tela do Orion", !!pag);
  if (pag) {
    await pag.waitForFunction(() => document.readyState === "complete", { timeout: 8000 }).catch(() => {});
    ok("a tela carregou (título Orion)", (await pag.title()) === "Orion");
    ok("Web Serial (USB) disponível", await pag.evaluate(() => !!navigator.serial));
    ok("a janela abre maximizada", await aguardar(() => pag.evaluate(() => outerWidth >= screen.availWidth && outerHeight >= screen.availHeight - 8), 8000),
      JSON.stringify(await pag.evaluate(() => [outerWidth, outerHeight, screen.availWidth, screen.availHeight])));
  }
  const r = await (await fetch(`http://127.0.0.1:${PORTA}/wifi`, { method: "POST", headers: { "X-Tela": "1" }, body: JSON.stringify({ ip: "127.0.0.1", porta: String(placa.porta) }) })).json();
  ok("servidor conectado à placa falsa", !r.erro, JSON.stringify(r));

  const segunda = abrir();
  const codigo = await Promise.race([new Promise(f => segunda.on("exit", f)), espera(10000).then(() => "demorou")]);
  ok("abrir de novo não cria outra cópia", codigo === 0, String(codigo));
  if (codigo === "demorou") segunda.kill();

  const antes = placa.recebidos.length;
  const saiu = new Promise(f => app.on("exit", f));
  let erroFechar = "";
  if (pag) await pag.evaluate(() => setTimeout(() => window.close(), 100)).catch(e => { erroFechar = e.message; });
  ok("fechar a janela encerra o aplicativo", (await Promise.race([saiu, espera(20000).then(() => "demorou")])) !== "demorou", "pagina=" + !!pag + " " + erroFechar);
  ok("o servidor saiu junto", await aguardar(async () => { try { await noAr(); return false; } catch { return true; } }, 8000));
  ok("antes de sair, mandou o telescópio parar", placa.recebidos.slice(antes).some(c => c.cmd.startsWith(":Q")), JSON.stringify(placa.recebidos.slice(antes)));
} finally {
  app.kill();
  try { await fetch(`http://127.0.0.1:${PORTA}/sair`, { method: "POST", headers: { "X-Tela": "1" }, body: "{}" }); } catch {}
  placa.fechar?.();
  await espera(800);
  try { rmSync(perfil, { recursive: true, force: true }); } catch {}
}
console.log(falhas ? `\nFALHAS: ${falhas} de ${total}` : `\nTudo certo (${total} verificações).`);
process.exit(falhas ? 1 : 0);
