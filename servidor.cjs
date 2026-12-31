"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/servidor/main.ts
var import_node_http = __toESM(require("node:http"), 1);
var import_promises6 = require("node:fs/promises");
var import_node_fs5 = require("node:fs");
var import_node_path7 = __toESM(require("node:path"), 1);

// src/servidor/wifi.ts
var import_node_net = __toESM(require("node:net"), 1);
var sock = null;
var rx = "";
var endereco = null;
var fila = Promise.resolve();
var espera = (ms) => new Promise((r) => setTimeout(r, ms));
var conectado = () => endereco !== null;
function abrirSocket(e) {
  return new Promise((ok, falha) => {
    const s = import_node_net.default.createConnection({ host: e.host, port: e.porta });
    const limite = setTimeout(() => {
      s.destroy();
      falha(new Error("tempo esgotado"));
    }, 3e3);
    s.once("connect", () => {
      clearTimeout(limite);
      ok(s);
    });
    s.once("error", (err) => {
      clearTimeout(limite);
      falha(err);
    });
  });
}
function fechar() {
  if (sock) sock.destroy();
  sock = null;
}
async function abrir() {
  fechar();
  const s = await abrirSocket(endereco);
  rx = "";
  s.on("data", (d) => {
    rx += d.toString("latin1");
  });
  s.on("error", () => {
  });
  s.on("close", () => {
    if (sock === s) sock = null;
  });
  sock = s;
}
async function conectar(host, porta) {
  if (!host.trim() || !Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error("IP ou porta invalidos");
  endereco = { host: host.trim(), porta };
  try {
    await abrir();
  } catch (e) {
    endereco = null;
    fechar();
    throw new Error(`Nao conectou (${e.message})`);
  }
}
var escrever = (s, texto) => new Promise((ok, falha) => s.write(texto, "ascii", (err) => err ? falha(err) : ok()));
function enviar(cmd, tipo2) {
  const tarefa = async () => {
    if (!endereco) throw new Error("Wi-Fi nao conectado");
    try {
      if (!sock || sock.destroyed) await abrir();
      rx = "";
      await escrever(sock, cmd);
      if (!tipo2) return "";
      const fim = Date.now() + 1500;
      while (Date.now() < fim) {
        if (tipo2 === "1" && rx.length) return rx[0];
        if (tipo2 === "#" && rx.includes("#")) return rx.split("#")[0];
        if (!sock || sock.destroyed) throw new Error("conexao fechada");
        await espera(10);
      }
      throw new Error("sem resposta");
    } catch (e) {
      fechar();
      throw new Error(`Falha no Wi-Fi (${e.message})`);
    }
  };
  const p = fila.then(tarefa);
  fila = p.catch(() => {
  });
  return p;
}
async function parar() {
  if (!endereco) throw new Error("Wi-Fi nao conectado");
  const PARAR = ":Q#:FQ#";
  if (sock && !sock.destroyed) {
    try {
      await escrever(sock, PARAR);
      return;
    } catch {
    }
  }
  const s = await abrirSocket(endereco);
  s.on("error", () => {
  });
  await escrever(s, PARAR);
  s.end();
}

// src/servidor/astap.ts
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_promises = require("node:fs/promises");
var import_node_os = require("node:os");
var import_node_path = __toESM(require("node:path"), 1);
var EXT = [".fits", ".fit", ".tif", ".tiff", ".png", ".jpg", ".jpeg"];
var NOMES = ["astap_cli.exe", "astap.exe"];
function acharAstap() {
  if (process.env.ASTAP_CAMINHO) return process.env.ASTAP_CAMINHO;
  for (const pasta of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], "C:\\Program Files"])
    for (const nome of NOMES)
      if (pasta && (0, import_node_fs.existsSync)(import_node_path.default.join(pasta, "astap", nome))) return import_node_path.default.join(pasta, "astap", nome);
  for (const pasta of (process.env.PATH ?? "").split(import_node_path.default.delimiter))
    for (const nome of NOMES)
      if (pasta && (0, import_node_fs.existsSync)(import_node_path.default.join(pasta, nome))) return import_node_path.default.join(pasta, nome);
  return null;
}
async function resolver(dados, ext, campo) {
  const astap = acharAstap();
  if (!astap) throw new Error("ASTAP nao encontrado em C:\\Program Files\\astap");
  if (!EXT.includes(ext)) throw new Error("Use uma foto FITS, TIFF, PNG ou JPG");
  const pasta = await (0, import_promises.mkdtemp)(import_node_path.default.join((0, import_node_os.tmpdir)(), "telescopio-"));
  try {
    const foto = import_node_path.default.join(pasta, "foto" + ext), saida = import_node_path.default.join(pasta, "resultado");
    await (0, import_promises.writeFile)(foto, dados);
    const args = ["-f", foto, "-r", "180", "-o", saida, ...campo ? ["-fov", campo.toFixed(3)] : []];
    const [prog, todos] = /\.c?js$/.test(astap) ? [process.execPath, [astap, ...args]] : [astap, args];
    await new Promise((ok) => (0, import_node_child_process.execFile)(prog, todos, { timeout: 18e4 }, () => ok()));
    const r = {};
    if ((0, import_node_fs.existsSync)(saida + ".ini"))
      for (const linha of (await (0, import_promises.readFile)(saida + ".ini", "utf8")).split(/\r?\n/)) {
        const i = linha.indexOf("=");
        if (i > 0) r[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
      }
    if ((r.PLTSOLVD ?? "") !== "T") throw new Error("O ASTAP nao resolveu a foto. " + (r.ERROR ?? r.WARNING ?? ""));
    return { ra: parseFloat(r.CRVAL1) / 15, dec: parseFloat(r.CRVAL2) };
  } finally {
    await (0, import_promises.rm)(pasta, { recursive: true, force: true });
  }
}

// src/servidor/camera.ts
var import_node_child_process2 = require("node:child_process");
var import_node_fs2 = require("node:fs");
var import_promises2 = require("node:fs/promises");
var import_node_os2 = require("node:os");
var import_node_path2 = __toESM(require("node:path"), 1);
var proc = null;
var pendentes = /* @__PURE__ */ new Map();
var seq = 0;
var conectada = false;
var tipo = "ascom";
var dummy = false;
var info = {};
var cancelando = false;
var fila2 = Promise.resolve();
var espera2 = (ms) => new Promise((r) => setTimeout(r, ms));
function acharEdsdk() {
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  return [process.env.ORION_EDSDK, import_node_path2.default.join(__dirname, "canon", "EDSDK.dll"), import_node_path2.default.join(pf, "Adobe", "Adobe Lightroom Classic", "EDSDK.dll")].find((c) => c && (0, import_node_fs2.existsSync)(c)) ?? "";
}
function encerrarPonte() {
  const p = proc;
  if (!p) return;
  proc = null;
  conectada = false;
  p.stdin.end();
  setTimeout(() => p.kill(), 3e3).unref();
}
function iniciar() {
  if (proc) return;
  const canon = tipo === "canon";
  const script = import_node_path2.default.join(__dirname, canon ? "canon.ps1" : "camera.ps1");
  const ps32 = process.env.TELESCOPIO_PS32 && process.env.SystemRoot ? import_node_path2.default.join(process.env.SystemRoot, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
  const args = ["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", script];
  if (canon) {
    if (dummy || process.env.TELESCOPIO_CANON_FALSA) args.push("-Falsa");
    else args.push("-Dll", acharEdsdk());
  } else if (process.env.TELESCOPIO_CAMERA_FALSA) args.push("-Falsa");
  const p = (0, import_node_child_process2.spawn)(ps32, args);
  proc = p;
  let resto = "";
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (d) => {
    resto += d;
    let i;
    while ((i = resto.indexOf("\n")) >= 0) {
      const linha = resto.slice(0, i).trim();
      resto = resto.slice(i + 1);
      let m;
      try {
        m = JSON.parse(linha);
      } catch {
        continue;
      }
      const pend = pendentes.get(m.id);
      if (!pend) continue;
      pendentes.delete(m.id);
      clearTimeout(pend.timer);
      m.ok ? pend.ok(m.r ?? {}) : pend.falha(new Error(m.erro || "Erro na camera"));
    }
  });
  p.stderr.resume();
  const encerrar2 = (motivo) => {
    if (proc !== p) return;
    proc = null;
    conectada = false;
    const todos = [...pendentes.values()];
    pendentes = /* @__PURE__ */ new Map();
    todos.forEach((x) => {
      clearTimeout(x.timer);
      x.falha(new Error(motivo));
    });
  };
  p.on("error", (e) => encerrar2("Nao foi possivel abrir o PowerShell (" + e.message + ")"));
  p.on("exit", () => encerrar2("A ponte da camera fechou. Conecte a camera de novo."));
}
function chamar(cmd, dados = {}, limite = 3e4) {
  iniciar();
  const id = ++seq;
  return new Promise((ok, falha) => {
    const pend = { ok, falha };
    if (limite) pend.timer = setTimeout(() => {
      pendentes.delete(id);
      falha(new Error("A camera nao respondeu"));
      proc?.kill();
    }, limite);
    pendentes.set(id, pend);
    proc.stdin.write(JSON.stringify({ id, cmd, ...dados }) + "\n");
  });
}
var emFila = 0;
var naFila = (f) => {
  emFila++;
  const p = fila2.then(f).finally(() => emFila--);
  fila2 = p.catch(() => {
  });
  return p;
};
async function estado() {
  if (conectada && !emFila) {
    const ligada = await naFila(async () => !!(await chamar("estado", {}, 8e3)).ligada).catch(() => false);
    if (!ligada) {
      conectada = false;
      encerrarPonte();
    }
  }
  return { ligada: conectada };
}
var cancelar = () => {
  cancelando = true;
};
async function abrir2(qual, falsa = false) {
  if (tipo !== qual || dummy !== falsa) encerrarPonte();
  tipo = qual;
  dummy = falsa;
  const r = await chamar("conectar", {}, qual === "ascom" ? 0 : 3e4);
  conectada = true;
  info = r.info ?? {};
  return { nome: falsa ? "Câmera Dummy" : String(r.nome), info };
}
function conectar2(driver = "auto") {
  return naFila(async () => {
    if (driver === "dummy") return abrir2("canon", true);
    if (driver === "ascom") return abrir2("ascom");
    const tentar = driver === "canon" || (process.env.TELESCOPIO_CANON_FALSA ? true : !process.env.TELESCOPIO_CAMERA_FALSA && !!acharEdsdk());
    if (!tentar) return abrir2("ascom");
    try {
      return await abrir2("canon");
    } catch (e) {
      if (e.message === "sem-canon" && driver === "auto") return abrir2("ascom");
      if (e.message === "sem-canon") throw new Error("Nenhuma Canon encontrada. Confira o cabo USB e se a camera esta ligada.");
      if (e.message === "sem-sdk") throw new Error("Falta a EDSDK.dll da Canon: copie-a para a pasta canon do Orion.");
      throw e;
    }
  });
}
function fotografar(segundos, focal, iso) {
  return naFila(async () => {
    if (!conectada) throw new Error("Conecte a camera primeiro");
    cancelando = false;
    await chamar("expor", { segundos, iso: Number(iso) || 0 });
    const limite = Date.now() + (segundos * 2 + 60) * 1e3;
    while (!(await chamar("pronto")).pronto) {
      if (cancelando || Date.now() > limite) {
        await chamar("abortar").catch(() => {
        });
        throw new Error(cancelando ? "Foto cancelada" : "A camera nao entregou a foto");
      }
      await espera2(200);
    }
    const f = Number(focal), canon = tipo === "canon", ext = canon ? ".jpg" : ".fits";
    const caminho = import_node_path2.default.join((0, import_node_os2.tmpdir)(), `telescopio-foto-${process.pid}-${Date.now()}${ext}`), mini = caminho + ".previa.jpg";
    try {
      await chamar("salvar", { caminho, previa: mini, focal: f > 0 ? f : 0 }, 12e4);
      if (!canon) return { dados: await (0, import_promises2.readFile)(caminho), ext };
      const alturaMm = (info.resY ?? 0) * (info.pixY ?? 0) / 1e3;
      const campo = f > 0 && alturaMm > 0 ? 2 * Math.atan(alturaMm / 2 / f) * 180 / Math.PI : void 0;
      return { dados: await (0, import_promises2.readFile)(caminho), ext, previa: await (0, import_promises2.readFile)(mini), campo };
    } finally {
      await (0, import_promises2.rm)(caminho, { force: true });
      await (0, import_promises2.rm)(mini, { force: true });
    }
  });
}
process.on("exit", () => {
  proc?.stdin.end();
  if (tipo === "ascom") proc?.kill();
});

// src/servidor/phd2.ts
var import_node_net2 = __toESM(require("node:net"), 1);
var MAX_PASSOS = 1500;
var MAX_ALERTAS = 30;
var sock2 = null;
var alvo = null;
var reconectar = null;
var conectado2 = false;
var versao = "";
var estado2 = "Desconectado";
var escala = null;
var erro = "";
var passos = [];
var seq2 = 0;
var alertas = [];
var assentando = null;
var proximoId = 1;
var pendentes2 = /* @__PURE__ */ new Map();
var settleOk = (s) => s && typeof s === "object" && s.pixels >= 0.1 && s.pixels <= 10 && s.time >= 1 && s.time <= 300 && s.timeout >= 5 && s.timeout <= 600;
var PERMITIDOS = {
  get_app_state: (p) => p.length === 0,
  get_pixel_scale: (p) => p.length === 0,
  get_exposure: (p) => p.length === 0,
  get_exposure_durations: (p) => p.length === 0,
  loop: (p) => p.length === 0,
  stop_capture: (p) => p.length === 0,
  find_star: (p) => p.length === 0,
  guide: (p) => p.length === 2 && settleOk(p[0]) && typeof p[1] === "boolean",
  dither: (p) => p.length === 3 && typeof p[0] === "number" && p[0] >= 0.1 && p[0] <= 30 && typeof p[1] === "boolean" && settleOk(p[2]),
  set_paused: (p) => p.length === 1 && typeof p[0] === "boolean",
  set_exposure: (p) => p.length === 1 && Number.isInteger(p[0]) && p[0] >= 50 && p[0] <= 15e3,
  clear_calibration: (p) => p.length === 1 && ["mount", "ao", "both"].includes(p[0]),
  flip_calibration: (p) => p.length === 0
};
var alertar = (tipo2, msg) => {
  alertas.push({ t: Date.now(), tipo: tipo2, msg });
  if (alertas.length > MAX_ALERTAS) alertas.shift();
};
function tratarEvento(e) {
  switch (e.Event) {
    case "Version":
      versao = String(e.PHDVersion ?? "");
      break;
    case "AppState":
      estado2 = String(e.State);
      break;
    case "GuideStep": {
      const sinal = (dir, positivo) => String(dir ?? "") === positivo ? 1 : -1;
      passos.push({
        n: ++seq2,
        t: Number(e.Time ?? 0),
        raPx: Number(e.RADistanceRaw ?? 0),
        decPx: Number(e.DECDistanceRaw ?? 0),
        raMs: Number(e.RADuration ?? 0) * sinal(e.RADirection, "East"),
        decMs: Number(e.DECDuration ?? 0) * sinal(e.DECDirection, "North"),
        snr: Number(e.SNR ?? 0),
        hfd: Number(e.HFD ?? 0),
        massa: Number(e.StarMass ?? 0),
        raLimitado: !!e.RALimited,
        decLimitado: !!e.DecLimited
      });
      if (passos.length > MAX_PASSOS) passos.shift();
      estado2 = "Guiding";
      break;
    }
    case "StartCalibration":
    case "Calibrating":
      estado2 = "Calibrating";
      break;
    case "CalibrationComplete":
      estado2 = "Selected";
      atualizarEscala();
      break;
    case "CalibrationFailed":
      estado2 = "Stopped";
      alertar("erro", "Calibração falhou: " + String(e.Reason ?? ""));
      break;
    case "StarSelected":
      estado2 = "Selected";
      break;
    case "StartGuiding":
      estado2 = "Guiding";
      passos = [];
      atualizarEscala();
      break;
    case "GuidingStopped":
      estado2 = "Stopped";
      assentando = null;
      break;
    case "LoopingExposures":
      estado2 = "Looping";
      break;
    case "LoopingExposuresStopped":
      estado2 = "Stopped";
      break;
    case "Paused":
      estado2 = "Paused";
      break;
    case "Resumed":
      estado2 = "Guiding";
      break;
    case "StarLost":
    case "LockPositionLost":
      estado2 = "LostLock";
      alertar("aviso", "Estrela perdida");
      break;
    case "Settling":
      assentando = { distancia: Number(e.Distance ?? 0), tempo: Number(e.Time ?? 0), tempoMax: Number(e.SettleTime ?? 0) };
      break;
    case "SettleDone":
      assentando = null;
      if (Number(e.Status ?? 0) !== 0) alertar("aviso", "Não assentou: " + String(e.Error ?? ""));
      break;
    case "Alert":
      alertar(String(e.Type ?? "info"), String(e.Msg ?? ""));
      break;
  }
}
function lerLinhas(dados) {
  for (const linha of dados.split("\n")) {
    const t = linha.trim();
    if (!t) continue;
    let m;
    try {
      m = JSON.parse(t);
    } catch {
      continue;
    }
    if (m.Event) tratarEvento(m);
    else if (m.id !== void 0 && pendentes2.has(m.id)) {
      const p = pendentes2.get(m.id);
      pendentes2.delete(m.id);
      clearTimeout(p.timer);
      m.error ? p.falha(new Error(String(m.error.message ?? "erro do PHD2"))) : p.ok(m.result);
    }
  }
}
function chamar2(metodo, params = [], limiteMs = 15e3) {
  return new Promise((ok, falha) => {
    if (!sock2 || !conectado2) return falha(new Error("PHD2 não conectado"));
    const id = proximoId++;
    const timer = setTimeout(() => {
      pendentes2.delete(id);
      falha(new Error("O PHD2 não respondeu"));
    }, limiteMs);
    pendentes2.set(id, { ok, falha, timer });
    sock2.write(JSON.stringify({ method: metodo, params, id }) + "\r\n");
  });
}
function atualizarEscala() {
  chamar2("get_pixel_scale").then((r) => {
    escala = typeof r === "number" && r > 0 ? r : null;
  }).catch(() => {
  });
}
function ligar() {
  if (!alvo) return;
  const s = import_node_net2.default.createConnection({ host: alvo.host, port: alvo.porta });
  let resto = "";
  s.setEncoding("utf8");
  s.on("connect", () => {
    sock2 = s;
    conectado2 = true;
    erro = "";
    passos = [];
    assentando = null;
    escala = null;
    estado2 = "Conectado";
    chamar2("get_app_state").then((r) => {
      if (typeof r === "string") estado2 = r;
    }).catch(() => {
    });
    atualizarEscala();
  });
  s.on("data", (d) => {
    resto += d;
    const i = resto.lastIndexOf("\n");
    if (i >= 0) {
      lerLinhas(resto.slice(0, i));
      resto = resto.slice(i + 1);
    }
  });
  s.on("error", (e) => {
    erro = e.code === "ECONNREFUSED" ? "PHD2 não está aberto ou o servidor dele está desligado (Tools > Enable Server)." : e.message;
  });
  s.on("close", () => {
    if (sock2 === s) {
      sock2 = null;
      conectado2 = false;
      estado2 = "Desconectado";
    }
    pendentes2.forEach((p) => {
      clearTimeout(p.timer);
      p.falha(new Error("Conexão com o PHD2 fechada"));
    });
    pendentes2.clear();
    if (alvo) reconectar = setTimeout(ligar, 3e3);
  });
}
function conectar3(host, porta) {
  if (!host.trim() || !Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error("Endereço do PHD2 inválido");
  desconectar();
  alvo = { host: host.trim(), porta };
  erro = "";
  estado2 = "Conectando";
  ligar();
}
function desconectar() {
  alvo = null;
  if (reconectar) {
    clearTimeout(reconectar);
    reconectar = null;
  }
  if (sock2) {
    sock2.destroy();
    sock2 = null;
  }
  conectado2 = false;
  estado2 = "Desconectado";
  passos = [];
  assentando = null;
}
function snapshot(desde) {
  return {
    conectado: conectado2,
    host: alvo?.host ?? "",
    porta: alvo?.porta ?? 0,
    versao,
    estado: estado2,
    escala,
    passos: passos.filter((p) => p.n > desde),
    seq: seq2,
    alertas,
    assentando,
    erro
  };
}
async function comando(metodo, params) {
  const valida = PERMITIDOS[metodo];
  if (!valida) throw new Error("Comando não permitido");
  if (!Array.isArray(params) || !valida(params)) throw new Error("Parâmetros inválidos para " + metodo);
  return chamar2(metodo, params);
}
function pararGuiagem() {
  if (conectado2 && sock2) {
    try {
      sock2.write(JSON.stringify({ method: "stop_capture", params: [], id: proximoId++ }) + "\r\n");
    } catch {
    }
  }
}

// src/servidor/catalogo.ts
var import_node_fs3 = require("node:fs");
var import_promises3 = require("node:fs/promises");
var import_node_path3 = __toESM(require("node:path"), 1);
var cache = null;
function caminhoCatalogo() {
  if (process.env.ASTAP_CATALOGO !== void 0 && process.env.ASTAP_CATALOGO !== "") return (0, import_node_fs3.existsSync)(process.env.ASTAP_CATALOGO) ? process.env.ASTAP_CATALOGO : null;
  const astap = acharAstap();
  if (!astap) return null;
  const f = import_node_path3.default.join(import_node_path3.default.dirname(astap), "deep_sky.csv");
  return (0, import_node_fs3.existsSync)(f) ? f : null;
}
var normalizar = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u03b1-\u03c9]/g, "");
async function carregar() {
  const arquivo = caminhoCatalogo();
  if (!arquivo) throw new Error("Catálogo do ASTAP (deep_sky.csv) não encontrado. Instale o ASTAP em C:\\Program Files\\astap.");
  if (cache && cache.arquivo === arquivo) return cache;
  const texto = (await (0, import_promises3.readFile)(arquivo, "utf8")).replace(/^\uFEFF/, "");
  const objs = [], chaves = [];
  for (const linha of texto.split(/\r?\n/)) {
    if (!/^-?\d/.test(linha)) continue;
    const p = linha.split(",");
    const ra = Number(p[0]) / 36e3, dec = Number(p[1]) / 3600;
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || !p[2] || /^(NP|SP)_\d/.test(p[2])) continue;
    const nomes = p[2].split("/").map((n) => n.replace(/_/g, " ").trim()).filter(Boolean);
    objs.push({ nomes, ra, dec, maior: (Number(p[3]) || 0) / 10, menor: (Number(p[4]) || 0) / 10 });
    chaves.push(nomes.map(normalizar));
  }
  cache = { arquivo, objs, chaves };
  return cache;
}
async function buscar(q, limite = 30) {
  const { objs, chaves } = await carregar();
  const nq = normalizar(q.slice(0, 60));
  if (!nq) return { resultados: [], total: 0, base: objs.length };
  const achados = [];
  for (let i = 0; i < objs.length; i++) {
    let nota = 9;
    for (const k of chaves[i]) {
      if (k === nq) {
        nota = 0;
        break;
      }
      if (k.startsWith(nq)) nota = Math.min(nota, 1);
      else if (k.includes(nq)) nota = Math.min(nota, 2);
    }
    if (nota < 9) achados.push({ i, nota });
  }
  achados.sort((a, b) => a.nota - b.nota || objs[b.i].maior - objs[a.i].maior || objs[a.i].nomes[0].length - objs[b.i].nomes[0].length);
  return { resultados: achados.slice(0, Math.max(1, Math.min(50, limite))).map((a) => objs[a.i]), total: achados.length, base: objs.length };
}

