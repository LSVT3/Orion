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
