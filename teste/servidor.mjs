// Teste do servidor Node com PLACA FALSA, ASTAP FALSO e câmera falsa. Nada toca equipamento real.
// Uso: node teste/servidor.mjs
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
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
  env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ASTAP_CAMINHO: path.resolve("teste/astap-falso.cjs"), TELESCOPIO_CAMERA_FALSA: "1" } });
let navegador;
try {
  await espera(1200);

  // --- segurança e rotas ---
  let r = await req("GET", "/");
  ok("GET / entrega a tela", r.status === 200 && r.texto.includes("<title>OnStepBR</title>"));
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
  t0 = Date.now(); r = await req("POST", "/parar", { corpo: "{}" });
  const chegou = placa.recebidos.slice(antes).find(x => x.cmd === ":Q#");
  ok("Parar responde na hora (sem esperar a fila)", r.status === 200 && Date.now() - t0 < 500, `${Date.now() - t0} ms`);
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
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  pag.on("dialog", d => d.dismiss());
  await pag.evaluateOnNewDocument(() => {   // confirma a janela da própria tela (flag __auto liga/desliga)
    window.__auto = true; window.__dialogos = [];
    setInterval(() => { const m = document.getElementById("modal"); if (window.__auto && m && !m.hidden) { const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); window.__dialogos.push(document.getElementById("modal-texto").textContent); document.getElementById("modal-ok").click(); } }, 50);
  });
  const txt = id => pag.$eval("#" + id, e => e.textContent);
  await pag.goto(`http://127.0.0.1:${PORTA}/`);
  await pag.$eval("#ip", e => { e.value = "127.0.0.1"; });
  await pag.$eval("#porta", (e, p) => { e.value = p; }, String(placa.porta));
  await pag.click("#wifi");
  await pag.waitForFunction(() => document.getElementById("modo").textContent.startsWith("Conectado"), { timeout: 8000 });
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
  // aba Telescópio: placa por Wi-Fi + câmera falsa pela interface
  await pag.click("[data-aba=telescopio]");
  ok("aba Telescópio mostra dados da placa (Wi-Fi)", (await txt("p-fw")) === "On-Step" && (await txt("p-lat")) === "-23,50°" && (await txt("p-montagem")) === "Equatorial", [await txt("p-fw"), await txt("p-lat"), await txt("p-montagem")].join(" | "));
  await pag.$eval("#tfocal", e => { e.value = "1000"; e.dispatchEvent(new Event("input")); });
  await pag.$eval("#tabertura", e => { e.value = "200"; e.dispatchEvent(new Event("input")); });
  await pag.click("[data-aba=camera]"); await pag.click("#camconectar");
  await pag.waitForFunction(() => document.getElementById("camnome").textContent.startsWith("Conectada"), { timeout: 15000 });
  await pag.click("[data-aba=telescopio]");
  ok("câmera conectada: modelo", (await txt("c-nome")) === "Camera falsa (teste)", await txt("c-nome"));
  ok("câmera conectada: resolução lida sozinha", (await txt("c-res")).startsWith("64 × 48 px"), await txt("c-res"));
  ok("câmera conectada: pixel, tipo e binning", (await txt("c-pixel")) === "3,76 µm" && (await txt("c-tipo")) === "Colorida" && (await txt("c-bin")) === "4×", [await txt("c-pixel"), await txt("c-tipo"), await txt("c-bin")].join(" | "));
  ok("escala calculada com 1000 mm (206,265 x 3,76 / 1000)", (await txt("g-escala1")) === "0,78 ″/px" && (await txt("g-escala2")) === "1,55 ″/px", (await txt("g-escala1")) + " | " + (await txt("g-escala2")));
  ok("razão focal f/5,0 (1000/200)", (await txt("t-fnum")) === "f/5,0", await txt("t-fnum"));
  // Lua e Sol com a placa falsa: o que chega à placa, e em que ordem
  await pag.evaluate(() => { window.__agora = "2026-06-10T15:00:00Z"; });
  await pag.click("[data-aba=controle]");
  const chip = nome => pag.evaluateHandle(n => [...document.querySelectorAll("#alvos button")].find(b => b.textContent === n), nome);
  const desde = n => placa.recebidos.slice(n).map(x => x.cmd);
  let i0 = placa.recebidos.length;
  await (await chip("Lua")).click(); await espera(500);
  await pag.click("#ir"); await espera(1200);
  let c = desde(i0);
  ok("Lua: placa recebe :Sr, :Sd, :MS# e depois :TL# (taxa lunar)", c.some(x => x.startsWith(":Sr")) && c.some(x => x.startsWith(":Sd")) && c.indexOf(":MS#") > 0 && c.indexOf(":TL#") > c.indexOf(":MS#"), c.join(" "));
  const sr = c.find(x => x.startsWith(":Sr")), sd = c.find(x => x.startsWith(":Sd"));
  ok("Lua: coordenadas enviadas no formato LX200", /^:Sr\d\d:\d\d:\d\d#$/.test(sr) && /^:Sd[+-]\d\d\*\d\d:\d\d#$/.test(sd), sr + " " + sd);
  await pag.evaluate(() => { window.__auto = false; });
  i0 = placa.recebidos.length;
  await (await chip("☀ Sol")).click(); await espera(500);
  await pag.click("#ir"); await espera(600);
  ok("Sol: nada vai para a placa antes da confirmação", !desde(i0).some(x => /^:(S[rd]|MS)/.test(x)), desde(i0).join(" "));
  await pag.click("#modal-check"); await pag.click("#modal-ok"); await espera(1200);
  c = desde(i0);
  ok("Sol: depois de confirmar, placa recebe :MS# e :TS# (taxa solar)", c.indexOf(":MS#") > 0 && c.indexOf(":TS#") > c.indexOf(":MS#"), c.join(" "));
  i0 = placa.recebidos.length;
  await pag.evaluate(() => { window.__auto = true; });
  await (await chip("M42")).click(); await pag.click("#ir"); await espera(1200);
  c = desde(i0);
  ok("depois do Sol, alvo fixo volta à taxa sideral (:TQ#)", c.indexOf(":MS#") > 0 && c.indexOf(":TQ#") > c.indexOf(":MS#"), c.join(" "));
  i0 = placa.recebidos.length;
  await (await chip("M41")).click(); await pag.click("#ir"); await espera(1000);
  ok("alvo fixo seguido de outro fixo não repete :TQ#", !desde(i0).includes(":TQ#"), desde(i0).join(" "));
  ok("sem erros na tela", erros.length === 0, erros.join("|"));

  // Sincronizar: data, hora e local, com conferência da hora sideral (placa que usa oeste positivo, como o LX200)
  await pag.evaluate(() => { window.__auto = true; });
  await pag.click("[data-aba=telescopio]");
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
  await pag2.evaluateOnNewDocument(() => { window.__auto = true; setInterval(() => { const m = document.getElementById("modal"); if (m && !m.hidden) { const c = document.getElementById("modal-check"); if (!document.getElementById("modal-exige").hidden && !c.checked) c.click(); document.getElementById("modal-ok").click(); } }, 50); });
  const txt2 = id => pag2.$eval("#" + id, e => e.textContent);
  await pag2.goto(`http://127.0.0.1:${PORTA}/`);
  await pag2.evaluate(() => localStorage.removeItem("onstepbr:longitude-oeste"));
  await pag2.$eval("#ip", e => { e.value = "127.0.0.1"; });
  await pag2.$eval("#porta", (e, p) => { e.value = p; }, String(placa2.porta));
  await pag2.click("#wifi");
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