// src/servidor/previa.ts
var import_node_zlib = require("node:zlib");
var MAX_LADO = 1e3;
var TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b) {
  let c = 4294967295;
  for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}
function bloco(tipo2, dados) {
  const t = Buffer.from(tipo2, "ascii"), tam = Buffer.alloc(4), crc = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}
function pngCinza(larg, alt, pixels) {
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(larg, 0);
  cab.writeUInt32BE(alt, 4);
  cab[8] = 8;
  cab[9] = 0;
  const cru = Buffer.alloc((larg + 1) * alt);
  for (let y = 0; y < alt; y++) {
    cru[y * (larg + 1)] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * larg, larg).copy(cru, y * (larg + 1) + 1);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", cab), bloco("IDAT", (0, import_node_zlib.deflateSync)(cru, { level: 6 })), bloco("IEND", Buffer.alloc(0))]);
}
function cabecalho(fits) {
  const c = {};
  for (let i = 0; i + 80 <= fits.length; i += 80) {
    const l = fits.toString("ascii", i, i + 80);
    if (l.startsWith("END")) return { c, inicio: Math.ceil((i + 80) / 2880) * 2880 };
    if (l[8] === "=") c[l.slice(0, 8).trim()] = parseFloat(l.slice(10, 40));
  }
  throw new Error("FITS sem fim de cabecalho");
}
function previaDoFits(fits) {
  const { c, inicio } = cabecalho(fits);
  const bits = c.BITPIX, w = c.NAXIS1, h = c.NAXIS2, bz = Number.isFinite(c.BZERO) ? c.BZERO : 0, bs = Number.isFinite(c.BSCALE) ? c.BSCALE : 1;
  if (!(w > 0 && h > 0) || ![8, 16, 32, -32, -64].includes(bits)) throw new Error("formato de FITS nao suportado");
  const bytes = Math.abs(bits) / 8;
  if (fits.length < inicio + w * h * bytes) throw new Error("FITS incompleto");
  const valor = (i) => {
    const o = inicio + i * bytes;
    const v = bits === 8 ? fits[o] : bits === 16 ? fits.readInt16BE(o) : bits === 32 ? fits.readInt32BE(o) : bits === -32 ? fits.readFloatBE(o) : fits.readDoubleBE(o);
    return v * bs + bz;
  };
  const f = Math.max(1, Math.ceil(Math.max(w, h) / MAX_LADO)), ow = Math.floor(w / f), oh = Math.floor(h / f);
  const media = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let s = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += valor((y * f + j) * w + x * f + i);
    media[y * ow + x] = s / (f * f);
  }
  const passo = Math.max(1, Math.floor(media.length / 1e5)), amostra = [];
  for (let i = 0; i < media.length; i += passo) amostra.push(media[i]);
  amostra.sort((a, b) => a - b);
  const pct = (p) => amostra[Math.min(amostra.length - 1, Math.floor(p * amostra.length))];
  const preto = pct(0.01), branco = Math.max(pct(0.9995), preto + 1);
  const px = new Uint8Array(ow * oh);
  for (let i = 0; i < px.length; i++) {
    const t = Math.min(1, Math.max(0, (media[i] - preto) / (branco - preto)));
    px[i] = Math.round(255 * Math.sqrt(t));
  }
  return pngCinza(ow, oh, px);
}
var seq3 = 0;
var ultima = "";
function guardar(fits) {
  try {
    ultima = "data:image/png;base64," + previaDoFits(fits).toString("base64");
    seq3++;
  } catch (e) {
  }
}
function guardarJpeg(jpg) {
  ultima = "data:image/jpeg;base64," + jpg.toString("base64");
  seq3++;
}
var ler = (desde) => seq3 > desde ? { seq: seq3, previa: ultima } : { seq: seq3 };

