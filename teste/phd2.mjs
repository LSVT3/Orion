// Servidor Node <-> PHD2 FALSO: conexão, eventos, comandos permitidos, Parar e reconexão. Nada toca equipamento.
import { spawn } from "node:child_process";
import http from "node:http";
import { iniciarPhd2Falso } from "./phd2-falso.mjs";

const PORTA = 8793;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const post = (caminho, corpo = {}) => new Promise((resolve, rejeita) => {
  const txt = JSON.stringify(corpo);
  const r = http.request({ host: "127.0.0.1", port: PORTA, path: caminho, method: "POST", agent: false, headers: { Host: `127.0.0.1:${PORTA}`, "X-Tela": "1", "Content-Length": Buffer.byteLength(txt) } }, res => {
    const p = []; res.on("data", d => p.push(d)); res.on("end", () => { const t = Buffer.concat(p).toString(); let j = null; try { j = JSON.parse(t); } catch {} resolve({ status: res.statusCode, json: j, texto: t }); });
  });
  r.on("error", rejeita); r.write(txt); r.end();
});
const estado = (desde = 0) => post("/phd2/estado", { desde }).then(r => r.json);
const aguardar = async (cond, ms = 6000) => { for (let t = 0; t < ms; t += 100) { if (await cond()) return true; await espera(100); } return false; };

