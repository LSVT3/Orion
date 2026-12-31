// Mapa do céu: o telescópio vira um quadro branco do tamanho do campo de visão da câmera (câmera falsa de teste). Simulação, sem equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", PORTA = 8770;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", TELESCOPIO_CAMERA_FALSA: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1500, height: 1000 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; }
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.reload();
  await pag.click('[data-aba="conexao"]'); await pag.select("#placa-tipo", "sim"); await pag.click("#placa-ligar"); await espera(1200);
  await pag.click("#camconectar"); await pag.waitForFunction(() => document.getElementById("camnome").textContent.startsWith("Conectada"), { timeout: 90000 });
  const focal = v => pag.$eval("#tfocal", (e, x) => { e.value = x; e.dispatchEvent(new Event("input")); }, v);
  await focal("");
  await pag.click('[data-aba="ceu"]'); await espera(1500);
  ok("sem distância focal não há quadro de campo (só um quadradinho de aviso)", (await pag.evaluate(() => window.__campoNoMapa)) === null);
  await focal("10"); // câmera falsa: 64 × 48 px de 3,76 µm
  await pag.waitForFunction(() => window.__campoNoMapa !== null, { timeout: 90000 });
  const c = await pag.evaluate(() => window.__campoNoMapa);
  ok("com a focal e a câmera, o quadro tem o campo certo: cerca de 1,4° × 1,0°", Math.abs(c.larg - 1.38) < 0.06 && Math.abs(c.alt - 1.03) < 0.06, JSON.stringify(c));
  ok("o quadro no mapa tem a proporção do sensor (4:3)", Math.abs(c.lado1 / c.lado2 - 4 / 3) < 0.12, JSON.stringify(c));
  await focal("2000"); await pag.waitForFunction(() => window.__campoNoMapa && window.__campoNoMapa.larg < 0.2, { timeout: 90000 });
  const c2 = await pag.evaluate(() => window.__campoNoMapa);
  ok("com focal maior o campo encolhe (e o quadro também)", c2.larg < 0.1 && c2.lado1 < c.lado1, JSON.stringify([c2, c]));
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally { await nav.close(); srv.kill(); }
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
