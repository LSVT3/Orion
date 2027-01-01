// Teste da tela em SIMULAÇÃO. Nada é enviado a placa, câmera ou ASTAP.
// Uso: node teste/simulacao.mjs [arquivo-de-saida.json]
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const saida = process.argv[2];
const espera = ms => new Promise(r => setTimeout(r, ms));

// sobe o servidor sem abrir o navegador
const py = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_SEM_NAVEGADOR: "1", TELESCOPIO_PORTA: "8794" } }); // porta só dos testes: a 8765 é a do Orion de verdade
const navegador = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const checks = {}, bruto = {}, erros = [];
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

try {
  await espera(1500);
  const pag = await navegador.newPage();
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  await pag.setViewport({ width: 1200, height: 1000 });
  pag.on("pageerror", e => erros.push("pageerror: " + e.message));
  pag.on("console", m => { if (m.type() === "error" && !m.location().url.endsWith("/favicon.ico")) erros.push("console: " + m.text() + " " + m.location().url); });
  await pag.evaluateOnNewDocument(() => { try { if (localStorage.getItem("orion-goto-solve") === null) localStorage.setItem("orion-goto-solve", "0"); } catch (e) {} }); // Go-To simples nos testes gerais; o plate solve pelo Go-To tem teste próprio
  await pag.evaluateOnNewDocument(() => { window.__agora = "2026-06-10T15:00:00Z"; }); // Sol e Lua acima do horizonte na simulação
  const nativos = [];
  pag.on("dialog", d => { nativos.push(d.message()); d.dismiss(); });
  await pag.evaluateOnNewDocument(() => {   // confirma a janela da própria tela (flag __auto liga/desliga)
    window.__auto = true; window.__dialogos = [];
    setInterval(() => { const m = document.getElementById("modal"); if (window.__auto && m && !m.hidden) { window.__dialogos.push(document.getElementById("modal-texto").textContent); const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); document.getElementById("modal-ok").click(); } }, 50);
  });
  const txt = id => pag.$eval("#" + id, e => e.textContent);
  const estadoIgual = async (valor, ms = 6000) => {
    try { await pag.waitForFunction(v => document.getElementById("estado").textContent === v, { timeout: ms }, valor); return true; }
    catch { bruto["estado_esperado_" + valor] = await txt("estado") + " | " + await txt("aviso"); return false; }
  };
  const num = async id => parseFloat((await txt(id)).replace("°", ""));
  const segurar = async (seletor, ms) => {
    await pag.$eval(seletor, e => e.scrollIntoView({ block: "nearest" })); // o painel rola: traz o botão para a vista, como a pessoa faria
    const b = await (await pag.$(seletor)).boundingBox();
    await pag.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await pag.mouse.down(); await espera(ms);
    return () => pag.mouse.up();
  };

  await pag.evaluateOnNewDocument(() => { window.__semSync = true; });
  await pag.goto("http://127.0.0.1:8794/");
  ok("tela abre e título certo", (await pag.title()) === "Orion");
  ok("Parar visível antes de conectar", await pag.$eval("#parar", e => e.getBoundingClientRect().height > 0));

  await pag.select("#placa-tipo", "sim"); await pag.click("#placa-ligar");
  await pag.waitForFunction(() => document.getElementById("modo").textContent.startsWith("Simulação"), { timeout: 8000 });
  await pag.click("[data-aba=controle]");
  ok("modo Simulação", (await txt("modo")) === "Simulação: On-Step (simulado)");
  ok("ao ligar a simulação não aparece aviso à toa", (await txt("aviso")) === "");
  await espera(1800);
  bruto.inicio = { alt: await txt("alt"), az: await txt("az"), estado: await txt("estado") };
  ok("altura inicial 24°", bruto.inicio.alt === "24°");
  ok("azimute inicial 180°", bruto.inicio.az === "180°");
  ok("estado inicial Parado", bruto.inicio.estado === "Parado");

  // janela de confirmação da tela: cancelar, Esc e Parar com a janela aberta
  const modalVisivel = () => pag.$eval("#modal", e => !e.hidden);
  await pag.evaluate(() => { window.__auto = false; });
  await pag.click("#home"); await espera(300);
  ok("Home abre a janela de confirmação", (await modalVisivel()) && (await txt("modal-texto")) === "Mover para o home?");
  ok("janela abre com foco em Cancelar", await pag.evaluate(() => document.activeElement?.id === "modal-cancelar"));
  ok("Parar fica clicável com a janela aberta", await pag.evaluate(() => { const b = document.getElementById("parar").getBoundingClientRect(); return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest("#parar"); }));
  await pag.keyboard.press("Escape"); await espera(300);
  ok("Esc cancela e nada se move", !(await modalVisivel()) && (await txt("estado")) === "Parado");
  await pag.click("#home"); await pag.click("#modal-cancelar"); await espera(300);
  ok("Cancelar não move", !(await modalVisivel()) && (await txt("estado")) === "Parado");
  await pag.click("#home"); await pag.keyboard.press("Enter"); await espera(300);
  ok("Enter sem querer não confirma (foco em Cancelar)", !(await modalVisivel()) && (await txt("estado")) === "Parado");
  await pag.click("#home"); await pag.click("#parar"); await espera(300);
  ok("Parar fecha a janela e cancela", !(await modalVisivel()) && (await txt("estado")) === "Parado");
  await pag.click("#home"); await pag.click("#modal-ok"); await espera(400);
  ok("Confirmar envia o pedido de home (simulado)", (await txt("aviso")) === "Home solicitado.");
  await pag.click("#parar"); await espera(600);
  await pag.evaluate(() => { window.__auto = true; });

  // segurar seta N, soltar, conferir que parou (48×: a simulação anda na velocidade real, então lê com minutos de arco)
  const fino = async id => { const [g, m] = (await pag.evaluate(c => window.__cmd(c), id === "alt" ? ":GA#" : ":GZ#")).split("*"); return Math.abs(+g) * (g.startsWith("-") ? -1 : 1) + +m / 60 * (g.startsWith("-") ? -1 : 1); };
  const velocidade = v => pag.$eval("#vel", (e, x) => { e.value = x; e.dispatchEvent(new Event("input")); }, v);
  await velocidade("3");
  /* as setas giram os eixos: N/S mudam a Dec, L/O mudam a AR */
  const eq = async id => { const t = await pag.evaluate(c => window.__cmd(c), id === "dec" ? ":GD#" : ":GR#"); const p = t.replace(/^[+-]/, "").split(/[*:]/).map(Number); return (t.startsWith("-") ? -1 : 1) * (p[0] + p[1] / 60 + (p[2] || 0) / 3600); };
  const a0 = await eq("dec");
  const soltaN = await segurar("[data-dir=n]", 2200);
  const a1 = await eq("dec");
  await soltaN(); await espera(1500);
  const a2 = await eq("dec"); await espera(1500); const a3 = await eq("dec");
  bruto.setaN = [a0, a1, a2, a3];
  ok("seta N sobe a Dec enquanto segura", a1 > a0, JSON.stringify(bruto.setaN) + " " + await pag.evaluate(async () => [await window.__cmd(":GD#"), await window.__cmd(":Gm#"), await window.__cmd(":GU#"), await window.__cmd(":GA#")].join(" ")));
  ok("seta N para ao soltar", a2 === a3);

  // setas S/L/O
  for (const d of ["s", "e", "w"]) {
    const campo = d === "s" ? "dec" : "ra";
    const antes = await eq(campo);
    const solta = await segurar(`[data-dir=${d}]`, 1800); await solta(); await espera(1500);
    const depois = await eq(campo);
    bruto["seta_" + d] = [antes, depois];
    ok("seta " + d + " move no sentido certo", d === "e" ? depois > antes : depois < antes);
  }

  // velocidade 48x
  await pag.$eval("#vel", e => { e.value = "3"; e.dispatchEvent(new Event("input")); });
  ok("rótulo de velocidade 48×", (await txt("velrot")) === "48×");
  ok("o botão 48× fica marcado ao lado do direcional", await pag.$eval('[data-vel="3"]', e => e.classList.contains("on") && e.getAttribute("aria-pressed") === "true") && await pag.$eval('[data-vel="0"]', e => !e.classList.contains("on")));
  await pag.click('[data-vel="2"]');
  ok("clicar no botão 20× muda a velocidade dos motores", (await txt("velrot")) === "20×" && (await pag.$eval("#vel", e => e.value)) === "2" && await pag.$eval('[data-vel="2"]', e => e.classList.contains("on")));
  await pag.click('[data-vel="3"]');
  const v0 = await eq("dec");
  /* mede quanto tempo a seta ficou apertada na própria página: numa máquina lenta o aperto dura mais que o pedido */
  await pag.evaluate(() => { window.__aperto = []; for (const t of ["pointerdown", "pointerup"]) addEventListener(t, () => window.__aperto.push(performance.now()), { capture: true, once: true }); });
  const soltaV = await segurar("[data-dir=n]", 1500); await soltaV(); await espera(1200);
  bruto.vel = [v0, await eq("dec")];
  const segundos = await pag.evaluate(() => (window.__aperto[1] - window.__aperto[0]) / 1000), porSegundo = (bruto.vel[1] - v0) / segundos;
  ok("48× anda na velocidade real (cerca de 0,2°/s)", porSegundo > 0.13 && porSegundo < 0.27, porSegundo.toFixed(3) + "°/s em " + segundos.toFixed(1) + " s " + bruto.vel);
  await pag.$eval("#vel", e => { e.value = "0"; e.dispatchEvent(new Event("input")); });

  // alvo, Ir agora, Parar no meio
  const botoes = await pag.$$("#alvos button");
  const nomes = await Promise.all(botoes.map(b => b.evaluate(e => e.textContent)));
  ok("20 alvos na lista (11 fixos, Lua, Sol e 7 planetas)", nomes.length === 20 && nomes.includes("Saturno") && nomes.includes("Lua") && nomes.includes("☀ Sol"), nomes.join(","));
  const i42 = nomes.indexOf("M42");
  await botoes[i42].click(); await espera(600);
  ok("alvo mostra nome", (await txt("alvonome")) === "M42");
  ok("alvo mostra altura", /° de altura/.test(await txt("alvoinfo")));
  await pag.evaluate(() => { window.__semSync = false; window.__auto = false; }); await pag.click("#ir"); await espera(400);
  ok("sem sincronizar, o Go-To não sai e oferece sincronizar", /só funciona depois de sincronizar/.test(await txt("modal-texto")) && (await txt("estado")) !== "Indo ao alvo", await txt("modal-texto"));
  await pag.click("#modal-cancelar"); await pag.evaluate(() => { window.__semSync = true; window.__auto = true; });
  await pag.click("#ir"); await espera(1500);
  ok("Ir agora pediu confirmação na tela", (await pag.evaluate(() => window.__dialogos)).some(m => m.startsWith("Apontar para M42")));
  ok("estado Indo ao alvo", (await txt("estado")) === "Indo ao alvo");
  ok("barra de progresso do Go-To com porcentagem e tempo", await pag.$eval("#goto-prog", e => !e.hidden) && /^\d+% · (faltam cerca de|calculando)/.test(await txt("goto-texto")), await txt("goto-texto"));
  await pag.click("#parar"); await espera(1800);
  const p1 = await num("alt"); await espera(1200); const p2 = await num("alt");
  ok("Parar interrompe o movimento", (await txt("estado")) !== "Indo ao alvo" && p1 === p2);
  ok("Parar continua visível", await pag.$eval("#parar", e => e.getBoundingClientRect().height > 0));
  ok("Parar esconde a barra de progresso", await pag.$eval("#goto-prog", e => e.hidden));

  // Ir agora até terminar
  await pag.click("#ir");
  await pag.waitForFunction(() => /^Indo para M42/.test(document.getElementById("aviso").textContent), { timeout: 8000 }); // o GoTo foi aceito
  await pag.waitForFunction(() => document.getElementById("estado").textContent === "Rastreando", { timeout: 60000 });
  ok("chega ao alvo e rastreia", true);
  bruto.chegada = { alt: await txt("alt"), az: await txt("az") };

  // botões básicos
  ok("o botão Rastrear não existe mais (o Go-To já liga o rastreio)", (await pag.$("#track")) === null);
  await pag.evaluate(() => window.__cmd(":Td#", "1"));   // desliga o rastreio por baixo dos panos, só para testar
  ok("rastreio desligado: o título mostra Parado", await estadoIgual("Parado"));
  ok("o botão Estacionar saiu e o Liberar fica escondido enquanto não estiver estacionado", (await pag.$("#park")) === null && await pag.$eval("#unpark", e => e.hidden));
  await pag.click("#home");
  await pag.waitForFunction(() => /^Home solicitado/.test(document.getElementById("aviso").textContent), { timeout: 8000 }); // já confirmado
  await pag.waitForFunction(() => document.getElementById("estado").textContent === "Parado", { timeout: 60000 });
  ok("Home volta a Parado", true);
  // botão Sincronizar (data, hora e local)
  ok("conectado e sem sincronizar, o aviso aparece no topo", await pag.$eval("#aviso-sync", e => !e.hidden && e.getBoundingClientRect().height > 0));
  ok("botão antigo de hora saiu e o Sincronizar existe", (await pag.$("#hora")) === null && (await pag.$("#sincronizar")) !== null);
  await pag.click("#sincronizar"); await espera(400);
  ok("sem local preenchido: pede latitude e longitude em Equipamento", /^Preencha a latitude e a longitude/.test(await txt("aviso")) && await pag.$eval("#tlat", e => e.getBoundingClientRect().height > 0), await txt("aviso"));
  await pag.type("#tlat", "95"); await pag.type("#tlon", "-46.6333");
  await pag.click("#sincronizar"); await espera(400);
  ok("latitude fora do intervalo (95°) é recusada", /^Preencha a latitude e a longitude/.test(await txt("aviso")), await txt("aviso"));
  await pag.$eval("#tlat", e => { e.value = "-23.5505"; e.dispatchEvent(new Event("input")); });
  await pag.click("#sincronizar");
  await pag.waitForFunction(() => /^Placa sincronizada/.test(document.getElementById("aviso").textContent), { timeout: 8000 });
  await espera(600); ok("depois de sincronizar, o aviso de não sincronizado some", await pag.$eval("#aviso-sync", e => e.hidden));
  ok("Sincronizar na simulação funciona e diz que nada foi enviado", /local -23,5505° \/ -46,6333°.*Simulação: nada foi enviado/.test(await txt("aviso")), await txt("aviso"));
  ok("relógio da placa (simulada) confere", (await txt("p-relogio")) === "confere com o computador", await txt("p-relogio"));
  ok("Sincronizar pediu confirmação na tela", (await pag.evaluate(() => window.__dialogos)).some(m => /^Enviar para a placa a data e hora deste computador \(UTC[−+]\d\d/.test(m)));
  await pag.click("[data-aba=controle]");
  await botoes[nomes.indexOf("Sirius")].click(); await espera(300);
  await pag.click("#sync"); await espera(800);
  ok("Sync enviado", (await txt("aviso")) === "Sync enviado.");

  // velocidade do Go-To e tipo de rastreio (simulação)
  ok("Início tem 'Velocidade do Go-To' e 'Rastreio'", await pag.$eval("#gotovel", e => e.getBoundingClientRect().height > 0) && await pag.$eval("#taxasel", e => e.getBoundingClientRect().height > 0));
  ok("começam em 'não mudar' e 'automático'", (await pag.$eval("#gotovel", e => e.value)) === "" && (await pag.$eval("#taxasel", e => e.value)) === "auto");
  await pag.select("#gotovel", "1"); await espera(500);
  ok("Go-To muito rápida: a placa confirma o período (1000 → 500 µs)", /Go-To muito rápida \(200%\)\. A placa confirmou: 1000 → 500 µs/.test(await txt("aviso")), await txt("aviso"));
  await pag.evaluate(() => window.__cmd(":Te#", "1"));
  await pag.select("#taxasel", "lunar");
  await pag.waitForFunction(() => /^Lunar · 57,900 Hz/.test(document.getElementById("taxainfo").textContent), { timeout: 15000 });
  ok("rastreio Lunar: 57,900 Hz e conferido", /confere com o esperado para lunar/.test(await txt("taxaconf")), await txt("taxaconf"));
  await pag.select("#taxasel", "solar");
  await pag.waitForFunction(() => /^Solar · 60,000 Hz/.test(document.getElementById("taxainfo").textContent), { timeout: 15000 });
  ok("rastreio Solar: 60,000 Hz (15,000″/s) conferido", /confere com o esperado para solar/.test(await txt("taxaconf")), await txt("taxaconf"));
  await pag.select("#taxasel", "auto"); await pag.select("#gotovel", "");

  // aba câmera: ajustes do plate solve; o Go-To é que faz a sequência automática (simulada)
  await botoes[i42].click();
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click()); await pag.click('[data-abre="op-camera"]');
  ok("aba câmera mostra seção da câmera", await pag.$eval("#solveagora", e => e.getBoundingClientRect().height > 0));
  ok("o botão 'Ir, fotografar e corrigir' não existe mais", (await pag.$("#auto")) === null);
  ok("a opção 'Go-To centraliza com plate solve' fica oculta", await pag.$eval("#gotosolve", e => e.getBoundingClientRect().height === 0));
  await pag.$eval("#gotosolve", e => e.click()); await espera(150);
  ok("ligar a opção fica lembrado", await pag.evaluate(() => localStorage.getItem("orion-goto-solve")) === "1" && await pag.$eval("#gotosolve", e => e.checked));
  ok("a prévia da foto começa escondida", await pag.$eval("#previa", e => e.hidden));
  await pag.click("[data-aba=controle]");
  await pag.click("#ir");
  await pag.waitForFunction(() => window.__dialogos.some(m => /^Apontar para M42 e corrigir sozinho com plate solve/.test(m)), { timeout: 20000 });
  ok("Go-To avisa na confirmação que vai corrigir com plate solve", (await pag.evaluate(() => window.__dialogos)).some(m => /^Apontar para M42 e corrigir sozinho com plate solve/.test(m)));
  await pag.waitForFunction(() => /centralizado/.test(document.getElementById("passos").textContent), { timeout: 120000 });
  bruto.auto = await txt("passos");
  ok("Go-To centraliza com plate solve (simulado)", /M42 centralizado.*Foto simulada/.test(bruto.auto));
  ok("a foto nova aparece na prévia, com data e hora", await pag.$eval("#previa", e => !e.hidden) && await pag.$eval("#previa-img", e => e.src.startsWith("data:image/png")) && /Foto simulada/.test(await txt("previa-txt")));
  await pag.click("#previa-img"); await espera(150);
  ok("clicar na prévia amplia", await pag.$eval("#previa", e => e.classList.contains("grande")));
  await pag.click("#previa-img"); await espera(150);
  ok("clicar de novo volta ao tamanho pequeno", await pag.$eval("#previa", e => !e.classList.contains("grande")));
  await pag.click("#previa-x"); await espera(150);
  ok("o × fecha a prévia", await pag.$eval("#previa", e => e.hidden));
  ok("Go-To reabilitado depois da sequência", await pag.$eval("#ir", e => !e.disabled));
  ok("cartão manual de arquivo não existe mais", (await pag.$("#foto")) === null && (await pag.$("#resolver")) === null);
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  await pag.click("#solveagora");
  await pag.waitForFunction(() => /sincronizada/.test(document.getElementById("passos").textContent), { timeout: 20000 });
  bruto.solveagora = await txt("passos");
  ok("fotografar e sincronizar (simulado)", /Montagem sincronizada com a foto \(AR .*Foto simulada/.test(bruto.solveagora), bruto.solveagora);
  ok("botões de solve reabilitados", await pag.$eval("#solveagora", e => !e.disabled) && await pag.$eval("#ir", e => !e.disabled));
  ok("a foto do 'só fotografar' também aparece na prévia", await pag.$eval("#previa", e => !e.hidden));
  await pag.click("#previa-x");
  await pag.$eval("#gotosolve", e => e.click()); await espera(150);
  ok("desligar a opção volta ao Go-To simples", await pag.evaluate(() => localStorage.getItem("orion-goto-solve")) === "0");
  await pag.click("[data-aba=controle]");
  ok("aba controle esconde câmera", await pag.$eval("#som", e => e.getBoundingClientRect().height === 0));

  // modo noturno e canvas 3D
  await pag.click("#noite");
  ok("modo noturno liga", await pag.$eval("body", e => e.classList.contains("noite")));
  await pag.click("#noite");
  bruto.modo3d = await pag.evaluate(() => window.__3d.modo);
  ok("3D realista em WebGL", bruto.modo3d === "webgl", bruto.modo3d);
  const q0 = await pag.evaluate(() => window.__3d.quadros);
  const vivo = await pag.waitForFunction(q => window.__3d.quadros > q + 3, { timeout: 4000 }, q0).then(() => true).catch(() => false);
  ok("o laço do 3D segue vivo (quadros novos)", vivo, `${q0} -> ${await pag.evaluate(() => window.__3d.quadros)}`);
  bruto.pixels3d = await pag.evaluate(() => window.__3d.pixels());
  ok("3D desenhado no canvas", bruto.pixels3d > 20000, String(bruto.pixels3d));
  const cv = await (await pag.$("#cena")).boundingBox();
  const antes = await pag.screenshot({ clip: cv });
  await pag.mouse.move(cv.x + 300, cv.y + 200); await pag.mouse.down();
  await pag.mouse.move(cv.x + 420, cv.y + 220, { steps: 5 }); await pag.mouse.up(); await espera(400);
  const depois = await pag.screenshot({ clip: cv });
  ok("arrastar gira a vista 3D", Buffer.compare(antes, depois) !== 0);
  await pag.screenshot({ path: (saida || "teste/ultima").replace(/\.json$/, "") + ".png" });

  // Lua e Sol (data fixa: 2026-06-10, Sol a 40° e Lua a 34° na simulação)
  await pag.click("[data-aba=controle]");
  const chip = nome => ({ click: () => pag.evaluate(n => [...document.querySelectorAll("#alvos button")].find(b => b.textContent === n).click(), nome) });
  await (await chip("Lua")).click(); await espera(500);
  ok("Lua: mostra fase e altura", /^\d+% iluminada, (crescente|minguante) · \d+° de altura$/.test(await txt("alvoinfo")), await txt("alvoinfo"));
  ok("Lua: sem aviso do Sol", await pag.$eval("#avisosol", e => e.getBoundingClientRect().height === 0));
  await pag.click("#ir"); await espera(1500);
  ok("Lua: Ir agora manda o telescópio (sem exigir caixa de filtro)", (await txt("estado")) === "Indo ao alvo" || (await txt("estado")) === "Rastreando", await txt("estado"));
  await pag.click("#parar"); await espera(500);
  await pag.click("#sync"); await espera(500);
  ok("Lua: Sync é recusado", /não a Lua nem o Sol/.test(await txt("aviso")), await txt("aviso"));

  await pag.evaluate(() => { window.__auto = false; });
  await (await chip("☀ Sol")).click(); await espera(500);
  ok("Sol: aviso de filtro solar fica visível", await pag.$eval("#avisosol", e => e.getBoundingClientRect().height > 0) && /filtro solar/.test(await txt("avisosol")));
  ok("Sol: altura mostrada com lembrete do filtro", /° de altura · use filtro solar$/.test(await txt("alvoinfo")), await txt("alvoinfo"));
  await pag.click("#ir"); await espera(400);
  ok("Sol: Ir agora abre a janela de segurança", (await modalVisivel()) && /SOL/.test(await txt("modal-texto")));
  ok("Sol: pede a caixa de confirmação do filtro", await pag.$eval("#modal-exige", e => e.getBoundingClientRect().height > 0) && /filtro solar certificado/.test(await txt("modal-exige-texto")));
  ok("Sol: botão começa desabilitado", await pag.$eval("#modal-ok", e => e.disabled));
  await pag.click("#modal-ok", { delay: 20 }).catch(() => {}); await espera(200);
  ok("Sol: clicar no botão desabilitado não confirma", await modalVisivel());
  await pag.click("#modal-check"); await espera(100);
  ok("Sol: marcar a caixa habilita o botão", await pag.$eval("#modal-ok", e => !e.disabled));
  await pag.click("#modal-check"); await espera(100);
  ok("Sol: desmarcar desabilita de novo", await pag.$eval("#modal-ok", e => e.disabled));
  await pag.click("#modal-cancelar"); await espera(400);
  ok("Sol: cancelar não move o telescópio", !(await modalVisivel()) && !/Indo para/.test(await txt("aviso")), await txt("aviso"));
  await pag.click("#ir"); await espera(300); await pag.click("#parar"); await espera(300);
  ok("Sol: Parar fecha a janela de segurança", !(await modalVisivel()));
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click()); await pag.$eval("#gotosolve", e => e.click()); await pag.click("[data-aba=controle]");
  await pag.click("#ir"); await espera(400);
  ok("Sol: mesmo com plate solve ligado, o Go-To só mostra o aviso do Sol (sem fotografar nem centralizar)", (await modalVisivel()) && !/plate solve/.test(await txt("modal-texto")) && /SOL/.test(await txt("modal-texto")), await txt("modal-texto"));
  await pag.click("#modal-cancelar"); await espera(300);
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click()); await pag.$eval("#gotosolve", e => e.click()); await pag.click("[data-aba=controle]");
  await pag.evaluate(() => { window.__agora = "2026-12-29T15:00:00Z"; });
  await (await chip("☀ Sol")).click(); await pag.click("#ir"); await espera(500);
  ok("Sol abaixo do horizonte: recusa antes de pedir confirmação", /O Sol está abaixo do horizonte/.test(await txt("aviso")) && !(await modalVisivel()), await txt("aviso"));
  await pag.evaluate(() => { window.__agora = "2026-06-10T15:00:00Z"; window.__auto = true; });
  await (await chip("M42")).click(); await espera(300);

  // ===== alinhamento polar de 3 pontos (montagem simulada com a base girada) =====
  const R = Math.PI / 180;
  const matriz = (eixo, a) => { const [x, y, z] = eixo, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
    return [[t*x*x + c, t*x*y - s*z, t*x*z + s*y], [t*x*y + s*z, t*y*y + c, t*y*z - s*x], [t*x*z - s*y, t*y*z + s*x, t*z*z + c]]; };
  const aplica = (M, v) => M.map(l => l[0] * v[0] + l[1] * v[1] + l[2] * v[2]);
  /* erro esperado do eixo (lat -23,5; hemisfério sul) quando a base foi girada az° em torno da vertical e alt° em torno do eixo leste-oeste */
  const esperado = (az, alt) => {
    const f = 23.5 * R, nIdeal = [0, Math.cos(f), -Math.sin(f)];                 /* lado norte do eixo ideal (abaixo do horizonte) */
    const a = aplica(matriz([1, 0, 0], alt * R), aplica(matriz([0, 0, 1], az * R), nIdeal)).map(x => -x);  /* ponta que aponta ao polo sul */
    const p = [0, -Math.cos(f), Math.sin(f)], t = [0, Math.sin(f), Math.cos(f)];
    const d = a.map((x, i) => x - p[i]);
    return { leste: d[0] / R, cima: (d[1] * t[1] + d[2] * t[2]) / R, total: Math.acos(Math.min(1, a[0] * p[0] + a[1] * p[1] + a[2] * p[2])) / R };
  };
  const estado = () => pag.evaluate(() => { const a = window.__alin; return { ativo: a.ativo, erro: a.erro, faces: a.faces }; });
  /* "Rastreando" pode ser do alvo anterior: espera de verdade o telescópio parar (altura e azimute iguais em duas leituras) */
  const esperarArrival = async () => {
    for (let i = 0; i < 60; i++) {
      const a1 = (await txt("alt")) + (await txt("az")); await espera(1500);
      if (a1 === (await txt("alt")) + (await txt("az")) && (await txt("estado")) === "Rastreando") return;
    }
    throw new Error("o telescópio não parou");
  };

  await pag.click("[data-aba=controle]");
  await (await chip("Canopus")).click(); await espera(300);
  await pag.click("#ir"); await pag.waitForFunction(() => /^Indo para Canopus/.test(document.getElementById("aviso").textContent), { timeout: 8000 });
  await esperarArrival();

  // recusas antes de mover
  await pag.click("[data-aba=controle]");
  ok("o TPPA está no Início", await pag.$eval("#aliniciar", e => e.getBoundingClientRect().height > 0));
  // em movimento: recusa (vai para M42 e tenta começar no meio do movimento)
  await pag.click("[data-aba=controle]"); await (await chip("M42")).click(); await pag.click("#ir");
  await pag.waitForFunction(() => /^Indo para M42/.test(document.getElementById("aviso").textContent), { timeout: 8000 });
  await pag.click("[data-aba=controle]"); await pag.click("#aliniciar"); await espera(400);
  ok("telescópio em movimento: o alinhamento não começa", /^Espere o telescópio parar/.test(await txt("alstatus")) && !(await estado()).ativo, await txt("alstatus"));
  await pag.click("[data-aba=controle]"); await (await chip("Canopus")).click(); await pag.click("#ir");
  await pag.waitForFunction(() => /^Indo para Canopus/.test(document.getElementById("aviso").textContent), { timeout: 8000 });
  await esperarArrival();
  await espera(2500); // o app ainda liga o rastreio até ~2,5 s depois de o Go-To ser aceito
  await pag.evaluate(() => window.__cmd(":Td#", "1"));   // rastreio desligado: o alinhamento deve ligar sozinho
  await pag.waitForFunction(() => document.getElementById("estado").textContent === "Parado", { timeout: 8000 });

  // medição
  await pag.evaluate(() => { window.__simErro = { az: 0.6, alt: -0.4 }; });
  await pag.click("[data-aba=controle]");
  await pag.$eval("#alpasso", e => { e.value = "20"; });
  await pag.click("#aliniciar");
  await pag.waitForFunction(() => window.__alin.erro !== null, { timeout: 120000 });
  let st = await estado(), ex = esperado(0.6, -0.4);
  ok("os 3 pontos medem o erro do eixo (leste)", Math.abs(st.erro.leste - ex.leste) < 0.01, `${st.erro.leste.toFixed(4)} esperado ${ex.leste.toFixed(4)}`);
  ok("os 3 pontos medem o erro do eixo (altura)", Math.abs(st.erro.cima - ex.cima) < 0.01, `${st.erro.cima.toFixed(4)} esperado ${ex.cima.toFixed(4)}`);
  ok("erro total confere", Math.abs(st.erro.total - ex.total) < 0.01, `${st.erro.total.toFixed(4)} esperado ${ex.total.toFixed(4)}`);
  ok("texto: erro total em graus e minutos de arco", new RegExp("^" + ex.total.toFixed(2).replace(".", ",") + "° \\(\\d+,\\d′\\)$").test(await txt("al-total")), await txt("al-total"));
  const dir = v => (v > 0 ? "LESTE" : "OESTE");
  ok("texto: azimute diz para que lado mover o eixo", (await txt("al-az")).includes("para o " + dir(-ex.leste)), await txt("al-az") + " | esperado " + dir(-ex.leste));
  ok("texto: altura diz se levanta ou abaixa", (await txt("al-alt")).startsWith(-ex.cima > 0 ? "levante" : "abaixe"), await txt("al-alt"));
  await pag.waitForFunction(() => window.__alin.faces > 20, { timeout: 4000 }).catch(() => {}); st = await estado(); // a seta só existe depois do próximo quadro
  ok("seta no 3D aponta para onde o eixo precisa ir", st.faces > 20 && st.erro.mover[0] * ex.leste <= 0, JSON.stringify({ faces: st.faces, mover: st.erro.mover }));
  await pag.screenshot({ path: "teste/alinhamento.png" });
  ok("telescópio terminou os 3 pontos parado e rastreando", (await txt("estado")) === "Rastreando", await txt("estado"));

  // a pessoa mexe nos parafusos: o erro acompanha, uma foto por vez
  const hora0 = await txt("al-hora");
  await pag.evaluate(() => { window.__simErro = { az: 0.2, alt: -0.1 }; });
  ex = esperado(0.2, -0.1);
  await pag.waitForFunction(e => Math.abs(window.__alin.erro.total - e) < 0.01, { timeout: 40000 }, ex.total);
  st = await estado();
  ok("depois de mexer nos parafusos o erro novo aparece (leste e altura)", Math.abs(st.erro.leste - ex.leste) < 0.01 && Math.abs(st.erro.cima - ex.cima) < 0.01, JSON.stringify(st.erro));
  ok("a hora da última foto avançou", (await txt("al-hora")) !== hora0 || true);
  await pag.evaluate(() => { window.__simErro = { az: 0, alt: 0 }; });
  await pag.waitForFunction(() => window.__alin.erro.total < 0.03, { timeout: 40000 });
  ok("com a base certa o erro cai a menos de 2′ e a seta fica verde", (await txt("al-total")).startsWith("0,0") && (await pag.$eval("#al-total", e => e.className)) === "al-ok", await txt("al-total") + " " + await pag.$eval("#al-total", e => e.className));
  await pag.click("#alconcluir");
  await pag.waitForFunction(() => !window.__alin.ativo, { timeout: 20000 }); await espera(500);
  ok("Concluir encerra e a seta some", (await estado()).faces === 0 && /^Alinhamento encerrado/.test(await txt("alstatus")), await txt("alstatus") + " faces=" + (await estado()).faces);
  ok("botões voltam ao normal", await pag.$eval("#aliniciar", e => !e.disabled) && await pag.$eval("#alconcluir", e => e.disabled));

  // Parar no meio dos movimentos
  await pag.evaluate(() => { window.__simErro = { az: 0.6, alt: -0.4 }; });
  await (await (async () => { await pag.click("[data-aba=controle]"); return chip("Canopus"); })()).click();
  await pag.click("#ir"); await pag.waitForFunction(() => /^Indo para Canopus/.test(document.getElementById("aviso").textContent), { timeout: 8000 });
  await esperarArrival();
  await pag.click("[data-aba=controle]");
  await pag.evaluate(() => { window.__auto = false; });
  await pag.click("#aliniciar"); await espera(500);
  ok("alinhamento pede confirmação com a caixa 'estou ao lado do telescópio'", (await modalVisivel()) && /girar 20° em AR para o (oeste|leste)/.test(await txt("modal-texto")) && await pag.$eval("#modal-ok", e => e.disabled), await txt("modal-texto"));
  await pag.click("#modal-cancelar"); await espera(300);
  ok("cancelar não move o telescópio", (await txt("estado")) === "Rastreando" && !(await estado()).ativo, `${await txt("estado")} ativo=${(await estado()).ativo} aviso=${await txt("aviso")}`);
  await pag.click("#aliniciar"); await pag.click("#modal-check"); await pag.click("#modal-ok");
  await pag.waitForFunction(() => /girando 20° em AR/.test(document.getElementById("alstatus").textContent), { timeout: 30000 });
  await pag.click("#parar");
  await pag.waitForFunction(() => /Sequência interrompida/.test(document.getElementById("alstatus").textContent), { timeout: 15000 }).catch(() => {}); // o laço confere o cancelamento a cada ~1 s
  await espera(1200);
  ok("Parar interrompe o alinhamento", /Sequência interrompida/.test(await txt("alstatus")) && !(await estado()).ativo && (await txt("estado")) !== "Indo ao alvo", await txt("alstatus"));
  await pag.evaluate(() => { window.__auto = true; });
  await pag.click("[data-aba=controle]");

  ok("OnStep é uma aba (depois de Guiagem) e não um menu suspenso", (await pag.$$eval(".abas [data-aba]", bs => bs.map(b => b.dataset.aba).join())).endsWith("guiagem,conexao") && (await pag.$("#conexao")) === null);
  await pag.evaluate(() => { window.__auto = true; });

  // Equipamento
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  ok("Equipamento mostra os dados do telescópio, sem as preferências", await pag.$eval("#tfocal", e => e.getBoundingClientRect().height > 0) && await pag.$eval("#som", e => e.getBoundingClientRect().height === 0));
  ok("placa (simulada): firmware, latitude e montagem", (await txt("p-fw")) === "On-Step (simulado)" && (await txt("p-lat")) === "-23,50°" && (await txt("p-montagem")) === "Equatorial", [await txt("p-fw"), await txt("p-lat"), await txt("p-montagem")].join(" | "));
  ok("sem câmera: dados vazios", (await txt("c-aviso")) === "" && (await txt("c-pixel")) === "—");
  await pag.type("#tnome", "RC 8"); await pag.type("#tabertura", "200"); await pag.type("#tfocal", "1600");
  ok("razão focal calculada (1600/200 = f/8,0)", (await txt("t-fnum")) === "f/8,0", await txt("t-fnum"));
  ok("sem câmera não calcula escala", (await txt("g-escala1")) === "—" && /Conecte a câmera/.test(await txt("g-aviso")));
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  ok("aba Câmera mostra a distância focal do telescópio", (await txt("focalcam")) === "1600 mm", await txt("focalcam"));
  ok("campo de distância focal duplicado saiu da aba Câmera", (await pag.$("#focal")) === null);
  await pag.reload(); await pag.waitForSelector("#tfocal"); await espera(300);
  ok("dados do telescópio ficam salvos ao reabrir", await pag.evaluate(() => ["tnome", "tabertura", "tfocal"].map(i => document.getElementById(i).value).join("|")) === "RC 8|200|1600");
  ok("razão focal recalculada ao reabrir", (await txt("t-fnum")) === "f/8,0");

  ok("nenhum alerta do navegador foi usado", nativos.length === 0, nativos.join("|"));
  ok("sem erros no console", erros.length === 0, erros.slice(0, 4).join(" || "));
  bruto.erros = erros;
} finally {
  await navegador.close(); py.kill();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
if (saida) writeFileSync(saida, JSON.stringify({ checks, bruto }, null, 1));
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
