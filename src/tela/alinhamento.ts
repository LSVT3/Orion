// Alinhamento polar de 3 pontos (TPPA). Matemática pura, sem tela.
// Tudo é feito no referencial do observador "ENU": x = leste, y = norte, z = cima (o mesmo do telescópio 3D).
// Ideia: girando só o eixo de AR, as 3 fotos caem num círculo em volta do eixo REAL da montagem.
// O plano desse círculo dá a direção do eixo; comparando com o polo celeste, sai o erro em azimute e altura.
export type V3 = [number, number, number];
export const R = Math.PI / 180;

const soma = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return mul(a, 1 / n); };
const EZ: V3 = [0, 0, 1], EX: V3 = [1, 0, 0];

/** gira v em torno do eixo (unitário) por ang radianos (regra da mão direita) */
export function rodrigues(v: V3, eixo: V3, ang: number): V3 {
  const c = Math.cos(ang), s = Math.sin(ang);
  return soma(soma(mul(v, c), mul(cross(eixo, v), s)), mul(eixo, dot(eixo, v) * (1 - c)));
}

/** AR (horas) e Dec (graus) "de hoje", mais hora sideral local (horas) e latitude (graus) -> vetor ENU */
export function enu(raH: number, decDeg: number, lstH: number, latDeg: number): V3 {
  const H = (lstH - raH) * 15 * R, d = decDeg * R, f = latDeg * R;
  return [-Math.cos(d) * Math.sin(H),
    Math.sin(d) * Math.cos(f) - Math.cos(d) * Math.cos(H) * Math.sin(f),
    Math.sin(d) * Math.sin(f) + Math.cos(d) * Math.cos(H) * Math.cos(f)];
}

/** o contrário: vetor ENU -> AR (horas) e Dec (graus) "de hoje" */
export function deEnu(v: V3, lstH: number, latDeg: number): { ra: number; dec: number } {
  const f = latDeg * R;
  const dec = Math.asin(Math.max(-1, Math.min(1, v[1] * Math.cos(f) + v[2] * Math.sin(f))));
  const H = Math.atan2(-v[0], v[2] * Math.cos(f) - v[1] * Math.sin(f));
  return { ra: ((((lstH - H / R / 15) % 24) + 24) % 24), dec: dec / R };
}

/** direção do polo celeste que fica acima do horizonte (norte no hemisfério norte, sul no sul) */
export function polo(latDeg: number): V3 {
  const f = latDeg * R, h = latDeg >= 0 ? 1 : -1;
  return [0, h * Math.cos(f), h * Math.sin(f)];
}

export type ErroPolar = {
  leste: number;   // graus que o eixo está para leste (negativo = para oeste) em relação ao polo
  cima: number;    // graus que o eixo está acima do polo (negativo = abaixo)
  total: number;   // distância angular até o polo, em graus
  mover: V3;       // direção (ENU, unitária) para onde o eixo precisa ir; zero se já está no polo
};

/** erro do eixo físico `a` (ponta que aponta para o polo visível) em relação ao polo */
export function erroDoEixo(a: V3, latDeg: number): ErroPolar {
  const p = polo(latDeg), d = sub(unit(a), p);
  const tAlt = unit(sub(EZ, mul(p, dot(EZ, p)))); /* "para cima" no plano do meridiano, perpendicular ao polo */
  const total = Math.acos(Math.max(-1, Math.min(1, dot(unit(a), p)))) / R;
  const dm = mul(d, -1);
  return { leste: dot(d, EX) / R, cima: dot(d, tAlt) / R, total, mover: Math.hypot(...dm) < 1e-9 ? [0, 0, 0] : unit(dm) };
}

/** separação angular entre dois vetores unitários, em graus */
export const separacaoV = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / R;

/** eixo de rotação (unitário, lado do polo celeste NORTE) a partir de 3 pontos de um mesmo círculo */
export function eixoPor3Pontos(s1: V3, s2: V3, s3: V3, latDeg: number): { eixo: V3; separacaoMin: number } | null {
  const n = cross(sub(s2, s1), sub(s3, s1));
  if (Math.hypot(...n) < 1e-9) return null;
  let eixo = unit(n);
  const norte: V3 = [0, Math.cos(latDeg * R), Math.sin(latDeg * R)];
  if (dot(eixo, norte) < 0) eixo = mul(eixo, -1);
  return { eixo, separacaoMin: Math.min(separacaoV(s1, s2), separacaoV(s2, s3), separacaoV(s1, s3)) };
}

/** o eixo físico (ponta no polo visível) a partir do eixo do lado norte */
export const eixoFisico = (eixoNorte: V3, latDeg: number): V3 => mul(eixoNorte, latDeg >= 0 ? 1 : -1);

export type Referencia = {
  s: V3;          // onde o telescópio apontava na última foto (ENU)
  ha: number;     // ângulo horário que a placa informava nessa foto, em horas
  eixo: V3;       // eixo da montagem (lado norte) estimado nos 3 pontos
};

/**
 * Depois dos 3 pontos: com UMA foto nova, sem mover o telescópio, acha quanto a base da montagem girou
 * (azimute `az` em torno da vertical e altura `alt` em torno do eixo leste-oeste) e o novo eixo.
 * O telescópio segue o rastreio, então primeiro prevê onde ele estaria se a base não tivesse sido mexida.
 */
export function ajustarComUmaFoto(ref: Referencia, sNovo: V3, haNovo: number):
  { az: number; alt: number; eixo: V3; residuo: number } | null {
  const sPrev = rodrigues(ref.s, ref.eixo, -(haNovo - ref.ha) * 15 * R);
  let al = 0, be = 0;
  const modelo = (a: number, b: number) => rodrigues(rodrigues(sPrev, EZ, a), EX, b);
  for (let it = 0; it < 8; it++) {
    const u = modelo(al, be), r = sub(sNovo, u);
    const ja = cross(rodrigues(EZ, EX, be), u), jb = cross(EX, u);
    const a11 = dot(ja, ja), a12 = dot(ja, jb), a22 = dot(jb, jb), det = a11 * a22 - a12 * a12;
    if (det < 1e-10) return null; /* ponto de mira ruim (zênite, ou leste/oeste puro): a foto não informa os dois ajustes */
    const da = (dot(ja, r) * a22 - dot(jb, r) * a12) / det, db = (dot(jb, r) * a11 - dot(ja, r) * a12) / det;
    al += da; be += db;
    if (Math.abs(da) + Math.abs(db) < 1e-11) break;
  }
  const eixo = rodrigues(rodrigues(ref.eixo, EZ, al), EX, be);
  return { az: al / R, alt: be / R, eixo, residuo: Math.hypot(...sub(sNovo, modelo(al, be))) / R };
}