// src/servidor/clima.ts
var import_promises4 = require("node:fs/promises");
var import_node_os3 = require("node:os");
var import_node_path4 = __toESM(require("node:path"), 1);
var URL_BASE = process.env.CLIMA_URL || "https://api.open-meteo.com/v1/forecast";
var CACHE = process.env.TELESCOPIO_CLIMA_CACHE || import_node_path4.default.join(process.env.LOCALAPPDATA || (0, import_node_os3.tmpdir)(), "OnStepBR", "clima.json");
async function lerCache(lat, lon) {
  try {
    const g = JSON.parse(await (0, import_promises4.readFile)(CACHE, "utf8"));
    return g.lat === lat && g.lon === lon ? g : null;
  } catch {
    return null;
  }
}
async function buscar2(latitude, longitude) {
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) throw new Error("Local invalido");
  if (process.env.TELESCOPIO_SEM_NAVEGADOR && !process.env.CLIMA_URL) return { indisponivel: true, erro: "Clima desligado no modo de teste" };
  const lat = latitude.toFixed(2), lon = longitude.toFixed(2);
  const consulta = `?latitude=${lat}&longitude=${lon}&timezone=auto&wind_speed_unit=kmh&forecast_days=2&current=temperature_2m,relative_humidity_2m,dew_point_2m,cloud_cover,pressure_msl,wind_speed_10m,wind_gusts_10m,is_day&hourly=temperature_2m,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,precipitation_probability`;
  try {
    const r = await fetch(URL_BASE + consulta, { signal: AbortSignal.timeout(8e3) });
    if (!r.ok) throw new Error("O servico de clima respondeu " + r.status);
    const dados = await r.json();
    if (!dados?.current || !dados?.hourly) throw new Error("Resposta de clima inesperada");
    const g = { atualizado: Date.now(), lat, lon, dados };
    try {
      await (0, import_promises4.mkdir)(import_node_path4.default.dirname(CACHE), { recursive: true });
      await (0, import_promises4.writeFile)(CACHE, JSON.stringify(g));
    } catch {
    }
    return { ...g, offline: false };
  } catch (e) {
    const g = await lerCache(lat, lon);
    if (g) return { ...g, offline: true, erro: String(e?.message ?? e) };
    return { indisponivel: true, erro: "Sem internet e ainda nao ha clima guardado para este local" };
  }
}

