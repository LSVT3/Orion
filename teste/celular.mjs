// Tela do celular (celular/www/index.html) em tamanho de celular, com a placa SIMULADA. Nada é enviado a equipamento.
import puppeteer from "puppeteer-core";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8791;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = createServer((q, r) => { r.setHeader("content-type", "text/html; charset=utf-8"); r.end(readFileSync("celular/www/index.html")); }).listen(PORTA, "127.0.0.1");
const PRINTS = process.env.CELULAR_PRINTS; /* pasta opcional para guardar capturas */
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const pag = await nav.newPage(); await pag.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  const txt = sel => pag.$eval(sel, e => e.textContent);
  const visivel = sel => pag.$eval(sel, e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  const aba = async n => { await pag.click(`#abas [data-aba="${n}"]`); await espera(150); if (PRINTS) await pag.screenshot({ path: `${PRINTS}/cel-${n}-${Date.now() % 100000}.png` }); };
  await pag.goto(`http://127.0.0.1:${PORTA}/`); await pag.evaluate(() => localStorage.clear()); await pag.reload();

  /* o Início cabe numa tela só: telescópio, alvo e setas visíveis sem rolar */
  const cabe = () => pag.evaluate(() => {
    const topo = document.getElementById("abas").getBoundingClientRect().top, r = s => document.querySelector(s).getBoundingClientRect();
    return { rolou: document.getElementById("corpo").scrollTop, pad: r("#pad").bottom <= topo + 1, vels: r("#vels").bottom <= topo + 1, ir: r("#ir").bottom <= topo + 1,
      palco: r("#palco").height, setaN: r('[data-dir="n"]').top > 0, setaS: r('[data-dir="s"]').bottom <= topo + 1 };
  });
  await espera(1500);
  let c = await cabe();
  ok("no Início, o telescópio aparece (3D) e tem altura de sobra", await pag.evaluate(() => ["webgl", "simples"].includes(__3d.modo)) && c.palco >= 140, JSON.stringify(c));
  ok("no Início, as setas, as velocidades e o Go-To cabem sem rolar", c.rolou === 0 && c.pad && c.vels && c.ir && c.setaN && c.setaS, JSON.stringify(c));
  await pag.setViewport({ width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await espera(300);
  c = await cabe();
  ok("num celular menor (360×640) as setas continuam à mostra, com o telescópio visível", c.pad && c.vels && c.ir && c.setaS && c.palco >= 100, JSON.stringify(c));
  await pag.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await espera(300);
  ok("sem rolagem lateral no celular", await pag.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok("o botão Parar está sempre visível, inclusive nas outras abas", await visivel("#parar"));
  for (const n of ["ceu", "ajustes", "inicio"]) { await aba(n); if (!await visivel("#parar")) ok("Parar visível na aba " + n, false); }
  ok("o Parar continua visível depois de passar por todas as abas", await visivel("#parar"));
  ok("o direcional é um disco redondo como no PC, com N em cima, S embaixo, L à esquerda e O à direita", await pag.evaluate(() => {
    const r = d => document.querySelector(`[data-dir="${d}"]`), pad = document.getElementById("pad"), t = d => r(d).textContent;
    return getComputedStyle(pad).borderRadius.includes("50%") && t("n") === "N" && t("s") === "S" && t("e") === "L" && t("w") === "O"
      && r("n").getBoundingClientRect().top < r("s").getBoundingClientRect().top && r("e").getBoundingClientRect().left < r("w").getBoundingClientRect().left;
  }));
  ok("o Parar é um botão redondo vermelho com o nome embaixo, como no PC", await pag.evaluate(() => {
    const i = document.querySelector("#parar i"), b = i.getBoundingClientRect();
    return getComputedStyle(i).borderRadius.includes("50%") && Math.abs(b.width - b.height) < 1 && b.width >= 56 && /Parar/.test(document.getElementById("parar").textContent);
  }));
  ok("no Início, o Parar não cobre o Home, o direcional nem as velocidades", await pag.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect(), p = r("#parar"), tocam = o => !(p.right <= o.left || p.left >= o.right || p.bottom <= o.top || p.top >= o.bottom);
    return !tocam(r("#home")) && !tocam(r("#pad")) && !tocam(r("#vels")) && !tocam(r("#ir"));
  }));
  ok("o Parar não fica escondido atrás da barra de abas", await pag.evaluate(() => { const p = document.getElementById("parar").getBoundingClientRect(), a = document.getElementById("abas").getBoundingClientRect(); return p.bottom <= a.top + 1; }));
  ok("o Parar é grande o bastante para o dedo (≥ 48 px)", await pag.$eval("#parar", e => e.getBoundingClientRect().height >= 48));
  ok("as setas têm tamanho de toque (≥ 48 px)", await pag.$$eval("#pad button", b => b.every(x => x.getBoundingClientRect().width >= 48 && x.getBoundingClientRect().height >= 48)));

  /* sem placa: nada se move */
  await pag.click("#ir"); await espera(100);
  ok("sem alvo, o Go-To avisa e não abre confirmação", /Escolha um alvo/.test(await txt("#aviso")) && await pag.$eval("#modal", e => e.hidden));
  await pag.$eval('[data-dir="n"]', e => e.dispatchEvent(new PointerEvent("pointerdown", { button: 0, pointerId: 1, bubbles: true }))); await espera(100);
  ok("sem placa, as setas pedem para conectar", /Conecte a placa/.test(await txt("#aviso")));
  await aba("ajustes"); await pag.click("#conectar"); await espera(150);
  ok("no navegador, conectar por Wi-Fi explica que é só no app", /só funciona no app Android/.test(await txt("#aviso")));

  /* alvos */
  await aba("ceu");
  ok("a aba Céu abre no mapa, desenhado", await pag.$eval("#ceu", c => c.width > 200 && c.height > 200 && c.getContext("2d").getImageData(c.width / 2, 20, 1, 1).data[3] === 255));
  await pag.click('#ceu-modos [data-ver="lista"]');
  const n = await pag.$$eval("#lista-alvos li", l => l.length);
  ok("a lista de alvos traz Sol, Lua, estrelas e Messier", n > 100 && await pag.evaluate(() => __celular.alvos.length) > 120, "itens: " + n);
  await pag.type("#busca", "m42"); await espera(150);
  ok("a busca acha M42 (Messier)", (await pag.$$eval("#lista-alvos li span", s => s.map(x => x.textContent))).includes("M42"));
  await pag.$eval("#busca", e => { e.value = ""; e.dispatchEvent(new Event("input")); });
  await aba("ajustes");
  await pag.click('[data-sinal="lat"]');
  ok("o botão ± põe o sinal de menos", (await pag.$eval("#lat", e => e.value)) === "-");
  await pag.click('[data-sinal="lat"]');
  await pag.type("#lat", "-23,55"); await pag.type("#lon", "-46,63"); await pag.$eval("#lon", e => e.dispatchEvent(new Event("change"))); await pag.$eval("#lat", e => e.dispatchEvent(new Event("change")));
  await aba("ceu");
  const alt = await pag.$$eval("#lista-alvos li em", e => e.map(x => x.textContent));
  ok("com o local preenchido, cada alvo mostra a altura (↑ ou ↓)", alt.length > 100 && alt.every(t => /^[↑↓] \d+°$/.test(t)));
  ok("a lista fica ordenada do mais alto para o mais baixo", await pag.$$eval("#lista-alvos li em", e => { const v = e.map(x => (x.textContent[0] === "↑" ? 1 : -1) * parseInt(x.textContent.slice(2))); return v.every((x, i) => i === 0 || x <= v[i - 1] + 0.5); }));
  await pag.click("#so-acima"); await espera(150);
  ok("'Só acima do horizonte' esconde o que está abaixo", (await pag.$$eval("#lista-alvos li em", e => e.every(x => x.textContent[0] === "↑"))));

  /* simulação */
  await aba("ajustes"); await pag.click("#simular"); await espera(1500);
  ok("a simulação liga e mostra o nome da placa", /Simulação: /.test(await txt("#modo")));
  await aba("inicio"); await espera(1200);
  ok("a posição da placa aparece (AR e Dec)", /\d\d:\d\d:\d\d/.test(await txt("#p-ra")) && /°/.test(await txt("#p-dec")));
  ok("o estado aparece no topo", (await txt("#estado")).length > 0);
  ok("conectado e sem sincronizar, o aviso aparece no topo sem cobrir o Parar", await visivel("#aviso-sync") && await pag.evaluate(() => document.getElementById("aviso-sync").getBoundingClientRect().bottom < document.getElementById("parar").getBoundingClientRect().top));

  /* escolher um alvo leva ao Início */
  await aba("ceu"); await pag.$eval("#so-acima", e => { e.checked = false; e.dispatchEvent(new Event("change")); }); await pag.$eval("#busca", e => { e.value = "sirius"; e.dispatchEvent(new Event("input")); }); await espera(150);
  await pag.click("#lista-alvos li button"); await espera(150);
  ok("escolher Sirius volta ao Início com o alvo", (await txt("#alvo-nome")) === "Sirius" && await visivel("#ir"));

  /* Go-To exige sincronizar; Cancelar não manda nada */
  await pag.click("#ir"); await espera(300);
  ok("o Go-To pede para sincronizar antes", !(await pag.$eval("#modal", e => e.hidden)) && /sincronizar/i.test(await txt("#modal-texto")));
  await pag.click("#modal-cancelar"); await espera(150);
  ok("cancelar a confirmação não move o telescópio", (await pag.evaluate(() => __celular.estado().sincronizado)) === false && await pag.$eval("#modal", e => e.hidden));

  /* sincronizar */
  await pag.click("#sincronizar"); await espera(300);
  ok("sincronizar pede confirmação mostrando data, fuso e local", !(await pag.$eval("#modal", e => e.hidden)) && /UTC/.test(await txt("#modal-texto")) && /-23,55/.test(await txt("#modal-texto")));
  await pag.click("#modal-ok"); await espera(1800);
  ok("a placa fica sincronizada", await pag.evaluate(() => __celular.estado().sincronizado));
  await espera(600); ok("depois de sincronizar o aviso some", await pag.$eval("#aviso-sync", e => e.hidden));

  /* Go-To */
  await pag.click("#ir"); await espera(300);
  ok("o Go-To pede confirmação com o nome do alvo", !(await pag.$eval("#modal", e => e.hidden)) && /Sirius/.test(await txt("#modal-texto")));
  await pag.click("#modal-ok"); await espera(1500);
  ok("a placa aceita o Go-To e a barra de progresso aparece", /Indo para Sirius/.test(await txt("#aviso")) && await visivel("#prog"), await txt("#aviso"));
  ok("o estado vira 'Indo ao alvo'", /Indo ao alvo/.test(await txt("#estado")), await txt("#estado"));

  ok("durante o Go-To a tela do Início não rola sozinha", (await pag.$eval("#corpo", e => e.scrollTop)) === 0, String(await pag.$eval("#corpo", e => e.scrollTop)));
  /* Parar interrompe o Go-To e some a barra */
  await pag.click("#parar"); await espera(1500);
  ok("Parar manda o comando e esconde a barra de progresso", /parar enviado/.test(await txt("#aviso")) && await pag.$eval("#prog", e => e.hidden));
  ok("depois de Parar, a tela do Início continua no topo", (await pag.$eval("#corpo", e => e.scrollTop)) === 0, String(await pag.$eval("#corpo", e => e.scrollTop)));
  ok("depois de Parar, a montagem fica Parada", /Parado/.test(await txt("#estado")), await txt("#estado"));

  /* setas: segurar move, soltar para */
  await pag.click('[data-vel="3"]');
  const raAntes = await txt("#p-ra");
  const alvoSeta = await pag.$('[data-dir="e"]'), caixa = await alvoSeta.boundingBox();
  await pag.touchscreen.touchStart(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2).catch(() => {});
  await espera(1500);
  const raMovendo = await txt("#p-ra");
  await pag.touchscreen.touchEnd().catch(() => {}); await espera(1600);
  const raDepois = await txt("#p-ra"); await espera(1500); const raFim = await txt("#p-ra");
  ok("segurar uma seta move a montagem (AR muda)", raMovendo !== raAntes, raAntes + " → " + raMovendo);
  ok("o telescópio na tela é redesenhado enquanto a montagem anda", await pag.evaluate(() => __3d.modo !== "webgl" || __3d.quadros > 5));
  ok("soltar a seta para a montagem (AR para de mudar)", raDepois === raFim, raDepois + " → " + raFim);

  ok("o celular não tem aba de eclipses", (await pag.$('#abas [data-aba="eclipses"]')) === null);

  /* modo noturno e persistência */
  await aba("ajustes"); await pag.click("#noite");
  ok("o modo noturno liga", await pag.evaluate(() => document.body.classList.contains("noite")));
  await pag.reload(); await espera(300);
  ok("o local e o modo noturno ficam guardados", (await pag.$eval("#lat", e => e.value)) === "-23,55" && await pag.evaluate(() => document.body.classList.contains("noite")));
  ok("sem erros de JavaScript", erros.length === 0, erros.join(" | "));
} finally { await nav.close(); srv.close(); }
const falhas = Object.values(checks).filter(v => !v).length;
console.log(falhas ? `\n${falhas} FALHA(S)` : `\nTudo certo (${Object.keys(checks).length} verificações).`);
process.exit(falhas ? 1 : 0);
