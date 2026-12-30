// Teste da alça do painel da direita: aparece com o mouse em cima, arrasta para mudar a largura, recolhe, volta, lembra e restaura.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8784;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1400, height: 900 });
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.reload();
  await pag.click('.abas [data-aba="controle"]'); await espera(300);

  const larg = () => pag.$eval(".dir", e => Math.round(e.getBoundingClientRect().width));
  const dirVisivel = () => pag.$eval(".dir", e => getComputedStyle(e).display !== "none");
  const opac = () => pag.$eval(".alca-dir", e => Number(getComputedStyle(e).opacity));
  const caixa = () => pag.$eval(".alca-dir", e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const puxar = async dx => { const c = await caixa(); await pag.mouse.move(c.x, c.y); await pag.mouse.down(); await pag.mouse.move(c.x + dx / 2, c.y, { steps: 6 }); await pag.mouse.move(c.x + dx, c.y, { steps: 6 }); await pag.mouse.up(); await espera(250); };

  const padrao = await larg();
  ok("o painel começa com a largura padrão (350 px)", padrao === 350, String(padrao));
  const c0 = await caixa();
  ok("a alça fica na borda esquerda do painel", Math.abs(c0.x - (1400 - 28 - padrao)) <= 12, JSON.stringify(c0));
  await pag.mouse.move(100, 100); await espera(300);
  ok("a alça fica escondida com o mouse longe", (await opac()) < 0.05, String(await opac()));
  await pag.mouse.move(c0.x, c0.y); await espera(400);
  ok("a alça aparece com o mouse em cima", (await opac()) > 0.5, String(await opac()));

  await puxar(-150);
  const maior = await larg();
  ok("puxar para a esquerda alarga o painel", maior >= padrao + 130 && maior <= padrao + 170, String(maior));
  await puxar(250);
  const menor = await larg();
  ok("puxar para a direita estreita o painel (mínimo 260 px)", menor >= 260 && menor < maior, String(menor));
  await puxar(800);
  ok("puxar até o fim recolhe o painel", !(await dirVisivel()));
  const cr = await caixa();
  ok("a alça continua na borda direita para trazer o painel de volta", cr.x > 1400 - 60, JSON.stringify(cr));
  await puxar(-400);
  const volta = await larg();
  ok("puxar de volta reabre o painel", (await dirVisivel()) && volta >= 340 && volta <= 460, String(volta));

  await pag.reload(); await pag.click('.abas [data-aba="controle"]'); await espera(400);
  const depois = await larg();
  ok("a largura escolhida é lembrada depois de recarregar", Math.abs(depois - volta) <= 2, `${depois} x ${volta}`);
  await pag.click('.abas [data-aba="guiagem"]'); await espera(300);
  ok("a mesma largura vale na aba Guiagem", Math.abs((await larg()) - volta) <= 2, String(await larg()));
  await pag.click('.abas [data-aba="controle"]'); await espera(300);

  await pag.focus(".alca-dir"); await pag.keyboard.press("ArrowLeft"); await espera(200);
  ok("a alça também funciona pelo teclado (seta para a esquerda alarga)", (await larg()) > volta, String(await larg()));

  const c = await caixa(); await pag.mouse.click(c.x, c.y, { count: 2 }); await espera(300);
  ok("duplo clique volta ao tamanho padrão", (await larg()) === 350, String(await larg()));
  await pag.reload(); await pag.click('.abas [data-aba="controle"]'); await espera(400);
  ok("e o padrão também é lembrado", (await larg()) === 350, String(await larg()));
  // painel recolhido pela alça: escolher uma aba reabre; e o "recolhido" não é lembrado ao reabrir o app
  await pag.reload(); await pag.click('.abas [data-aba="controle"]'); await espera(400);
  await puxar(800); await espera(200);
  ok("recolhido pela alça: o painel some e a alça continua visível na borda", !(await dirVisivel()) && (await opac()) > 0.5, String(await opac()));
  await pag.click('.abas [data-aba="fotografia"]'); await espera(400);
  ok("escolher uma aba reabre o painel recolhido", await dirVisivel() && await pag.$eval("#fo-pasta", e => e.getBoundingClientRect().height > 0));
  await puxar(800); await espera(200); await pag.reload(); await pag.click('.abas [data-aba="controle"]'); await espera(500);
  ok("depois de reabrir o app o painel não volta recolhido", await dirVisivel() && await pag.$eval('[data-card="alvos"]', e => e.getBoundingClientRect().height > 0));
  await pag.evaluate(() => localStorage.setItem("orion-largura-painel", "0")); await pag.reload(); await pag.click('.abas [data-aba="controle"]'); await espera(500);
  ok("um '0' antigo guardado (painel recolhido) é ignorado e o painel abre", await dirVisivel() && await pag.$eval('[data-card="setas"]', e => e.getBoundingClientRect().height > 0));
  // clicar de novo na aba aberta fecha o painel
  const dirVis = () => pag.$eval(".dir", e => getComputedStyle(e).display !== "none");
  await pag.click('.abas [data-aba="controle"]'); await espera(300);
  ok("clicar de novo na aba aberta fecha o painel (sobra só o menu)", !(await dirVis()) && await pag.$eval(".topo", e => e.getBoundingClientRect().height > 0));
  ok("com o painel fechado nenhuma aba fica marcada", (await pag.$$eval("[data-aba].on", l => l.length)) === 0);
  ok("com o painel fechado a alça de largura também some", await pag.$eval(".alca-dir", e => getComputedStyle(e).display === "none"));
  await pag.click('.abas [data-aba="controle"]'); await espera(300);
  ok("clicar mais uma vez reabre o painel", await dirVis());
  await pag.click('.abas [data-aba="controle"]'); await espera(200); await pag.click('.abas [data-aba="guiagem"]'); await espera(300);
  ok("com o painel fechado, clicar em outra aba abre essa aba", await dirVis() && await pag.$eval("#painel-guiagem", e => getComputedStyle(e).display !== "none"));
  await pag.click('.abas [data-aba="fotografia"]'); await espera(300);
  ok("aba Fotografia abre e mostra os ajustes (pasta, quantidade, exposição)", await dirVis() && await pag.$eval("#fo-pasta", e => e.getBoundingClientRect().height > 0) && await pag.$eval("#fo-expo", e => e.getBoundingClientRect().height > 0));
  await pag.click('.abas [data-aba="controle"]', { count: 2 }); await espera(400);
  ok("clique duplo numa aba que estava fechada a deixa aberta (não abre e fecha)", await dirVis() && await pag.$eval('[data-card="alvos"]', e => e.getBoundingClientRect().height > 0) && await pag.$eval('[data-card="setas"]', e => e.getBoundingClientRect().height > 0));
  await pag.click('.abas [data-aba="controle"]', { count: 2 }); await espera(400);
  ok("clique duplo na aba já aberta também não fecha o painel", await dirVis());
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally {
  await nav.close(); srv.kill();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