// src/servidor/fotografia.ts
var import_node_child_process3 = require("node:child_process");
var import_promises5 = require("node:fs/promises");
var import_node_os4 = require("node:os");
var import_node_path5 = __toESM(require("node:path"), 1);
var pastaPadrao = () => import_node_path5.default.join((0, import_node_os4.homedir)(), "Pictures", "Orion");
function escolherPasta(atual) {
  const falsa = process.env.ORION_PASTA_FALSA;
  if (falsa) return Promise.resolve(falsa);
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;Opacity=0}; $f.Show(); $f.Activate()",
    "$d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Onde salvar as fotos'; $d.SelectedPath=$env:ORION_PASTA",
    "if($d.ShowDialog($f) -eq 'OK'){$d.SelectedPath}; $f.Close()"
  ].join("\n");
  return new Promise((ok, falha) => (0, import_node_child_process3.execFile)(
    "powershell.exe",
    ["-NoProfile", "-STA", "-Command", script],
    { windowsHide: true, encoding: "utf8", env: { ...process.env, ORION_PASTA: atual || pastaPadrao() } },
    (e, saida) => e ? falha(new Error("Nao consegui abrir a janela de pastas")) : ok(saida.trim())
  ));
}
var dois = (n) => String(n).padStart(2, "0");
async function fotografarESalvar(p) {
  const pasta = String(p.pasta || "").trim() || pastaPadrao();
  if (!import_node_path5.default.isAbsolute(pasta)) throw new Error("Escolha uma pasta completa, como C:\\Fotos");
  await (0, import_promises5.mkdir)(pasta, { recursive: true }).catch(() => {
    throw new Error("Nao consegui criar a pasta " + pasta);
  });
  const foto = await fotografar(p.segundos, p.focal, p.iso);
  const d = /* @__PURE__ */ new Date(), quando = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}-${dois(d.getMinutes())}-${dois(d.getSeconds())}`;
  const nome = String(p.nome || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim().slice(0, 60) || "Foto";
  const base = `${nome}_${quando}_${String(Math.max(1, Number(p.numero) || 1)).padStart(3, "0")}`;
  let arquivo = import_node_path5.default.join(pasta, base + foto.ext);
  for (let i = 2; ; i++) {
    try {
      await (0, import_promises5.writeFile)(arquivo, foto.dados, { flag: "wx" });
      break;
    } catch (e) {
      if (e.code !== "EEXIST" || i > 99) throw new Error("Nao consegui salvar a foto em " + pasta);
      arquivo = import_node_path5.default.join(pasta, `${base}_${i}${foto.ext}`);
    }
  }
  if (foto.previa) guardarJpeg(foto.previa);
  else guardar(foto.dados);
  return { arquivo, previa: ler(0).previa };
}

// src/servidor/navegador.ts
var import_node_child_process4 = require("node:child_process");
var import_node_fs4 = require("node:fs");
var import_node_os5 = require("node:os");
var import_node_path6 = __toESM(require("node:path"), 1);
var CANDIDATOS = [
  ["Google", "Chrome", "Application", "chrome.exe"],
  ["Microsoft", "Edge", "Application", "msedge.exe"]
  /* reserva para quem não tem o Chrome */
];
function acharNavegador() {
  const pastas = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA];
  for (const c of CANDIDATOS)
    for (const pasta of pastas) {
      const exe = pasta && import_node_path6.default.join(pasta, ...c);
      if (exe && (0, import_node_fs4.existsSync)(exe)) return exe;
    }
  return null;
}
function abrirTela(url, desanexar = false) {
  const exe = acharNavegador();
  if (!exe) {
    (0, import_node_child_process4.spawn)("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return null;
  }
  const perfil = process.env.TELESCOPIO_PERFIL || import_node_path6.default.join(process.env.LOCALAPPDATA || (0, import_node_os5.tmpdir)(), "OnStepBR", /chrome\.exe$/i.test(exe) ? "perfil-chrome" : "perfil");
  const extra = (process.env.TELESCOPIO_NAVEGADOR_EXTRA ?? "").split(" ").filter(Boolean);
  const filho = (0, import_node_child_process4.spawn)(
    exe,
    [`--app=${url}`, "--window-size=1440,900", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${perfil}`, ...extra],
    { detached: desanexar, stdio: "ignore" }
  );
  if (desanexar) filho.unref();
  return filho;
}

