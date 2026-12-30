/* Fases da Lua e eclipses (solares e lunares) para o local do usuário. Tudo offline, com as efemérides do app (erro da Lua ≈ 1,3′,
   ou seja, horários com erro de alguns minutos: é uma estimativa, não a previsão oficial). */
import * as Efem from "./efemerides";

const R = Math.PI / 180, ER_POR_UA = 23454.8;
const rev = (x: number) => ((x % 360) + 360) % 360;
const wrap = (x: number) => ((x + 540) % 360) - 180;
const lstHoras = (t: Date, lonLeste: number) => {
  const D = t.getTime() / 86400000 + 2440587.5 - 2451545.0;
  return ((((18.697374558 + 24.06570982441908 * D) + lonLeste / 15) % 24) + 24) % 24;
};
const elongacao = (t: Date) => rev(Efem.lua(t).lon - Efem.sol(t).lon);

/* ---------- fases da Lua ---------- */
export const NOME_FASE = ["Lua nova", "Quarto crescente", "Lua cheia", "Quarto minguante"];
export type Fase = { t: Date; tipo: 0 | 1 | 2 | 3 };
export function fasesDaLua(de: Date, ate: Date): Fase[] {
  const saida: Fase[] = [], passo = 6 * 3600e3;
  let a = de.getTime() - passo, ea = elongacao(new Date(a));
  while (a < ate.getTime()) {
    const b = a + passo, eb = elongacao(new Date(b));
    for (let k = 0; k < 4; k++) {
      const alvo = k * 90, da = wrap(ea - alvo), db = wrap(eb - alvo);
      if (da < 0 && db >= 0 && db - da < 180) {
        let lo = a, hi = b;
        for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (wrap(elongacao(new Date(m)) - alvo) < 0) lo = m; else hi = m; }
        saida.push({ t: new Date(hi), tipo: k as 0 | 1 | 2 | 3 });
      }
    }
    a = b; ea = eb;
  }
  return saida.filter(f => f.t >= de && f.t <= ate).sort((x, y) => x.t.getTime() - y.t.getTime());
}

/* ---------- eclipse solar ---------- */
type Geo = { sep: number; rs: number; rl: number; alt: number; dx: number; dy: number };
function geometria(t: Date, lat: number, lon: number): Geo {
  const S = Efem.sol(t), L = Efem.lua(t), lst = lstHoras(t, lon);
  const Lt = Efem.topocentrica(L, lat, lst), St = Efem.topocentrica({ ...S, dist: S.dist * ER_POR_UA }, lat, lst);
  const sep = Efem.separacao(St.ra, St.dec, Lt.ra, Lt.dec);
  const rs = Math.asin(0.00465047 / S.dist) / R, rl = Math.asin(0.2725 / L.dist) / R;
  const H = (lst - St.ra) * 15 * R, d = St.dec * R, la = lat * R;
  const alt = Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(H)) / R;
  let dra = Lt.ra - St.ra; if (dra > 12) dra -= 24; if (dra < -12) dra += 24;
  return { sep, rs, rl, alt, dx: dra * 15 * Math.cos(St.dec * R), dy: Lt.dec - St.dec }; /* dx para o leste, dy para o norte (graus) */
}
/** fração do disco do Sol coberta (0 a 1) */
export function cobertura(d: number, rs: number, rl: number) {
  if (d >= rs + rl) return 0;
  if (d <= Math.abs(rs - rl)) return Math.min(1, (Math.min(rs, rl) / rs) ** 2);
  const a1 = Math.acos((d * d + rs * rs - rl * rl) / (2 * d * rs)), a2 = Math.acos((d * d + rl * rl - rs * rs) / (2 * d * rl));
  return (rs * rs * (a1 - Math.sin(2 * a1) / 2) + rl * rl * (a2 - Math.sin(2 * a2) / 2)) / (Math.PI * rs * rs);
}
export type EclipseSolar = {
  tipo: "total" | "anular" | "parcial"; max: Date; ini: Date | null; fim: Date | null; cobertura: number; altura: number;
  visivel: boolean; perto: boolean; /* perto do limite entre anular/total e parcial: a precisão da Lua não deixa afirmar */
  dx: number; dy: number; rs: number; rl: number;
};
/** há eclipse solar em algum lugar da Terra neste Lua nova? */
function solarGlobal(nova: Date) {
  let menor = 99, rs = 0.27, rl = 0.26, pm = 0.95;
  for (let m = -12 * 60; m <= 12 * 60; m += 10) {
    const t = new Date(nova.getTime() + m * 60000), S = Efem.sol(t), L = Efem.lua(t);
    const sep = Math.hypot(wrap(L.lon - S.lon), L.lat);
    if (sep < menor) { menor = sep; rs = Math.asin(0.00465047 / S.dist) / R; rl = Math.asin(0.2725 / L.dist) / R; pm = Math.asin(1 / L.dist) / R; }
  }
  return menor < rs + rl + pm;
}
/** o eclipse visto do local: devolve null se nenhum ponto da Terra tem eclipse; `visivel` diz se dá para ver daí */
export function eclipseSolar(nova: Date, lat: number | null, lon: number | null): EclipseSolar | "global" | null {
  if (!solarGlobal(nova)) return null;
  if (lat === null || lon === null) return "global";
  let melhor: { t: Date; g: Geo } | null = null, melhorAlto: { t: Date; g: Geo } | null = null, ini: Date | null = null, fim: Date | null = null;
  for (let m = -14 * 60; m <= 14 * 60; m++) {
    const t = new Date(nova.getTime() + m * 60000), g = geometria(t, lat, lon);
    if (!melhor || g.sep < melhor.g.sep) melhor = { t, g };
    if (g.alt > 0 && g.sep < g.rs + g.rl) {
      if (!ini) ini = t; fim = t;
      if (!melhorAlto || g.sep < melhorAlto.g.sep) melhorAlto = { t, g };
    }
  }
  if (!melhor || melhor.g.sep >= melhor.g.rs + melhor.g.rl) return "global";
  const ref = melhorAlto ?? melhor, g = ref.g, visivel = !!melhorAlto;
  const limite = Math.abs(g.rs - g.rl), perto = Math.abs(g.sep - limite) < 1.5 / 60;
  const tipo = g.sep < limite ? (g.rl > g.rs ? "total" : "anular") : "parcial";
  return { tipo, max: ref.t, ini: visivel ? ini : null, fim: visivel ? fim : null, cobertura: cobertura(g.sep, g.rs, g.rl), altura: g.alt, visivel, perto, dx: g.dx, dy: g.dy, rs: g.rs, rl: g.rl };
}

