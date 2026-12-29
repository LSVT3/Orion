// Teste da matemática do alinhamento polar (src/tela/alinhamento.ts) contra um modelo independente.
// O "mundo verdadeiro" aqui é montado com outras fórmulas (rotação por matriz), sem usar o código do app.
import { build } from "esbuild";

const r = await build({ entryPoints: ["src/tela/alinhamento.ts"], bundle: true, write: false, format: "esm", target: "es2020" });
const A = await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));

const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const R = Math.PI / 180, f4 = v => Number(v).toFixed(4);

// ---- modelo independente: rotação por matriz ----
const matriz = (eixo, a) => { const [x, y, z] = eixo, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [[t*x*x + c, t*x*y - s*z, t*x*z + s*y], [t*x*y + s*z, t*y*y + c, t*y*z - s*x], [t*x*z - s*y, t*y*z + s*x, t*z*z + c]]; };
const aplica = (M, v) => M.map(l => l[0] * v[0] + l[1] * v[1] + l[2] * v[2]);
const rot = (v, eixo, a) => aplica(matriz(eixo, a), v);
const norm = v => { const n = Math.hypot(...v); return v.map(x => x / n); };
const dotp = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ang = (a, b) => Math.acos(Math.min(1, dotp(a, b))) / R;
let semente = 12345; const aleat = () => { semente = (semente * 1103515245 + 12345) & 0x7fffffff; return semente / 0x7fffffff; };
const gauss = () => Math.sqrt(-2 * Math.log(aleat() + 1e-12)) * Math.cos(2 * Math.PI * aleat());
const ruido = (v, arcsec) => { const e = norm([gauss(), gauss(), gauss()]); return rot(v, e, gauss() * arcsec / 3600 * R); };
/* polo visível e "para cima" no meridiano, por fórmula própria */
const poloInd = lat => { const al = Math.abs(lat) * R; return lat >= 0 ? { p: [0, Math.cos(al), Math.sin(al)], t: [0, -Math.sin(al), Math.cos(al)], h: 1 } : { p: [0, -Math.cos(al), Math.sin(al)], t: [0, Math.sin(al), Math.cos(al)], h: -1 }; };
const eixoVerdadeiro = (lat, leste, cima) => { const { p, t } = poloInd(lat); return norm(p.map((x, i) => x + leste * R * (i === 0 ? 1 : 0) + cima * R * t[i])); };

// ---- conversões ENU ----
let v = A.enu(6, 0, 0, 0);   // lat 0, hora sideral 0h, estrela com AR 6h: ângulo horário -6h, nascendo no leste
ok("estrela nascendo (H = -6h) no equador fica a leste", Math.abs(v[0] - 1) < 1e-9 && Math.abs(v[1]) < 1e-9 && Math.abs(v[2]) < 1e-9, v.join());
v = A.enu(3, 90, 7, -23.5);
ok("polo celeste norte em lat -23,5 está ao norte e abaixo do horizonte", Math.abs(v[0]) < 1e-9 && v[1] > 0 && v[2] < 0 && Math.abs(Math.asin(v[2]) / R + 23.5) < 1e-9, v.join());
v = A.enu(7, -23.5, 7, -23.5);
ok("zênite (AR = hora sideral, Dec = latitude)", Math.abs(v[2] - 1) < 1e-9, v.join());
let ok2 = true;
for (const [ra, dec, lst, lat] of [[3.2, 40, 5, -23.5], [20.1, -60, 2.2, 35], [12, 0, 12, 0], [0.5, 80, 23, 60]]) {
  const b = A.deEnu(A.enu(ra, dec, lst, lat), lst, lat); const dr = Math.abs(((b.ra - ra + 12) % 24 + 24) % 24 - 12);
  if (dr > 1e-9 || Math.abs(b.dec - dec) > 1e-9) ok2 = false;
}
ok("AR/Dec -> ENU -> AR/Dec volta ao mesmo ponto", ok2);
ok("polo visível: altura = |latitude| nos dois hemisférios", [-23.55, 40].every(l => { const p = A.polo(l); return Math.abs(Math.asin(p[2]) / R - Math.abs(l)) < 1e-9 && (l >= 0 ? p[1] > 0 : p[1] < 0); }));

// ---- 3 pontos: erro conhecido -> erro medido ----
const casos = [[-23.55, 0.5, 0.3], [-23.55, -1.2, 0.8], [-23.55, 0.1, -0.05], [-23.55, 2, -1.5], [40, 0.5, 0.3], [40, -1.2, 0.8], [40, 2, -1.5]];
for (const [lat, leste0, cima0] of casos) {
  const { h } = poloInd(lat), aTrue = eixoVerdadeiro(lat, leste0, cima0), nTrue = aTrue.map(x => x * h);
  const alt0 = 55 * R, az0 = (lat < 0 ? 0 : 180) * R + 20 * R; /* mira para a região do equador (norte no sul, sul no norte) */
  const s0 = [Math.cos(alt0) * Math.sin(az0), Math.cos(alt0) * Math.cos(az0), Math.sin(alt0)];
  const pts = [0, 20, 40].map(th => rot(s0, nTrue, -th * R));
  let e = A.eixoPor3Pontos(pts[0], pts[1], pts[2], lat);
  let m = A.erroDoEixo(A.eixoFisico(e.eixo, lat), lat);
  ok(`3 pontos exatos lat ${lat}: erro (${leste0}, ${cima0}) recuperado`, Math.abs(m.leste - leste0) < 0.002 && Math.abs(m.cima - cima0) < 0.002, `${f4(m.leste)} ${f4(m.cima)}`);
  /* com ruído: passo de 30° (o padrão do app). O erro do eixo é ruído / (1 - cos passo): 10" viram cerca de 0,02° */
  const pts30 = [0, 30, 60].map(th => rot(s0, nTrue, -th * R));
  e = A.eixoPor3Pontos(...pts30.map(p => ruido(p, 10)), lat);
  m = A.erroDoEixo(A.eixoFisico(e.eixo, lat), lat);
  ok(`3 pontos a 30° com ruído de 10" lat ${lat}: erro dentro de 0,05°`, Math.abs(m.leste - leste0) < 0.05 && Math.abs(m.cima - cima0) < 0.05, `${f4(m.leste)} ${f4(m.cima)}`);
  if (lat === 40 && leste0 === 0.5) ok("separação mínima dos 3 pontos reportada (cerca de 30° x cos da altura)", e.separacaoMin > 12 && e.separacaoMin < 31, f4(e.separacaoMin));
  const mm = A.erroDoEixo(aTrue, lat), tAlt = poloInd(lat).t;
  ok(`"mover" aponta contra o erro (lat ${lat})`, mm.mover[0] * leste0 <= 1e-12 && dotp(mm.mover, tAlt) * cima0 <= 1e-12 && Math.abs(mm.total - Math.hypot(leste0, cima0)) < 0.01, JSON.stringify(mm));
}