// src/servidor/main.ts
var PORTA = Number(process.env.TELESCOPIO_PORTA ?? 8765);
var AQUI = __dirname;
var MAX_CORPO = 200 * 1024 * 1024;
var LOG = import_node_path7.default.join(AQUI, "logs", "servidor.log");
var SEM_NAVEGADOR = !!process.env.TELESCOPIO_SEM_NAVEGADOR;
var NO_APP = !!process.env.ORION_APP;
var COMANDO = /^:[ -"$-~]{1,38}#$/;
function registrar(msg) {
  try {
    (0, import_node_fs5.mkdirSync)(import_node_path7.default.dirname(LOG), { recursive: true });
    (0, import_node_fs5.appendFileSync)(LOG, `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
`);
  } catch {
  }
}
var encerrando = false;
async function encerrar(motivo, codigo = 0) {
  if (encerrando) return;
  encerrando = true;
  registrar("encerrando: " + motivo);
  try {
    if (conectado()) await Promise.race([parar(), new Promise((r) => setTimeout(r, 1500))]);
  } catch {
  }
  process.exit(codigo);
}
function lerCorpo(req) {
  return new Promise((ok, falha) => {
    const partes = [];
    let total = 0;
    req.on("data", (d) => {
      total += d.length;
      if (total > MAX_CORPO) {
        falha(new Error("Arquivo grande demais"));
        req.destroy();
        return;
      }
      partes.push(d);
    });
    req.on("end", () => ok(Buffer.concat(partes)));
    req.on("error", falha);
  });
}
function responder(res, codigo, corpo, tipo2 = "application/json") {
  const b = typeof corpo === "string" ? Buffer.from(corpo) : corpo;
  res.writeHead(codigo, { "Content-Type": tipo2, "Content-Length": b.length });
  res.end(b);
}
async function tratar(req, res) {
  const host = req.headers.host;
  const local = host === `127.0.0.1:${PORTA}` || host === `localhost:${PORTA}`;
  if (req.method === "GET") {
    if (!local || req.url !== "/") return responder(res, 404, "", "text/plain");
    return responder(res, 200, await (0, import_promises6.readFile)(import_node_path7.default.join(AQUI, "tela.html")), "text/html; charset=utf-8");
  }
  if (req.method !== "POST" || !local || req.headers["x-tela"] !== "1") return responder(res, 403, "", "text/plain");
  const url = new URL(req.url ?? "/", "http://x");
  try {
    const corpo = await lerCorpo(req);
    let r = {};
    if (url.pathname === "/camera/conectar") {
      const j = JSON.parse(corpo.toString() || "{}");
      r = await conectar2(["canon", "ascom", "dummy"].includes(j.driver) ? j.driver : "auto");
    } else if (url.pathname === "/camera/estado") {
      r = await estado();
    } else if (url.pathname === "/camera/foto") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 60)) throw new Error("Exposicao deve ser de ate 60 s");
      const foto = await fotografar(seg, j.focal, j.iso);
      if (foto.previa) guardarJpeg(foto.previa);
      else guardar(foto.dados);
      r = await resolver(foto.dados, foto.ext, foto.campo);
    } else if (url.pathname === "/camera/foto-salvar") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 900)) throw new Error("Exposicao deve ser de ate 900 s");
      r = await fotografarESalvar({ ...j, segundos: seg });
    } else if (url.pathname === "/camera/cancelar") {
      cancelar();
    } else if (url.pathname === "/pasta/padrao") {
      r = { pasta: pastaPadrao() };
    } else if (url.pathname === "/pasta/escolher") {
      r = { pasta: await escolherPasta(String(JSON.parse(corpo.toString() || "{}").atual ?? "")) };
    } else if (url.pathname === "/clima") {
      const j = JSON.parse(corpo.toString() || "{}");
      r = await buscar2(Number(j.lat), Number(j.lon));
    } else if (url.pathname === "/camera/previa") {
      r = ler(Number(JSON.parse(corpo.toString() || "{}").desde ?? 0));
    } else {
      const j = JSON.parse(corpo.toString() || "{}");
      if (url.pathname === "/wifi") {
        await conectar(String(j.ip ?? ""), Number(j.porta));
      } else if (url.pathname === "/cmd") {
        const c = String(j.c ?? ""), t = String(j.t ?? "");
        if (!COMANDO.test(c) || !["", "1", "#"].includes(t)) throw new Error("Comando invalido");
        r = { r: await enviar(c, t) };
      } else if (url.pathname === "/catalogo") {
        r = await buscar(String(j.q ?? ""), Number(j.limite ?? 30));
      } else if (url.pathname === "/phd2/conectar") {
        conectar3(String(j.host ?? "127.0.0.1"), Number(j.porta ?? 4400));
      } else if (url.pathname === "/phd2/desconectar") {
        desconectar();
      } else if (url.pathname === "/phd2/estado") {
        r = snapshot(Number(j.desde ?? 0));
      } else if (url.pathname === "/phd2/comando") {
        r = { resultado: await comando(String(j.metodo ?? ""), j.params ?? []) };
      } else if (url.pathname === "/parar") {
        pararGuiagem();
        cancelar();
        if (conectado()) await parar();
      } else if (url.pathname === "/sair") {
        setTimeout(() => encerrar("botao Fechar da tela"), 150);
      } else {
        return responder(res, 404, JSON.stringify({ erro: "Rota desconhecida" }));
      }
    }
    responder(res, 200, JSON.stringify(r));
  } catch (e) {
    registrar(`erro em ${url.pathname}: ${e.message}`);
    responder(res, 500, JSON.stringify({ erro: e.message }));
  }
}
var servidor = import_node_http.default.createServer((req, res) => {
  tratar(req, res).catch(() => {
    try {
      responder(res, 500, "{}");
    } catch {
    }
  });
});
var ENDERECO = `http://127.0.0.1:${PORTA}`;
servidor.on("error", async (e) => {
  if (e.code === "EADDRINUSE") {
    try {
      const t = await (await fetch(ENDERECO + "/")).text();
      if (t.includes("<title>Orion</title>")) {
        registrar("ja estava rodando: so abri a janela");
        if (!SEM_NAVEGADOR && !NO_APP) abrirTela(ENDERECO, true);
        setTimeout(() => process.exit(0), 1500);
        return;
      }
    } catch {
    }
    registrar(`porta ${PORTA} ocupada por outro programa`);
    console.log(`A porta ${PORTA} esta ocupada por outro programa. Feche-o e abra de novo.`);
    process.exit(1);
  }
  registrar("erro do servidor: " + e.message);
  process.exit(1);
});
process.on("uncaughtException", (e) => {
  registrar("erro inesperado: " + (e.stack ?? e.message));
  process.exit(1);
});
process.on("unhandledRejection", (e) => {
  registrar("erro inesperado (promessa): " + String(e));
});
for (const sinal of ["SIGINT", "SIGBREAK", "SIGHUP", "SIGTERM"])
  process.on(sinal, () => {
    encerrar("sinal " + sinal);
  });
servidor.listen(PORTA, "127.0.0.1", () => {
  try {
    if ((0, import_node_fs5.statSync)(LOG).size > 1e6) (0, import_node_fs5.truncateSync)(LOG, 0);
  } catch {
  }
  registrar(`iniciado na porta ${PORTA} (node ${process.version})`);
  console.log(`Orion em ${ENDERECO}  (feche esta janela para sair)`);
  if (SEM_NAVEGADOR || NO_APP) return;
  setTimeout(() => {
    const t0 = Date.now();
    const janela = abrirTela(ENDERECO);
    janela?.on("exit", () => {
      if (Date.now() - t0 < 3e3) registrar("janela entregue a outra instancia do navegador; o servidor segue aberto");
      else encerrar("janela do aplicativo fechada");
    });
  }, 500);
});
