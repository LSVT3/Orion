// Teste do servidor Node com PLACA FALSA, ASTAP FALSO e câmera falsa. Nada toca equipamento real.
// Uso: node teste/servidor.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import puppeteer from "puppeteer-core";
import { iniciarPlaca } from "./placa-falsa.mjs";

const PORTA = 8799, EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

/** requisição com controle total do cabeçalho Host */
const req = (metodo, caminho, { host = `127.0.0.1:${PORTA}`, tela = true, corpo = "" } = {}) => new Promise((resolve, rejeita) => {
  const r = http.request({ host: "127.0.0.1", port: PORTA, method: metodo, path: caminho, headers: { Host: host, ...(tela ? { "X-Tela": "1" } : {}), "Content-Length": Buffer.byteLength(corpo) } }, res => {
    const partes = []; res.on("data", d => partes.push(d));
    res.on("end", () => { const t = Buffer.concat(partes).toString(); let j = null; try { j = JSON.parse(t); } catch {} resolve({ status: res.statusCode, texto: t, json: j }); });
  });
  r.on("error", rejeita); r.end(corpo);
});
const cmd = (c, t = "#") => req("POST", "/cmd", { corpo: JSON.stringify({ c, t }) });

const placa = await iniciarPlaca();
const srv = spawn("node", ["servidor.cjs"], { stdio: "inherit",
  env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ASTAP_CAMINHO: path.resolve("teste/astap-falso.cjs"), ASTAP_CATALOGO: path.resolve("teste/deep_sky-falso.csv"), TELESCOPIO_CAMERA_FALSA: "1" } });
