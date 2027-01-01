// Faixa de aviso quando a placa (Wi-Fi falsa) ou a câmera (Dummy) perdem a conexão.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { iniciarPlaca } from "./placa-falsa.mjs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8795;
const espera = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0, total = 0;
const ok = (nome, cond, extra = "") => { total++; if (!cond) falhas++; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const placa = await iniciarPlaca();
const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1500, height: 900 });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  let semCamera = false;
  await pag.setRequestInterception(true);
  pag.on("request", r => (semCamera && r.url().endsWith("/camera/estado") ? r.respond({ status: 200, contentType: "application/json", body: '{"ligada":false}' }) : r.continue()));
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; window.__sons = []; });
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await espera(2500);
  const clicar = sel => pag.$eval(sel, e => e.click());
  const faixa = () => pag.$eval("#aviso-queda", e => (e.hidden ? "" : e.textContent));
  const aguardar = async (f, ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { if (await f()) return true; await espera(300); } return false; };
  ok("sem queda, não há faixa", (await faixa()) === "");

  await pag.select("#camdriver", "dummy");
  await clicar("#camconectar");
  ok("câmera Dummy conectada", await aguardar(() => pag.$eval("#camnome", e => /^Conectada/.test(e.textContent)), 30000), await pag.$eval("#camnome", e => e.textContent));
  await espera(6000);
  ok("com a câmera ligada, a conferência não acusa queda", (await faixa()) === "");

  await pag.select("#placa-tipo", "wifi");
  await pag.$eval("#ip", e => { e.value = "127.0.0.1"; }); await pag.$eval("#porta", (e, p) => { e.value = p; }, String(placa.porta));
  await clicar("#placa-ligar"); await espera(3000);
  ok("placa conectada, sem faixa", (await faixa()) === "");

  semCamera = true;
  ok("câmera some: a faixa avisa", await aguardar(async () => /Câmera desconectada/.test(await faixa()), 9000), await faixa());
  placa.fechar();
  ok("placa some: a faixa avisa as duas", await aguardar(async () => /Placa e câmera desconectadas/.test(await faixa()), 25000), await faixa());
  ok("tocou o som de queda", (await pag.evaluate(() => window.__sons)).includes("caiu"));
  await clicar('[data-aba="controle"]'); await clicar("#aviso-queda"); await espera(300);
  ok("Reconectar abre a aba Equipamento", await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on")));
  if (process.env.FOTO) await pag.screenshot({ path: process.env.FOTO });
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally { await nav.close(); srv.kill(); try { placa.fechar(); } catch {} }
console.log(falhas ? `\nFALHAS: ${falhas} de ${total}` : `\nTudo certo (${total} verificações).`);
process.exit(falhas ? 1 : 0);
