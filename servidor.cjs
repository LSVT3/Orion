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
var import_promises3 = require("node:fs/promises");
var import_node_fs3 = require("node:fs");
var import_node_path4 = __toESM(require("node:path"), 1);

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
var import_node_child_process2 = require("node:child_process");
var import_promises2 = require("node:fs/promises");
var import_node_os2 = require("node:os");
var import_node_path2 = __toESM(require("node:path"), 1);
var proc = null;
var pendentes = /* @__PURE__ */ new Map();
var seq = 0;
var conectada = false;
var cancelando = false;
var fila2 = Promise.resolve();
var espera2 = (ms) => new Promise((r) => setTimeout(r, ms));
function iniciar() {
  if (proc) return;
  const script = import_node_path2.default.join(__dirname, "camera.ps1");
  const ps32 = process.env.TELESCOPIO_PS32 && process.env.SystemRoot ? import_node_path2.default.join(process.env.SystemRoot, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
  const args = ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", script];
  if (process.env.TELESCOPIO_CAMERA_FALSA) args.push("-Falsa");
  const p = (0, import_node_child_process2.spawn)(ps32, args, { windowsHide: true });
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
    if (proc === p) {
      proc = null;
      conectada = false;
    }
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
var naFila = (f) => {
  const p = fila2.then(f);
  fila2 = p.catch(() => {
  });
  return p;
};
var cancelar = () => {
  cancelando = true;
};
function conectar2() {
  return naFila(async () => {
    const r = await chamar("conectar", {}, 0);
    conectada = true;
    return { nome: String(r.nome), info: r.info ?? {} };
  });
}
function fotografar(segundos, focal) {
  return naFila(async () => {
    if (!conectada) throw new Error("Conecte a camera primeiro");
    cancelando = false;
    await chamar("expor", { segundos });
    const limite = Date.now() + (segundos + 60) * 1e3;
    while (!(await chamar("pronto")).pronto) {
      if (cancelando || Date.now() > limite) {
        await chamar("abortar").catch(() => {
        });
        throw new Error(cancelando ? "Foto cancelada" : "A camera nao entregou a foto");
      }
      await espera2(200);
    }
    const f = Number(focal);
    const caminho = import_node_path2.default.join((0, import_node_os2.tmpdir)(), `telescopio-foto-${process.pid}-${Date.now()}.fits`);
    try {
      await chamar("salvar", { caminho, focal: f > 0 ? f : 0 }, 12e4);
      return await (0, import_promises2.readFile)(caminho);
    } finally {
      await (0, import_promises2.rm)(caminho, { force: true });
    }
  });
}
process.on("exit", () => {
  proc?.kill();
});

// src/servidor/navegador.ts
var import_node_child_process3 = require("node:child_process");
var import_node_fs2 = require("node:fs");
var import_node_os3 = require("node:os");
var import_node_path3 = __toESM(require("node:path"), 1);
var CANDIDATOS = [
  ["Microsoft", "Edge", "Application", "msedge.exe"],
  ["Google", "Chrome", "Application", "chrome.exe"]
];
function acharNavegador() {
  const pastas = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA];
  for (const c of CANDIDATOS)
    for (const pasta of pastas) {
      const exe = pasta && import_node_path3.default.join(pasta, ...c);
      if (exe && (0, import_node_fs2.existsSync)(exe)) return exe;
    }
  return null;
}
function abrirTela(url, desanexar = false) {
  const exe = acharNavegador();
  if (!exe) {
    (0, import_node_child_process3.spawn)("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return null;
  }
  const perfil = process.env.TELESCOPIO_PERFIL || import_node_path3.default.join(process.env.LOCALAPPDATA || (0, import_node_os3.tmpdir)(), "OnStepBR", "perfil");
  const extra = (process.env.TELESCOPIO_NAVEGADOR_EXTRA ?? "").split(" ").filter(Boolean);
  const filho = (0, import_node_child_process3.spawn)(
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
var LOG = import_node_path4.default.join(AQUI, "logs", "servidor.log");
var SEM_NAVEGADOR = !!process.env.TELESCOPIO_SEM_NAVEGADOR;
var COMANDO = /^:[ -"$-~]{1,38}#$/;
function registrar(msg) {
  try {
    (0, import_node_fs3.mkdirSync)(import_node_path4.default.dirname(LOG), { recursive: true });
    (0, import_node_fs3.appendFileSync)(LOG, `${(/* @__PURE__ */ new Date()).toISOString()} ${msg}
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
    return responder(res, 200, await (0, import_promises3.readFile)(import_node_path4.default.join(AQUI, "tela.html")), "text/html; charset=utf-8");
  }
  if (req.method !== "POST" || !local || req.headers["x-tela"] !== "1") return responder(res, 403, "", "text/plain");
  const url = new URL(req.url ?? "/", "http://x");
  try {
    const corpo = await lerCorpo(req);
    let r = {};
    if (url.pathname === "/camera/conectar") {
      r = await conectar2();
    } else if (url.pathname === "/camera/foto") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 60)) throw new Error("Exposicao deve ser de ate 60 s");
      r = await resolver(await fotografar(seg, j.focal), ".fits");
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
      if (t.includes("<title>OnStepBR</title>")) {
        registrar("ja estava rodando: so abri a janela");
        if (!SEM_NAVEGADOR) abrirTela(ENDERECO, true);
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
    if ((0, import_node_fs3.statSync)(LOG).size > 1e6) (0, import_node_fs3.truncateSync)(LOG, 0);
  } catch {
  }
  registrar(`iniciado na porta ${PORTA} (node ${process.version})`);
  console.log(`OnStepBR em ${ENDERECO}  (feche esta janela para sair)`);
  if (SEM_NAVEGADOR) return;
  setTimeout(() => {
    const t0 = Date.now();
    const janela = abrirTela(ENDERECO);
    janela?.on("exit", () => {
      if (Date.now() - t0 < 3e3) registrar("janela entregue a outra instancia do navegador; o servidor segue aberto");
      else encerrar("janela do aplicativo fechada");
    });
  }, 500);
});
