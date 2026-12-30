// Comunicação com a placa: simulação (a mesma do programa do PC) ou Wi-Fi pelo plugin nativo do app Android.
import { simCmd, iniciarSimulacao } from "../tela/simulacao";

export type Tipo = "" | "1" | "#"; /* '' sem resposta, '1' um caractere, '#' texto até # */
export interface Transporte {
  nome: "simulacao" | "wifi";
  conectar(host: string, porta: number): Promise<void>;
  enviar(c: string, tipo: Tipo): Promise<string>;
  parar(): Promise<void>; /* não espera a fila */
}

export function simulado(): Transporte {
  let rodando = false;
  return {
    nome: "simulacao",
    conectar: async () => { if (!rodando) { iniciarSimulacao(); rodando = true; } },
    enviar: async c => simCmd(c),
    parar: async () => { simCmd(":Q#"); simCmd(":FQ#"); },
  };
}

/* O app Android registra o plugin "Lx200" (conexão TCP com a placa). No navegador ele não existe. */
interface PluginLx200 {
  conectar(o: { host: string; porta: number }): Promise<void>;
  enviar(o: { c: string; t: Tipo }): Promise<{ r: string }>;
  parar(): Promise<void>;
}
const plugin = (): PluginLx200 | undefined => (window as any).Capacitor?.Plugins?.Lx200;

export function nativo(): Transporte | null {
  const p = plugin();
  if (!p) return null;
  let fila: Promise<unknown> = Promise.resolve(); /* um comando por vez */
  return {
    nome: "wifi",
    conectar: (host, porta) => p.conectar({ host, porta }),
    enviar: (c, t) => { const x = fila.then(() => p.enviar({ c, t }).then(r => r.r)); fila = x.catch(() => {}); return x; },
    parar: () => p.parar(),
  };
}