let navegador;
try {
  /* espera o servidor atender: com outros testes rodando junto, demora mais */
  for (let i = 0; i < 150 && !await fetch(`http://127.0.0.1:${PORTA}/`).then(() => true, () => false); i++) await espera(200);
  await espera(300);

  // --- segurança e rotas ---
  let r = await req("GET", "/");
  ok("GET / entrega a tela", r.status === 200 && r.texto.includes("<title>Orion</title>"));
  ok("GET em outro caminho dá 404", (await req("GET", "/tela.html")).status === 404);
  ok("GET com Host de outro site dá 404", (await req("GET", "/", { host: "evil.com" })).status === 404);
  ok("POST sem X-Tela dá 403", (await req("POST", "/cmd", { tela: false, corpo: "{}" })).status === 403);
  ok("POST com Host de outro site dá 403", (await req("POST", "/cmd", { host: "evil.com", corpo: "{}" })).status === 403);
  ok("PUT dá 403", (await req("PUT", "/cmd")).status === 403);

  // --- Wi-Fi ---
  r = await cmd(":GVP#");
  ok("comando sem Wi-Fi conectado dá erro", r.status === 500 && /nao conectado/.test(r.json.erro), r.texto);
  r = await req("POST", "/wifi", { corpo: JSON.stringify({ ip: "127.0.0.1", porta: 1 }) });
  ok("Wi-Fi em porta fechada dá erro claro", r.status === 500 && /^Nao conectou/.test(r.json.erro), r.texto);
  r = await req("POST", "/wifi", { corpo: JSON.stringify({ ip: "", porta: "abc" }) });
  ok("IP/porta inválidos dão erro", r.status === 500 && /invalidos/.test(r.json.erro), r.texto);
  r = await req("POST", "/wifi", { corpo: JSON.stringify({ ip: "127.0.0.1", porta: String(placa.porta) }) });
  ok("conecta na placa falsa", r.status === 200, r.texto);

  r = await cmd(":GVP#"); ok("resposta até # (:GVP#)", r.json?.r === "On-Step", r.texto);
  r = await cmd(":Fa#", "1"); ok("resposta de 1 caractere (:Fa#)", r.json?.r === "1", r.texto);
  r = await cmd(":Mn#", ""); ok("comando sem resposta (:Mn#)", r.status === 200 && r.json.r === "", r.texto);
  ok("placa recebeu :Mn#", placa.recebidos.some(x => x.cmd === ":Mn#"));
  for (const ruim of ["GVP#", ":GVP", ":GVP#\n:Q#", ":" + "A".repeat(60) + "#", ":Q#:FQ#"]) {
    r = await cmd(ruim); ok("rejeita comando inválido " + JSON.stringify(ruim).slice(0, 20), r.status === 500 && r.json.erro === "Comando invalido", r.texto);
  }
  r = await req("POST", "/cmd", { corpo: JSON.stringify({ c: ":GVP#", t: "x" }) });
  ok("rejeita tipo inválido", r.status === 500);

  // --- tempo esgotado e recuperação ---
  let t0 = Date.now(); r = await cmd(":ZZ#");
  ok("placa muda: erro em ~1,5 s", r.status === 500 && /sem resposta/.test(r.json.erro) && Date.now() - t0 >= 1400 && Date.now() - t0 < 2600, r.texto);
  r = await cmd(":GVP#"); ok("recupera depois do erro (reconecta)", r.json?.r === "On-Step", r.texto);

  // --- Parar fura a fila ---
  const antes = placa.recebidos.length;
  const preso = cmd(":ZZ#");                       // ocupa a fila por 1,5 s
  await espera(300);
  t0 = Date.now(); r = await req("POST", "/parar", { corpo: "{}" }); const tResp = Date.now() - t0;
  await espera(300); // a fila continua presa (1,5 s): os comandos de parar chegam por fora dela, alguns ms depois da resposta
  const chegou = placa.recebidos.slice(antes).find(x => x.cmd === ":Q#");
  ok("Parar responde na hora (sem esperar a fila)", r.status === 200 && tResp < 500, `${tResp} ms`);
  ok("placa recebeu :Q# e :FQ# enquanto a fila estava presa", chegou && placa.recebidos.slice(antes).some(x => x.cmd === ":FQ#"));
  await preso;

  // --- Parar sem conexão aberta (abre outra) ---
  placa.conexoes(); r = await req("POST", "/parar", { corpo: "{}" });
  ok("Parar repetido continua funcionando", r.status === 200);

  r = await req("POST", "/solve?ext=.fits", { corpo: "{}" });
  ok("rota /solve (upload de arquivo) não existe mais", r.status === 404, r.texto);
  ok("rota desconhecida dá 404", (await req("POST", "/qualquer", { corpo: "{}" })).status === 404);

  // --- câmera ---
  r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 61 }) });
  ok("exposição acima de 60 s recusada", r.status === 500 && /ate 60 s/.test(r.json.erro), r.texto);
  r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 0 }) });
  ok("exposição zero recusada", r.status === 500 && /ate 60 s/.test(r.json.erro), r.texto);

  r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 1 }) });
  ok("foto sem conectar a câmera dá erro", r.status === 500 && /Conecte a camera/.test(r.json.erro), r.texto);
  r = await req("POST", "/camera/conectar", { corpo: "{}" });
  ok("conecta na câmera falsa", r.status === 200 && r.json.nome === "Camera falsa (teste)", r.texto);
  ok("conexão devolve as informações da câmera", r.json.info?.resX === 64 && r.json.info?.pixX === 3.76 && r.json.info?.maxBin === 4, r.texto);
  t0 = Date.now(); r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 1, focal: "530" }) });
  ok("foto -> FITS -> ASTAP falso devolve a posição", r.status === 200 && Math.abs(r.json.ra - 5.588) < 1e-6 && r.json.dec === -5.39, r.texto);
  ok("a foto levou pelo menos a exposição (1 s)", Date.now() - t0 >= 1000, `${Date.now() - t0} ms`);
  r = await req("POST", "/camera/previa", { corpo: JSON.stringify({ desde: 0 }) });
  ok("a prévia da foto sai em PNG (data URL) e o contador sobe", r.status === 200 && r.json.seq >= 1 && /^data:image\/png;base64,iVBOR/.test(r.json.previa) && r.json.previa.length > 200, r.texto.slice(0, 120));
  const seqAtual = r.json.seq;
  r = await req("POST", "/camera/previa", { corpo: JSON.stringify({ desde: seqAtual }) });
  ok("sem foto nova, a prévia não é reenviada", r.status === 200 && r.json.seq === seqAtual && r.json.previa === undefined, r.texto.slice(0, 120));
  r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 1, focal: "999" }) });
  ok("ASTAP não resolveu: mostra o motivo", r.status === 500 && /nao resolveu a foto.*Sem estrelas/.test(r.json.erro), r.texto);
  const foto = req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 20 }) });
  await espera(800); t0 = Date.now();
  await req("POST", "/parar", { corpo: "{}" });
  r = await foto;
  ok("Parar cancela a exposição em andamento", r.status === 500 && /Foto cancelada/.test(r.json.erro) && Date.now() - t0 < 1500, `${r.texto} ${Date.now() - t0} ms`);
  r = await req("POST", "/camera/foto", { corpo: JSON.stringify({ segundos: 1 }) });
  ok("nova foto funciona depois de cancelar", r.status === 200, r.texto);

  // --- tela conversando com a placa falsa por Wi-Fi ---
  navegador = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const pag = await navegador.newPage(); await pag.setViewport({ width: 1200, height: 1000 });
  { const clicar = pag.click.bind(pag); pag.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; try { localStorage.setItem("orion-goto-solve", "0"); } catch (e) {} }); // Go-To simples; o plate solve pelo Go-To é testado na simulação
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  pag.on("dialog", d => d.dismiss());
  await pag.evaluateOnNewDocument(() => {   // confirma a janela da própria tela (flag __auto liga/desliga)
    window.__auto = true; window.__dialogos = [];
    setInterval(() => { const m = document.getElementById("modal"); if (window.__auto && m && !m.hidden) { const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); window.__dialogos.push(document.getElementById("modal-texto").textContent); document.getElementById("modal-ok").click(); } }, 50);
  });
  const txt = id => pag.$eval("#" + id, e => e.textContent);
  await pag.evaluateOnNewDocument(() => { window.__semSync = true; });
  await pag.goto(`http://127.0.0.1:${PORTA}/`);
  await pag.$eval("#ip", e => { e.value = "127.0.0.1"; });
  await pag.$eval("#porta", (e, p) => { e.value = p; }, String(placa.porta));
  await pag.select("#placa-tipo", "wifi"); await pag.click("#placa-ligar");
  await pag.waitForFunction(() => document.getElementById("modo").textContent.startsWith("Conectado"), { timeout: 8000 });
  await pag.click("[data-aba=controle]");
  ok("tela conecta por Wi-Fi", (await txt("modo")) === "Conectado: On-Step");
  await espera(2500);
  ok("tela lê altura/azimute da placa", (await txt("alt")) === "45°" && (await txt("az")) === "180°", (await txt("alt")) + " " + (await txt("az")));
  ok("tela mostra o estado lido (GU=nNpH)", (await txt("estado")) !== "—");

  const ini = placa.recebidos.length;
  const b = await (await pag.$("[data-dir=n]")).boundingBox();
  await pag.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pag.mouse.down(); await espera(700);
  const durante = placa.recebidos.slice(ini).map(x => x.cmd);
  ok("segurar N manda velocidade e :Mn#", durante.includes(":R2#") && durante.includes(":Mn#") && durante.indexOf(":R2#") < durante.indexOf(":Mn#"), durante.join(" "));
  ok("não manda :Qn# enquanto segura", !durante.includes(":Qn#"));
  await pag.mouse.up(); await espera(500);
  ok("soltar manda :Qn#", placa.recebidos.slice(ini).some(x => x.cmd === ":Qn#"));

  const ini2 = placa.recebidos.length;
  await pag.click("#parar"); await espera(600);
  const apos = placa.recebidos.slice(ini2).map(x => x.cmd);
  ok("botão PARAR da tela manda :Q# e :FQ#", apos.includes(":Q#") && apos.includes(":FQ#"), apos.join(" "));

  // alvo + Ir agora (só a placa falsa recebe)
  const botoes = await pag.$$("#alvos button"); await botoes[1].click(); await espera(500);
  const ini3 = placa.recebidos.length;
  await pag.click("#ir"); await espera(800);
  const ir = placa.recebidos.slice(ini3).map(x => x.cmd);
  ok("Ir agora manda coordenadas e :MS#", ir.some(c => c.startsWith(":Sr")) && ir.some(c => c.startsWith(":Sd")) && ir.includes(":MS#"), ir.join(" "));
  // alvos: busca no catálogo do ASTAP, coordenadas digitadas e Go-To
  await pag.click("[data-aba=controle]");
  ok("o botão do alvo se chama Go-To", (await txt("ir")) === "Go-To");
  ok("a velocidade das setas agora se chama 'Velocidade dos motores'", /^Velocidade dos motores/.test(await pag.$eval(".vel-botoes span", e => e.textContent)) && !/Velocidade das setas/.test(await pag.$eval("#painel-controle", e => e.textContent)));
  ok("Estacionar não existe e o Liberar está escondido com a montagem solta", (await pag.$("#park")) === null && await pag.$eval("#unpark", e => e.hidden));
  await cmd(":hP#", "1");   // alguém estacionou (por exemplo pelo app do celular)
  await pag.waitForFunction(() => !document.getElementById("unpark").hidden, { timeout: 6000 });
  ok("estacionada pela placa: o título mostra Estacionado e o Liberar aparece", (await txt("estado")) === "Estacionado", await txt("estado"));
  const ip0 = placa.recebidos.length;
  await pag.click("#unpark"); await pag.waitForFunction(() => document.getElementById("unpark").hidden, { timeout: 6000 });
  ok("Liberar manda :hR# e volta a se esconder", placa.recebidos.slice(ip0).some(x => x.cmd === ":hR#") && (await txt("estado")) !== "Estacionado", await txt("estado"));
  // Go-To liga o rastreio sozinho quando a montagem chega (a placa falsa não liga por conta própria)
  ok("não existe botão Rastrear", (await pag.$("#track")) === null);
  await cmd(":Td#", "1"); await pag.waitForFunction(() => document.getElementById("estado").textContent === "Parado", { timeout: 8000 }); // (Go-Tos anteriores já ligaram o rastreio)
  ok("antes do Go-To o rastreio está desligado", placa.placa.rastreando === false && (await txt("estado")) === "Parado", await txt("estado"));
  await (await pag.$$("#alvos button"))[1].click(); await espera(300);
  const ir0 = placa.recebidos.length;
  await pag.click("#ir");
  await pag.waitForFunction(() => document.getElementById("estado").textContent === "Rastreando", { timeout: 15000 });
  const cmdsIr = placa.recebidos.slice(ir0).map(x => x.cmd);
  ok("depois do Go-To o app manda :Te# e a placa passa a rastrear", cmdsIr.includes(":MS#") && cmdsIr.indexOf(":Te#") > cmdsIr.indexOf(":MS#") && placa.placa.rastreando === true, cmdsIr.join(" "));
  ok("a tela avisa que ligou o rastreio", /Rastreio ligado/.test(await txt("aviso")), await txt("aviso"));
  await espera(3500);
  ok("manda :Te# uma vez só (não fica repetindo)", placa.recebidos.slice(ir0).filter(x => x.cmd === ":Te#").length === 1);
  const ir1 = placa.recebidos.length; await pag.click("#parar"); await espera(600);
  await cmd(":Td#", "1"); await pag.waitForFunction(() => document.getElementById("estado").textContent === "Parado", { timeout: 8000 });
  await espera(3000);
  ok("sem Go-To pedido o app não liga o rastreio por conta própria", placa.placa.rastreando === false && !placa.recebidos.slice(ir1).some(x => x.cmd === ":Te#"));
  const listaVisivel = () => pag.waitForFunction(() => { const l = document.getElementById("cat-lista"); return !l.hidden && l.children.length > 0; }, { timeout: 5000 });
  await pag.type("#cat-q", "ngc 7000"); await listaVisivel();
  const itemA = await pag.$eval("#cat-lista .cat-item", e => ({ nome: e.querySelector("b").textContent, det: e.querySelector("small").textContent }));
  ok("digitar 'ngc 7000' lista o objeto com nome, AR, Dec e tamanho", itemA.nome === "NGC7000" && /North America Nebula/.test(itemA.det) && /AR 20h59m18s · Dec \+44°22′/.test(itemA.det) && /130′ × 110′/.test(itemA.det), JSON.stringify(itemA));
  await pag.click("#cat-lista .cat-item"); await espera(500);
  ok("escolher o resultado vira o alvo, com altura e tamanho", (await txt("alvonome")) === "NGC7000" && /° de altura/.test(await txt("alvoinfo")) && /130′ × 110′/.test(await txt("alvoinfo")), await txt("alvoinfo"));
  ok("a lista fecha e a busca mostra o nome escolhido", await pag.$eval("#cat-lista", e => e.hidden) && (await pag.$eval("#cat-q", e => e.value)) === "NGC7000");
  let iA = placa.recebidos.length;
  await pag.click("#ir"); await espera(1200);
  let cA = placa.recebidos.slice(iA).map(x => x.cmd);
  const srA = cA.find(x => x.startsWith(":Sr")), sdA = cA.find(x => x.startsWith(":Sd"));
  const horasA = t => { const m = /(\d+):(\d+):(\d+)/.exec(t); return +m[1] + m[2] / 60 + m[3] / 3600; };                    // ":Sr21:00:16#" -> horas
  const grausA = t => { const m = /([+-])(\d+)\*(\d+):(\d+)/.exec(t); return (m[1] === "-" ? -1 : 1) * (+m[2] + m[3] / 60 + m[4] / 3600); }; // ":Sd+44*28:01#" -> graus
  ok("Go-To manda para a placa a posição do catálogo (de hoje, com a precessão de 27 anos)", srA && Math.abs(horasA(srA) - 20.9883) < 0.05 && Math.abs(horasA(srA) - 20.9883) > 0.003 && cA.includes(":MS#"), cA.join(" "));
  ok("a declinação também (+44°22′)", sdA && /^:Sd\+44\*2\d:\d\d#$/.test(sdA), sdA);
  await pag.$eval("#cat-q", e => { e.value = ""; }); await pag.type("#cat-q", "m4"); await listaVisivel();
  ok("m4 lista M42 e M43 (e só eles)", (await pag.$$eval("#cat-lista .cat-item b", n => n.map(x => x.textContent).join())) === "M42,M43");
  await pag.keyboard.press("Enter"); await espera(400);
  ok("Enter escolhe o primeiro da lista", (await txt("alvonome")) === "M42");
  await pag.$eval("#cat-q", e => { e.value = ""; }); await pag.type("#cat-q", "zzzz");
  await pag.waitForFunction(() => /Nada encontrado/.test(document.getElementById("cat-aviso").textContent), { timeout: 5000 });
  ok("busca sem resultado avisa", await pag.$eval("#cat-lista", e => e.hidden));

  // a mesma busca na aba Céu
  await pag.click('[data-aba="ceu"]'); await espera(800);
  await pag.type("#ceu-busca", "polo austral");
  await pag.waitForFunction(() => { const l = document.getElementById("ceu-achados"); return !l.hidden && l.children.length > 0; }, { timeout: 5000 });
  await pag.click("#ceu-achados .cat-item"); await espera(600);
  ok("aba Céu: o objeto do ASTAP vira o selecionado no mapa", (await txt("ceu-nome")) === "Polo Austral Teste" && await pag.$eval("#ceu-achados", e => e.hidden), await txt("ceu-nome") + " | " + await txt("ceu-info"));
  await pag.click("#ceu-ficha");
  ok("aba Céu: o (i) abre a ficha dele", await pag.$eval("#ficha", e => !e.hidden) && (await txt("ficha-titulo")) === "Polo Austral Teste", await txt("ficha-titulo"));
  await pag.click("#ficha-fechar");
  const iC = placa.recebidos.length;
  await pag.click("#ceu-ir"); await espera(1200);
  const cC = placa.recebidos.slice(iC).map(x => x.cmd);
  ok("aba Céu: o Go-To manda a posição do objeto para a placa", cC.some(x => /^:Sd-8[89]/.test(x)) && cC.includes(":MS#"), cC.join(" "));
  await pag.click("#parar"); await espera(600);
  await pag.click('.abas [data-aba="controle"]'); await espera(300);
  await pag.$eval("#cat-q", e => { e.value = ""; }); await pag.type("#cat-q", "m4"); await listaVisivel(); await pag.keyboard.press("Enter"); await espera(400);

  // coordenadas digitadas
  await pag.click("#coord summary"); await espera(150);
  await pag.type("#coord-ra", "abc"); await pag.type("#coord-dec", "-05:23:28"); await pag.click("#coord-usar");
  ok("AR que não dá para entender: mostra exemplos e não troca o alvo", /Não entendi a AR/.test(await txt("coord-erro")) && (await txt("alvonome")) === "M42", await txt("coord-erro"));
  await pag.$eval("#coord-ra", e => { e.value = "05:35:17"; }); await pag.$eval("#coord-dec", e => { e.value = "95"; }); await pag.click("#coord-usar");
  ok("Dec fora de -90..+90: mostra exemplos", /Não entendi a Dec/.test(await txt("coord-erro")), await txt("coord-erro"));
  await pag.$eval("#coord-dec", e => { e.value = "-05° 23′ 28″"; }); await pag.select("#coord-epoca", "hoje"); await pag.click("#coord-usar"); await espera(500);
  ok("coordenadas válidas viram o alvo, com nome automático", (await txt("alvonome")) === "AR 05h35m17s · Dec −05°23′" && (await txt("coord-erro")) === "", await txt("alvonome"));
  iA = placa.recebidos.length; await pag.click("#ir"); await espera(1200);
  cA = placa.recebidos.slice(iA).map(x => x.cmd);
  const srB = cA.find(x => x.startsWith(":Sr")), sdB = cA.find(x => x.startsWith(":Sd"));
  ok("época 'de hoje': a placa recebe as mesmas coordenadas que foram digitadas (AR 05:35:17, Dec -05°23′28″)", srB && Math.abs(horasA(srB) - (5 + 35 / 60 + 17 / 3600)) < 3 / 3600 && sdB && Math.abs(grausA(sdB) + (5 + 23 / 60 + 28 / 3600)) < 20 / 3600, `${srB} ${sdB}`);
  await pag.select("#coord-epoca", "j2000"); await pag.$eval("#coord-nome", e => { e.value = "Minha nebulosa"; }); await pag.click("#coord-usar"); await espera(400);
  ok("com um nome digitado, usa o nome", (await txt("alvonome")) === "Minha nebulosa");
  iA = placa.recebidos.length; await pag.click("#ir"); await espera(1200);
  const srC = placa.recebidos.slice(iA).map(x => x.cmd).find(x => x.startsWith(":Sr"));
  const difA = (horasA(srC) - (5 + 35 / 60 + 17 / 3600)) * 3600;
  ok("época J2000: a placa recebe a posição já corrigida para hoje (cerca de 80 s à frente nessa região)", difA > 60 && difA < 100, `${difA.toFixed(1)} s`);

  // Equipamento: placa por Wi-Fi + câmera falsa pela interface
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  ok("Equipamento mostra dados da placa (Wi-Fi)", (await txt("p-fw")) === "On-Step" && (await txt("p-lat")) === "-23,50°" && (await txt("p-montagem")) === "Equatorial", [await txt("p-fw"), await txt("p-lat"), await txt("p-montagem")].join(" | "));
  await pag.$eval("#tfocal", e => { e.value = "1000"; e.dispatchEvent(new Event("input")); });
  await pag.$eval("#tabertura", e => { e.value = "200"; e.dispatchEvent(new Event("input")); });
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click()); await pag.click("#camconectar"); await pag.click('[data-abre="op-camera"]');
  await pag.waitForFunction(() => document.getElementById("camnome").textContent.startsWith("Conectada"), { timeout: 15000 });
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  ok("câmera conectada: modelo", (await txt("c-nome")) === "Camera falsa (teste)", await txt("c-nome"));
  ok("câmera conectada: resolução lida sozinha", (await txt("c-res")).startsWith("64 × 48 px"), await txt("c-res"));
  ok("câmera conectada: pixel, tipo e binning", (await txt("c-pixel")) === "3,76 µm" && (await txt("c-tipo")) === "Colorida" && (await txt("c-bin")) === "4×", [await txt("c-pixel"), await txt("c-tipo"), await txt("c-bin")].join(" | "));
  ok("escala calculada com 1000 mm (206,265 x 3,76 / 1000)", (await txt("g-escala1")) === "0,78 ″/px" && (await txt("g-escala2")) === "1,55 ″/px", (await txt("g-escala1")) + " | " + (await txt("g-escala2")));
  ok("razão focal f/5,0 (1000/200)", (await txt("t-fnum")) === "f/5,0", await txt("t-fnum"));
  // foto de verdade (câmera e ASTAP falsos): a imagem aparece na prévia da tela
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click()); await pag.click("#solveagora");
  await pag.waitForFunction(() => /sincronizada|ASTAP|Erro|erro/.test(document.getElementById("passos").textContent), { timeout: 30000 });
  ok("a foto da câmera aparece na prévia da tela (PNG)", await pag.$eval("#previa", e => !e.hidden) && await pag.$eval("#previa-img", e => e.src.startsWith("data:image/png;base64,iVBOR")), await txt("passos"));
  await pag.click("#previa-x");
  // aba Fotografia: a última foto ocupa o palco (no lugar do 3D) e as fotos da sessão viram miniaturas
  const pastaFotos = mkdtempSync(path.join(tmpdir(), "orion-fotos-"));
  await pag.click("[data-aba=fotografia]"); await espera(300);
  ok("aba Fotografia mostra o palco das fotos e esconde o telescópio 3D", await pag.$eval("#fo-palco", e => !e.hidden && e.getBoundingClientRect().height > 100) && (await pag.$eval("#cena", e => getComputedStyle(e).visibility)) === "hidden");
  ok("antes da primeira foto o palco diz que não há fotos", await pag.$eval("#fo-img", e => e.hidden) && /Sem fotos/.test(await txt("fo-vazio")));
  for (const [id, v] of [["fo-pasta", pastaFotos], ["fo-qtd", "2"], ["fo-expo", "1"], ["fo-atraso", "0"], ["fo-intervalo", "0"]]) await pag.$eval("#" + id, (e, x) => { e.value = x; e.dispatchEvent(new Event("change")); }, v);
  await pag.click("#fo-iniciar");
  await pag.waitForFunction(() => document.querySelectorAll("#fo-fotos button").length === 2, { timeout: 60000 });
  ok("a última foto aparece grande no palco, com a legenda da sequência", await pag.$eval("#fo-img", e => !e.hidden && e.src.startsWith("data:image/png")) && /^Foto 2 de 2 · 1 s · ISO 1600/.test(await txt("fo-legenda")), await txt("fo-legenda"));
  ok("as duas fotos viram miniaturas e a barra de progresso chega a 100%", (await pag.$eval("#fo-barra", e => e.style.width)) === "100%" && await pag.$eval("#fo-fotos button:first-child", e => e.classList.contains("on")));
  await pag.click("#fo-fotos button:last-child"); await espera(150);
  ok("clicar numa miniatura troca a foto grande", /^Foto 1 de 2/.test(await txt("fo-legenda")) && await pag.$eval("#fo-fotos button:last-child", e => e.classList.contains("on")));
  await pag.click("[data-aba=controle]"); await espera(300);
  ok("saindo da aba Fotografia o telescópio 3D volta", await pag.$eval("#fo-palco", e => e.hidden) && (await pag.$eval("#cena", e => getComputedStyle(e).visibility)) === "visible");
  try { rmSync(pastaFotos, { recursive: true, force: true }); } catch {}
  // velocidade do Go-To e tipo de rastreio: o que chega na placa e a conferência da taxa em Hz
  await pag.click("[data-aba=controle]");
  ok("velocidade do Go-To começa em 'não mudar' e nada é enviado à placa", (await pag.$eval("#gotovel", e => e.value)) === "" && !placa.recebidos.some(x => x.cmd.startsWith(":SX93")));
  await pag.select("#gotovel", "2");
  await pag.waitForFunction(() => /confirmou/.test(document.getElementById("aviso").textContent), { timeout: 8000 }).catch(() => {});
  ok("Go-To rápida: a placa recebeu :SX93,2# e confirmou a mudança do período", placa.recebidos.some(x => x.cmd === ":SX93,2#") && /2000 → 667 µs|1000 → 667 µs|667/.test(await txt("aviso")), await txt("aviso"));
  await pag.select("#gotovel", "");
  ok("voltar para 'não mudar' não manda nada à placa", placa.recebidos.filter(x => x.cmd.startsWith(":SX93")).length === 1);
  await pag.evaluate(() => window.__cmd(":Te#", "1"));
  const iTx = placa.recebidos.length, cmdsDesde = n => placa.recebidos.slice(n).map(x => x.cmd);
  await pag.select("#taxasel", "lunar"); await espera(600);
  ok("rastreio Lunar: a placa recebeu :TL#", cmdsDesde(iTx).includes(":TL#"), cmdsDesde(iTx).join(" "));
  await pag.waitForFunction(() => /^Lunar · 57,900 Hz/.test(document.getElementById("taxainfo").textContent), { timeout: 12000 });
  ok("a tela lê a taxa real (:GT#) e confere com o esperado para Lunar", /confere com o esperado para lunar/.test(await txt("taxaconf")), await txt("taxaconf"));
  await pag.select("#taxasel", "king"); await espera(300); await pag.select("#taxasel", "solar"); await espera(300);
  ok("Solar e King mandam :TS# e :TK#", cmdsDesde(iTx).includes(":TS#") && cmdsDesde(iTx).includes(":TK#"), cmdsDesde(iTx).join(" "));
  await pag.select("#taxasel", "sideral"); await espera(300);
  await pag.waitForFunction(() => /^Sideral · 60,164 Hz/.test(document.getElementById("taxainfo").textContent), { timeout: 12000 });
  ok("de volta à Sideral: 60,164 Hz (15,041″/s) conferido", /15,041″\/s.*confere/.test(await txt("taxaconf")), await txt("taxaconf"));
  await pag.select("#taxasel", "auto"); await espera(200);
  ok("a escolha do rastreio fica lembrada", (await pag.evaluate(() => localStorage.getItem("orion-taxa"))) === "auto");
  // Lua e Sol com a placa falsa: o que chega à placa, e em que ordem
  await pag.evaluate(() => { window.__agora = "2026-06-10T15:00:00Z"; });
  await pag.click("[data-aba=controle]");
  const chip = nome => ({ click: () => pag.evaluate(n => [...document.querySelectorAll("#alvos button")].find(b => b.textContent === n).click(), nome) });
  const desde = n => placa.recebidos.slice(n).map(x => x.cmd);
  /* máquina lenta: espera o comando chegar à placa (até 30 s) e mais um pouco pelos que vêm atrás */
  const naPlaca = async (n, cmd) => { for (let t = 0; t < 150 && !desde(n).includes(cmd); t++) await espera(200); await espera(1200); };
  let i0 = placa.recebidos.length;
  await (await chip("Lua")).click(); await espera(500);
  await pag.click("#ir");
  await espera(1200);
  for (let i = 0; i < 60 && !desde(i0).includes(":TL#"); i++) await espera(200); /* máquina lenta: espera o último comando chegar */
  await espera(300);
  let c = desde(i0);
  ok("Lua: placa recebe :Sr, :Sd, :MS# e depois :TL# (taxa lunar)", c.some(x => x.startsWith(":Sr")) && c.some(x => x.startsWith(":Sd")) && c.indexOf(":MS#") > 0 && c.indexOf(":TL#") > c.indexOf(":MS#"), c.join(" "));
  const sr = c.find(x => x.startsWith(":Sr")), sd = c.find(x => x.startsWith(":Sd"));
  ok("Lua: coordenadas enviadas no formato LX200", /^:Sr\d\d:\d\d:\d\d#$/.test(sr) && /^:Sd[+-]\d\d\*\d\d:\d\d#$/.test(sd), sr + " " + sd);
  await pag.evaluate(() => { window.__auto = false; });
  i0 = placa.recebidos.length;
  await (await chip("☀ Sol")).click(); await espera(500);
  await pag.click("#ir"); await espera(600);
  ok("Sol: nada vai para a placa antes da confirmação", !desde(i0).some(x => /^:(S[rd]|MS)/.test(x)), desde(i0).join(" "));
  await pag.waitForSelector("#modal-check", { visible: true, timeout: 10000 }); await pag.click("#modal-check"); await pag.click("#modal-ok"); await espera(1200);
  c = desde(i0);
  ok("Sol: depois de confirmar, placa recebe :MS# e :TS# (taxa solar)", c.indexOf(":MS#") > 0 && c.indexOf(":TS#") > c.indexOf(":MS#"), c.join(" "));
  i0 = placa.recebidos.length;
  await pag.evaluate(() => { window.__auto = true; });
  await (await chip("M42")).click(); await pag.click("#ir"); await naPlaca(i0, ":TQ#");
  c = desde(i0);
  ok("depois do Sol, alvo fixo volta à taxa sideral (:TQ#)", c.indexOf(":MS#") > 0 && c.indexOf(":TQ#") > c.indexOf(":MS#"), c.join(" "));
  i0 = placa.recebidos.length;
  await pag.waitForFunction(() => document.getElementById("taxainfo").textContent.startsWith("Sideral"), { timeout: 30000 }); await espera(2500); /* o app já leu da placa que voltou ao sideral */
  await (await chip("M41")).click(); await pag.click("#ir"); await naPlaca(i0, ":MS#");
  ok("alvo fixo seguido de outro fixo não repete :TQ#", !desde(i0).includes(":TQ#"), desde(i0).join(" "));
  ok("sem erros na tela", erros.length === 0, erros.join("|"));

  // Sincronizar: data, hora e local, com conferência da hora sideral (placa que usa oeste positivo, como o LX200)
  await pag.evaluate(() => { window.__auto = true; });
  await pag.$eval('[data-aba="conexao"]', e => e.classList.contains("on") || e.click());
  await pag.$eval("#tlat", e => { e.value = "-23.5505"; e.dispatchEvent(new Event("input")); });
  await pag.$eval("#tlon", e => { e.value = "-46.6333"; e.dispatchEvent(new Event("input")); });
  await pag.evaluate(() => localStorage.removeItem("onstepbr:longitude-oeste"));
  const min = new Date().getTimezoneOffset(), hh = String(Math.floor(Math.abs(min) / 60)).padStart(2, "0"), mm2 = String(Math.abs(min) % 60).padStart(2, "0");
  let j0 = placa.recebidos.length;
  await pag.click("#sincronizar");
  await pag.waitForFunction(() => /^(Placa sincronizada|A placa|A hora sideral)/.test(document.getElementById("aviso").textContent), { timeout: 15000 });
  let cs = desde(j0);
  ok("Sincronizar: aviso de sucesso com hora sideral conferida", /^Placa sincronizada.*Hora sideral confere\.$/.test(await txt("aviso")), await txt("aviso"));
  ok("Sincronizar manda fuso, data, hora, latitude e longitude", cs.includes(`:SG${min < 0 ? "-" : "+"}${hh}:${mm2}#`) && cs.some(x => /^:SC\d\d\/\d\d\/\d\d#$/.test(x)) && cs.some(x => /^:SL\d\d:\d\d:\d\d#$/.test(x)) && cs.includes(":St-23*33#"), cs.join(" "));
  ok("longitude enviada como oeste positivo (+046*38) uma única vez", cs.filter(x => x.startsWith(":Sg")).join() === ":Sg+046*38#", cs.filter(x => x.startsWith(":Sg")).join());
  ok("depois de sincronizar o relógio da placa confere", (await txt("p-relogio")) === "confere com o computador", await txt("p-relogio"));
  ok("convenção da longitude fica salva (oeste)", (await pag.evaluate(() => localStorage.getItem("onstepbr:longitude-oeste"))) === "1");

  // placa que espera longitude positiva a leste: o app descobre sozinho
  const placa2 = await iniciarPlaca({ longitudeOeste: false });
  const pag2 = await navegador.newPage(); await pag2.setViewport({ width: 1200, height: 1000 });
  { const clicar = pag2.click.bind(pag2); pag2.click = async (sel, ...r) => { if (/data-aba/.test(sel)) { const aberta = await pag2.$eval(sel, e => e.classList.contains("on") && getComputedStyle(document.querySelector(".dir")).display !== "none").catch(() => false); if (aberta) return; } return clicar(sel, ...r); }; } // clicar na aba já aberta fecha o painel; os testes só querem estar nela
  await pag2.evaluateOnNewDocument(() => { window.__sem3d = true; });
  await pag2.evaluateOnNewDocument(() => { window.__auto = true; setInterval(() => { const m = document.getElementById("modal"); if (m && !m.hidden) { const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); document.getElementById("modal-ok").click(); } }, 50); });
  const txt2 = id => pag2.$eval("#" + id, e => e.textContent);
  await pag2.goto(`http://127.0.0.1:${PORTA}/`);
  await pag2.evaluate(() => localStorage.removeItem("onstepbr:longitude-oeste"));
  await pag2.$eval("#ip", e => { e.value = "127.0.0.1"; });
  await pag2.$eval("#porta", (e, p) => { e.value = p; }, String(placa2.porta));
  await pag2.select("#placa-tipo", "wifi"); await pag2.click("#placa-ligar");
  await pag2.waitForFunction(() => document.getElementById("modo").textContent.startsWith("Conectado"), { timeout: 8000 });
  await pag2.click("#sincronizar");
  await pag2.waitForFunction(() => /^(Placa sincronizada|A placa|A hora sideral)/.test(document.getElementById("aviso").textContent), { timeout: 15000 });
  const sg2 = () => placa2.recebidos.filter(x => x.cmd.startsWith(":Sg")).map(x => x.cmd).join();
  ok("placa de longitude positiva a leste: app tenta, percebe e inverte o sinal", sg2() === ":Sg+046*38#,:Sg-046*38#", sg2());
  ok("avisa que o sinal da longitude foi ajustado", /sinal da longitude foi ajustado/.test(await txt2("aviso")) && /Hora sideral confere/.test(await txt2("aviso")), await txt2("aviso"));
  ok("convenção descoberta fica salva (leste)", (await pag2.evaluate(() => localStorage.getItem("onstepbr:longitude-oeste"))) === "0");
  const antes2 = placa2.recebidos.length;
  await pag2.click("#sincronizar");
  await pag2.waitForFunction(() => /^Placa sincronizada.*Hora sideral confere\.$/.test(document.getElementById("aviso").textContent), { timeout: 15000 });
  ok("na vez seguinte usa a convenção salva (uma só tentativa)", placa2.recebidos.slice(antes2).filter(x => x.cmd.startsWith(":Sg")).map(x => x.cmd).join() === ":Sg-046*38#");
  await pag2.close(); placa2.fechar();
  await req("POST", "/wifi", { corpo: JSON.stringify({ ip: "127.0.0.1", porta: String(placa.porta) }) }); // volta para a primeira placa

  // --- /sair: encerra o servidor mandando parar antes ---
  const antesSair = placa.recebidos.length;
  const codigoSaida = new Promise(res => srv.once("exit", c => res(c)));
  r = await req("POST", "/sair", { corpo: "{}" });
  ok("/sair responde 200", r.status === 200, r.texto);
  const codigo = await Promise.race([codigoSaida, espera(6000).then(() => "demorou")]);
  ok("/sair encerra o servidor (código 0)", codigo === 0, String(codigo));
  const cmdsSair = placa.recebidos.slice(antesSair).map(x => x.cmd);
  ok("/sair manda :Q# e :FQ# antes de encerrar", cmdsSair.includes(":Q#") && cmdsSair.includes(":FQ#"), cmdsSair.join(" "));
} finally {
  await navegador?.close(); srv.kill(); placa.fechar();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
