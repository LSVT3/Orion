// Posição do Sol e da Lua, offline (método simplificado de Paul Schlyter: cerca de 1' no Sol e poucos minutos de arco na Lua).
// As coordenadas saem "de hoje" (equinócio da data), que é o que a placa espera. AR em horas, Dec em graus.
const R = Math.PI / 180;
const rev = (x: number) => ((x % 360) + 360) % 360;

export type Posicao = { ra: number; dec: number; dist: number; lon: number; lat: number };

/** dias desde 1999-12-31 0h UT */
const dias = (t: Date) => t.getTime() / 86400000 + 2440587.5 - 2451543.5;

function kepler(M: number, e: number) {
  let E = M + (e / R) * Math.sin(M * R) * (1 + e * Math.cos(M * R));
  for (let i = 0; i < 12; i++) {
    const d = (E - (e / R) * Math.sin(E * R) - M) / (1 - e * Math.cos(E * R));
    E -= d;
    if (Math.abs(d) < 1e-8) break;
  }
  return E;
}

/** eclíptica (graus, distância) -> equatorial (AR em horas, Dec em graus) */
function equatorial(lon: number, lat: number, dist: number, d: number): Posicao {
  const ecl = (23.4393 - 3.563e-7 * d) * R;
  const x = dist * Math.cos(lon * R) * Math.cos(lat * R);
  const y = dist * Math.sin(lon * R) * Math.cos(lat * R);
  const z = dist * Math.sin(lat * R);
  const ye = y * Math.cos(ecl) - z * Math.sin(ecl);
  const ze = y * Math.sin(ecl) + z * Math.cos(ecl);
  return { ra: rev(Math.atan2(ye, x) / R) / 15, dec: Math.atan2(ze, Math.hypot(x, ye)) / R, dist, lon, lat };
}

/** Sol (distância em UA) */
export function sol(t = new Date()): Posicao {
  const d = dias(t);
  const w = 282.9404 + 4.70935e-5 * d, e = 0.016709 - 1.151e-9 * d, M = rev(356.047 + 0.9856002585 * d);
  const E = kepler(M, e);
  const xv = Math.cos(E * R) - e, yv = Math.sqrt(1 - e * e) * Math.sin(E * R);
  return equatorial(rev(Math.atan2(yv, xv) / R + w), 0, Math.hypot(xv, yv), d);
}

/** Lua, vista do centro da Terra (distância em raios da Terra) */
export function lua(t = new Date()): Posicao {
  const d = dias(t);
  const N = rev(125.1228 - 0.0529538083 * d), i = 5.1454, w = rev(318.0634 + 0.1643573223 * d);
  const a = 60.2666, e = 0.0549, M = rev(115.3654 + 13.0649929509 * d);
  const E = kepler(M, e);
  const xv = a * (Math.cos(E * R) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E * R);
  const v = Math.atan2(yv, xv) / R, r0 = Math.hypot(xv, yv), vw = (v + w) * R;
  const xh = r0 * (Math.cos(N * R) * Math.cos(vw) - Math.sin(N * R) * Math.sin(vw) * Math.cos(i * R));
  const yh = r0 * (Math.sin(N * R) * Math.cos(vw) + Math.cos(N * R) * Math.sin(vw) * Math.cos(i * R));
  const zh = r0 * Math.sin(vw) * Math.sin(i * R);
  let lon = rev(Math.atan2(yh, xh) / R), lat = Math.atan2(zh, Math.hypot(xh, yh)) / R, r = r0;

  /* perturbações principais */
  const Ms = rev(356.047 + 0.9856002585 * d), ws = 282.9404 + 4.70935e-5 * d;
  const Ls = Ms + ws, Lm = M + w + N, D = Lm - Ls, F = Lm - N;
  const s = (x: number) => Math.sin(x * R), c = (x: number) => Math.cos(x * R);
  lon += -1.274 * s(M - 2 * D) + 0.658 * s(2 * D) - 0.186 * s(Ms) - 0.059 * s(2 * M - 2 * D) - 0.057 * s(M - 2 * D + Ms)
    + 0.053 * s(M + 2 * D) + 0.046 * s(2 * D - Ms) + 0.041 * s(M - Ms) - 0.035 * s(D) - 0.031 * s(M + Ms)
    - 0.015 * s(2 * F - 2 * D) + 0.011 * s(M - 4 * D);
  lat += -0.173 * s(F - 2 * D) - 0.055 * s(M - F - 2 * D) - 0.046 * s(M + F - 2 * D) + 0.033 * s(F + 2 * D) + 0.017 * s(2 * M + F);
  r += -0.58 * c(M - 2 * D) - 0.46 * c(2 * D);
  return equatorial(rev(lon), lat, r, d);
}

