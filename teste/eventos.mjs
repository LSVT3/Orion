// Aba Eventos: fases da Lua e eclipses para o local preenchido. Relógio de mentira (30/12/2026). Sem equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8774;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1500, height: 1000 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; window.__agora = "2026-12-30T12:00:00Z"; });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  const txt = sel => pag.$eval(sel, e => e.textContent);
  const verEclipses = async () => { await pag.click('[data-aba="ceu"]'); await pag.$eval("#ceu-eclipses", e => e.hidden && document.getElementById("ceu-ecl").click()); };
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.reload();
  await pag.click('[data-aba="controle"]'); await espera(500);

  ok("o cartão de eclipses não está mais no Início", (await pag.$('#painel-controle [data-card="eventos"]')) === null);
  await verEclipses(); await espera(300);
  ok("a aba Céu mostra os próximos eclipses, e a aba Eventos saiu", await pag.$eval('#ceu-eclipses', e => e.getBoundingClientRect().height > 0) && (await pag.$('[data-aba="eventos"]')) === null);
  ok("sem local: lista só eclipses (nada de fases) e pede latitude e longitude", (await pag.$$eval("#ev-lista li", l => l.length)) >= 3 && /Preencha latitude e longitude/.test(await txt("#ev-aviso")) && !/Quarto|Lua nova|Lua cheia/.test(await txt("#ev-lista")) && /Eclipse/.test(await txt("#ev-lista")));
  ok("sem local: não há destaque de eclipse", await pag.$eval("#ev-destaque", e => e.hidden));
  ok("sem local: o eclipse solar de 06/02/2027 aparece como dependente do local", /Eclipse solar/.test(await txt("#ev-lista")) && /depende do local/.test(await txt("#ev-lista")));

  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  await pag.$eval("#tlat", e => { e.value = "-28.47"; e.dispatchEvent(new Event("change")); });
  await pag.$eval("#tlon", e => { e.value = "-49.0"; e.dispatchEvent(new Event("change")); });
  await verEclipses(); await espera(700);
  ok("com local: o destaque mostra o eclipse solar de 06/02/2027", await pag.$eval("#ev-destaque", e => !e.hidden) && /Eclipse solar/.test(await txt("#ev-dest-txt")) && /06\/02\/2027/.test(await txt("#ev-dest-txt")), await txt("#ev-dest-txt"));
  const cob = +(await txt("#ev-dest-txt")).match(/cerca de (\d+)%/)?.[1];
  ok("a cobertura estimada fica entre 78% e 92%", cob >= 78 && cob <= 92, String(cob));
  ok("o destaque avisa que está perto do limite entre anular e parcial", /limite|quase anular/.test(await txt("#ev-dest-txt")), await txt("#ev-dest-txt"));
  ok("o disquinho do Sol e da Lua foi desenhado", await pag.$eval("#ev-disco", c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n > 2000; }));
  ok("a lista tem o eclipse solar com data 06/02/2027 e porcentagem", /Eclipse solar/.test(await txt("#ev-lista")) && /coberto/.test(await txt("#ev-lista")) && /06\/02\/2027/.test(await txt("#ev-lista")));
  ok("a lista começa pelo eclipse solar de 06/02/2027 e não tem fases da Lua", /^Eclipse solar/.test(await txt("#ev-lista li:first-child b")) && /06\/02\/2027/.test(await txt("#ev-lista li:first-child .ev-data")) && !/Quarto|Lua nova|Lua cheia/.test(await txt("#ev-lista")));
  await pag.click('[data-aba="controle"]'); await espera(500);
  // faixa "Lua e clima" sobre o telescópio (e não mais no painel do Início)
  ok("a faixa Lua e clima aparece no palco, na aba Início", await pag.$eval("#hud", e => !e.hidden && e.getBoundingClientRect().height > 100) && await pag.$eval("#hud #w-clima", e => e.getBoundingClientRect().height > 0));
  ok("a faixa fica à esquerda do palco, abaixo do texto de estado, e não em cima do painel da direita", await pag.$eval("#hud", e => { const r = e.getBoundingClientRect(), d = document.querySelector(".dir").getBoundingClientRect(); return r.left < 60 && r.right < d.left - 100 && r.top > 120; }));
  ok("o cartão de clima saiu do painel do Início", (await pag.$("#painel-controle [data-card=clima]")) === null && (await pag.$("#painel-controle #w-nuvens")) === null);
  const lua = await txt("#hud-lua-nome"), pctLua = +(await txt("#hud-lua-pct")).match(/(\d+)%/)?.[1];
  ok("a fase da Lua de 30/12/2026 é o quarto minguante, perto de 50% iluminada", /Quarto minguante/.test(lua) && pctLua >= 44 && pctLua <= 60, `${lua} ${pctLua}%`);
  ok("o disco da Lua foi desenhado", await pag.$eval("#hud-lua-disco", c => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n > 3000; }));
  ok("a faixa não aparece nas outras abas", await (async () => { await pag.click('[data-aba="fotografia"]'); await espera(200); const a = await pag.$eval("#hud", e => e.hidden); await pag.click('[data-aba="controle"]'); await espera(200); return a && !(await pag.$eval("#hud", e => e.hidden)); })());
  ok("o aviso diz que são estimativas", /Estimativas/.test(await txt("#ev-aviso")));
  if (process.env.FOTO) { await verEclipses(); await espera(500); await pag.screenshot({ path: process.env.FOTO }); }
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally { await nav.close(); srv.kill(); }
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
