// Câmera: um PowerShell escondido faz a ponte e aqui só trocamos linhas JSON. Há duas pontes com o mesmo protocolo:
// canon.ps1 (Canon EOS direto pelo SDK, EDSDK.dll; foto em JPEG) e camera.ps1 (ASCOM; foto em FITS).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Pendente = { ok: (r: any) => void; falha: (e: Error) => void; timer?: NodeJS.Timeout };

let proc: ChildProcessWithoutNullStreams | null = null;
let pendentes = new Map<number, Pendente>();
let seq = 0;
let conectada = false;
let tipo: "ascom" | "canon" = "ascom";
let dummy = false; /* câmera de mentira escolhida na tela: a ponte Canon em modo falso */
let info: InfoCamera = {};
let cancelando = false;
let fila: Promise<unknown> = Promise.resolve();

const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

/** a DLL da Canon: indicada pelo usuário, copiada para a pasta canon/ do programa ou a que o Lightroom já instalou */
export function acharEdsdk(): string {
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  return [process.env.ORION_EDSDK, path.join(__dirname, "canon", "EDSDK.dll"), path.join(pf, "Adobe", "Adobe Lightroom Classic", "EDSDK.dll")]
    .find(c => c && existsSync(c)) ?? "";
}

function encerrarPonte() {
  const p = proc; if (!p) return;
  proc = null; conectada = false;
  p.stdin.end(); /* a ponte Canon sai sozinha e devolve os ajustes da câmera */
  setTimeout(() => p.kill(), 3000).unref();
}