/** Lua vista do observador (corrige o paralaxe, que chega a cerca de 1°). lat em graus, lstHoras = hora sideral local */
export function topocentrica(p: Posicao, lat: number, lstHoras: number): { ra: number; dec: number } {
  const gclat = (lat - 0.1924 * Math.sin(2 * lat * R)) * R;
  const rho = 0.99833 + 0.00167 * Math.cos(2 * lat * R);
  const th = lstHoras * 15 * R;
  const ox = rho * Math.cos(gclat) * Math.cos(th), oy = rho * Math.cos(gclat) * Math.sin(th), oz = rho * Math.sin(gclat);
  const ra = p.ra * 15 * R, dec = p.dec * R;
  const x = p.dist * Math.cos(dec) * Math.cos(ra) - ox, y = p.dist * Math.cos(dec) * Math.sin(ra) - oy, z = p.dist * Math.sin(dec) - oz;
  return { ra: rev(Math.atan2(y, x) / R) / 15, dec: Math.atan2(z, Math.hypot(x, y)) / R };
}

/** fase da Lua: fração iluminada (0 a 1) e se está crescente */
export function fase(t = new Date()): { iluminada: number; crescente: boolean } {
  const L = lua(t), S = sol(t);
  const cosE = Math.cos(L.lat * R) * Math.cos((L.lon - S.lon) * R);
  return { iluminada: (1 - cosE) / 2, crescente: Math.sin((L.lon - S.lon) * R) > 0 };
}

/** separação entre dois pontos do céu, em graus (AR em horas) */
export function separacao(ra1: number, d1: number, ra2: number, d2: number) {
  const c = Math.sin(d1 * R) * Math.sin(d2 * R) + Math.cos(d1 * R) * Math.cos(d2 * R) * Math.cos((ra1 - ra2) * 15 * R);
  return Math.acos(Math.max(-1, Math.min(1, c))) / R;
}

/* ---------- planetas (mesmo método de Schlyter: erro de 1' a 2') ---------- */
export const PLANETAS = ["mercurio", "venus", "marte", "jupiter", "saturno", "urano", "netuno"] as const;
export type Planeta = typeof PLANETAS[number];
export const NOME_PLANETA: Record<Planeta, string> = { mercurio: "Mercúrio", venus: "Vênus", marte: "Marte", jupiter: "Júpiter", saturno: "Saturno", urano: "Urano", netuno: "Netuno" };

/** elementos orbitais: [valor em d=0, variação por dia] de N, i, w, a, e, M */
type Par = [number, number];
const ORBITAS: Record<Planeta, [Par, Par, Par, Par, Par, Par]> = {
  mercurio: [[48.3313, 3.24587e-5], [7.0047, 5e-8], [29.1241, 1.01444e-5], [0.387098, 0], [0.205635, 5.59e-10], [168.6562, 4.0923344368]],
  venus: [[76.6799, 2.4659e-5], [3.3946, 2.75e-8], [54.891, 1.38374e-5], [0.72333, 0], [0.006773, -1.302e-9], [48.0052, 1.6021302244]],
  marte: [[49.5574, 2.11081e-5], [1.8497, -1.78e-8], [286.5016, 2.92961e-5], [1.523688, 0], [0.093405, 2.516e-9], [18.6021, 0.5240207766]],
  jupiter: [[100.4542, 2.76854e-5], [1.303, -1.557e-7], [273.8777, 1.64505e-5], [5.20256, 0], [0.048498, 4.469e-9], [19.895, 0.0830853001]],
  saturno: [[113.6634, 2.3898e-5], [2.4886, -1.081e-7], [339.3939, 2.97661e-5], [9.55475, 0], [0.055546, -9.499e-9], [316.967, 0.0334442282]],
  urano: [[74.0005, 1.3978e-5], [0.7733, 1.9e-8], [96.6612, 3.0565e-5], [19.18171, -1.55e-8], [0.047318, 7.45e-9], [142.5905, 0.011725806]],
  netuno: [[131.7806, 3.0173e-5], [1.77, -2.55e-7], [272.8461, -6.027e-6], [30.05826, 3.313e-8], [0.008606, 2.15e-9], [260.2471, 0.005995147]],
};

/** dist = distância da Terra em UA; dsol = distância do Sol em UA; faseAng = ângulo Sol-planeta-Terra (graus); mag = brilho aparente */
export type PosicaoPlaneta = Posicao & { dsol: number; faseAng: number; iluminada: number; mag: number; elongacao: number };

