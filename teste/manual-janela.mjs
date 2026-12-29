// TESTE MANUAL (abre janelas de verdade na tela por alguns segundos): dá duplo clique no Orion.exe de mentira e confere
//  1) a telinha de abertura some quando a janela do aplicativo aparece
//  2) o ícone que o Windows associa à janela do aplicativo (o da barra de tarefas e o ao lado do título) é o logo do Orion
// Uso: node teste/manual-janela.mjs
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const PORTA = 8785, EXE = path.resolve("Orion.exe"), PS1 = path.resolve("teste/janela.ps1");
const perfil = mkdtempSync(path.join(tmpdir(), "perfil-manual-"));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ps = (...args) => JSON.parse(execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, ...args], { encoding: "utf8" }).trim() || "{}");
const sair = () => new Promise(res => { const r = http.request({ host: "127.0.0.1", port: PORTA, path: "/sair", method: "POST", agent: false, headers: { "X-Tela": "1", "Content-Length": 2 } }, x => { x.resume(); x.on("end", res); }); r.on("error", res); r.write("{}"); r.end(); });

const env = { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_PERFIL: perfil }; delete env.TELESCOPIO_SEM_NAVEGADOR;
const t0 = Date.now();
const p = spawn(EXE, [], { env, stdio: "ignore" });
const saiu = new Promise(r => p.once("exit", c => r({ codigo: c, ms: Date.now() - t0 })));
try {
  let janela = {};
  for (let i = 0; i < 60 && !janela.hwnd; i++) { await espera(500); janela = ps("-Acao", "titulo", "-Titulo", "Orion"); }
  ok("a janela do aplicativo apareceu (Edge, título Orion)", !!janela.hwnd, JSON.stringify(janela));
  console.log("   janela apareceu depois de", ((Date.now() - t0) / 1000).toFixed(1), "s");
  const fim = await Promise.race([saiu, espera(10000).then(() => "demorou")]);
  ok("a telinha de abertura fecha depois que a janela aparece", fim !== "demorou" && fim.codigo === 0, JSON.stringify(fim));
  await espera(2500); // dá tempo de a página carregar e o Edge trocar o ícone pelo da página
  const ic = ps("-Acao", "icone", "-Hwnd", String(janela.hwnd), "-Saida", path.resolve("teste/icone-janela.png"));
  console.log("   ícones:", JSON.stringify(ic));
  const g = ic.grande ?? {}, pq = ic.pequeno ?? {};
  ok("o Windows tem um ícone grande para a janela (barra de tarefas)", g.larg > 0 && !g.erro, JSON.stringify(g));
  ok("o ícone grande é o logo do Orion (fundo azul-petróleo e telescópio verde-menta)", g.fundo > 40 && g.menta > 8, JSON.stringify(g));
  ok("o ícone pequeno (ao lado do título) também é o logo", pq.larg > 0 && pq.fundo > 8 && pq.menta >= 1, JSON.stringify(pq));
} finally {
  await sair(); try { p.kill(); } catch {}
  await espera(1500); try { rmSync(perfil, { recursive: true, force: true }); } catch {}
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
