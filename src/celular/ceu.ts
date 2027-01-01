// Mapa do céu do celular: o mesmo desenho de atmosfera, Via Láctea, Sol e Lua do PC, numa tela de toque.
// Arraste para olhar em volta, use dois dedos para aproximar e toque num astro para escolher.
import * as Efem from "../tela/efemerides";
import { enu, type V3 as V } from "../tela/alinhamento";
import { ESTRELAS, LINHAS, OBJETOS } from "../tela/ceu-dados";
import { FRACAS } from "../tela/estrelas-fracas";
import { claridade, desenharAtmosfera } from "../tela/atmosfera";
import { carregarViaLactea, desenharViaLactea } from "../tela/via-lactea";
import { desenharSol, desenharLua } from "../tela/sol-lua";
import { G } from "../tela/base";
import { ALVOS, hoje, lstEsperada, type Alvo } from "./astro";

type Ligacoes = {
  local: () => { lat: number; lon: number } | null;
  escolher: (a: Alvo) => void;
  /** para onde o telescópio aponta (só com a placa ligada) */
  mira: () => { alt: number; az: number } | null;
};
type Astro = { a: Alvo; v: V };

const vista = { az: 180, alt: 40, fov: 95 };
let lig: Ligacoes, tela: HTMLCanvasElement, ctx: CanvasRenderingContext2D, visivel = false, pedido = 0, calculado = 0;
let lat = -23.5, lst = 0;
let estrelas: V[] = [], fracas: V[] = [], linhas: V[][] = [], objetos: V[] = [], eixos: V[] = [];
let sol: V = [0, 0, -1], lua: V = [0, 0, -1], iluminada = 0;
let astros: Astro[] = [], escolhido: Astro | null = null, naTela: { o: Astro; x: number; y: number }[] = [];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const noCeu = (raGraus: number, dec: number): V => { const [r, d] = hoje(raGraus / 15, dec); return enu(r, d, lst, lat); };
const doHorizonte = (alt: number, az: number): V => [Math.cos(alt * G) * Math.sin(az * G), Math.cos(alt * G) * Math.cos(az * G), Math.sin(alt * G)];
const altDe = (v: V) => Math.asin(Math.max(-1, Math.min(1, v[2]))) / G;

function calcular() {
  const l = lig.local(), agora = new Date((window as any).__agora || Date.now());
  lat = l ? l.lat : -23.5; lst = lstEsperada(agora, l ? l.lon : -46.6);
  estrelas = ESTRELAS.map(e => noCeu(e[0] as number, e[1] as number));
  fracas = FRACAS.map(e => noCeu(e[0], e[1]));
  linhas = LINHAS.map(t => { const r: V[] = []; for (let i = 0; i < t.length; i += 2) r.push(noCeu(t[i], t[i + 1])); return r; });
  objetos = OBJETOS.map(o => noCeu(o[0], o[1]));
  eixos = [noCeu(0, 0), noCeu(90, 0), noCeu(0, 90)];
  const s = Efem.sol(agora), t = Efem.topocentrica(Efem.lua(agora), lat, lst);
  sol = enu(s.ra, s.dec, lst, lat); lua = enu(t.ra, t.dec, lst, lat); iluminada = Efem.fase(agora).iluminada;
  astros = ALVOS.map(a => {
    const v = a.tipo === "sol" ? sol : a.tipo === "lua" ? lua : a.planeta ? (p => enu(p.ra, p.dec, lst, lat))(Efem.planeta(a.planeta, agora)) : noCeu(a.ra * 15, a.dec);
    return { a, v };
  });
  if (escolhido) escolhido = astros.find(o => o.a.nome === escolhido!.a.nome) ?? null;
  $("ceu-sem-local").hidden = !!l;
  calculado = Date.now();
}

