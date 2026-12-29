// Ponte com o PHD2: o PHD2 guia sozinho; aqui só escutamos o servidor de eventos dele (TCP, porta 4400, JSON por linha)
// para desenhar os gráficos, e repassamos alguns comandos simples (buscar estrela, guiar, parar, dither...).
import net from "node:net";

export type PassoGuia = {
  n: number;            // número sequencial (cresce sempre)
  t: number;            // segundos desde o início (campo Time do PHD2)
  raPx: number; decPx: number;           // erro bruto, em pixels da câmera de guiagem
  raMs: number; decMs: number;           // pulso de correção em ms; leste/norte positivos, oeste/sul negativos
  snr: number; hfd: number; massa: number;
  raLimitado: boolean; decLimitado: boolean;
};
export type Alerta = { t: number; tipo: string; msg: string };
export type Snapshot = {
  conectado: boolean; host: string; porta: number; versao: string; estado: string; escala: number | null;
  passos: PassoGuia[]; seq: number; alertas: Alerta[]; assentando: { distancia: number; tempo: number; tempoMax: number } | null; erro: string;
};

const MAX_PASSOS = 1500, MAX_ALERTAS = 30;
let sock: net.Socket | null = null;
let alvo: { host: string; porta: number } | null = null;   // se não for null, queremos estar conectados
let reconectar: NodeJS.Timeout | null = null;
let conectado = false, versao = "", estado = "Desconectado", escala: number | null = null, erro = "";
let passos: PassoGuia[] = [], seq = 0, alertas: Alerta[] = [];
let assentando: Snapshot["assentando"] = null;
let proximoId = 1;
const pendentes = new Map<number, { ok: (r: any) => void; falha: (e: Error) => void; timer: NodeJS.Timeout }>();

/* métodos que a tela pode pedir ao PHD2, e como conferir os parâmetros */
const settleOk = (s: any) => s && typeof s === "object" && s.pixels >= 0.1 && s.pixels <= 10 && s.time >= 1 && s.time <= 300 && s.timeout >= 5 && s.timeout <= 600;
const PERMITIDOS: Record<string, (p: any[]) => boolean> = {
  get_app_state: p => p.length === 0, get_pixel_scale: p => p.length === 0, get_exposure: p => p.length === 0, get_exposure_durations: p => p.length === 0,
  loop: p => p.length === 0, stop_capture: p => p.length === 0, find_star: p => p.length === 0,
  guide: p => p.length === 2 && settleOk(p[0]) && typeof p[1] === "boolean",
  dither: p => p.length === 3 && typeof p[0] === "number" && p[0] >= 0.1 && p[0] <= 30 && typeof p[1] === "boolean" && settleOk(p[2]),
  set_paused: p => p.length === 1 && typeof p[0] === "boolean",
  set_exposure: p => p.length === 1 && Number.isInteger(p[0]) && p[0] >= 50 && p[0] <= 15000,
  clear_calibration: p => p.length === 1 && ["mount", "ao", "both"].includes(p[0]),
  flip_calibration: p => p.length === 0,
};

const alertar = (tipo: string, msg: string) => { alertas.push({ t: Date.now(), tipo, msg }); if (alertas.length > MAX_ALERTAS) alertas.shift(); };

function tratarEvento(e: any) {
  switch (e.Event) {
    case "Version": versao = String(e.PHDVersion ?? ""); break;
    case "AppState": estado = String(e.State); break;
    case "GuideStep": {
      const sinal = (dir: unknown, positivo: string) => (String(dir ?? "") === positivo ? 1 : -1);
      passos.push({
        n: ++seq, t: Number(e.Time ?? 0), raPx: Number(e.RADistanceRaw ?? 0), decPx: Number(e.DECDistanceRaw ?? 0),
        raMs: Number(e.RADuration ?? 0) * sinal(e.RADirection, "East"), decMs: Number(e.DECDuration ?? 0) * sinal(e.DECDirection, "North"),
        snr: Number(e.SNR ?? 0), hfd: Number(e.HFD ?? 0), massa: Number(e.StarMass ?? 0), raLimitado: !!e.RALimited, decLimitado: !!e.DecLimited,
      });
      if (passos.length > MAX_PASSOS) passos.shift();
      estado = "Guiding";
      break;
    }
    case "StartCalibration": case "Calibrating": estado = "Calibrating"; break;
    case "CalibrationComplete": estado = "Selected"; atualizarEscala(); break;
    case "CalibrationFailed": estado = "Stopped"; alertar("erro", "Calibração falhou: " + String(e.Reason ?? "")); break;
    case "StarSelected": estado = "Selected"; break;
    case "StartGuiding": estado = "Guiding"; passos = []; atualizarEscala(); break;
    case "GuidingStopped": estado = "Stopped"; assentando = null; break;
    case "LoopingExposures": estado = "Looping"; break;
    case "LoopingExposuresStopped": estado = "Stopped"; break;
    case "Paused": estado = "Paused"; break;
    case "Resumed": estado = "Guiding"; break;
    case "StarLost": case "LockPositionLost": estado = "LostLock"; alertar("aviso", "Estrela perdida"); break;
    case "Settling": assentando = { distancia: Number(e.Distance ?? 0), tempo: Number(e.Time ?? 0), tempoMax: Number(e.SettleTime ?? 0) }; break;
    case "SettleDone":
      assentando = null;
      if (Number(e.Status ?? 0) !== 0) alertar("aviso", "Não assentou: " + String(e.Error ?? ""));
      break;
    case "Alert": alertar(String(e.Type ?? "info"), String(e.Msg ?? "")); break;
  }
}