function iniciar() {
  if (proc) return;
  const canon = tipo === "canon";
  const script = path.join(__dirname, canon ? "canon.ps1" : "camera.ps1");
  const ps32 = process.env.TELESCOPIO_PS32 && process.env.SystemRoot /* driver ASCOM só de 32 bits */
    ? path.join(process.env.SystemRoot, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
  /* o console fica escondido pelo próprio PowerShell (-WindowStyle Hidden). Esconder pelo Node (windowsHide) esconderia junto a janela
     do seletor de câmera do ASCOM, que nasce escondida e nunca aparece. */
  const args = ["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", script];
  if (canon) { if (dummy || process.env.TELESCOPIO_CANON_FALSA) args.push("-Falsa"); else args.push("-Dll", acharEdsdk()); }
  else if (process.env.TELESCOPIO_CAMERA_FALSA) args.push("-Falsa");
  const p = spawn(ps32, args);
  proc = p;
  let resto = "";
  p.stdout.setEncoding("utf8");
  p.stdout.on("data", (d: string) => {
    resto += d;
    let i: number;
    while ((i = resto.indexOf("\n")) >= 0) {
      const linha = resto.slice(0, i).trim(); resto = resto.slice(i + 1);
      let m: any; try { m = JSON.parse(linha); } catch { continue; }
      const pend = pendentes.get(m.id); if (!pend) continue;
      pendentes.delete(m.id); clearTimeout(pend.timer);
      m.ok ? pend.ok(m.r ?? {}) : pend.falha(new Error(m.erro || "Erro na camera"));
    }
  });
  p.stderr.resume();
  const encerrar = (motivo: string) => {
    if (proc !== p) return; /* uma ponte antiga não pode derrubar os pedidos da nova */
    proc = null; conectada = false;
    const todos = [...pendentes.values()]; pendentes = new Map();
    todos.forEach(x => { clearTimeout(x.timer); x.falha(new Error(motivo)); });
  };
  p.on("error", e => encerrar("Nao foi possivel abrir o PowerShell (" + e.message + ")"));
  p.on("exit", () => encerrar("A ponte da camera fechou. Conecte a camera de novo."));
}

/** manda um comando ao PowerShell; limite 0 = sem limite (ex.: janela de escolha da câmera) */
function chamar(cmd: string, dados: object = {}, limite = 30000): Promise<any> {
  iniciar();
  const id = ++seq;
  return new Promise((ok, falha) => {
    const pend: Pendente = { ok, falha };
    if (limite) pend.timer = setTimeout(() => {
      pendentes.delete(id); falha(new Error("A camera nao respondeu"));
      proc?.kill();
    }, limite);
    pendentes.set(id, pend);
    proc!.stdin.write(JSON.stringify({ id, cmd, ...dados }) + "\n");
  });
}

let emFila = 0;
const naFila = <T>(f: () => Promise<T>): Promise<T> => { emFila++; const p = fila.then(f).finally(() => emFila--); fila = p.catch(() => {}); return p; };

/** a câmera continua ligada? no meio de uma foto não pergunta: a própria foto acusa a falha */
export async function estado(): Promise<{ ligada: boolean }> {
  if (conectada && !emFila) {
    const ligada = await naFila(async () => !!(await chamar("estado", {}, 8000)).ligada).catch(() => false);
    if (!ligada) { conectada = false; encerrarPonte(); }
  }
  return { ligada: conectada };
}

export const cancelar = () => { cancelando = true; };

export type InfoCamera = { resX?: number; resY?: number; pixX?: number; pixY?: number; maxBin?: number; tipo?: number; descricao?: string };

export type Driver = "auto" | "canon" | "ascom" | "dummy";

async function abrir(qual: "canon" | "ascom", falsa = false) {
  if (tipo !== qual || dummy !== falsa) encerrarPonte();
  tipo = qual; dummy = falsa;
  const r = await chamar("conectar", {}, qual === "ascom" ? 0 : 30000); /* a janela de escolha do ASCOM não tem limite */
  conectada = true; info = (r.info ?? {}) as InfoCamera;
  return { nome: falsa ? "Câmera Dummy" : String(r.nome), info };
}

/** "auto": se houver uma Canon ligada (e a DLL dela), conecta direto; senão abre a escolha do ASCOM */
export function conectar(driver: Driver = "auto"): Promise<{ nome: string; info: InfoCamera }> {
  return naFila(async () => {
    if (driver === "dummy") return abrir("canon", true);
    if (driver === "ascom") return abrir("ascom");
    /* nos testes com a câmera ASCOM falsa, não procura a Canon de verdade */
    const tentar = driver === "canon" || (process.env.TELESCOPIO_CANON_FALSA ? true : !process.env.TELESCOPIO_CAMERA_FALSA && !!acharEdsdk());
    if (!tentar) return abrir("ascom");
    try { return await abrir("canon"); }
    catch (e: any) {
      if (e.message === "sem-canon" && driver === "auto") return abrir("ascom");
      if (e.message === "sem-canon") throw new Error("Nenhuma Canon encontrada. Confira o cabo USB e se a camera esta ligada.");
      if (e.message === "sem-sdk") throw new Error("Falta a EDSDK.dll da Canon: copie-a para a pasta canon do Orion.");
      throw e;
    }
  });
}

export type Foto = { dados: Buffer; ext: ".fits" | ".jpg"; previa?: Buffer; campo?: number };

export function fotografar(segundos: number, focal: unknown, iso?: unknown): Promise<Foto> {
  return naFila(async () => {
    if (!conectada) throw new Error("Conecte a camera primeiro");
    cancelando = false;
    await chamar("expor", { segundos, iso: Number(iso) || 0 });
    const limite = Date.now() + (segundos * 2 + 60) * 1000; /* a câmera pode gastar outro tanto reduzindo ruído */
    while (!(await chamar("pronto")).pronto) {
      if (cancelando || Date.now() > limite) {
        await chamar("abortar").catch(() => {});
        throw new Error(cancelando ? "Foto cancelada" : "A camera nao entregou a foto");
      }
      await espera(200);
    }
    const f = Number(focal), canon = tipo === "canon", ext = canon ? ".jpg" as const : ".fits" as const;
    const caminho = path.join(tmpdir(), `telescopio-foto-${process.pid}-${Date.now()}${ext}`), mini = caminho + ".previa.jpg";
    try {
      await chamar("salvar", { caminho, previa: mini, focal: f > 0 ? f : 0 }, 120000);
      if (!canon) return { dados: await readFile(caminho), ext };
      /* o JPEG não leva a escala no cabeçalho: informa ao ASTAP a altura do campo, em graus */
      const alturaMm = (info.resY ?? 0) * (info.pixY ?? 0) / 1000;
      const campo = f > 0 && alturaMm > 0 ? 2 * Math.atan(alturaMm / 2 / f) * 180 / Math.PI : undefined;
      return { dados: await readFile(caminho), ext, previa: await readFile(mini), campo };
    } finally {
      await rm(caminho, { force: true });
      await rm(mini, { force: true });
    }
  });
}

process.on("exit", () => { proc?.stdin.end(); if (tipo === "ascom") proc?.kill(); });