const phd2 = await iniciarPhd2Falso();
const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
try {
  await espera(1200);
  let s = await estado();
  ok("antes de conectar: desconectado", s.conectado === false && s.estado === "Desconectado" && s.passos.length === 0, JSON.stringify(s));

  let r = await post("/phd2/conectar", { host: "", porta: 99999 });
  ok("endereço inválido é recusado", r.status === 500 && /inválido/.test(r.json.erro), r.texto);
  r = await post("/phd2/comando", { metodo: "guide", params: [] });
  ok("comando sem conexão dá erro claro", r.status === 500 && /não conectado|inválidos/.test(r.json.erro), r.texto);

  r = await post("/phd2/conectar", { host: "127.0.0.1", porta: phd2.porta });
  ok("conectar responde 200", r.status === 200, r.texto);
  ok("conecta e lê versão, estado e escala em arcsec/pixel", await aguardar(async () => { s = await estado(); return s.conectado && s.versao === "2.6.13" && s.escala === 1.5; }), JSON.stringify(s));
  ok("estado inicial vem do PHD2 (Stopped)", s.estado === "Stopped", s.estado);
  ok("o app pediu get_app_state e get_pixel_scale ao conectar", phd2.recebidos.some(m => m.method === "get_app_state") && phd2.recebidos.some(m => m.method === "get_pixel_scale"));

  // eventos de guiagem
  phd2.emitir({ Event: "StartGuiding" }); await espera(200);
  s = await estado(); ok("StartGuiding: estado Guiding", s.estado === "Guiding", s.estado);
  phd2.passo(1, 1.0, 0.40, -0.20, 120, "East", 80, "South");
  phd2.passo(2, 3.0, -0.60, 0.10, 200, "West", 0, "North");
  phd2.passo(3, 5.0, 0.10, 0.30, 0, "East", 150, "North", { RALimited: true });
  await aguardar(async () => (s = await estado()).passos.length === 3);
  ok("3 GuideStep chegam com os números certos", s.passos.length === 3 && s.passos[0].raPx === 0.4 && s.passos[0].decPx === -0.2 && s.passos[1].raPx === -0.6 && s.passos[2].t === 5, JSON.stringify(s.passos));
  ok("pulso com sinal: leste/norte positivos, oeste/sul negativos", s.passos[0].raMs === 120 && s.passos[0].decMs === -80 && s.passos[1].raMs === -200 && s.passos[2].decMs === 150, JSON.stringify(s.passos.map(p => [p.raMs, p.decMs])));
  ok("SNR, HFD e limite de correção chegam", s.passos[0].snr === 25.5 && s.passos[0].hfd === 2.8 && s.passos[2].raLimitado === true && s.passos[0].raLimitado === false);
  const ultimo = s.seq;
  ok("pedir só o que é novo (desde o último) devolve nada", (await estado(ultimo)).passos.length === 0);
  phd2.passo(4, 7.0, 0.2, 0.2);
  await aguardar(async () => (s = await estado(ultimo)).passos.length === 1);
  ok("depois de um passo novo, só ele vem", s.passos.length === 1 && s.passos[0].t === 7, JSON.stringify(s.passos));

  // outros eventos
  phd2.emitir({ Event: "StarLost", Frame: 5, Time: 9, StarMass: 0, SNR: 0, AvgDist: 0, ErrorCode: 1, Status: "Star lost" }); await espera(200);
  s = await estado(); ok("StarLost: estado LostLock e alerta", s.estado === "LostLock" && s.alertas.some(a => /Estrela perdida/.test(a.msg)), JSON.stringify([s.estado, s.alertas]));
  phd2.emitir({ Event: "Paused" }); await espera(150); ok("Paused", (await estado()).estado === "Paused");
  phd2.emitir({ Event: "Resumed" }); await espera(150); ok("Resumed volta a Guiding", (await estado()).estado === "Guiding");
  phd2.emitir({ Event: "Settling", Distance: 0.8, Time: 2.5, SettleTime: 10, StarLocked: true }); await espera(150);
  s = await estado(); ok("Settling mostra a distância e o tempo", s.assentando?.distancia === 0.8 && s.assentando?.tempoMax === 10, JSON.stringify(s.assentando));
  phd2.emitir({ Event: "SettleDone", Status: 0, TotalFrames: 20, DroppedFrames: 0 }); await espera(150);
  ok("SettleDone limpa o 'assentando'", (await estado()).assentando === null);
  phd2.emitir({ Event: "Alert", Msg: "Mount slewing", Type: "warning" }); await espera(150);
  ok("Alert vira aviso", (await estado()).alertas.some(a => a.msg === "Mount slewing" && a.tipo === "warning"));
  phd2.emitir({ Event: "GuidingStopped" }); await espera(150); ok("GuidingStopped: Stopped", (await estado()).estado === "Stopped");
  phd2.emitir({ Event: "LoopingExposures", Frame: 1 }); await espera(150); ok("LoopingExposures: Looping", (await estado()).estado === "Looping");

  // comandos
  const cm = (metodo, params = []) => post("/phd2/comando", { metodo, params });
  r = await cm("find_star"); ok("find_star devolve a posição da estrela", r.status === 200 && r.json.resultado[0] === 512.3, r.texto);
  const settle = { pixels: 1.5, time: 10, timeout: 60 };
  r = await cm("guide", [settle, false]);
  const g = phd2.recebidos.filter(m => m.method === "guide").pop();
  ok("guide manda settle e recalibrar=false ao PHD2", r.status === 200 && g && g.params[0].pixels === 1.5 && g.params[0].timeout === 60 && g.params[1] === false, JSON.stringify(g));
  r = await cm("dither", [5, false, settle]); ok("dither 5 px", r.status === 200 && phd2.recebidos.filter(m => m.method === "dither").pop()?.params[0] === 5);
  r = await cm("set_paused", [true]); ok("set_paused", r.status === 200 && phd2.recebidos.filter(m => m.method === "set_paused").pop()?.params[0] === true);
  r = await cm("loop"); ok("loop", r.status === 200);
  r = await cm("stop_capture"); ok("stop_capture", r.status === 200);
  r = await cm("set_exposure", [2000]); ok("set_exposure 2000 ms", r.status === 200 && phd2.recebidos.filter(m => m.method === "set_exposure").pop()?.params[0] === 2000);

  // o que NÃO passa
  const antes = phd2.recebidos.length;
  for (const [m, p, esperado] of [["shutdown", [], /não permitido/], ["set_connected", [true], /não permitido/], ["save_image", [], /não permitido/],
    ["dither", [999, false, settle], /inválidos/], ["guide", [{ pixels: 1.5 }, false], /inválidos/], ["guide", [settle], /inválidos/],
    ["set_exposure", [5], /inválidos/], ["set_exposure", ["rápido"], /inválidos/], ["loop", [1], /inválidos/], ["clear_calibration", ["tudo"], /inválidos/]]) {
    r = await cm(m, p);
    ok(`recusa ${m} ${JSON.stringify(p).slice(0, 30)}`, r.status === 500 && esperado.test(r.json.erro), r.texto);
  }
  ok("nada do que foi recusado chegou ao PHD2", phd2.recebidos.length === antes);

  // erro do PHD2 e tempo esgotado
  phd2.config.mudos.add("find_star");
  const t0 = Date.now(); const lento = post("/phd2/comando", { metodo: "find_star", params: [] });
  // (o limite padrão é 15 s: não esperamos; só conferimos que o servidor segue vivo e responde outros pedidos)
  r = await cm("get_app_state"); ok("com um comando sem resposta, os outros continuam funcionando", r.status === 200);
  phd2.config.mudos.delete("find_star");

  // Parar: o servidor manda stop_capture ao PHD2
  const n0 = phd2.recebidos.length;
  r = await post("/parar"); await espera(300);
  ok("botão Parar manda stop_capture ao PHD2", r.status === 200 && phd2.recebidos.slice(n0).some(m => m.method === "stop_capture"), JSON.stringify(phd2.recebidos.slice(n0)));

  // reconexão automática
  phd2.derrubarClientes();
  ok("PHD2 fechou: o app percebe", await aguardar(async () => (await estado()).conectado === false, 4000));
  ok("e volta sozinho quando o PHD2 está disponível de novo", await aguardar(async () => (await estado()).conectado === true, 9000));
  s = await estado(); ok("depois de reconectar o estado é lido de novo", s.versao === "2.6.13" && s.escala === 1.5);

  // desconectar
  r = await post("/phd2/desconectar"); await espera(200);
  s = await estado(); ok("desconectar: fica desconectado e não reconecta", s.conectado === false && s.estado === "Desconectado");
  await espera(4000);
  ok("sem reconexão depois de desconectar de propósito", (await estado()).conectado === false && phd2.conectados() === 0);

  // PHD2 desligado
  phd2.fechar();
  r = await post("/phd2/conectar", { host: "127.0.0.1", porta: phd2.porta }); await espera(800);
  s = await estado(); ok("PHD2 fechado: mensagem explica como ligar o servidor dele", s.conectado === false && /Enable Server/.test(s.erro), s.erro);
  await lento.catch(() => {});
} finally {
  srv.kill(); phd2.fechar();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
