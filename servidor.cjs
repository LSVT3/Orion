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
var import_promises2 = require("node:fs/promises");
var import_node_child_process2 = require("node:child_process");
var import_node_path2 = __toESM(require("node:path"), 1);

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
function enviar(cmd, tipo) {
  const tarefa = async () => {
    if (!endereco) throw new Error("Wi-Fi nao conectado");
    try {
      if (!sock || sock.destroyed) await abrir();
      rx = "";
      await escrever(sock, cmd);
      if (!tipo) return "";
      const fim = Date.now() + 1500;
      while (Date.now() < fim) {
        if (tipo === "1" && rx.length) return rx[0];
        if (tipo === "#" && rx.includes("#")) return rx.split("#")[0];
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
async function resolver(dados, ext) {
  const astap = acharAstap();
  if (!astap) throw new Error("ASTAP nao encontrado em C:\\Program Files\\astap");
  if (!EXT.includes(ext)) throw new Error("Use uma foto FITS, TIFF, PNG ou JPG");
  const pasta = await (0, import_promises.mkdtemp)(import_node_path.default.join((0, import_node_os.tmpdir)(), "telescopio-"));
  try {
    const foto = import_node_path.default.join(pasta, "foto" + ext), saida = import_node_path.default.join(pasta, "resultado");
    await (0, import_promises.writeFile)(foto, dados);
    const args = ["-f", foto, "-r", "180", "-o", saida];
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
var cancelar = () => {
};
async function conectar2() {
  throw new Error("Câmera ainda não disponível neste servidor");
}
async function fotografar(_segundos, _focal) {
  throw new Error("Câmera ainda não disponível neste servidor");
}

// src/servidor/main.ts
var PORTA = Number(process.env.TELESCOPIO_PORTA ?? 8765);
var AQUI = __dirname;
var MAX_CORPO = 200 * 1024 * 1024;
var COMANDO = /^:[ -"$-~]{1,38}#$/;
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
function responder(res, codigo, corpo, tipo = "application/json") {
  const b = typeof corpo === "string" ? Buffer.from(corpo) : corpo;
  res.writeHead(codigo, { "Content-Type": tipo, "Content-Length": b.length });
  res.end(b);
}
async function tratar(req, res) {
  const host = req.headers.host;
  const local = host === `127.0.0.1:${PORTA}` || host === `localhost:${PORTA}`;
  if (req.method === "GET") {
    if (!local || req.url !== "/") return responder(res, 404, "", "text/plain");
    return responder(res, 200, await (0, import_promises2.readFile)(import_node_path2.default.join(AQUI, "tela.html")), "text/html; charset=utf-8");
  }
  if (req.method !== "POST" || !local || req.headers["x-tela"] !== "1") return responder(res, 403, "", "text/plain");
  const url = new URL(req.url ?? "/", "http://x");
  try {
    const corpo = await lerCorpo(req);
    let r = {};
    if (url.pathname === "/camera/conectar") {
      r = { nome: await conectar2() };
    } else if (url.pathname === "/camera/foto") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 60)) throw new Error("Exposicao deve ser de ate 60 s");
      r = await resolver(await fotografar(seg, j.focal), ".fits");
    } else if (url.pathname === "/solve") {
      r = await resolver(corpo, (url.searchParams.get("ext") ?? "").toLowerCase());
    } else {
      const j = JSON.parse(corpo.toString() || "{}");
      if (url.pathname === "/wifi") {
        await conectar(String(j.ip ?? ""), Number(j.porta));
      } else if (url.pathname === "/cmd") {
        const c = String(j.c ?? ""), t = String(j.t ?? "");
        if (!COMANDO.test(c) || !["", "1", "#"].includes(t)) throw new Error("Comando invalido");
        r = { r: await enviar(c, t) };
      } else if (url.pathname === "/parar") {
        cancelar();
        if (conectado()) await parar();
      }
    }
    responder(res, 200, JSON.stringify(r));
  } catch (e) {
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
servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Meu Telescopio em http://127.0.0.1:${PORTA}  (feche esta janela para sair)`);
  if (!process.env.TELESCOPIO_SEM_NAVEGADOR)
    setTimeout(() => (0, import_node_child_process2.spawn)("cmd", ["/c", "start", "", `http://127.0.0.1:${PORTA}`], { detached: true, stdio: "ignore" }).unref(), 500);
});
