// Conexão Wi-Fi (TCP) com a placa OnStepX. Um comando por vez; Parar fura a fila.
import net from "node:net";

export type Tipo = "" | "1" | "#";
type Endereco = { host: string; porta: number };
let sock: net.Socket | null = null;
let rx = "";
let endereco: Endereco | null = null;
let fila: Promise<unknown> = Promise.resolve();

const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

export const conectado = () => endereco !== null;

function abrirSocket(e: Endereco): Promise<net.Socket> {
  return new Promise((ok, falha) => {
    const s = net.createConnection({ host: e.host, port: e.porta });
    const limite = setTimeout(() => { s.destroy(); falha(new Error("tempo esgotado")); }, 3000);
    s.once("connect", () => { clearTimeout(limite); ok(s); });
    s.once("error", err => { clearTimeout(limite); falha(err); });
  });
}

function fechar() {
  if (sock) sock.destroy();
  sock = null;
}

async function abrir() {
  fechar();
  const s = await abrirSocket(endereco!);
  rx = "";
  s.on("data", d => { rx += d.toString("latin1"); });
  s.on("error", () => {});
  s.on("close", () => { if (sock === s) sock = null; });
  sock = s;
}

export async function conectar(host: string, porta: number) {
  if (!host.trim() || !Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error("IP ou porta invalidos");
  endereco = { host: host.trim(), porta };
  try { await abrir(); }
  catch (e: any) { endereco = null; fechar(); throw new Error(`Nao conectou (${e.message})`); }
}

const escrever = (s: net.Socket, texto: string) =>
  new Promise<void>((ok, falha) => s.write(texto, "ascii", err => (err ? falha(err) : ok())));

/** tipo: '' sem resposta, '1' um caractere, '#' texto até # */
export function enviar(cmd: string, tipo: Tipo): Promise<string> {
  const tarefa = async () => {
    if (!endereco) throw new Error("Wi-Fi nao conectado");
    try {
      if (!sock || sock.destroyed) await abrir();
      rx = ""; /* descarta respostas antigas */
      await escrever(sock!, cmd);
      if (!tipo) return "";
      const fim = Date.now() + 1500;
      while (Date.now() < fim) {
        if (tipo === "1" && rx.length) return rx[0];
        if (tipo === "#" && rx.includes("#")) return rx.split("#")[0];
        if (!sock || sock.destroyed) throw new Error("conexao fechada");
        await espera(10);
      }
      throw new Error("sem resposta");
    } catch (e: any) {
      fechar();
      throw new Error(`Falha no Wi-Fi (${e.message})`);
    }
  };
  const p = fila.then(tarefa);
  fila = p.catch(() => {});
  return p;
}

/** Não espera a fila: manda parar imediatamente. */
export async function parar() {
  if (!endereco) throw new Error("Wi-Fi nao conectado");
  const PARAR = ":Q#:FQ#";
  if (sock && !sock.destroyed) {
    try { await escrever(sock, PARAR); return; }
    catch { /* tenta uma conexão nova */ }
  }
  const s = await abrirSocket(endereco);
  s.on("error", () => {});
  await escrever(s, PARAR);
  s.end();
}
