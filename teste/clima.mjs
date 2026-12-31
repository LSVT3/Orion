// Teste do clima: widgets no Início, aba Clima, cache sem internet e privacidade (local arredondado). Usa um servidor de clima FALSO (nada sai para a internet).
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8781, PORTA_CLIMA = 8782;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const pedidos = [];
const horas = Array.from({ length: 48 }, (_, i) => `2026-12-29T${String(i % 24).padStart(2, "0")}:00`.replace("2026-12-29", i < 24 ? "2026-12-29" : "2026-12-30"));
const hora = 22; // "agora" do clima falso
const serie = f => horas.map((_, i) => f(i));
const resposta = {
  current: { time: "2026-12-29T22:00", temperature_2m: 18.4, relative_humidity_2m: 72, dew_point_2m: 12.9, cloud_cover: 35, pressure_msl: 1014.3, wind_speed_10m: 12, wind_gusts_10m: 21, is_day: 0 },
  hourly: { time: horas, temperature_2m: serie(i => 18 - (i % 24) * 0.1), dew_point_2m: serie(i => i === hora + 3 ? 17.5 : 12.9), cloud_cover: serie(i => (i * 5) % 100), cloud_cover_low: serie(() => 10), cloud_cover_mid: serie(() => 20), cloud_cover_high: serie(() => 30), wind_speed_10m: serie(() => 12), precipitation_probability: serie(() => 5) },
};
let climaFalso = http.createServer((req, res) => { pedidos.push(req.url); res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(resposta)); }).listen(PORTA_CLIMA, "127.0.0.1");
const pastaCache = mkdtempSync(path.join(tmpdir(), "clima-teste-"));
const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", CLIMA_URL: `http://127.0.0.1:${PORTA_CLIMA}/v1/forecast`, TELESCOPIO_CLIMA_CACHE: path.join(pastaCache, "clima.json") } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1400, height: 900 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; });
  await pag.setRequestInterception(true);
  pag.on("request", r => (/windy\.com/.test(r.url()) ? r.abort() : r.continue())); // o mapa de verdade não entra no teste
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  const txt = id => pag.$eval("#" + id, e => e.textContent);
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.reload();
  await pag.click('.abas [data-aba="controle"]'); await espera(300);

  ok("o Clima não ocupa lugar na barra", (await pag.$('[data-aba="clima"]')) === null);
  ok("o cartão de widgets aparece no Início", await pag.$eval("#w-clima", e => e.getBoundingClientRect().height > 0));
  ok("os ícones foram desenhados", await pag.$eval("#ic-nuvem", e => e.querySelector("path") !== null) && await pag.$eval("#ic-vento", e => e.querySelector("path") !== null));
  ok("sem local preenchido, pede latitude e longitude", /Preencha latitude e longitude/.test(await txt("w-status")), await txt("w-status"));
  ok("e não consulta o clima sem local", pedidos.length === 0);

  // preenche o local (como o usuário na Configurações)
  await pag.click('[data-aba="config"]');
  await pag.$eval("#tlat", e => { e.value = "-23.55052"; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); });
  await pag.$eval("#tlon", e => { e.value = "-46.63331"; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); });
  await pag.click('.abas [data-aba="controle"]');
  await pag.waitForFunction(() => document.getElementById("w-nuvens").textContent === "35%", { timeout: 15000 });
  ok("widgets mostram nuvens, temperatura, umidade e vento", (await txt("w-nuvens")) === "35%" && (await txt("w-temp")) === "18,4 °C" && (await txt("w-umid")) === "72%" && (await txt("w-vento")) === "12 km/h", [await txt("w-nuvens"), await txt("w-temp"), await txt("w-umid"), await txt("w-vento")].join("|"));
  ok("mostra a hora da atualização", /^Atualizado às \d\d:\d\d/.test(await txt("w-status")), await txt("w-status"));
  ok("privacidade: o local sai arredondado (2 casas, ~1 km)", pedidos.some(u => /latitude=-23\.55&longitude=-46\.63(&|$)/.test(u)) && !pedidos.some(u => /23\.5505/.test(u)), pedidos.join(" "));
  ok("veredito: nuvens parciais = atenção (verde só com céu limpo)", await pag.$eval("#w-veredito", e => e.classList.contains("atencao")) && /nuvens parciais \(35%\)/.test(await txt("w-veredito")), await txt("w-veredito"));
  if (process.env.FOTOS) await pag.screenshot({ path: process.env.FOTOS + "-inicio.png" });
  ok("margem de orvalho de 5,5 °C: sem aviso de orvalho", await pag.$eval("#w-orvalho", e => e.hidden));

  // ícone de mapa ao lado do aviso do clima: abre o mapa de nuvens logo abaixo, na faixa do Início
  ok("o ícone de mapa fica ao lado do aviso do clima, sem texto, e o mapa começa fechado", await pag.$eval("#hud #w-mapa", e => e.getBoundingClientRect().height > 0 && e.textContent.trim() === "" && e.querySelector("svg") !== null) && await pag.$eval("#w-mapa-quadro", e => e.hidden));
  await pag.click("#w-mapa"); await espera(300);
  const srcHud = await pag.$eval("#w-mapa-quadro", e => e.src);
  ok("clicar no ícone abre o mapa de nuvens (Windy) logo abaixo, no local", await pag.$eval("#w-mapa-quadro", e => !e.hidden && e.getBoundingClientRect().height > 100) && /^https:\/\/embed\.windy\.com\/embed2\.html\?lat=-23\.55&lon=-46\.63/.test(srcHud) && /overlay=satellite/.test(srcHud), srcHud);
  ok("o ícone fica marcado enquanto o mapa está aberto", await pag.$eval("#w-mapa", e => e.classList.contains("on") && e.getAttribute("aria-expanded") === "true"));
  /* com o texto do Go-To à mostra e o mapa aberto, o cartão não cobre o estado nem as medidas */
  const semCobrir = () => pag.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), h = r("#hud"); return h.top >= r(".esq>div:first-child").bottom && h.bottom <= r(".medidas").top; });
  await pag.$eval("#goto-prog", e => { e.hidden = false; document.getElementById("goto-texto").textContent = "0% · calculando o tempo"; });
  for (const [w, h] of [[1920, 1080], [1400, 900], [1280, 720]]) {
    await pag.setViewport({ width: w, height: h }); await espera(300);
    ok(`em ${w}x${h} o cartão não cobre o texto do Go-To nem a Altura`, await semCobrir());
    ok(`em ${w}x${h} o mapa aparece inteiro dentro do cartão`, await pag.evaluate(() => { const c = document.querySelector("#hud").getBoundingClientRect(), m = document.querySelector("#w-mapa-quadro").getBoundingClientRect(); return m.height >= 140 && m.top >= c.top && m.bottom <= c.bottom; }));
    if (process.env.FOTOS) await pag.screenshot({ path: `${process.env.FOTOS}-mapa-${h}.png` });
  }
  await pag.setViewport({ width: 1400, height: 900 }); await espera(300);
  const tamanho = () => pag.$eval("#w-mapa-quadro", e => [e.offsetWidth, e.offsetHeight]);
  const antes = await tamanho();
  await pag.$eval("#hud-alca", e => e.scrollIntoView({ block: "nearest" }));
  const alca = await (await pag.$("#hud-alca")).boundingBox(), x = alca.x + alca.width / 2, y = alca.y + alca.height / 2;
  await pag.mouse.move(x, y); await pag.mouse.down(); await pag.mouse.move(x + 400, y + 200, { steps: 8 }); await pag.mouse.up(); await espera(300);
  const depois = await tamanho();
  ok("arrastar a alça aumenta o mapa", depois[0] > antes[0] + 300 && depois[1] > antes[1] + 150, antes + " -> " + depois);
  ok("o mapa grande não cobre o botão Parar", await pag.evaluate(() => document.querySelector("#hud").getBoundingClientRect().bottom <= document.querySelector("#parar").getBoundingClientRect().top));
  if (process.env.FOTOS) await pag.screenshot({ path: `${process.env.FOTOS}-mapa-grande.png` });
  await pag.click("#w-mapa"); await espera(200);
  ok("clicar de novo fecha o mapa", await pag.$eval("#w-mapa-quadro", e => e.hidden));
  ok("com o mapa fechado o cartão volta ao lugar", await semCobrir());
  await pag.click("#w-mapa"); await espera(200);
  ok("o tamanho escolhido é lembrado", (await tamanho())[0] === depois[0]);
  await pag.click("#hud-alca", { count: 2 }); await espera(200);
  ok("duplo clique na alça volta ao tamanho normal", await semCobrir() && (await tamanho())[0] === antes[0]);
  await pag.click("#w-mapa"); await espera(200);
  await pag.$eval("#goto-prog", e => { e.hidden = true; });
  // aba Clima
  await pag.click("#w-clima"); await espera(400);
  ok("clicar no cartão abre a aba Clima", await pag.$eval("#painel-clima", e => e.getBoundingClientRect().height > 0));
  await espera(500); if (process.env.FOTOS) await pag.screenshot({ path: process.env.FOTOS + "-clima.png" });
  ok("detalhes: orvalho, pressão, rajadas e camadas", /12,9 °C \(margem 5,5 °C\)/.test(await txt("cl-orvalho")) && (await txt("cl-pressao")) === "1014 hPa" && /rajadas até 21/.test(await txt("cl-rajada")) && /baixas 10% · médias 20% · altas 30%/.test(await txt("cl-camadas")), [await txt("cl-orvalho"), await txt("cl-pressao"), await txt("cl-rajada"), await txt("cl-camadas")].join("|"));
  ok("previsão com 24 horas, a primeira é a hora atual", (await pag.$$eval(".cl-h", l => l.length)) === 24 && (await pag.$eval(".cl-h span", e => e.textContent)) === "22h");
  ok("a hora com ponto de orvalho perto da temperatura vem marcada", await pag.$$eval(".cl-h.orvalho", l => l.length) >= 1);
  const src = await pag.$eval("#cl-mapa", e => e.src);
  ok("o mapa de nuvens (Windy) abre no local, com camada de satélite", /^https:\/\/embed\.windy\.com\/embed2\.html\?lat=-23\.55&lon=-46\.63/.test(src) && /overlay=satellite/.test(src), src);
  ok("o painel fica largo na aba Clima", await pag.$eval(".dir", e => e.classList.contains("larga")));

  // sem internet: mostra o último clima guardado
  climaFalso.close(); climaFalso.closeAllConnections?.(); await espera(300);
  await pag.click("#cl-atualizar");
  await pag.waitForFunction(() => /^Sem internet: dados de \d\d:\d\d/.test(document.getElementById("clima-status").textContent), { timeout: 15000 });
  ok("sem internet: avisa e mantém os dados guardados na tela", (await txt("w-nuvens")) === "35%" && await pag.$eval("#clima-status", e => e.classList.contains("sem-rede")), await txt("clima-status"));

  // servidor: validação do local
  const r = await fetch(`http://127.0.0.1:${PORTA}/clima`, { method: "POST", headers: { "X-Tela": "1", "Content-Type": "application/json" }, body: JSON.stringify({ lat: 999, lon: 0 }) });
  ok("local inválido é recusado pelo servidor", r.status === 500 && /Local invalido/.test(await r.text()));
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally {
  await nav.close(); srv.kill(); try { climaFalso.close(); } catch {} await espera(500); try { rmSync(pastaCache, { recursive: true, force: true }); } catch {}
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
