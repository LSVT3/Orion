// Orion: serve a tela no navegador, fala com a placa por Wi-Fi e chama o ASTAP.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { appendFileSync, mkdirSync, statSync, truncateSync } from "node:fs";
import path from "node:path";
import * as wifi from "./wifi";
import * as astap from "./astap";
import * as camera from "./camera";
import * as phd2 from "./phd2";
import * as catalogo from "./catalogo";
import * as previa from "./previa";
import * as clima from "./clima";
import * as fotografia from "./fotografia";
import { abrirTela } from "./navegador";
import type { ChildProcess } from "node:child_process";

const PORTA = Number(process.env.TELESCOPIO_PORTA ?? 8765);
const AQUI = __dirname;
const MAX_CORPO = 200 * 1024 * 1024;
const LOG = path.join(AQUI, "logs", "servidor.log");
const SEM_NAVEGADOR = !!process.env.TELESCOPIO_SEM_NAVEGADOR;
const NO_APP = !!process.env.ORION_APP; /* dentro do aplicativo, quem abre e fecha a janela é ele */
const COMANDO = /^:[ -"$-~]{1,38}#$/; /* um comando LX200: ASCII, sem # no meio, termina em # */

/* sem janela preta, o registro em arquivo é o jeito de saber o que aconteceu */
function registrar(msg: string) {
  try {
    mkdirSync(path.dirname(LOG), { recursive: true });
    appendFileSync(LOG, `${new Date().toISOString()} ${msg}\n`);
  } catch { /* sem registro, segue */ }
}

let encerrando = false;
/** ao encerrar, manda parar (se estiver no Wi-Fi) para o telescópio não ficar andando sem controle */
async function encerrar(motivo: string, codigo = 0) {
  if (encerrando) return;
  encerrando = true;
  registrar("encerrando: " + motivo);
  try { if (wifi.conectado()) await Promise.race([wifi.parar(), new Promise(r => setTimeout(r, 1500))]); } catch { /* segue */ }
  process.exit(codigo);
}

function lerCorpo(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((ok, falha) => {
    const partes: Buffer[] = []; let total = 0;
    req.on("data", (d: Buffer) => {
      total += d.length;
      if (total > MAX_CORPO) { falha(new Error("Arquivo grande demais")); req.destroy(); return; }
      partes.push(d);
    });
    req.on("end", () => ok(Buffer.concat(partes)));
    req.on("error", falha);
  });
}

function responder(res: http.ServerResponse, codigo: number, corpo: string | Buffer, tipo = "application/json") {
  const b = typeof corpo === "string" ? Buffer.from(corpo) : corpo;
  res.writeHead(codigo, { "Content-Type": tipo, "Content-Length": b.length });
  res.end(b);
}

async function tratar(req: http.IncomingMessage, res: http.ServerResponse) {
  /* só aceita a própria tela, neste computador */
  const host = req.headers.host;
  const local = host === `127.0.0.1:${PORTA}` || host === `localhost:${PORTA}`;
  if (req.method === "GET") {
    if (!local || req.url !== "/") return responder(res, 404, "", "text/plain");
    return responder(res, 200, await readFile(path.join(AQUI, "tela.html")), "text/html; charset=utf-8");
  }
  /* o cabeçalho X-Tela impede que outros sites comandem o telescópio */
  if (req.method !== "POST" || !local || req.headers["x-tela"] !== "1") return responder(res, 403, "", "text/plain");
  const url = new URL(req.url ?? "/", "http://x");
  try {
    const corpo = await lerCorpo(req);
    let r: unknown = {};
    if (url.pathname === "/camera/conectar") {
      const j = JSON.parse(corpo.toString() || "{}");
      r = await camera.conectar(["canon", "ascom", "dummy"].includes(j.driver) ? j.driver : "auto");
    } else if (url.pathname === "/camera/estado") {
      r = await camera.estado();
    } else if (url.pathname === "/camera/foto") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 60)) throw new Error("Exposicao deve ser de ate 60 s");
      const foto = await camera.fotografar(seg, j.focal, j.iso);
      if (foto.previa) previa.guardarJpeg(foto.previa); else previa.guardar(foto.dados); /* a tela já pode mostrar a imagem enquanto o ASTAP resolve */
      r = await astap.resolver(foto.dados, foto.ext, foto.campo);
    } else if (url.pathname === "/camera/foto-salvar") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 900)) throw new Error("Exposicao deve ser de ate 900 s");
      r = await fotografia.fotografarESalvar({ ...j, segundos: seg });
    } else if (url.pathname === "/camera/cancelar") {
      camera.cancelar();
    } else if (url.pathname === "/pasta/padrao") {
      r = { pasta: fotografia.pastaPadrao() };
    } else if (url.pathname === "/pasta/escolher") {
      r = { pasta: await fotografia.escolherPasta(String(JSON.parse(corpo.toString() || "{}").atual ?? "")) };
    } else if (url.pathname === "/clima") {
      const j = JSON.parse(corpo.toString() || "{}");
      r = await clima.buscar(Number(j.lat), Number(j.lon));
    } else if (url.pathname === "/camera/previa") {
      r = previa.ler(Number(JSON.parse(corpo.toString() || "{}").desde ?? 0));
    } else {
      const j = JSON.parse(corpo.toString() || "{}");
      if (url.pathname === "/wifi") {
        await wifi.conectar(String(j.ip ?? ""), Number(j.porta));
      } else if (url.pathname === "/cmd") {
        const c = String(j.c ?? ""), t = String(j.t ?? "");
        if (!COMANDO.test(c) || !["", "1", "#"].includes(t)) throw new Error("Comando invalido");
        r = { r: await wifi.enviar(c, t as wifi.Tipo) };
      } else if (url.pathname === "/catalogo") {
        r = await catalogo.buscar(String(j.q ?? ""), Number(j.limite ?? 30));
      } else if (url.pathname === "/phd2/conectar") {
        phd2.conectar(String(j.host ?? "127.0.0.1"), Number(j.porta ?? 4400));
      } else if (url.pathname === "/phd2/desconectar") {
        phd2.desconectar();
      } else if (url.pathname === "/phd2/estado") {
        r = phd2.snapshot(Number(j.desde ?? 0));
      } else if (url.pathname === "/phd2/comando") {
        r = { resultado: await phd2.comando(String(j.metodo ?? ""), j.params ?? []) };
      } else if (url.pathname === "/parar") {
        phd2.pararGuiagem(); /* o PHD2 também para de mandar pulsos à montagem */
        camera.cancelar();
        if (wifi.conectado()) await wifi.parar();
      } else if (url.pathname === "/sair") {
        setTimeout(() => encerrar("botao Fechar da tela"), 150);
      } else {
        return responder(res, 404, JSON.stringify({ erro: "Rota desconhecida" }));
      }
    }
    responder(res, 200, JSON.stringify(r));
  } catch (e: any) {
    registrar(`erro em ${url.pathname}: ${e.message}`);
    responder(res, 500, JSON.stringify({ erro: e.message }));
  }
}

