// "Sugerir ponto de partida" do TPPA: clicar numa estrela sugerida faz um Go-To até ela (com confirmação antes de mover). Simulação, sem equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8773;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1500, height: 1000 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; o teste só quer estar nela
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; window.__semSync = true; try { localStorage.setItem("orion-goto-solve", "0"); } catch (e) {} });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  const txt = sel => pag.$eval(sel, e => e.textContent);
  const rolar = sel => pag.$eval(sel, e => e.scrollIntoView({ block: "center" }));
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.evaluate(() => localStorage.setItem("orion-goto-solve", "0")); await pag.reload();
  await pag.click('[data-aba="conexao"]'); await pag.select("#placa-tipo", "sim"); await pag.click("#placa-ligar"); await espera(1500);
  await pag.click('[data-aba="controle"]'); await espera(400);

  await rolar("#alsugerir"); await pag.click("#alsugerir"); await pag.waitForSelector("#al-sugestoes button", { timeout: 10000 });
  const nome = (await txt("#al-sugestoes button:first-child")).split(" · ")[0];
  ok("o botão da estrela sugerida explica que vai até ela e pede confirmação", /Vai até/.test(await pag.$eval("#al-sugestoes button:first-child", e => e.title)) && /confirmação/.test(await pag.$eval("#al-sugestoes button:first-child", e => e.title)));

  await rolar("#al-sugestoes button:first-child"); await pag.click("#al-sugestoes button:first-child");
  await pag.waitForFunction(() => !document.getElementById("modal").hidden, { timeout: 8000 });
  ok("clicar na estrela sugerida abre a confirmação do Go-To para ela", new RegExp("^Apontar para " + nome).test(await txt("#modal-texto")), await txt("#modal-texto"));
  ok("e já seleciona a estrela como alvo e mostra os 3 pontos", (await txt("#alvonome")) === nome && await pag.$eval("#al-plano", e => !e.hidden));
  await pag.click("#modal-cancelar"); await espera(600);
  ok("cancelar a confirmação não move o telescópio", !/^Indo para/.test(await txt("#aviso")) && (await txt("#estado")) !== "Indo ao alvo", await txt("#aviso"));

  await rolar("#al-sugestoes button:first-child"); await pag.click("#al-sugestoes button:first-child");
  await pag.waitForFunction(() => !document.getElementById("modal").hidden, { timeout: 8000 });
  await pag.click("#modal-ok");
  await pag.waitForFunction(n => new RegExp("^Indo para " + n).test(document.getElementById("aviso").textContent), { timeout: 10000 }, nome);
  ok("confirmando, o telescópio vai até a estrela (Go-To)", true);
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally { await nav.close(); srv.kill(); }
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
