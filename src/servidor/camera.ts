// Câmera ASCOM: um PowerShell escondido (camera.ps1) faz as chamadas COM; aqui só trocamos linhas JSON.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Pendente = { ok: (r: any) => void; falha: (e: Error) => void; timer?: NodeJS.Timeout };

let proc: ChildProcessWithoutNullStreams | null = null;
let pendentes = new Map<number, Pendente>();
let seq = 0;
let conectada = false;
let cancelando = false;
let fila: Promise<unknown> = Promise.resolve();

const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

function iniciar() {
  if (proc) return;
  const script = path.join(__dirname, "camera.ps1");
  const ps32 = process.env.TELESCOPIO_PS32 && process.env.SystemRoot /* driver ASCOM só de 32 bits */
    ? path.join(process.env.SystemRoot, "SysWOW64", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
  /* o console fica escondido pelo próprio PowerShell (-WindowStyle Hidden). Esconder pelo Node (windowsHide) esconderia junto a janela
     do seletor de câmera do ASCOM, que nasce escondida e nunca aparece. */
  const args = ["-NoProfile", "-NonInteractive", "-STA", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", script];
  if (process.env.TELESCOPIO_CAMERA_FALSA) args.push("-Falsa");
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
    if (proc === p) { proc = null; conectada = false; }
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

const naFila = <T>(f: () => Promise<T>): Promise<T> => { const p = fila.then(f); fila = p.catch(() => {}); return p; };

export const cancelar = () => { cancelando = true; };

export type InfoCamera = { resX?: number; resY?: number; pixX?: number; pixY?: number; maxBin?: number; tipo?: number; descricao?: string };

export function conectar(): Promise<{ nome: string; info: InfoCamera }> {
  return naFila(async () => {
    const r = await chamar("conectar", {}, 0);
    conectada = true;
    return { nome: String(r.nome), info: (r.info ?? {}) as InfoCamera };
  });
}

export function fotografar(segundos: number, focal: unknown): Promise<Buffer> {
  return naFila(async () => {
    if (!conectada) throw new Error("Conecte a camera primeiro");
    cancelando = false;
    await chamar("expor", { segundos });
    const limite = Date.now() + (segundos + 60) * 1000;
    while (!(await chamar("pronto")).pronto) {
      if (cancelando || Date.now() > limite) {
        await chamar("abortar").catch(() => {});
        throw new Error(cancelando ? "Foto cancelada" : "A camera nao entregou a foto");
      }
      await espera(200);
    }
    const f = Number(focal);
    const caminho = path.join(tmpdir(), `telescopio-foto-${process.pid}-${Date.now()}.fits`);
    try {
      await chamar("salvar", { caminho, focal: f > 0 ? f : 0 }, 120000);
      return await readFile(caminho);
    } finally {
      await rm(caminho, { force: true });
    }
  });
}

process.on("exit", () => { proc?.kill(); });
