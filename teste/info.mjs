// Ficha do objeto (botão "i"), no PC e no celular. Simulação, sem equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import path from "node:path";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", PORTA = 8772;
const FOTOS = process.argv[2]; /* opcional: pasta para salvar capturas */
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1400, height: 900 });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; window.__agora = "2026-06-10T15:00:00Z"; });
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => { localStorage.clear(); }); await pag.reload();
  await pag.$eval("#tlat", e => { e.value = "-23.55"; }); await pag.$eval("#tlon", e => { e.value = "-46.63"; });
  const ficha = () => pag.evaluate(() => ({ aberta: !document.getElementById("ficha").hidden, titulo: document.getElementById("ficha-titulo").textContent, tipo: document.getElementById("ficha-tipo").textContent, dados: document.getElementById("ficha-dados").innerText.replace(/\s+/g, " "), texto: document.getElementById("ficha-texto").textContent }));
  const chip = nome => pag.evaluate(n => [...document.querySelectorAll("#alvos button")].find(b => b.textContent === n).click(), nome);
  const abrir = async nome => { await chip(nome); await espera(150); await pag.click("#alvo-ficha"); return ficha(); };
  const fechar = () => pag.click("#ficha-fechar");
  const foto = async (p, nome) => { if (FOTOS) await p.screenshot({ path: path.join(FOTOS, nome) }); };

  await pag.click('[data-aba="controle"]');
  ok("sem alvo escolhido não há botão de informação", await pag.$eval("#alvo-ficha", e => e.hidden));
  let f = await abrir("Lua");
  ok("Lua: distância, fase e próxima cheia", f.aberta && /Distância agora [\d.]+ km/.test(f.dados) && /Fase/.test(f.dados) && /Próxima cheia \d\d\/\d\d/.test(f.dados), f.dados);
  const km = Number(f.dados.match(/Distância agora ([\d.]+) km/)?.[1].replace(/\./g, ""));
  ok("Lua: distância entre o perigeu e o apogeu", km > 356000 && km < 407000, String(km));
  await foto(pag, "lua.png"); await fechar();
  ok("Fechar fecha a ficha", !(await ficha()).aberta);
  f = await abrir("☀ Sol");
  ok("Sol: distância e aviso do filtro", /15\d,\d milhões de km/.test(f.dados) && /filtro solar/.test(f.texto), f.dados);
  await pag.keyboard.press("Escape"); ok("Esc fecha a ficha", !(await ficha()).aberta);
  for (const p of ["Mercúrio", "Vênus", "Marte", "Júpiter", "Saturno", "Urano", "Netuno"]) {
    f = await abrir(p);
    ok(p + ": ficha com distância, magnitude e luas", f.titulo === p && /Distância da Terra/.test(f.dados) && /Magnitude/.test(f.dados) && /Luas/.test(f.dados), f.dados);
    if (p === "Saturno") { ok("Saturno mostra os anéis", /anéis/.test(f.dados)); await foto(pag, "saturno.png"); }
    await fechar();
  }
  f = await abrir("M42");
  ok("M42: nebulosa de Órion a 1.340 anos-luz", f.titulo === "M42 · Nebulosa de Órion" && /1\.340 anos-luz/.test(f.dados), f.titulo + " " + f.dados); await fechar();
  for (const [nome, titulo] of [["Plêiades", "M45 · Plêiades"], ["Carina", "NGC 3372 · Nebulosa Carina"], ["47 Tucanae", "47 Tuc · 47 Tucanae"], ["Ômega Centauri", "ω Cen · Ômega Centauri"], ["M33", "M33 · Triângulo"], ["Sirius", "Sirius"], ["Achernar", "Achernar"]]) {
    f = await abrir(nome); ok(nome + ": acha a ficha certa", f.titulo === titulo && /anos-luz/.test(f.dados), f.titulo + " " + f.dados); await fechar();
  }
  const todos = await pag.evaluate(() => [...document.querySelectorAll("#alvos button")].map(b => b.textContent));
  let ruins = [];
  for (const n of todos) { f = await abrir(n); if (/NaN|undefined|Infinity/.test(f.dados + f.texto + f.tipo)) ruins.push(n); await fechar(); }
  ok("nenhuma ficha com valor quebrado", ruins.length === 0, ruins.join(", "));

  await pag.click('[data-aba="ceu"]'); await espera(1500);
  await pag.$eval("#ceu-busca", e => { e.value = "Júpiter"; e.dispatchEvent(new Event("change")); }); await espera(600);
  ok("aba Céu: acha o planeta", (await pag.$eval("#ceu-nome", e => e.textContent)) === "Júpiter");
  await foto(pag, "ceu.png");
  await pag.click("#ceu-ficha"); f = await ficha();
  ok("aba Céu: abre a ficha do planeta", f.aberta && f.titulo === "Júpiter", f.titulo); await fechar();
  ok("PC sem erros na página", erros.length === 0, erros.join("|"));

  const cel = await nav.newPage(); await cel.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true });
  const errosCel = []; cel.on("pageerror", e => errosCel.push(e.message));
  await cel.goto("file:///" + path.resolve("celular/www/index.html").replace(/\\/g, "/"));
  await cel.click('#abas [data-aba="ceu"]');
  await cel.click('#ceu-modos [data-ver="lista"]');
  await cel.type("#busca", "saturno"); await espera(200);
  await cel.click("#lista-alvos .info-btn"); await espera(200);
  ok("celular: o i da lista abre a ficha sem escolher o alvo", await cel.evaluate(() => !document.getElementById("ficha").hidden && document.getElementById("ficha-titulo").textContent === "Saturno" && document.getElementById("alvo-nome").textContent === "Nenhum"));
  ok("celular: Parar continua tocável com a ficha aberta", await cel.evaluate(() => { const b = document.getElementById("parar").getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest("#parar"); }));
  await foto(cel, "celular-ficha.png");
  await cel.click("#ficha-fechar"); await foto(cel, "celular-lista.png");
  await cel.click("#lista-alvos li button"); await cel.click("#alvo-ficha");
  ok("celular: o i do alvo escolhido abre a ficha", await cel.evaluate(() => document.getElementById("ficha-titulo").textContent === "Saturno"));
  ok("celular sem erros na página", errosCel.length === 0, errosCel.join("|"));
} finally { await nav.close(); srv.kill(); }
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
