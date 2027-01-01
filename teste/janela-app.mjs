// Janela de aplicativo (Edge --app) e ciclo de vida do servidor. A janela roda invisível (headless); a placa é FALSA.
//  - abre a tela em modo aplicativo, com o USB (Web Serial) disponível
//  - abrir de novo com o servidor já rodando só reabre a janela
//  - fechar a janela encerra o servidor, mandando :Q# e :FQ# à placa antes
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import puppeteer from "puppeteer-core";
import { iniciarPlaca } from "./placa-falsa.mjs";

const PORTA = 8798, DEP1 = 9333, DEP2 = 9334;
const perfil1 = mkdtempSync(path.join(tmpdir(), "perfil-app1-")), perfil2 = mkdtempSync(path.join(tmpdir(), "perfil-app2-"));
const LOG = path.resolve("logs", "servidor.log");
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const post = (caminho, corpo = "{}") => fetch(`http://127.0.0.1:${PORTA}${caminho}`, { method: "POST", headers: { "X-Tela": "1" }, body: corpo }).then(r => r.json());
const paginas = async porta => { try { return (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).filter(p => p.type === "page"); } catch { return []; } };
const aguardar = async (cond, ms) => { for (let t = 0; t < ms; t += 250) { if (await cond()) return true; await espera(250); } return false; };
const saiu = p => new Promise(r => { if (p.exitCode !== null) r(p.exitCode); else p.once("exit", c => r(c)); });

/* quando o servidor não sai: o que ele registrou e quais processos da janela continuam abertos */
const diagnostico = () => "log: " + (existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split(/\r?\n/).slice(-4).join(" ; ") : "sem log")
  + " | abertos: " + execFileSync("powershell", ["-NoProfile", "-Command", "@(Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'chrome.exe' -or $_.Name -eq 'msedge.exe') -and $_.CommandLine -like '*perfil-app1*' } | ForEach-Object { if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { 'principal' } }) -join ','"], { encoding: "utf8" }).trim();
const placa = await iniciarPlaca();
const baseEnv = { ...process.env, TELESCOPIO_PORTA: String(PORTA) };
delete baseEnv.TELESCOPIO_SEM_NAVEGADOR;
const iniciar = (dep, perfil) => spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...baseEnv, TELESCOPIO_PERFIL: perfil, TELESCOPIO_NAVEGADOR_EXTRA: `--headless=new --remote-debugging-port=${dep}` } });
const srv = iniciar(DEP1, perfil1);
let nav1, nav2, srv2;
try {
  // --- abre a janela ---
  ok("o servidor abriu uma janela do navegador", await aguardar(async () => (await paginas(DEP1)).length > 0, 45000),
    "saiu=" + srv.exitCode + " log: " + (existsSync(LOG) ? readFileSync(LOG, "utf8").trim().split(/\r?\n/).slice(-3).join(" ; ") : "sem log") + " processo: " + execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*--app=http*' } | Select-Object -First 1).CommandLine"], { encoding: "utf8" }).slice(0, 300));
  ok("a janela aponta para a tela", (await paginas(DEP1)).some(p => p.url === `http://127.0.0.1:${PORTA}/`));
  nav1 = await puppeteer.connect({ browserURL: `http://127.0.0.1:${DEP1}` });
  let pag;
  for (let i = 0; i < 20 && !pag; i++) { pag = (await nav1.pages()).find(p => p.url().startsWith("http://127.0.0.1:" + PORTA)); if (!pag) await espera(250); }
  if (pag) await pag.waitForFunction(() => document.readyState === "complete", { timeout: 8000 }).catch(() => {});
  ok("a tela carregou (título Orion)", pag && (await pag.title()) === "Orion");
  ok("Web Serial (USB) disponível nessa janela", pag && (await pag.evaluate(() => !!navigator.serial)));
  const consulta = "(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' or Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*--app=http://127.0.0.1:" + PORTA + "*' } | Select-Object -First 1).CommandLine";
  const linha = execFileSync("powershell", ["-NoProfile", "-Command", consulta], { encoding: "utf8" });
  ok("aberto em modo aplicativo (--app, sem abas) e com perfil próprio", linha.includes(`--app=http://127.0.0.1:${PORTA}`) && linha.includes("--user-data-dir="), linha.slice(0, 200));

  // --- conecta na placa falsa por Wi-Fi e espera passar o prazo de "entrega a outra instância" ---
  const r = await post("/wifi", JSON.stringify({ ip: "127.0.0.1", porta: String(placa.porta) }));
  ok("servidor conectado à placa falsa", !r.erro, JSON.stringify(r));
  await espera(3500);
  ok("servidor continua no ar com a janela aberta", srv.exitCode === null);

  // --- abrir de novo: não sobe outro servidor, só reabre a janela ---
  srv2 = iniciar(DEP2, perfil2);
  const codigo2 = await Promise.race([saiu(srv2), espera(40000).then(() => "demorou")]);
  ok("segunda abertura só reabre a janela e sai (código 0)", codigo2 === 0, String(codigo2));
  ok("a segunda janela abriu na mesma tela", await aguardar(async () => (await paginas(DEP2)).some(p => p.url === `http://127.0.0.1:${PORTA}/`), 15000));
  ok("primeiro servidor não foi derrubado", srv.exitCode === null);
  try { nav2 = await puppeteer.connect({ browserURL: `http://127.0.0.1:${DEP2}` }); await nav2.close(); } catch {}
  await espera(1500);
  ok("fechar a segunda janela não encerra o servidor", srv.exitCode === null);

  // --- fechar a janela encerra o servidor e manda parar ---
  const antes = placa.recebidos.length;
  await nav1.close(); nav1 = null;
  const codigo1 = await Promise.race([saiu(srv), espera(40000).then(() => "demorou")]);
  ok("fechar a janela encerra o servidor", codigo1 === 0, String(codigo1) + " | " + diagnostico());
  const cmds = placa.recebidos.slice(antes).map(x => x.cmd);
  ok("ao encerrar manda :Q# e :FQ# para a placa", cmds.includes(":Q#") && cmds.includes(":FQ#"), cmds.join(" "));
  const log = existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
  ok("registro em logs/servidor.log", /iniciado na porta 8798/.test(log) && /janela do aplicativo fechada/.test(log) && /ja estava rodando/.test(log), log.slice(-300));
} finally {
  try { await nav1?.close(); } catch {}
  srv.kill(); srv2?.kill(); placa.fechar();
  await espera(800);
  for (const d of [perfil1, perfil2]) try { rmSync(d, { recursive: true, force: true }); } catch {}
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