export function planeta(p: Planeta, t = new Date()): PosicaoPlaneta {
  const d = dias(t);
  const [N, i, w, a, e, M] = ORBITAS[p].map(([v, k]) => v + k * d);
  const Mr = rev(M), E = kepler(Mr, e);
  const xv = a * (Math.cos(E * R) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E * R);
  const vw = (Math.atan2(yv, xv) / R + w) * R;
  let r = Math.hypot(xv, yv);
  const xh = r * (Math.cos(N * R) * Math.cos(vw) - Math.sin(N * R) * Math.sin(vw) * Math.cos(i * R));
  const yh = r * (Math.sin(N * R) * Math.cos(vw) + Math.cos(N * R) * Math.sin(vw) * Math.cos(i * R));
  const zh = r * Math.sin(vw) * Math.sin(i * R);
  let lonh = rev(Math.atan2(yh, xh) / R), lath = Math.atan2(zh, Math.hypot(xh, yh)) / R;

  /* perturbações mútuas de Júpiter, Saturno e Urano */
  const Mj = rev(19.895 + 0.0830853001 * d), Ms = rev(316.967 + 0.0334442282 * d), Mu = rev(142.5905 + 0.011725806 * d);
  const s = (x: number) => Math.sin(x * R), c = (x: number) => Math.cos(x * R);
  if (p === "jupiter") lonh += -0.332 * s(2 * Mj - 5 * Ms - 67.6) - 0.056 * s(2 * Mj - 2 * Ms + 21) + 0.042 * s(3 * Mj - 5 * Ms + 21)
    - 0.036 * s(Mj - 2 * Ms) + 0.022 * c(Mj - Ms) + 0.023 * s(2 * Mj - 3 * Ms + 52) - 0.016 * s(Mj - 5 * Ms - 69);
  if (p === "saturno") {
    lonh += 0.812 * s(2 * Mj - 5 * Ms - 67.6) - 0.229 * c(2 * Mj - 4 * Ms - 2) + 0.119 * s(Mj - 2 * Ms - 3) + 0.046 * s(2 * Mj - 6 * Ms - 69) + 0.014 * s(Mj - 3 * Ms + 32);
    lath += -0.02 * c(2 * Mj - 4 * Ms - 2) + 0.018 * s(2 * Mj - 6 * Ms - 49);
  }
  if (p === "urano") lonh += 0.04 * s(Ms - 2 * Mu + 6) + 0.035 * s(Ms - 3 * Mu + 33) - 0.015 * s(Mj - Mu + 20);

  /* de heliocêntrico para geocêntrico: soma a posição do Sol vista da Terra */
  const S = sol(t);
  const xg = r * c(lonh) * c(lath) + S.dist * c(S.lon), yg = r * s(lonh) * c(lath) + S.dist * s(S.lon), zg = r * s(lath);
  const lon = rev(Math.atan2(yg, xg) / R), lat = Math.atan2(zg, Math.hypot(xg, yg)) / R, dist = Math.hypot(xg, yg, zg);

  const ang = (v: number) => Math.acos(Math.max(-1, Math.min(1, v))) / R;
  const faseAng = ang((r * r + dist * dist - S.dist * S.dist) / (2 * r * dist));
  const elongacao = ang((S.dist * S.dist + dist * dist - r * r) / (2 * S.dist * dist));
  const base = 5 * Math.log10(r * dist);
  let mag = p === "mercurio" ? -0.36 + base + 0.027 * faseAng + 2.2e-13 * faseAng ** 6
    : p === "venus" ? -4.34 + base + 0.013 * faseAng + 4.2e-7 * faseAng ** 3
    : p === "marte" ? -1.51 + base + 0.016 * faseAng
    : p === "jupiter" ? -9.25 + base + 0.014 * faseAng
    : p === "saturno" ? -9 + base + 0.044 * faseAng
    : p === "urano" ? -7.15 + base + 0.001 * faseAng
    : -6.9 + base + 0.001 * faseAng;
  if (p === "saturno") { const B = Math.abs(inclinacaoAneis(lon, lat, d)); mag += -2.6 * s(B) + 1.2 * s(B) ** 2; }

  return { ...equatorial(lon, lat, dist, d), dsol: r, faseAng, iluminada: (1 + c(faseAng)) / 2, mag, elongacao };
}

function inclinacaoAneis(lon: number, lat: number, d: number) {
  const ir = 28.06 * R, Nr = 169.51 + 3.82e-5 * d;
  return Math.asin(Math.sin(lat * R) * Math.cos(ir) - Math.cos(lat * R) * Math.sin(ir) * Math.sin((lon - Nr) * R)) / R;
}
/** abertura dos anéis de Saturno vista da Terra, em graus (0 = de perfil) */
export function aneis(t = new Date()) { const p = planeta("saturno", t); return Math.abs(inclinacaoAneis(p.lon, p.lat, dias(t))); }