// ---- ajuste contínuo: a pessoa mexe nos parafusos, uma foto por vez ----
for (const lat of [-23.55, 40]) {
  const { h } = poloInd(lat), aTrue = eixoVerdadeiro(lat, 0.8, -0.5), nTrue = aTrue.map(x => x * h);
  const alt0 = 55 * R, az0 = (lat < 0 ? 0 : 180) * R + 20 * R;
  const s0 = [Math.cos(alt0) * Math.sin(az0), Math.cos(alt0) * Math.cos(az0), Math.sin(alt0)];
  const s3 = rot(s0, nTrue, -40 * R);
  const ref = { s: s3, ha: 0, eixo: nTrue };
  const casosAj = [[0, 0, 0], [0.3, -0.2, 0], [0.3, -0.2, 1.5], [-0.8, 0.5, 4], [0.8, 0.5, 0.2]]; /* az (°), alt (°), horas de rastreio depois (em graus de ângulo horário) */
  for (const [az, alt, tr] of casosAj) {
    const Rz = matriz([0, 0, 1], az * R), Rx = matriz([1, 0, 0], alt * R);
    const base = v2 => aplica(Rx, aplica(Rz, v2));
    const nNovo = base(nTrue);
    const sNovo = base(rot(s3, nTrue, -tr * R));       /* rastreio gira em torno do eixo antigo, depois a base é mexida */
    const res = A.ajustarComUmaFoto(ref, sNovo, tr / 15);
    const esperado = A.erroDoEixo(nNovo.map(x => x * h), lat);
    const medido = A.erroDoEixo(A.eixoFisico(res.eixo, lat), lat);
    ok(`ajuste lat ${lat}: parafusos (az ${az}°, alt ${alt}°, rastreio ${tr}°) recuperados`, Math.abs(res.az - az) < 1e-4 && Math.abs(res.alt - alt) < 1e-4, `${f4(res.az)} ${f4(res.alt)}`);
    ok(`ajuste lat ${lat}: novo erro do eixo confere (${f4(esperado.leste)}, ${f4(esperado.cima)})`, Math.abs(medido.leste - esperado.leste) < 1e-4 && Math.abs(medido.cima - esperado.cima) < 1e-4, `${f4(medido.leste)} ${f4(medido.cima)}`);
    if (az === 0.3 && tr === 1.5) {
      const rn = A.ajustarComUmaFoto(ref, ruido(sNovo, 10), tr / 15), mn = A.erroDoEixo(A.eixoFisico(rn.eixo, lat), lat);
      ok(`ajuste lat ${lat} com ruído de 10": erro dentro de 0,02°`, Math.abs(mn.leste - esperado.leste) < 0.02 && Math.abs(mn.cima - esperado.cima) < 0.02, `${f4(mn.leste)} ${f4(mn.cima)}`);
    }
  }
}
// sentido físico dos parafusos: girar a base para a esquerda (visto de cima) leva o eixo para OESTE no hemisfério norte
{
  const a = eixoVerdadeiro(40, 0, 0), a2 = aplica(matriz([0, 0, 1], 0.5 * R), a);
  const e = A.erroDoEixo(a2, 40);
  ok("girar a base 0,5° anti-horário (visto de cima) move o eixo para o oeste (hemisfério norte)", e.leste < -0.3 && Math.abs(e.cima) < 0.01, f4(e.leste));
  const b = aplica(matriz([0, 0, 1], 0.5 * R), eixoVerdadeiro(-23.55, 0, 0)), eb = A.erroDoEixo(b, -23.55);
  ok("o mesmo giro leva o eixo para o leste no hemisfério sul", eb.leste > 0.3, f4(eb.leste));
  const c = aplica(matriz([1, 0, 0], 0.5 * R), eixoVerdadeiro(40, 0, 0)), ec = A.erroDoEixo(c, 40);
  ok("levantar a base em torno do eixo leste-oeste sobe o eixo (+0,5° de altura)", Math.abs(ec.cima - 0.5) < 0.01, f4(ec.cima));
}
// casos ruins
ok("mirar no zênite: a foto não informa o ajuste (devolve nulo)", A.ajustarComUmaFoto({ s: [0, 0, 1], ha: 0, eixo: [0, 0.9, 0.4] }, [0, 0, 1], 0) === null);
ok("3 pontos iguais: sem eixo (devolve nulo)", A.eixoPor3Pontos([0, 0, 1], [0, 0, 1], [0, 0, 1], -23.5) === null);

const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
