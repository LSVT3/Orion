// Alvos do celular (estrelas com nome, Messier, Sol e Lua) e as contas de posição no céu.
import { ESTRELAS, OBJETOS } from "../tela/ceu-dados";
import { G } from "../tela/base";
import { PLANETAS, NOME_PLANETA, type Planeta } from "../tela/efemerides";

export type Alvo = { nome: string; ra: number; dec: number; tipo: "estrela" | "objeto" | "lua" | "sol" | "planeta"; planeta?: Planeta; info: string }; /* ra em horas, J2000 */

const TIPO_OBJETO: Record<string, string> = { g: "galáxia", a: "aglomerado aberto", f: "aglomerado globular", n: "nebulosa" };

export const ALVOS: Alvo[] = [
  { nome: "Sol", ra: 0, dec: 0, tipo: "sol", info: "use filtro solar" },
  { nome: "Lua", ra: 0, dec: 0, tipo: "lua", info: "" },
  ...PLANETAS.map(p => ({ nome: NOME_PLANETA[p], ra: 0, dec: 0, tipo: "planeta" as const, planeta: p, info: "planeta" })),
  ...ESTRELAS.filter(e => typeof e[4] === "string").map(e => ({
    nome: e[4] as string, ra: (e[0] as number) / 15, dec: e[1] as number, tipo: "estrela" as const, info: "estrela · mag " + (e[2] as number).toFixed(1).replace(".", ","),
  })),
  ...OBJETOS.map(o => ({ nome: o[2], ra: o[0] / 15, dec: o[1], tipo: "objeto" as const, info: (o[4] ? o[4] + " · " : "") + TIPO_OBJETO[o[3]] })),
];

/** J2000 -> data de hoje (precessão aproximada): a posição que a placa espera */
export function hoje(ra: number, dec: number): [number, number] {
  const anos = (Date.now() - Date.UTC(2000, 0, 1, 12)) / 31557600000, r = ra * 15 * G, d = dec * G;
  const ra2 = ra + (3.075 + 1.336 * Math.sin(r) * Math.tan(d)) * anos / 3600;
  return [(ra2 + 24) % 24, dec + 20.04 * Math.cos(r) * anos / 3600];
}

/** hora sideral local esperada (horas), com a longitude positiva a leste */
export function lstEsperada(t: Date, lonLeste: number) {
  const D = t.getTime() / 86400000 + 2440587.5 - 2451545.0;
  return ((((18.697374558 + 24.06570982441908 * D) + lonLeste / 15) % 24) + 24) % 24;
}

/** altura em graus de uma posição (AR em horas, Dec em graus) */
export function altura(ra: number, dec: number, lat: number, lst: number) {
  const H = (lst - ra) * 15 * G, d = dec * G, f = lat * G;
  return Math.asin(Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H)) / G;
}
