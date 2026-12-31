// Telinha de abertura do Orion.exe: aparece na hora, centralizada, SÓ com o logo (sem fundo, cantos transparentes), e some sozinha.
// Mostra uma janela de verdade na tela por alguns segundos. O navegador do aplicativo é suprimido (modo de teste).
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { existsSync, rmSync } from "node:fs";

const PORTA = 8786, EXE = path.resolve("Orion.exe"), PS1 = path.resolve("teste/janela.ps1");
const IMG = path.resolve("teste/splash-quadro.png"), checks = {};
try { rmSync(IMG, { force: true }); } catch {}
/* alfa (transparência) de alguns pontos da imagem da telinha */
const alfa = pts => execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Drawing; $b = New-Object System.Drawing.Bitmap '${IMG}'; ${pts.map(([x, y]) => `$b.GetPixel(${x},${y}).A`).join(",")}`], { encoding: "utf8" }).trim().split(/\s+/).map(Number);
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ps = (...args) => JSON.parse(execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, ...args], { encoding: "utf8" }).trim() || "{}");
const sair = () => new Promise(res => { const r = http.request({ host: "127.0.0.1", port: PORTA, path: "/sair", method: "POST", agent: false, headers: { "X-Tela": "1", "Content-Length": 2 } }, x => { x.resume(); x.on("end", res); }); r.on("error", res); r.write("{}"); r.end(); });

/* a telinha se fecha assim que acha uma janela "Orion" do Edge ou Chrome: com o programa aberto o teste não vale */
if (ps("-Acao", "titulo", "-Titulo", "Orion").hwnd) { console.log("FALHOU feche a janela do Orion (ou a aba com título começando em Orion) e rode de novo"); process.exit(1); }
const t0 = Date.now();
const p = spawn(EXE, [], { env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ORION_SPLASH_FORCAR: "5", ORION_SPLASH_SALVAR: IMG }, stdio: "ignore" });
const saiu = new Promise(r => p.once("exit", c => r({ codigo: c, ms: Date.now() - t0 })));
try {
  await espera(1800);
  const j = ps("-Acao", "captura", "-ProcessoId", String(p.pid), "-Saida", path.resolve("teste/splash.png"));
  ok("a telinha de abertura aparece (janela 'Orion' do próprio executável)", j.titulo === "Orion", JSON.stringify(j));
  ok("tem o tamanho certo (260 x 260, só o logo)", Math.abs(j.larg - 260) <= 2 && Math.abs(j.alt - 260) <= 2, `${j.larg}x${j.alt}`);
  ok("fica centralizada na área útil da tela", Math.abs(j.esq + j.larg / 2 - (j.telaX + j.telaLarg / 2)) <= 3 && Math.abs(j.topo + j.alt / 2 - (j.telaY + j.telaAlt / 2)) <= 3, JSON.stringify(j));
  ok("a imagem da telinha foi gravada", existsSync(IMG));
  const [canto, borda, centro] = existsSync(IMG) ? alfa([[2, 2], [258, 130], [130, 130]]) : [-1, -1, -1];
  ok("sem fundo: cantos e laterais da telinha são transparentes e o logo é opaco", canto === 0 && borda === 0 && centro === 255, `canto ${canto}, borda ${borda}, centro ${centro}`);
  const fim = await Promise.race([saiu, espera(12000).then(() => "demorou")]);
  ok("some sozinha e o lançador termina sem erro", fim !== "demorou" && fim.codigo === 0, JSON.stringify(fim));
  ok("o servidor continua rodando depois que a telinha some", await new Promise(res => { const r = http.get({ host: "127.0.0.1", port: PORTA, path: "/", agent: false }, x => { x.resume(); res(x.statusCode === 200); }); r.on("error", () => res(false)); }));
} finally { await sair(); try { p.kill(); } catch {} }
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
