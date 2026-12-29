// Meu Telescópio: serve a tela no navegador, fala com a placa por Wi-Fi e chama o ASTAP.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import * as wifi from "./wifi";
import * as astap from "./astap";
import * as camera from "./camera";

const PORTA = Number(process.env.TELESCOPIO_PORTA ?? 8765);
const AQUI = __dirname;
const MAX_CORPO = 200 * 1024 * 1024;
const COMANDO = /^:[ -"$-~]{1,38}#$/; /* um comando LX200: ASCII, sem # no meio, termina em # */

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
      r = { nome: await camera.conectar() };
    } else if (url.pathname === "/camera/foto") {
      const j = JSON.parse(corpo.toString());
      const seg = Number(j.segundos);
      if (!(seg > 0 && seg <= 60)) throw new Error("Exposicao deve ser de ate 60 s");
      r = await astap.resolver(await camera.fotografar(seg, j.focal), ".fits");
    } else if (url.pathname === "/solve") {
      r = await astap.resolver(corpo, (url.searchParams.get("ext") ?? "").toLowerCase());
    } else {
      const j = JSON.parse(corpo.toString() || "{}");
      if (url.pathname === "/wifi") {
        await wifi.conectar(String(j.ip ?? ""), Number(j.porta));
      } else if (url.pathname === "/cmd") {
        const c = String(j.c ?? ""), t = String(j.t ?? "");
        if (!COMANDO.test(c) || !["", "1", "#"].includes(t)) throw new Error("Comando invalido");
        r = { r: await wifi.enviar(c, t as wifi.Tipo) };
      } else if (url.pathname === "/parar") {
        camera.cancelar();
        if (wifi.conectado()) await wifi.parar();
      }
    }
    responder(res, 200, JSON.stringify(r));
  } catch (e: any) {
    responder(res, 500, JSON.stringify({ erro: e.message }));
  }
}

const servidor = http.createServer((req, res) => {
  tratar(req, res).catch(() => { try { responder(res, 500, "{}"); } catch { /* conexão já fechada */ } });
});
servidor.listen(PORTA, "127.0.0.1", () => {
  console.log(`Meu Telescopio em http://127.0.0.1:${PORTA}  (feche esta janela para sair)`);
  if (!process.env.TELESCOPIO_SEM_NAVEGADOR)
    setTimeout(() => spawn("cmd", ["/c", "start", "", `http://127.0.0.1:${PORTA}`], { detached: true, stdio: "ignore" }).unref(), 500);
});