function lerLinhas(dados: string) {
  for (const linha of dados.split("\n")) {
    const t = linha.trim(); if (!t) continue;
    let m: any; try { m = JSON.parse(t); } catch { continue; }
    if (m.Event) tratarEvento(m);
    else if (m.id !== undefined && pendentes.has(m.id)) {
      const p = pendentes.get(m.id)!; pendentes.delete(m.id); clearTimeout(p.timer);
      m.error ? p.falha(new Error(String(m.error.message ?? "erro do PHD2"))) : p.ok(m.result);
    }
  }
}

export function chamar(metodo: string, params: any[] = [], limiteMs = 15000): Promise<any> {
  return new Promise((ok, falha) => {
    if (!sock || !conectado) return falha(new Error("PHD2 não conectado"));
    const id = proximoId++;
    const timer = setTimeout(() => { pendentes.delete(id); falha(new Error("O PHD2 não respondeu")); }, limiteMs);
    pendentes.set(id, { ok, falha, timer });
    sock.write(JSON.stringify({ method: metodo, params, id }) + "\r\n");
  });
}

function atualizarEscala() {
  chamar("get_pixel_scale").then(r => { escala = typeof r === "number" && r > 0 ? r : null; }).catch(() => {});
}

function ligar() {
  if (!alvo) return;
  const s = net.createConnection({ host: alvo.host, port: alvo.porta });
  let resto = "";
  s.setEncoding("utf8");
  s.on("connect", () => {
    sock = s; conectado = true; erro = ""; passos = []; assentando = null; escala = null; estado = "Conectado";
    chamar("get_app_state").then(r => { if (typeof r === "string") estado = r; }).catch(() => {});
    atualizarEscala();
  });
  s.on("data", (d: string) => {
    resto += d;
    const i = resto.lastIndexOf("\n");
    if (i >= 0) { lerLinhas(resto.slice(0, i)); resto = resto.slice(i + 1); }
  });
  s.on("error", e => { erro = (e as NodeJS.ErrnoException).code === "ECONNREFUSED" ? "PHD2 não está aberto ou o servidor dele está desligado (Tools > Enable Server)." : e.message; });
  s.on("close", () => {
    if (sock === s) { sock = null; conectado = false; estado = "Desconectado"; }
    pendentes.forEach(p => { clearTimeout(p.timer); p.falha(new Error("Conexão com o PHD2 fechada")); }); pendentes.clear();
    if (alvo) reconectar = setTimeout(ligar, 3000); /* tenta de novo sozinho */
  });
}

export function conectar(host: string, porta: number) {
  if (!host.trim() || !Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error("Endereço do PHD2 inválido");
  desconectar();
  alvo = { host: host.trim(), porta }; erro = ""; estado = "Conectando";
  ligar();
}

export function desconectar() {
  alvo = null;
  if (reconectar) { clearTimeout(reconectar); reconectar = null; }
  if (sock) { sock.destroy(); sock = null; }
  conectado = false; estado = "Desconectado"; passos = []; assentando = null;
}

export const phd2Conectado = () => conectado;

/** só estado e passos novos (desde o número `desde`) */
export function snapshot(desde: number): Snapshot {
  return {
    conectado, host: alvo?.host ?? "", porta: alvo?.porta ?? 0, versao, estado, escala,
    passos: passos.filter(p => p.n > desde), seq, alertas, assentando, erro,
  };
}

export async function comando(metodo: string, params: any[]): Promise<any> {
  const valida = PERMITIDOS[metodo];
  if (!valida) throw new Error("Comando não permitido");
  if (!Array.isArray(params) || !valida(params)) throw new Error("Parâmetros inválidos para " + metodo);
  return chamar(metodo, params);
}

/** botão Parar: se o PHD2 estiver guiando ou em loop, para (sem esperar resposta) */
export function pararGuiagem() {
  if (conectado && sock) { try { sock.write(JSON.stringify({ method: "stop_capture", params: [], id: proximoId++ }) + "\r\n"); } catch { /* segue */ } }
}
