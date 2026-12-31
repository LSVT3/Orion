// Aba Guiagem (PHD2): gráficos, RMS, controles e segurança, contra um PHD2 FALSO. Nada toca equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { iniciarPhd2Falso } from "./phd2-falso.mjs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8792;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const nf = (v, c = 2) => v.toFixed(c).replace(".", ",");
const comSinal = v => (v >= 0 ? "+" : "−") + nf(Math.abs(v));

const phd2 = await iniciarPhd2Falso();
const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1500, height: 1000 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  const erros = []; pag.on("pageerror", e => erros.push(e.message)); pag.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text() + m.location().url)) erros.push(m.text()); });
  await pag.evaluateOnNewDocument(() => { try { localStorage.setItem("orion-goto-solve", "0"); } catch (e) {} });
  await pag.evaluateOnNewDocument(() => {
    window.__sem3d = true;
    window.__auto = true;
    setInterval(() => { const m = document.getElementById("modal"); if (window.__auto && m && !m.hidden) { const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); document.getElementById("modal-ok").click(); } }, 50);
  });
  const txt = id => pag.$eval("#" + id, e => e.textContent);
  const visivel = sel => pag.$eval(sel, e => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== "none");
  const desabilitado = id => pag.$eval("#" + id, e => e.disabled);
  const aguardar = (fn, arg, ms = 30000) => pag.waitForFunction(fn, { timeout: ms }, arg);
  const pedidos = metodo => phd2.recebidos.filter(m => m.method === metodo);
  const modalVisivel = () => pag.$eval("#modal", e => !e.hidden);

  await pag.evaluateOnNewDocument(() => { window.__semSync = true; });
  await pag.goto(`http://127.0.0.1:${PORTA}/`);
  await pag.click("[data-aba=guiagem]");
  ok("aba Guiagem mostra o painel e alarga a coluna da direita", await visivel("#painel-guiagem") && await pag.$eval(".dir", e => e.classList.contains("larga") && e.getBoundingClientRect().width > 600));
  ok("antes de conectar: Desconectado e botões desligados", (await txt("g-estado")) === "○ Desconectado" && await desabilitado("g-buscar") && await desabilitado("g-guiar") && await desabilitado("g-parar"));
  ok("gráfico vazio explica que não há dados", /Sem dados de guiagem/.test(await pag.$eval("#g-grafico", e => e.textContent)));

  // conectar
  await pag.$eval("#g-porta", (e, p) => { e.value = p; }, String(phd2.porta));
  await pag.click("#g-conectar");
  await aguardar(() => document.getElementById("g-estado").textContent === "■ Parado" && /″\/pixel/.test(document.getElementById("g-versao").textContent), null, 30000).catch(() => {});
  ok("conectou: estado Parado, versão e escala em ″/pixel", (await txt("g-versao")) === "PHD2 2.6.13 · 1,50″/pixel", await txt("g-versao"));
  ok("o botão vira Desconectar e os campos de endereço travam", (await txt("g-conectar")) === "Desconectar" && await desabilitado("g-host"));
  ok("parado: Buscar estrela, Loop, Iniciar e Parar ligados; Pausar e Dither desligados", !(await desabilitado("g-buscar")) && !(await desabilitado("g-loop")) && !(await desabilitado("g-guiar")) && !(await desabilitado("g-parar")) && await desabilitado("g-pausar") && await desabilitado("g-dither"));

  // 80 passos conhecidos
  phd2.emitir({ Event: "StartGuiding" });
  const N = 80, passos = [];
  for (let i = 1; i <= N; i++) {
    const ra = 0.5 * Math.sin(i / 5), dec = 0.3 * Math.cos(i / 7), raMs = Math.round(Math.abs(ra) * 200), decMs = i % 3 === 0 ? 0 : Math.round(Math.abs(dec) * 150);
    passos.push({ i, t: i * 2, ra, dec, raMs, decMs, raDir: ra >= 0 ? "East" : "West", decDir: dec >= 0 ? "North" : "South" });
    phd2.passo(i, i * 2, ra, dec, raMs, ra >= 0 ? "East" : "West", decMs, dec >= 0 ? "North" : "South");
  }
  await aguardar(() => document.getElementById("g-n").textContent === "80", null, 10000);
  ok("estado Guiando", (await txt("g-estado")) === "● Guiando", await txt("g-estado"));
  const rmsRa = Math.sqrt(passos.reduce((a, p) => a + (p.ra * 1.5) ** 2, 0) / N), rmsDec = Math.sqrt(passos.reduce((a, p) => a + (p.dec * 1.5) ** 2, 0) / N);
  ok("RMS RA confere com a conta independente", (await txt("g-rms-ra")) === nf(rmsRa) + "″", `${await txt("g-rms-ra")} esperado ${nf(rmsRa)}″`);
  ok("RMS Dec confere", (await txt("g-rms-dec")) === nf(rmsDec) + "″", `${await txt("g-rms-dec")} esperado ${nf(rmsDec)}″`);
  ok("RMS total confere", (await txt("g-rms-tot")) === nf(Math.hypot(rmsRa, rmsDec)) + "″", `${await txt("g-rms-tot")} esperado ${nf(Math.hypot(rmsRa, rmsDec))}″`);
  ok("SNR e HFD do último passo", (await txt("g-snr")) === "25,5" && (await txt("g-hfd")) === "2,8");

  // gráfico
  const contar = sel => pag.$$eval(sel, n => n.length);
  const pontos = sel => pag.$eval(sel, e => e.getAttribute("points").trim().split(/\s+/).length);
  ok("linha de RA com 80 pontos e linha de Dec com 80 pontos", (await pontos("#g-grafico .g-linha.g-ra")) === N && (await pontos("#g-grafico .g-linha.g-dec")) === N);
  ok("uma barra de pulso por passo com correção (RA e Dec)", (await contar("#g-grafico .g-barra.g-ra")) === passos.filter(p => p.raMs > 0).length && (await contar("#g-grafico .g-barra.g-dec")) === passos.filter(p => p.decMs > 0).length,
    `${await contar("#g-grafico .g-barra.g-ra")} ${await contar("#g-grafico .g-barra.g-dec")}`);
  ok("legenda com RA e Dec e título do eixo em segundos de arco", /RA/.test(await pag.$eval(".g-legenda", e => e.textContent)) && /Dec/.test(await pag.$eval(".g-legenda", e => e.textContent)) && (await pag.$$eval("#g-grafico text", t => t.some(x => x.textContent === "Erro (″)"))));
  const ult = passos[N - 1];
  ok("rótulos diretos no fim das linhas com o valor atual", await pag.$$eval("#g-grafico text", (t, a, b) => t.some(x => x.textContent === a) && t.some(x => x.textContent === b), "RA " + comSinal(ult.ra * 1.5), "Dec " + comSinal(ult.dec * 1.5)), `${"RA " + comSinal(ult.ra * 1.5)} / ${"Dec " + comSinal(ult.dec * 1.5)}`);
  ok("zero destacado e grade discreta", (await contar("#g-grafico .g-zero")) >= 2 && (await contar("#g-grafico .g-grade")) >= 4);

  // hover: mira + dica com os dois valores do passo mais próximo
  const caixa = await (await pag.$("#g-grafico svg")).boundingBox();
  await pag.mouse.move(caixa.x + caixa.width * 0.5, caixa.y + 80); await espera(150);
  const dica = await pag.$eval("#g-tip", e => ({ vis: !e.hidden, txt: e.textContent }));
  const nPasso = +(/passo (\d+)/.exec(dica.txt) || [])[1], pp = passos[nPasso - 1];
  ok("passar o mouse mostra a dica com o passo mais próximo", dica.vis && nPasso >= 1 && nPasso <= N, dica.txt);
  ok("a dica mostra RA e Dec desse passo, com sinal e pulso", pp && dica.txt.includes(comSinal(pp.ra * 1.5) + "″") && dica.txt.includes(comSinal(pp.dec * 1.5) + "″") && (!pp.raMs || dica.txt.includes(`pulso ${pp.raMs} ms ${pp.raDir === "East" ? "leste" : "oeste"}`)), dica.txt);
  ok("a mira vertical aparece", await pag.$eval("#g-grafico .g-mira", e => e.getAttribute("visibility") === "visible"));
  await pag.mouse.move(caixa.x + caixa.width * 0.5, caixa.y + caixa.height + 40); await espera(150);
  ok("tirar o mouse esconde a dica", await pag.$eval("#g-tip", e => e.hidden));
  await pag.evaluate(() => document.querySelector("#g-grafico svg").focus()); await pag.keyboard.press("ArrowLeft"); await espera(150);
  ok("pelo teclado: seta para a esquerda mostra o passo anterior", /passo 79/.test(await txt("g-tip")), await txt("g-tip"));
  await pag.keyboard.press("Escape"); await espera(100);

  // gráfico do alvo e tabela
  ok("gráfico do alvo com os últimos 60 passos, o mais novo destacado", (await contar("#g-alvo circle.g-alvo-ponto")) === 60 && (await contar("#g-alvo circle.g-novo")) === 1);
  ok("tabela com 30 linhas, a mais recente primeiro", (await contar("#g-tabela tbody tr")) === 30 && (await pag.$eval("#g-tabela tbody tr td", e => e.textContent)) === nf(N * 2, 1));
  await pag.select("#g-janela", "60"); await espera(200);
  ok("janela de 60 passos: linhas com 60 pontos e RMS recalculado sobre eles", (await pontos("#g-grafico .g-linha.g-ra")) === 60 && (await txt("g-n")) === "60" && (await txt("g-rms-ra")) === nf(Math.sqrt(passos.slice(-60).reduce((a, p) => a + (p.ra * 1.5) ** 2, 0) / 60)) + "″");
  await pag.select("#g-janela", "120");

  // cores: dia (cinza-claro e vermelho) e noite (vermelho, Dec tracejado)
  /* o gráfico é redesenhado o tempo todo: procura e lê de uma vez, senão lê um elemento que já saiu da tela */
  const cor = (sel, prop = "stroke") => pag.evaluate((s, p) => getComputedStyle(document.querySelector(s))[p], sel, prop);
  ok("de dia: RA cinza-claro (#d9dbde) e Dec vermelho (#c4564a)", (await cor("#g-grafico .g-linha.g-ra")) === "rgb(217, 219, 222)" && (await cor("#g-grafico .g-linha.g-dec")) === "rgb(196, 86, 74)", `${await cor("#g-grafico .g-linha.g-ra")} ${await cor("#g-grafico .g-linha.g-dec")}`);
  ok("de dia: as duas linhas são contínuas", (await cor("#g-grafico .g-linha.g-dec", "strokeDasharray")) === "none", `${await cor("#g-grafico .g-linha.g-ra", "strokeDasharray")} / ${await cor("#g-grafico .g-linha.g-dec", "strokeDasharray")} body=${await pag.evaluate(() => document.body.className)}`);
  await pag.click("#noite"); await pag.waitForFunction(() => document.body.classList.contains("noite"), { timeout: 5000 });
  await pag.waitForFunction(() => { const l = document.querySelector("#g-grafico .g-linha.g-ra"), d = document.querySelector("#g-grafico .g-linha.g-dec"); return l && d && getComputedStyle(l).stroke === "rgb(255, 107, 90)" && getComputedStyle(d).strokeDasharray !== "none"; }, { timeout: 8000 }).catch(() => {}); // o gráfico se redesenha a cada segundo
  ok("modo noturno: tons de vermelho e Dec tracejado (não depende só da cor)", /^rgb\(255, 107, 90\)$/.test(await cor("#g-grafico .g-linha.g-ra")) && (await cor("#g-grafico .g-linha.g-dec", "strokeDasharray")) !== "none", `${await cor("#g-grafico .g-linha.g-ra")} ${await cor("#g-grafico .g-linha.g-dec", "strokeDasharray")}`);
  await pag.screenshot({ path: "teste/guiagem.png" });
  await pag.click("#noite");

  // botões
  ok("guiando: Pausar e Dither ligados, Iniciar desligado", !(await desabilitado("g-pausar")) && !(await desabilitado("g-dither")) && await desabilitado("g-guiar"));
  await pag.click("#g-pausar"); await espera(1800);
  ok("Pausar manda set_paused true", pedidos("set_paused").pop()?.params[0] === true);
  phd2.emitir({ Event: "Paused" }); await aguardar(() => document.getElementById("g-pausar").textContent === "Continuar");
  ok("pausado: estado e botão Continuar", (await txt("g-estado")) === "⏸ Pausado");
  await pag.click("#g-pausar"); await espera(1800);
  ok("Continuar manda set_paused false", pedidos("set_paused").pop()?.params[0] === false);
  phd2.emitir({ Event: "Resumed" }); await aguardar(() => document.getElementById("g-estado").textContent === "● Guiando");

  await pag.click("#g-dither"); await espera(1800);
  ok("Dither pede confirmação na tela e manda dither 5 px com settle", pedidos("dither").length === 1 && pedidos("dither")[0].params[0] === 5 && pedidos("dither")[0].params[1] === false && pedidos("dither")[0].params[2].pixels === 1.5);
  phd2.emitir({ Event: "Settling", Distance: 0.8, Time: 3, SettleTime: 10, StarLocked: true });
  await aguardar(() => /assentando/.test(document.getElementById("g-estado").textContent));
  ok("durante o dither mostra 'assentando' com distância e tempo", (await txt("g-estado")).includes("assentando (0,8 px, 3 de 10 s)"), await txt("g-estado"));
  phd2.emitir({ Event: "SettleDone", Status: 0 });

  await pag.click("#g-parar"); await espera(1800);
  ok("Parar guiagem manda stop_capture", pedidos("stop_capture").length >= 1);
  phd2.emitir({ Event: "GuidingStopped" }); await aguardar(() => document.getElementById("g-estado").textContent === "■ Parado");

  await pag.evaluate(() => { window.__auto = false; });
  await pag.click("#g-guiar"); await espera(1800);
  ok("Iniciar guiagem abre a janela de segurança e exige a caixa", await modalVisivel() && await pag.$eval("#modal-ok", e => e.disabled) && /pulsos de correção/.test(await txt("modal-texto")) && /ao lado do telescópio/.test(await txt("modal-exige-texto")));
  ok("sem confirmar, nada foi enviado ao PHD2", pedidos("guide").length === 0);
  await pag.click("#modal-cancelar"); await espera(200);
  ok("cancelar não inicia a guiagem", pedidos("guide").length === 0 && !(await modalVisivel()));
  await pag.click("#g-guiar"); await pag.click("#modal-check"); await pag.click("#modal-ok"); await espera(1800);
  const g1 = pedidos("guide")[0];
  ok("confirmando, manda guide com settle 1,5 px / 10 s / 60 s e sem recalibrar", g1 && g1.params[0].pixels === 1.5 && g1.params[0].time === 10 && g1.params[0].timeout === 60 && g1.params[1] === false, JSON.stringify(g1));
  await pag.evaluate(() => { window.__auto = true; });
  await pag.click("#g-recal"); await pag.click("#g-guiar"); await espera(1800);
  ok("com 'Recalibrar' marcado, pede recalibração", pedidos("guide")[1]?.params[1] === true);
  await pag.click("#g-recal");

  await pag.click("#g-buscar"); await espera(1800);
  ok("Buscar estrela mostra a posição que o PHD2 devolveu", /Estrela encontrada em 512,3, 384,2/.test(await txt("aviso")), await txt("aviso"));
  await pag.click("#g-loop"); await espera(1800);
  ok("Loop manda loop", pedidos("loop").length === 1);

  // alertas
  phd2.emitir({ Event: "StartGuiding" }); await aguardar(() => document.getElementById("g-estado").textContent === "● Guiando");
  phd2.emitir({ Event: "StarLost", Frame: 90, Time: 180, StarMass: 0, SNR: 0, AvgDist: 0, ErrorCode: 1, Status: "Star lost" });
  await aguardar(() => document.getElementById("g-estado").textContent === "⚠ Estrela perdida");
  ok("estrela perdida: estado com ícone e aviso escrito", /Estrela perdida/.test(await txt("g-aviso")), await txt("g-aviso"));
  phd2.emitir({ Event: "StartGuiding" }); await aguardar(() => document.getElementById("g-estado").textContent === "● Guiando");

  // segurança: Parar geral e apontar o telescópio
  const n0 = pedidos("stop_capture").length;
  await pag.click("#parar"); await espera(600);
  ok("o botão PARAR geral também manda stop_capture ao PHD2", pedidos("stop_capture").length > n0);
  phd2.emitir({ Event: "StartGuiding" }); await aguardar(() => document.getElementById("g-estado").textContent === "● Guiando");
  await pag.click("[data-aba=conexao]"); await pag.select("#placa-tipo", "sim"); await pag.click("#placa-ligar");
  await pag.waitForFunction(() => document.getElementById("modo").textContent.startsWith("Simulação"), { timeout: 8000 });
  await pag.click("[data-aba=controle]");
  const botoes = await pag.$$("#alvos button"); await botoes[1].click(); await espera(400);
  const n1 = pedidos("stop_capture").length;
  await pag.click("#ir"); await espera(1500);
  ok("apontar o telescópio com a guiagem ligada para a guiagem antes", pedidos("stop_capture").length > n1);
  await pag.click("[data-aba=guiagem]");
  ok("e avisa que a guiagem foi parada para apontar", /Guiagem parada para apontar o telescópio/.test(await txt("g-aviso")), await txt("g-aviso"));
  await pag.click("#parar");

  // sem calibração: valores em pixels
  await pag.click("#g-conectar"); await aguardar(() => document.getElementById("g-conectar").textContent === "Conectar ao PHD2");
  ok("desconectar volta ao estado inicial", (await txt("g-estado")) === "○ Desconectado" && await desabilitado("g-buscar"));
  phd2.config.escala = null;
  await pag.click("#g-conectar"); await aguardar(() => /sem calibração/.test(document.getElementById("g-versao").textContent));
  phd2.emitir({ Event: "StartGuiding" }); for (let i = 1; i <= 5; i++) phd2.passo(i, i, 0.4, -0.2);
  await aguardar(() => document.getElementById("g-n").textContent === "5");
  ok("sem escala: gráfico e RMS em pixels", (await txt("g-rms-ra")).endsWith(" px") && await pag.$$eval("#g-grafico text", t => t.some(x => x.textContent === "Erro (px)")), await txt("g-rms-ra"));

  // PHD2 sem servidor ligado
  await pag.click("#g-conectar"); await aguardar(() => document.getElementById("g-conectar").textContent === "Conectar ao PHD2");
  phd2.fechar();
  await pag.click("#g-conectar"); await aguardar(() => /Enable Server/.test(document.getElementById("g-aviso").textContent), null, 6000);
  ok("PHD2 fechado ou sem servidor: o aviso ensina a ligar (Tools > Enable Server)", /Enable Server/.test(await txt("g-aviso")), await txt("g-aviso"));
  ok("sem erros na página", erros.length === 0, erros.join(" | "));
} finally {
  await nav.close(); srv.kill(); phd2.fechar();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