function desenhar() {
  const W = tela.clientWidth, H = tela.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (!W || !H) return;
  if (tela.width !== Math.round(W * dpr) || tela.height !== Math.round(H * dpr)) { tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  tela.style.filter = document.body.classList.contains("noite") ? "grayscale(1) sepia(1) saturate(7) hue-rotate(-38deg) brightness(.75)" : "";
  const f = doHorizonte(vista.alt, vista.az), r: V = [Math.cos(vista.az * G), -Math.sin(vista.az * G), 0];
  const u: V = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const cx = W / 2, cy = H / 2, S = Math.max(W, H) / (2 * Math.tan(vista.fov * G / 4));
  const p = (v: V): [number, number] | null => {
    const d = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    if (d < -0.35) return null;
    return [cx + (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / (1 + d) * S, cy - (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (1 + d) * S];
  };
  const dentro = (q: [number, number] | null, m = 40): q is [number, number] => !!q && q[0] > -m && q[0] < W + m && q[1] > -m && q[1] < H + m;
  const texto = (t: string, x: number, y: number, cor: string, fonte = "12px") => { ctx.font = fonte + " system-ui,sans-serif"; ctx.fillStyle = cor; ctx.fillText(t, x, y); };
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineCap = "round";
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);

  const luz = claridade(sol, lua, iluminada);
  desenharAtmosfera(ctx, W, H, cx, cy, S, f, r, u, sol, lua, iluminada, 0, vista.fov);
  desenharViaLactea(ctx, W, H, cx, cy, S, f, r, u, eixos[0], eixos[1], eixos[2], 0.78 * Math.max(0, 1 - 1.6 * luz.dia) * (1 - 0.7 * luz.luar), true);

  ctx.strokeStyle = "rgba(92,124,190,.45)"; ctx.lineWidth = 1;
  for (const linha of linhas) { let solto = true; ctx.beginPath(); for (const v of linha) { const q = p(v); if (!q) { solto = true; continue; } if (solto) ctx.moveTo(...q); else ctx.lineTo(...q); solto = false; } ctx.stroke(); }

  const zoom = Math.sqrt(95 / vista.fov), limite = 5.6 + Math.log2(95 / vista.fov) * 1.3 - 5.5 * luz.dia - 1.2 * luz.luar;
  const cor = (bv: number) => (bv < 0 ? "#b7cdff" : bv < 0.5 ? "#eaf0ff" : bv < 1 ? "#ffecc0" : "#ffc989");
  for (let i = 0; i < FRACAS.length; i++) {
    const e = FRACAS[i]; if (e[2] > limite) break;
    const q = p(fracas[i]); if (!dentro(q, 2)) continue;
    ctx.globalAlpha = 0.5; ctx.fillStyle = cor(e[3]); ctx.fillRect(q[0] - 0.6, q[1] - 0.6, 1.2, 1.2);
  }
  const nomes: [number, number][] = [];
  for (let i = 0; i < ESTRELAS.length; i++) {
    const e = ESTRELAS[i], mag = e[2] as number; if (mag > limite) break; /* vêm ordenadas */
    const q = p(estrelas[i]); if (!dentro(q)) continue;
    const raio = (0.5 + 3 * Math.pow(10, -Math.max(-1, mag) / 5.5)) * Math.min(1.7, zoom);
    ctx.globalAlpha = Math.max(0.55, Math.min(1, (6.2 - mag) * 0.3));
    ctx.fillStyle = cor(e[3] as number); ctx.beginPath(); ctx.arc(q[0], q[1], raio, 0, 7); ctx.fill();
    if (e[4] && mag < 1.6 && !nomes.some(n => Math.abs(n[0] - q[0]) < 100 && Math.abs(n[1] - q[1]) < 14)) { nomes.push(q); texto(e[4] as string, q[0] + raio + 4, q[1], "#c9d2e0"); } /* nome não cai em cima de outro */
  }
  ctx.globalAlpha = 1;
  if (luz.dia < 0.35) OBJETOS.forEach((o, i) => {
    const q = p(objetos[i]); if (!dentro(q, 10)) return;
    ctx.strokeStyle = o[3] === "g" ? "#b97a7a" : o[3] === "n" ? "#6fae8c" : "#c2a95f"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(q[0], q[1], 4 * zoom, 0, 7); ctx.stroke();
    if (vista.fov < 60) texto(o[2], q[0] + 4 * zoom + 4, q[1] + 7, "#8d97a8", "11px");
  });
  for (const o of astros) {
    if (!o.a.planeta) continue;
    const q = p(o.v); if (!dentro(q, 10)) continue;
    ctx.fillStyle = "#f0d9a8"; ctx.beginPath(); ctx.arc(q[0], q[1], 3 * Math.min(1.3, zoom), 0, 7); ctx.fill();
    texto(o.a.nome, q[0] + 8, q[1], "#f0d9a8");
  }
  const R = Math.max(9 * zoom, S * Math.tan(0.26 * G / 2)), qs = p(sol), ql = p(lua);
  if (dentro(ql, 3 * R)) {
    const rumo = (alvo: V) => { const m = lua.map((v, i) => v + (alvo[i] - v) * 0.02) as V, n = Math.hypot(...m), b = p(m.map(v => v / n) as V); return b ? Math.atan2(b[1] - ql[1], b[0] - ql[0]) : -Math.PI / 2; };
    desenharLua(ctx, ql[0], ql[1], R, iluminada, rumo(sol), rumo(enu(0, 90, lst, lat)), null);
    texto("Lua", ql[0] + R + 5, ql[1], "#d9d5c6");
  }
  if (dentro(qs, 5 * R)) { desenharSol(ctx, qs[0], qs[1], R, qs[0], qs[1], R, 0, false, 0); texto("Sol", qs[0] + R + 6, qs[1], "#f3c75b"); }

  /* chão: fica fora do círculo que o horizonte desenha na projeção */
  const h1 = p(doHorizonte(0, vista.az))!, h2 = p(doHorizonte(0, vista.az + 90))!, h3 = p(doHorizonte(0, vista.az - 90))!;
  const d = 2 * (h1[0] * (h2[1] - h3[1]) + h2[0] * (h3[1] - h1[1]) + h3[0] * (h1[1] - h2[1])), q2 = (a: [number, number]) => a[0] * a[0] + a[1] * a[1];
  const ox = (q2(h1) * (h2[1] - h3[1]) + q2(h2) * (h3[1] - h1[1]) + q2(h3) * (h1[1] - h2[1])) / d;
  const oy = (q2(h1) * (h3[0] - h2[0]) + q2(h2) * (h1[0] - h3[0]) + q2(h3) * (h2[0] - h1[0])) / d;
  ctx.fillStyle = "rgba(10,16,12,.93)"; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(ox, oy, Math.hypot(h1[0] - ox, h1[1] - oy), 0, Math.PI * 2, true); ctx.fill("evenodd");
  ctx.textAlign = "center";
  ["N", "NE", "L", "SE", "S", "SO", "O", "NO"].forEach((n, i) => { const c = p(doHorizonte(-3, i * 45)); if (dentro(c, 0)) texto(n, c[0], c[1], "#d9605a", i % 2 ? "bold 13px" : "bold 20px"); });
  ctx.textAlign = "left";

  const m = lig.mira(), qm = m && p(doHorizonte(m.alt, m.az));
  if (qm) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.strokeRect(qm[0] - 10, qm[1] - 10, 20, 20); }
  const qe = escolhido && p(escolhido.v);
  if (qe) { ctx.strokeStyle = "#c4564a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(qe[0], qe[1], escolhido!.a.tipo === "lua" || escolhido!.a.tipo === "sol" ? R + 7 : 13, 0, 7); ctx.stroke(); }
  naTela = astros.map(o => { const q = p(o.v); return dentro(q, 0) ? { o, x: q[0], y: q[1] } : null; }).filter((x): x is { o: Astro; x: number; y: number } => !!x);
}

function cartao() {
  $("ceu-cartao").hidden = !escolhido;
  if (!escolhido) return;
  const alt = altDe(escolhido.v);
  $("ceu-nome").textContent = escolhido.a.nome;
  $("ceu-pos").textContent = alt < 0 ? "Abaixo do horizonte" : Math.round(alt) + "° de altura";
}
const redesenhar = () => { if (visivel && !pedido) pedido = requestAnimationFrame(() => { pedido = 0; desenhar(); }); };

/** a aba (ou a vista de mapa) foi aberta ou fechada */
export function mostrarCeuCel(sim: boolean) {
  visivel = sim;
  if (sim) { calcular(); cartao(); redesenhar(); }
}

export function iniciarCeuCel(ligacoes: Ligacoes) {
  lig = ligacoes;
  tela = $<HTMLCanvasElement>("ceu"); ctx = tela.getContext("2d")!;
  carregarViaLactea(redesenhar);
  const dedos = new Map<number, { x: number; y: number }>();
  let andou = 0, abertura = 0;
  tela.addEventListener("pointerdown", e => { if (!dedos.size) andou = 0; dedos.set(e.pointerId, { x: e.clientX, y: e.clientY }); tela.setPointerCapture(e.pointerId); abertura = 0; });
  tela.addEventListener("pointermove", e => {
    const d = dedos.get(e.pointerId); if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; andou += Math.abs(dx) + Math.abs(dy);
    if (dedos.size === 2) { /* dois dedos: aproxima e afasta */
      const [a, b] = [...dedos.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (abertura && dist) vista.fov = Math.max(5, Math.min(140, vista.fov * abertura / dist));
      abertura = dist; andou += 20;
    } else if (andou > 6) {
      const k = vista.fov / Math.max(tela.clientWidth, tela.clientHeight);
      vista.az = (vista.az - dx * k / Math.max(0.35, Math.cos(vista.alt * G)) + 360) % 360; vista.alt = Math.max(5, Math.min(89, vista.alt + dy * k));
    }
    redesenhar();
  });
  const soltar = (e: PointerEvent, toque: boolean) => {
    if (toque && dedos.size === 1 && andou <= 6) { /* toque: o astro mais perto do dedo */
      const r = tela.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      escolhido = naTela.map(n => ({ n, d: Math.hypot(n.x - x, n.y - y) })).filter(v => v.d < 28).sort((a, b) => a.d - b.d)[0]?.n.o ?? null;
      cartao(); redesenhar();
    }
    dedos.delete(e.pointerId); abertura = 0;
  };
  tela.addEventListener("pointerup", e => soltar(e, true));
  tela.addEventListener("pointercancel", e => soltar(e, false));
  $("ceu-usar").onclick = () => { if (escolhido) lig.escolher(escolhido.a); };
  addEventListener("resize", redesenhar);
  /* o céu anda: refaz as posições a cada 10 s; a mira do telescópio, a cada segundo */
  setInterval(() => { if (!visivel) return; if (Date.now() - calculado > 10000) { calcular(); cartao(); } redesenhar(); }, 1000);
}