/* ---------- eclipse lunar ---------- */
export type EclipseLunar = {
  tipo: "total" | "parcial" | "penumbral"; max: Date; magUmbra: number; altura: number | null; visivel: boolean | null;
  dx: number; dy: number; ru: number; rm: number; /* Lua em relação ao centro da sombra (graus) e raios da sombra e da Lua */
};
export function eclipseLunar(cheia: Date, lat: number | null, lon: number | null): EclipseLunar | null {
  let melhor: { t: Date; d: number; dl: number; b: number; S: ReturnType<typeof Efem.sol>; L: ReturnType<typeof Efem.lua> } | null = null;
  for (let m = -240; m <= 240; m++) {
    const t = new Date(cheia.getTime() + m * 60000), S = Efem.sol(t), L = Efem.lua(t);
    const dl = wrap(L.lon - (S.lon + 180)), d = Math.hypot(dl * Math.cos(L.lat * R), L.lat);
    if (!melhor || d < melhor.d) melhor = { t, d, dl: dl * Math.cos(L.lat * R), b: L.lat, S, L };
  }
  if (!melhor) return null;
  const { S, L } = melhor, pm = Math.asin(1 / L.dist) / R, ps = 0.00244 / S.dist, ss = 0.2666 / S.dist, sm = Math.asin(0.2725 / L.dist) / R;
  const ru = 1.02 * (pm + ps - ss), rp = 1.02 * (pm + ps + ss);
  const magU = (ru + sm - melhor.d) / (2 * sm), magP = (rp + sm - melhor.d) / (2 * sm);
  if (magP <= 0) return null;
  let altura: number | null = null;
  if (lat !== null && lon !== null) {
    const lst = lstHoras(melhor.t, lon), Lt = Efem.topocentrica(L, lat, lst), H = (lst - Lt.ra) * 15 * R, d = Lt.dec * R, la = lat * R;
    altura = Math.asin(Math.sin(la) * Math.sin(d) + Math.cos(la) * Math.cos(d) * Math.cos(H)) / R;
  }
  return { tipo: magU >= 1 ? "total" : magU > 0 ? "parcial" : "penumbral", max: melhor.t, magUmbra: magU, altura, visivel: altura === null ? null : altura > 0, dx: melhor.dl, dy: melhor.b, ru, rm: sm };
}

/* ---------- lista de eventos ---------- */
export type Evento =
  | { t: Date; tipo: "fase"; fase: 0 | 1 | 2 | 3 }
  | { t: Date; tipo: "solar"; solar: EclipseSolar | "global" }
  | { t: Date; tipo: "lunar"; lunar: EclipseLunar };
export function proximosEventos(desde: Date, lat: number | null, lon: number | null, meses = 14): Evento[] {
  const ate = new Date(desde.getTime() + meses * 30.5 * 86400000), saida: Evento[] = [];
  for (const f of fasesDaLua(desde, ate)) {
    if (f.tipo === 0) { const e = eclipseSolar(f.t, lat, lon); if (e) { saida.push({ t: e === "global" ? f.t : e.max, tipo: "solar", solar: e }); continue; } }
    if (f.tipo === 2) { const e = eclipseLunar(f.t, lat, lon); if (e) { saida.push({ t: e.max, tipo: "lunar", lunar: e }); continue; } }
    saida.push({ t: f.t, tipo: "fase", fase: f.tipo });
  }
  return saida.filter(e => e.t >= desde).sort((a, b) => a.t.getTime() - b.t.getTime());
}