const servidor = http.createServer((req, res) => {
  tratar(req, res).catch(() => { try { responder(res, 500, "{}"); } catch { /* conexão já fechada */ } });
});
const ENDERECO = `http://127.0.0.1:${PORTA}`;

servidor.on("error", async (e: NodeJS.ErrnoException) => {
  if (e.code === "EADDRINUSE") {
    /* já está rodando? então só abre a janela de novo */
    try {
      const t = await (await fetch(ENDERECO + "/")).text();
      if (t.includes("<title>Orion</title>")) {
        registrar("ja estava rodando: so abri a janela");
        if (!SEM_NAVEGADOR && !NO_APP) abrirTela(ENDERECO, true);
        setTimeout(() => process.exit(0), 1500);
        return;
      }
    } catch { /* outra coisa usa a porta */ }
    registrar(`porta ${PORTA} ocupada por outro programa`);
    console.log(`A porta ${PORTA} esta ocupada por outro programa. Feche-o e abra de novo.`);
    process.exit(1);
  }
  registrar("erro do servidor: " + e.message);
  process.exit(1);
});

process.on("uncaughtException", e => { registrar("erro inesperado: " + (e.stack ?? e.message)); process.exit(1); });
process.on("unhandledRejection", e => { registrar("erro inesperado (promessa): " + String(e)); });
for (const sinal of ["SIGINT", "SIGBREAK", "SIGHUP", "SIGTERM"] as const)
  process.on(sinal, () => { encerrar("sinal " + sinal); });

servidor.listen(PORTA, "127.0.0.1", () => {
  try { if (statSync(LOG).size > 1_000_000) truncateSync(LOG, 0); } catch { /* ainda não existe */ }
  registrar(`iniciado na porta ${PORTA} (node ${process.version})`);
  console.log(`Orion em ${ENDERECO}  (feche esta janela para sair)`);
  if (SEM_NAVEGADOR || NO_APP) return;
  setTimeout(() => {
    const t0 = Date.now();
    const janela: ChildProcess | null = abrirTela(ENDERECO);
    janela?.on("exit", () => {
      /* saída logo depois de abrir = o navegador entregou a janela a outra instância dele: não fecha o servidor */
      if (Date.now() - t0 < 3000) registrar("janela entregue a outra instancia do navegador; o servidor segue aberto");
      else encerrar("janela do aplicativo fechada");
    });
  }, 500);
});
