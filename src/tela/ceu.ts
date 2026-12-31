// Aba Céu: mapa do céu offline, no estilo de um atlas. Mostra o céu do local na hora atual, a mira do telescópio
// e deixa escolher um astro para o Go-To. Projeção estereográfica olhando para (azimute, altura); arraste e use a roda.
import * as Efem from "./efemerides";
import * as Al from "./alinhamento";
import { ESTRELAS, LINHAS, CONSTELACOES, OBJETOS } from "./ceu-dados";
import { $, G } from "./base";
import { Alvo, cena, alvo } from "./estado";
import { ligado, lstHoras, servidor } from "./comunicacao";
import { buscaCatalogo, type Achado } from "./catalogo";
import { simulando } from "./estado";
import { sim } from "./simulacao";
import { claridade, desenharAtmosfera } from "./atmosfera";
import { desenharSol, desenharLua, type Sombra } from "./sol-lua";
import { proximosEventos, cobertura, type Evento } from "./eclipses";
import { hoje, agora, lstEsperada } from "./coordenadas";
import { escolherAlvo, abrirFicha } from "./alvos";
import { campoT, campoDeVisao } from "./equipamento";

type V = Al.V3;
/** algo que dá para clicar: posição J2000 (AR em horas) ou, para Sol e Lua, a do momento */
type Astro = { nome: string; info: string; alvo: Alvo; v: V; alt: number; az: number; brilho: number };
/** objeto trazido da busca no ASTAP: só ele entra no mapa, não o catálogo inteiro (AR em horas, J2000) */
let doCatalogo: { nome: string; info: string; ra: number; dec: number } | null = null;

const vista = { az: 180, alt: 40, fov: 100 };
/* paradas do TPPA (AR e Dec de hoje), marcadas no mapa */
let paradas: { ra: number; dec: number }[] = [];
let visivel = false, seguir = false, sujo = true, escolhido: string | null = null;
let lst = 0, lat = -23.5, semLocal = false, lstPlaca: { h: number; t: number } | null = null, calculado = 0;
let estrelas: V[] = [], linhas: V[][] = [], nomesConst: V[] = [], via: V[] = [], grade: V[][] = [], astros: Astro[] = [];
let lua: { v: V; fase: number; crescente: boolean } | null = null, sol: V | null = null;
let planetas: { id: Efem.Planeta; v: V }[] = [];
const COR_PLANETA: Record<Efem.Planeta, string> = { mercurio: "#c9bfae", venus: "#f5ecc8", marte: "#e8805a", jupiter: "#e8cfa4", saturno: "#dcc878", urano: "#9fd8dc", netuno: "#7ea8f0" };
const mira = { alt: 0, az: 0, pronta: false };
/** trecho que a mira está percorrendo: da posição desenhada até a última informada, em velocidade constante */
const trecho = { alt: 0, az: 0, dalt: 0, daz: 0, palt: 0, paz: 0, inicio: 0, dur: 250 };
let viaTela: HTMLCanvasElement;
/** caixinhas do cartão "Mostrar no mapa"; a escolha fica guardada */
const OPCOES = ["ceu-const", "ceu-nconst", "ceu-nestr", "ceu-objetos", "ceu-via", "ceu-grade", "ceu-chao", "ceu-atmos"], CHAVE = "onstepbr:ceu2";
const ver = (id: string) => $<HTMLInputElement>(id).checked;
let tela: HTMLCanvasElement, ctx: CanvasRenderingContext2D;

const doHorizonte = (alt: number, az: number): V => [Math.cos(alt * G) * Math.sin(az * G), Math.cos(alt * G) * Math.cos(az * G), Math.sin(alt * G)];
const altDe = (v: V) => Math.asin(Math.max(-1, Math.min(1, v[2]))) / G;
const azDe = (v: V) => (Math.atan2(v[0], v[1]) / G + 360) % 360;

/** árvores soltas na linha da mata, sempre nos mesmos lugares: azimute, altura e largura (graus) */
const sorteio = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const ARVORES = Array.from({ length: 420 }, (_, i) => {
  const az = (Math.floor(i / 6) * 360 / 70 + sorteio(i, 1) * 4.5) % 360, alt = 0.7 + sorteio(i, 2) ** 2 * 2.3; /* em grupos */
  return { az, alt, larg: alt * (0.22 + 0.16 * sorteio(i, 3)), pinheiro: sorteio(Math.floor(i / 6), 4) < 0.5 };
});

/** J2000 (graus) -> vetor no céu do observador agora */
function noCeu(raGraus: number, dec: number): V { const [r, d] = hoje(raGraus / 15, dec); return Al.enu(r, d, lst, lat); }

/** plano da galáxia (b = 0) em J2000, para sugerir a Via Láctea */
function galaxia(l: number): [number, number] {
  const L = l * G, dp = 27.128 * G, ap = 192.859, ln = 122.932 * G;
  const dec = Math.asin(Math.cos(dp) * Math.cos(ln - L));
  const ra = ap + Math.atan2(Math.sin(ln - L), -Math.sin(dp) * Math.cos(ln - L)) / G;
  return [(ra + 360) % 360, dec / G];
}

/* linha do tempo: quanto o mapa está adiantado ou atrasado em relação a agora (ms); 0 = ao vivo */
let desvio = 0, base = 0 /* centro da linha do tempo: 0 = hoje, ou a data escolhida */, tocando = false, antes = 0, passo = 0;
/** situação do eclipse no instante mostrado: raios e separação (graus), fração do Sol coberta e a sombra da Terra */
let eclipse = { rs: 0.27, rl: 0.26, sep: 180, coberto: 0, sombra: null as { d: number; umbra: number; penumbra: number; v: V; luaGeo: V } | null };
let preso: string | null = null; /* nome do astro que a vista acompanha, até ela ser arrastada */
let cintila = false, ultimoBrilho = 0;
let mini = false; /* desenhando o quadrado do astro seguido, no Início: sem marcas, só o céu */
let atmosK = 1; /* 0 a 1: a atmosfera entra e sai aos poucos */
const LIMITE = 12 * 3600000;
function irPara(ms: number) { desvio = ms; recalcular(); }
const dois = (n: number) => String(n).padStart(2, "0");
function mostrarTempo() {
  const d = new Date(agora().getTime() + desvio);
  $("ceu-quando").textContent = dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + "/" + d.getFullYear() + " · " + dois(d.getHours()) + ":" + dois(d.getMinutes());
  $<HTMLInputElement>("ceu-hora").value = String(Math.round((desvio - base) / 60000));
  $("ceu-agora").classList.toggle("on", !desvio && !tocando);
  $("ceu-tocar").textContent = tocando ? "❚❚" : "▶"; $("ceu-tocar").title = tocando ? "Parar o tempo" : "Acelerar o tempo";
}
/* escolha de data e hora: mexe num rascunho e só vale ao aplicar */
let rascunho = new Date();
const CAMPOS = [["Dia", "Date"], ["Mês", "Month"], ["Ano", "FullYear"], ["Hora", "Hours"], ["Min", "Minutes"]] as const;
function mostrarRascunho() {
  CAMPOS.forEach(([, c], i) => { const v = rascunho["get" + c as "getDate"](); $("ceu-campos").querySelectorAll("input")[i].value = c === "FullYear" ? String(v) : dois(c === "Month" ? v + 1 : v); });
}
function mudarCampo(c: typeof CAMPOS[number][1], v: number) {
  const dia = rascunho.getDate();
  if (c === "Month" || c === "FullYear") rascunho.setDate(1); /* 31 de janeiro + 1 mês é fevereiro, não março */
  rascunho["set" + c as "setDate"](v);
  if (c === "Month" || c === "FullYear") rascunho.setDate(Math.min(dia, new Date(rascunho.getFullYear(), rascunho.getMonth() + 1, 0).getDate()));
  mostrarRascunho();
}
/* lista dos próximos eclipses: escolher um leva o mapa ao momento e ao astro */
const quandoBR = (d: Date) => dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + "/" + d.getFullYear() + " " + dois(d.getHours()) + ":" + dois(d.getMinutes());
function listarEclipses() {
  const lon = campoT("tlon").value.trim(), la = campoT("tlat").value.trim(), lista = $("ceu-ecl-lista");
  lista.textContent = "";
  for (const e of proximosEventos(agora(), la ? +la : null, lon ? +lon : null, 36).filter((x): x is Exclude<Evento, { tipo: "fase" }> => x.tipo !== "fase").slice(0, 10)) {
    const solar = e.tipo === "solar", s = e.tipo === "solar" && e.solar !== "global" ? e.solar : null;
    const visto = e.tipo === "solar" ? !!s?.visivel : e.lunar.visivel;
    const b = document.createElement("button"), titulo = document.createElement("b"), detalhe = document.createElement("small");
    b.type = "button"; b.className = visto === false ? "longe" : "";
    titulo.textContent = e.tipo === "solar" ? "Solar " + (s ? s.tipo : "") : "Lunar " + e.lunar.tipo;
    detalhe.textContent = quandoBR(e.t) + (visto === false ? " · Não visível" : visto ? " · Visível" + (s ? " · cobre " + Math.round(s.cobertura * 100) + "%" : "") : "");
    b.append(titulo, detalhe);
    b.onclick = () => {
      $("ceu-ecl").hidden = true; tocando = false; seguir = false; $<HTMLInputElement>("ceu-seguir").checked = false;
      preso = solar ? "Sol" : "Lua"; vista.fov = 20; base = e.t.getTime() - agora().getTime(); irPara(base);
    };
    lista.appendChild(b);
  }
}
/** quanto da luz da Lua sobra durante um eclipse lunar (1 = sem eclipse) */
function sombreada() { const s = eclipse.sombra; return s ? 1 - 0.9 * Math.max(0, Math.min(1, (s.umbra + 1 - s.d) / 2)) : 1; }
/* astro seguido: fica num cartão no Início, com a posição de agora, e a vista do céu o acompanha */
const CHAVE_SEGUIDO = "onstepbr:seguido";
let seguido: { nome: string; alvo: Alvo } | null = null;
function posicaoAgora(a: Alvo): V {
  const lon = campoT("tlon").value.trim(), la = campoT("tlat").value.trim(), real = ligado() && !simulando;
  const t = new Date(agora().getTime() + desvio), lt = real ? cena.lat : la ? +la : -23.5, h = lstEsperada(t, lon ? +lon : -46.6);
  const q = a[3] === "sol" ? Efem.sol(t) : a[3] === "lua" ? Efem.topocentrica(Efem.lua(t), lt, h) : a[3] ? Efem.planeta(a[3], t) : null;
  const [ra, dec] = q ? [q.ra, q.dec] : hoje(a[1], a[2]);
  return Al.enu(ra, dec, h, lt);
}
const PONTOS = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
/** o quadrado do Início: o mesmo desenho da aba Céu, apontado para o astro, na hora escolhida lá */
function miniatura() {
  const comDesenho = seguido?.alvo[3] === "sol" || seguido?.alvo[3] === "lua";
  $("seguido").classList.toggle("sem-desenho", !comDesenho);
  if (!seguido || !comDesenho || visivel || !tela || $("seguido").offsetParent === null) return;
  const antes = { tela, ctx, ...vista, atmosK, preso, cintila };
  preso = null; recalcular();
  const v = posicaoAgora(seguido.alvo), tipo = seguido.alvo[3];
  tela = $<HTMLCanvasElement>("seguido-ceu"); ctx = tela.getContext("2d")!;
  vista.az = azDe(v); vista.alt = altDe(v); vista.fov = 7;
  atmosK = ver("ceu-atmos") ? 1 : 0; mini = true;
  try { desenhar(); } finally {
    mini = false; ({ tela, ctx, atmosK, preso, cintila } = antes);
    vista.az = antes.az; vista.alt = antes.alt; vista.fov = antes.fov;
  }
}
function mostrarSeguido() {
  const noInicio = !$("hud").hidden, mostra = !!seguido && noInicio; /* só no Início, como o cartão do clima */
  $("seguido").hidden = !mostra; document.body.classList.toggle("seguindo", mostra);
  if (!seguido || !noInicio) return;
  const v = posicaoAgora(seguido.alvo), alt = altDe(v), az = azDe(v);
  $("seguido-nome").textContent = seguido.nome;
  const d = new Date(agora().getTime() + desvio), quando = desvio ? dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + " " + dois(d.getHours()) + ":" + dois(d.getMinutes()) + " · " : "";
  $("seguido-pos").textContent = quando + (alt > 0 ? Math.round(alt) + "° de altura, a " + PONTOS[Math.round(az / 45) % 8] : "Abaixo do horizonte");
  miniatura();
}
function fixar(novo: typeof seguido) {
  seguido = novo;
  try { novo ? localStorage.setItem(CHAVE_SEGUIDO, JSON.stringify(novo)) : localStorage.removeItem(CHAVE_SEGUIDO); } catch (e) {}
  mostrarSeguido(); cartao();
}
function iniciarSeguido() {
  try { const g = JSON.parse(localStorage.getItem(CHAVE_SEGUIDO) || "null"); if (g && typeof g.nome === "string" && Array.isArray(g.alvo)) seguido = g; } catch (e) {}
  $("ceu-fixar").onclick = () => {
    const a = astros.find(x => x.nome === escolhido); if (!a) return;
    if (seguido?.nome === a.nome) { preso = null; fixar(null); } else { preso = a.nome; fixar({ nome: a.nome, alvo: a.alvo }); recalcular(); }
  };
  $("seguido-parar").onclick = () => { preso = null; fixar(null); };
  $("seguido-ver").onclick = () => {
    if (!seguido) return;
    document.querySelector<HTMLButtonElement>('[data-aba="ceu"]')!.click();
    preso = seguido.nome; escolher(seguido.nome, true); recalcular();
  };
  mostrarSeguido(); setInterval(mostrarSeguido, 2000);
  new MutationObserver(() => mostrarSeguido()).observe($("hud"), { attributes: true, attributeFilter: ["hidden"] }); /* trocou de aba */
}
function iniciarData() {
  const caixa = $("ceu-data");
  for (const [nome, c] of CAMPOS) {
    const col = document.createElement("div"), rot = document.createElement("small"), mais = document.createElement("button"), menos = document.createElement("button"), campo = document.createElement("input");
    rot.textContent = nome; mais.type = menos.type = "button"; mais.textContent = "▲"; menos.textContent = "▼"; mais.setAttribute("aria-label", "Aumentar " + nome); menos.setAttribute("aria-label", "Diminuir " + nome);
    campo.inputMode = "numeric"; campo.setAttribute("aria-label", nome); campo.maxLength = c === "FullYear" ? 4 : 2; campo.onfocus = campo.onclick = () => campo.select();
    const passo = (k: number) => mudarCampo(c, rascunho["get" + c as "getDate"]() + k);
    mais.onclick = () => passo(1); menos.onclick = () => passo(-1);
    campo.onchange = () => { const v = parseInt(campo.value, 10); if (Number.isFinite(v) && (c !== "FullYear" || (v >= 1900 && v <= 2100))) mudarCampo(c, c === "Month" ? v - 1 : v); else mostrarRascunho(); };
    col.append(rot, mais, campo, menos); $("ceu-campos").appendChild(col);
  }
  $("ceu-quando").onclick = () => { caixa.hidden = !caixa.hidden; if (!caixa.hidden) { rascunho = new Date(agora().getTime() + desvio); mostrarRascunho(); } };
  $("ceu-cancelar").onclick = () => (caixa.hidden = true);
  $("ceu-aplicar").onclick = () => { caixa.hidden = true; tocando = false; base = rascunho.getTime() - agora().getTime(); irPara(base); };
}

/* ---------- posições (refeitas a cada poucos segundos) ---------- */
function recalcular() {
  const lon = campoT("tlon").value.trim(), la = campoT("tlat").value.trim();
  const placa = ligado() && !simulando; /* a placa de teste não manda no mapa: valem o seu local e o relógio */
  semLocal = !placa && (!lon || !la);
  lat = placa ? cena.lat : la ? +la : -23.5;
  /* conectado, vale a hora sideral da placa: assim o mapa combina com para onde ela aponta */
  lst = placa && lstPlaca ? (lstPlaca.h + (Date.now() - lstPlaca.t) / 3600000 * 1.0027379) % 24 : lstEsperada(agora(), lon ? +lon : -46.6);
  lst = (((lst + desvio / 3600000 * 1.0027379) % 24) + 24) % 24;
  estrelas = ESTRELAS.map(e => noCeu(e[0] as number, e[1] as number));
  linhas = LINHAS.map(l => { const r: V[] = []; for (let i = 0; i < l.length; i += 2) r.push(noCeu(l[i], l[i + 1])); return r; });
  nomesConst = CONSTELACOES.map(c => noCeu(c[0], c[1]));
  via = []; for (let l = 0; l <= 360; l += 4) via.push(noCeu(...galaxia(l)));
  grade = [30, 60].map(a => Array.from({ length: 73 }, (_, i) => doHorizonte(a, i * 5)));
  for (let z = 0; z < 360; z += 45) grade.push(Array.from({ length: 17 }, (_, i) => doHorizonte(i * 5, z)));
  const quando = new Date(agora().getTime() + desvio), s = Efem.sol(quando), t = Efem.topocentrica(Efem.lua(quando), lat, lst), f = Efem.fase(quando);
  sol = Al.enu(s.ra, s.dec, lst, lat);
  lua = { v: Al.enu(t.ra, t.dec, lst, lat), fase: f.iluminada, crescente: f.crescente };
  {
    const R = Math.PI / 180, L = Efem.lua(quando), rs = Math.asin(0.00465047 / s.dist) / R, rl = Math.asin(0.2725 / L.dist) / R;
    const sep = Efem.separacao(s.ra, s.dec, t.ra, t.dec);
    /* sombra da Terra, no lado oposto ao Sol (mesmas contas de eclipses.ts) */
    const pm = Math.asin(1 / L.dist) / R, ps = 0.00244 / s.dist, ss = 0.2666 / s.dist, sm = Math.asin(0.2725 / L.dist) / R;
    const umbra = 1.02 * (pm + ps - ss), penumbra = 1.02 * (pm + ps + ss), d = Efem.separacao((s.ra + 12) % 24, -s.dec, L.ra, L.dec);
    eclipse = { rs, rl, sep, coberto: cobertura(sep, rs, rl),
      sombra: d < penumbra + sm ? { d: d / sm, umbra: umbra / sm, penumbra: penumbra / sm, v: Al.enu((s.ra + 12) % 24, -s.dec, lst, lat), luaGeo: Al.enu(L.ra, L.dec, lst, lat) } : null };
  }
  const novo = (nome: string, info: string, a: Alvo, v: V, brilho: number): Astro => ({ nome, info, alvo: a, v, alt: altDe(v), az: azDe(v), brilho });
  const vistos = Efem.PLANETAS.map(id => ({ id, p: Efem.planeta(id, quando) }));
  planetas = vistos.map(({ id, p }) => ({ id, v: Al.enu(p.ra, p.dec, lst, lat) }));
  const TIPO = { g: "galáxia", a: "aglomerado aberto", f: "aglomerado globular", n: "nebulosa" };
  astros = [
    novo("Lua", Math.round(f.iluminada * 100) + "% iluminada", ["Lua", 0, 0, "lua"], lua.v, -12),
    novo("Sol", "só com filtro solar certificado", ["Sol", 0, 0, "sol"], sol, -26),
    ...OBJETOS.map(o => { const nome = o[4] ? (o[2].startsWith("M") ? o[2] + " · " : "") + o[4] : o[2]; return novo(nome, TIPO[o[3]], [nome, o[0] / 15, o[1]], noCeu(o[0], o[1]), 4); }),
    ...ESTRELAS.map((e, i) => e[4] ? novo(e[4] as string, "estrela, magnitude " + String(e[2]).replace(".", ","), [e[4] as string, (e[0] as number) / 15, e[1] as number], estrelas[i], e[2] as number) : null).filter((x): x is Astro => !!x),
    ...vistos.map(({ id, p }, i) => novo(Efem.NOME_PLANETA[id], "planeta, magnitude " + p.mag.toFixed(1).replace(".", ","), [Efem.NOME_PLANETA[id], 0, 0, id], planetas[i].v, p.mag)),
    ...(doCatalogo ? [novo(doCatalogo.nome, doCatalogo.info, [doCatalogo.nome, doCatalogo.ra, doCatalogo.dec], noCeu(doCatalogo.ra * 15, doCatalogo.dec), 4)] : []),
  ];
  const acompanhado = preso && astros.find(a => a.nome === preso);
  if (acompanhado) { vista.az = acompanhado.az; vista.alt = Math.max(5, Math.min(89, acompanhado.alt)); }
  calculado = Date.now(); sujo = true;
  $("ceu-local").textContent = semLocal ? "Preencha latitude e longitude nas Configurações para ver o seu céu (mostrando um céu de exemplo)." : "";
  cartao(); mostrarTempo();
}

/* ---------- desenho ---------- */
/** o céu é sempre preto, como num planetário; só as marcações por cima (escolhido, TPPA, mira) seguem o tema */
function cores() {
  const e = getComputedStyle(document.body), c = (n: string) => e.getPropertyValue("--" + n).trim();
  return { destaque: c("acc"), sobre: c("accink"), mira: c("stop") };
}
/** contorno da paisagem: altura (graus) dos morros e da mata em cada azimute; somas de senos, para fechar a volta */
const onda = (az: number, k: number, fase: number) => Math.sin(az * k * G + fase);
const morros = (az: number) => 2.6 + 1.3 * onda(az, 3, 1) + 0.8 * onda(az, 7, 4) + 0.35 * onda(az, 17, 2);
const mata = (az: number) => 0.9 + 0.45 * onda(az, 5, 0.5) + 0.3 * onda(az, 23, 3) + 0.55 * Math.abs(onda(az, 97, 1) * onda(az, 61, 2));

function desenhar() {
  const W = tela.clientWidth, H = tela.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (tela.width !== Math.round(W * dpr) || tela.height !== Math.round(H * dpr)) { tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const T = cores();
  const noite = document.body.classList.contains("noite");
  tela.style.filter = noite ? "grayscale(1) sepia(1) saturate(7) hue-rotate(-38deg) brightness(.75)" : "";
  const f = doHorizonte(vista.alt, vista.az), r: V = [Math.cos(vista.az * G), -Math.sin(vista.az * G), 0];
  const u: V = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const cx = W * (mini ? 0.5 : 0.46), cy = H * 0.5, S = H / (4 * Math.tan(vista.fov * G / 4)) * 2;
  const p = (v: V): [number, number] | null => {
    const d = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    if (d < -0.35) return null;
    return [cx + (v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) / (1 + d) * S, cy - (v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) / (1 + d) * S];
  };
  const dentro = (q: [number, number] | null, m = 40): q is [number, number] => !!q && q[0] > -m && q[0] < W + m && q[1] > -m && q[1] < H + m;
  const traco = (pts: V[]) => { let solto = true; ctx.beginPath(); for (const v of pts) { const q = p(v); if (!q) { solto = true; continue; } if (solto) ctx.moveTo(...q); else ctx.lineTo(...q); solto = false; } ctx.stroke(); };
  const texto = (t: string, x: number, y: number, cor: string, fonte = "12px", alinhar: CanvasTextAlign = "left") => { ctx.font = fonte + ' "Segoe UI",sans-serif'; ctx.textAlign = alinhar; ctx.fillStyle = cor; ctx.fillText(t, x, y); };
  ctx.lineCap = ctx.lineJoin = "round"; ctx.textBaseline = "middle";
  /* nome de astro só entra se não cair em cima de outro já escrito */
  const ocupado: number[][] = [];
  const rotulo = (t: string, x: number, y: number, cor: string, fonte: string) => {
    ctx.font = fonte + ' "Segoe UI",sans-serif'; const c = [x, y - 7, x + ctx.measureText(t).width, y + 7];
    if (ocupado.some(o => c[0] < o[2] && c[2] > o[0] && c[1] < o[3] && c[3] > o[1])) return;
    ocupado.push(c); texto(t, x, y, cor, fonte);
  };
  const sel = astros.find(a => a.nome === escolhido);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);

  const atmos = atmosK > 0 && sol && lua;
  const bruta = atmos ? claridade(sol!, lua!.v, lua!.fase * sombreada()) : { dia: 0, luar: 0 };
  const encoberto = 0.86 * eclipse.coberto ** 4; /* só escurece de verdade perto da totalidade */
  const luz = { dia: bruta.dia * atmosK * (1 - encoberto), luar: bruta.luar * atmosK };
  if (atmos) { ctx.globalAlpha = atmosK; desenharAtmosfera(ctx, W, H, cx, cy, S, f, r, u, sol!, lua!.v, lua!.fase * sombreada(), encoberto, vista.fov); ctx.globalAlpha = 1; }

  /* Via Láctea: faixa suave em camadas, um traço contínuo por camada para não marcar emendas */
  if (ver("ceu-via")) {
    /* desenhada numa tela pequena e ampliada: fica esfumaçada sem o filtro de desfoque, que é pesado */
    const E = 1 / 14, w = Math.ceil(W * E), h = Math.ceil(H * E);
    viaTela ??= document.createElement("canvas");
    if (viaTela.width !== w || viaTela.height !== h) { viaTela.width = w; viaTela.height = h; }
    const v = viaTela.getContext("2d")!;
    v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, w, h); v.setTransform(E, 0, 0, E, 0, 0);
    via.forEach((vet, i) => {
      const q = p(vet); if (!q) return;
      const centro = (1 + Math.cos(i * 4 * G)) / 2;
      for (let k = 0; k < 3; k++) { /* manchas deslocadas, sempre as mesmas, para não ficar uma faixa lisa */
        const x = q[0] + Math.sin(i * 12.9 + k * 4.1) * S * 0.035, y = q[1] + Math.sin(i * 7.3 + k * 2.7) * S * 0.035;
        const raio = S * (0.045 + 0.03 * Math.abs(Math.sin(i * 3.7 + k))) * (0.8 + 0.6 * centro);
        if (x < -raio || x > W + raio || y < -raio || y > H + raio) continue;
        const g = v.createRadialGradient(x, y, 0, x, y, raio); g.addColorStop(0, "rgba(150,165,200," + (0.028 + 0.05 * centro) + ")"); g.addColorStop(1, "rgba(150,165,200,0)");
        v.fillStyle = g; v.fillRect(x - raio, y - raio, raio * 2, raio * 2);
      }
    });
    ctx.imageSmoothingQuality = "high"; ctx.globalAlpha = Math.max(0, 1 - 1.6 * luz.dia) * (1 - 0.6 * luz.luar); ctx.drawImage(viaTela, 0, 0, w / E, h / E); ctx.globalAlpha = 1;
  }
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(110,140,190,.16)"; ctx.lineWidth = 1; if (ver("ceu-grade")) grade.forEach(traco);
  if (ver("ceu-const")) { ctx.strokeStyle = "rgba(92,124,190,.5)"; ctx.lineWidth = 1; linhas.forEach(traco); }
  if (ver("ceu-nconst")) {
    if (vista.fov > 35) CONSTELACOES.forEach((c, i) => { const q = p(nomesConst[i]); if (dentro(q, 0)) texto(c[2], q[0], q[1], "rgba(130,160,215,.7)", "12px", "center"); });
  }
  const zoom = Math.sqrt(100 / vista.fov), limite = +$<HTMLInputElement>("ceu-qtd").value + Math.log2(100 / vista.fov) * 1.3 - 5.5 * luz.dia - 1.2 * luz.luar; /* de dia e com luar, só as mais brilhantes */
  for (let i = 0; i < ESTRELAS.length; i++) {
    const e = ESTRELAS[i], mag = e[2] as number; if (mag > limite) break; /* vêm ordenadas */
    const q = p(estrelas[i]); if (!dentro(q, 5)) continue;
    const bv = e[3] as number, raio = Math.max(0.6, (5.6 - mag) * 0.62) * zoom * 0.85;
    ctx.fillStyle = bv < 0 ? "#cfe0ff" : bv < 0.5 ? "#f4f6ff" : bv < 1 ? "#fff1d0" : "#ffd2a1";
    if (mag < 2.2) { /* halo das mais brilhantes */
      const halo = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], raio * 3.4), cor = ctx.fillStyle as string;
      halo.addColorStop(0, cor + "66"); halo.addColorStop(1, cor + "00");
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(q[0], q[1], raio * 3.4, 0, 7); ctx.fill(); ctx.fillStyle = cor;
    }
    ctx.beginPath(); ctx.arc(q[0], q[1], raio, 0, 7); ctx.fill();
    if (ver("ceu-nestr") && e[4] && e[4] !== sel?.nome && mag < (vista.fov > 60 ? 1.3 : 1.9)) rotulo(e[4] as string, q[0] + raio + 5, q[1] - 1, "#c9d2e0", "12px");
  }
  if (ver("ceu-objetos") && luz.dia < 0.35) OBJETOS.forEach((o, i) => {
    const a = astros[i + 2], q = a && p(a.v); if (!dentro(q ?? null, 10)) return;
    const [x, y] = q!, s = 4.5 * zoom;
    ctx.strokeStyle = o[3] === "g" ? "#b97a7a" : o[3] === "n" ? "#6fae8c" : "#c2a95f"; ctx.lineWidth = 1.2; ctx.beginPath();
    if (o[3] === "g") ctx.ellipse(x, y, s * 1.35, s * 0.7, -0.5, 0, 7); /* símbolos clássicos de atlas */
    else if (o[3] === "n") ctx.rect(x - s, y - s, s * 2, s * 2);
    else { if (o[3] === "a") ctx.setLineDash([2, 2.5]); ctx.arc(x, y, s, 0, 7); if (o[3] === "f") { ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); } }
    ctx.stroke(); ctx.setLineDash([]);
    if ((vista.fov < 75 || o[4]) && a !== sel) rotulo(o[2], x + s + 4, y + 8, "#8d97a8", "11px");
  });
  planetas.forEach(pl => {
    const q = p(pl.v); if (!dentro(q, 10)) return;
    const [x, y] = q, brilho = astros.find(a => a.nome === Efem.NOME_PLANETA[pl.id])?.brilho ?? 1,
      raio = Math.max(1.4, Math.min(3.6, 2.6 - 0.4 * brilho)) * Math.min(1.3, zoom); /* ponto como as estrelas: o tamanho vem do brilho, não do zoom */
    ctx.fillStyle = COR_PLANETA[pl.id]; ctx.beginPath(); ctx.arc(x, y, raio, 0, 7); ctx.fill();
    if (Efem.NOME_PLANETA[pl.id] !== sel?.nome) rotulo(Efem.NOME_PLANETA[pl.id], x + raio + 5, y, COR_PLANETA[pl.id], "12px");
  });
  const extra = doCatalogo && astros[astros.length - 1], qe = extra && p(extra.v);
  if (dentro(qe ?? null, 10)) {
    const [x, y] = qe!;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, 4.5 * zoom, 0, 7); ctx.stroke();
    if (extra !== sel) rotulo(extra!.nome, x + 4.5 * zoom + 5, y, "#e9ebee", "12px");
  }
  cintila = false;
  /* Sol e Lua. Perto um do outro, os dois usam a mesma escala (tamanho e distância), para o eclipse sair certo em qualquer zoom */
  const qs = sol && p(sol);
  let ql = lua && p(lua.v);
  const raioReal = (g: number) => S * Math.tan(g * G / 2), Rs = Math.max(10 * zoom, raioReal(eclipse.rs)), escala = Rs / raioReal(eclipse.rs);
  const Rl = Rs * eclipse.rl / eclipse.rs, juntos = !!qs && !!ql && eclipse.sep < 4;
  if (juntos) ql = [qs![0] + (ql![0] - qs![0]) * escala, qs![1] + (ql![1] - qs![1]) * escala];
  const nomeEclipse = eclipse.coberto > 0 ? (eclipse.sep <= Math.abs(eclipse.rl - eclipse.rs) ? (eclipse.rl > eclipse.rs ? "Eclipse solar total" : "Eclipse solar anular") : "Eclipse solar parcial") : "";
  if (dentro(ql ?? null, 4 * Rl) && !(juntos && eclipse.coberto > 0)) {
    const [x, y] = ql!;
    let sombra: Sombra | null = null;
    if (eclipse.sombra) {
      const c = p(eclipse.sombra.v), m = p(eclipse.sombra.luaGeo);
      if (c && m) { const dx = c[0] - m[0], dy = c[1] - m[1], n = Math.hypot(dx, dy) || 1; sombra = { ...eclipse.sombra, ux: dx / n, uy: dy / n }; }
    }
    /* direção na tela, a partir da Lua, até um ponto do céu */
    const rumo = (alvoV: V) => {
      const de = lua!.v, q = de.map((v, i) => v + (alvoV[i] - v) * 0.02) as V, n = Math.hypot(...q), a = p(de), b = p(q.map(v => v / n) as V);
      return a && b ? Math.atan2(b[1] - a[1], b[0] - a[0]) : -Math.PI / 2;
    };
    desenharLua(ctx, x, y, Rl, lua!.fase, rumo(sol!), rumo(Al.enu(0, 90, lst, lat)), sombra);
    const sm = sombra as Sombra | null;
    texto(!sm ? "Lua" : sm.d + 1 <= sm.umbra ? "Eclipse lunar total" : sm.d - 1 < sm.umbra ? "Eclipse lunar parcial" : "Eclipse lunar penumbral", x + Rl + 7, y, "#d9d5c6");
  }
  if (dentro(qs ?? null, 6 * Rs)) {
    const [x, y] = qs!, total = !!nomeEclipse && eclipse.rl > eclipse.rs && eclipse.sep <= eclipse.rl - eclipse.rs;
    desenharSol(ctx, x, y, Rs, ql ? ql[0] : x, ql ? ql[1] : y, Rl, juntos ? eclipse.coberto : 0, total, performance.now() / 1000);
    cintila = vista.fov < 45; /* de perto os raios se mexem; de longe não vale o peso */
    if (!mini) texto(nomeEclipse ? nomeEclipse + " · " + Math.round(eclipse.coberto * 100) + "%" : "Sol", x + Rs * (total ? 2.6 : 1) + 8, y, "#f3c75b");
  }

  /* chão: com a vista acima do horizonte, ele é tudo o que fica fora do círculo do horizonte na projeção */
  const h1 = p(doHorizonte(0, vista.az))!, h2 = p(doHorizonte(0, vista.az + 90))!, h3 = p(doHorizonte(0, vista.az - 90))!;
  const d = 2 * (h1[0] * (h2[1] - h3[1]) + h2[0] * (h3[1] - h1[1]) + h3[0] * (h1[1] - h2[1]));
  const q = (a: [number, number]) => a[0] * a[0] + a[1] * a[1];
  const ox = (q(h1) * (h2[1] - h3[1]) + q(h2) * (h3[1] - h1[1]) + q(h3) * (h1[1] - h2[1])) / d;
  const oy = (q(h1) * (h3[0] - h2[0]) + q(h2) * (h1[0] - h3[0]) + q(h3) * (h2[0] - h1[0])) / d;
  const raio = Math.hypot(h1[0] - ox, h1[1] - oy);
  /* brilho do ar junto ao horizonte, depois o chão: morros ao longe e a mata na frente */
  const tom = (noite: number[], dia: number[]) => "rgb(" + noite.map((v, i) => Math.round(v + (dia[i] - v) * luz.dia)).join(",") + ")";
  const terra = tom([10, 16, 12], [52, 74, 38]), longe = tom([26, 39, 55], [92, 122, 130]);
  if (ver("ceu-chao") && !(mini && vista.alt < 3)) { /* no quadrado, o chão não pode esconder o astro */
    const faixa = 0.42 * S, ar = ctx.createRadialGradient(ox, oy, Math.max(0, raio - faixa), ox, oy, raio);
    for (const [k, a] of [[0, 0], [0.45, 0.05], [0.75, 0.14], [0.92, 0.27], [1, 0.38]]) ar.addColorStop(k, "rgba(72,104,156," + a * (1 - luz.dia) + ")");
    ctx.fillStyle = ar; ctx.beginPath(); ctx.arc(ox, oy, raio, 0, 7); ctx.fill();
    ctx.fillStyle = terra; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(ox, oy, raio, 0, Math.PI * 2, true); ctx.fill("evenodd");
    for (const [altura, cor] of [[morros, longe], [mata, terra]] as const) {
      ctx.fillStyle = ctx.strokeStyle = cor; ctx.lineWidth = 1;
      for (let az = 0; az < 360; az += 0.75) {
        const a = p(doHorizonte(altura(az), az)), b = p(doHorizonte(altura(az + 0.75), az + 0.75)), c2 = p(doHorizonte(-0.4, az + 0.75)), d2 = p(doHorizonte(-0.4, az));
        if (!a || !b || !c2 || !d2 || !(dentro(a, 200) || dentro(d2, 200))) continue;
        ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c2); ctx.lineTo(...d2); ctx.closePath(); ctx.fill(); ctx.stroke(); /* o traço tapa a emenda */
      }
    }
    ctx.fillStyle = terra;
    for (const t of ARVORES) {
      const ponto = (dx: number, alt: number) => p(doHorizonte(alt, t.az + dx * t.larg));
      const base = ponto(0, 0); if (!dentro(base, 120)) continue;
      /* meia silhueta (largura, altura de 0 a 1), espelhada para o outro lado */
      const meia = t.pinheiro ? [[0.9, 0.2], [0.35, 0.42], [0.65, 0.45], [0.2, 0.7], [0.4, 0.72], [0, 1]] : [[0.15, 0.3], [0.85, 0.45], [1, 0.68], [0.6, 0.92], [0, 1]];
      const lados = [...meia.map(([x, y]) => [x, y]), ...meia.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
      ctx.beginPath();
      [[0.15, -0.2], ...lados, [-0.15, -0.2]].forEach(([x, y], i) => { const q2 = ponto(x, y * t.alt + 0.3); if (q2) i ? ctx.lineTo(...q2) : ctx.moveTo(...q2); });
      ctx.fill();
    }
  } else { ctx.strokeStyle = "#4a5a6e"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ox, oy, raio, 0, 7); ctx.stroke(); }
  if (!mini) ["N", "NE", "L", "SE", "S", "SO", "O", "NO"].forEach((n, i) => { const c = p(doHorizonte(-3, i * 45)); if (dentro(c ?? null, 0)) texto(n, c![0], c![1], "#d9605a", i % 2 ? "bold 13px" : "bold 22px", "center"); });

  /* as 3 paradas do TPPA: o caminho do tubo em tracejado e um número em cada foto */
  if (paradas.length && !mini) {
    const caminho: V[] = [], [a, , c] = paradas, giro = ((c.ra - a.ra + 36) % 24) - 12;
    for (let i = 0; i <= 40; i++) caminho.push(Al.enu(a.ra + giro * i / 40, a.dec, lst, lat));
    ctx.strokeStyle = T.destaque; ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]); traco(caminho); ctx.setLineDash([]);
    paradas.forEach((x, i) => {
      const q3 = p(Al.enu(x.ra, x.dec, lst, lat)); if (!dentro(q3, 0)) return;
      ctx.fillStyle = T.destaque; ctx.beginPath(); ctx.arc(q3[0], q3[1], 11, 0, 7); ctx.fill();
      texto(String(i + 1), q3[0], q3[1] + 0.5, T.sobre, "bold 13px", "center");
    });
  }

  /* o alvo escolhido, o telescópio (um quadro branco do tamanho do campo de visão da câmera) e um arco até o alvo com a distância */
  const qsel = sel && !mini ? p(sel.v) : null;
  let v0 = !mini && ligado() && mira.pronta && !desvio ? doHorizonte(mira.alt, mira.az) : null;
  if (v0 && simulando) { const e = Al.deEnu(v0, sim.lst, -23.5); v0 = Al.enu(e.ra, e.dec, lst, lat); } /* do céu de mentira para o seu: o quadro fica sobre o mesmo astro */
  const qm = v0 ? p(v0) : null, claro = "#e9ebee";
  (window as any).__campoNoMapa = null;
  if (v0 && qm && sel) {
    const dist = Math.acos(Math.max(-1, Math.min(1, v0[0] * sel.v[0] + v0[1] * sel.v[1] + v0[2] * sel.v[2]))) / G, w = Math.sin(dist * G);
    if (dist > 0.5 && w > 1e-6) {
      const arco: V[] = [];
      for (let i = 0; i <= 32; i++) { const t = i / 32, a = Math.sin((1 - t) * dist * G) / w, b = Math.sin(t * dist * G) / w; arco.push([a * v0[0] + b * sel.v[0], a * v0[1] + b * sel.v[1], a * v0[2] + b * sel.v[2]]); }
      ctx.strokeStyle = "rgba(233,235,238,.62)"; ctx.lineWidth = 1.4; traco(arco);
      const f1 = p(arco[29]), f2 = p(arco[31]); /* ponta de seta, um pouco antes do anel do alvo */
      if (f1 && f2) { const ang = Math.atan2(f2[1] - f1[1], f2[0] - f1[0]); ctx.fillStyle = "rgba(233,235,238,.8)"; ctx.beginPath(); ctx.moveTo(f2[0], f2[1]); ctx.lineTo(f2[0] - 9 * Math.cos(ang - 0.45), f2[1] - 9 * Math.sin(ang - 0.45)); ctx.lineTo(f2[0] - 9 * Math.cos(ang + 0.45), f2[1] - 9 * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill(); }
      const meio = p(arco[16]); if (dentro(meio, 0)) texto(Math.round(dist) + "°", meio[0], meio[1] - 8, claro, "600 12px", "center");
    }
  }
  if (qsel) { /* no Sol e na Lua o círculo abraça o disco, que já tem o seu nome */
    const disco = sel!.nome === "Lua" && ql ? { q: ql, r: Rl } : sel!.nome === "Sol" && qs ? { q: qs, r: Rs } : null, c = disco?.q ?? qsel, raioSel = disco ? disco.r + 7 : 13;
    ctx.strokeStyle = T.destaque; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c[0], c[1], raioSel, 0, 7); ctx.stroke(); if (!disco) texto(sel!.nome, c[0] + 18, c[1] - 14, "#fff", "600 13px");
  }
  if (v0 && qm) {
    const fov = campoDeVisao();
    let x = qm[0], y = qm[1], texto2 = "telescópio";
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8;
    if (fov) { /* o quadro do tamanho real do campo: as bordas são pontos do céu, e o lado "norte" segue o céu (ou a vertical, se for altazimutal) */
      const pol = Al.enu(0, 90, lst, lat), dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const ref: V = cena.altaz ? [0, 0, 1] : pol, k = dot(ref, v0);
      let n: V = [ref[0] - k * v0[0], ref[1] - k * v0[1], ref[2] - k * v0[2]]; const ln = Math.hypot(...n);
      if (ln > 1e-6) {
        n = [n[0] / ln, n[1] / ln, n[2] / ln];
        const e: V = [n[1] * v0[2] - n[2] * v0[1], n[2] * v0[0] - n[0] * v0[2], n[0] * v0[1] - n[1] * v0[0]]; /* leste = norte × direção */
        const tw = Math.tan(fov.larg * G / 2), th = Math.tan(fov.alt * G / 2);
        const quinas = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as [number, number][]).map(([sx, sy]) => {
          const v: V = [v0[0] + sx * tw * e[0] + sy * th * n[0], v0[1] + sx * tw * e[1] + sy * th * n[1], v0[2] + sx * tw * e[2] + sy * th * n[2]], m = Math.hypot(...v); return p([v[0] / m, v[1] / m, v[2] / m]);
        });
        if (quinas.every(q => q)) {
          const q = quinas as [number, number][], lado1 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), lado2 = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
          ctx.beginPath(); ctx.moveTo(...q[0]); q.slice(1).forEach(c => ctx.lineTo(...c)); ctx.closePath(); ctx.stroke();
          if (Math.max(lado1, lado2) < 16) { ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.beginPath(); ctx.arc(x, y, 13, 0, 7); ctx.stroke(); } /* campo pequeno: um anel para achar o quadro */
          y = Math.max(...q.map(c => c[1])) + 4; texto2 = "campo " + fov.larg.toFixed(1).replace(".", ",") + "° × " + fov.alt.toFixed(1).replace(".", ",") + "°";
          (window as any).__campoNoMapa = { lado1, lado2, larg: fov.larg, alt: fov.alt };
        }
      }
    } else { ctx.strokeRect(x - 10, y - 10, 20, 20); y += 10; texto2 = "telescópio (sem campo: falta a câmera ou a distância focal)"; } /* sem dados da câmera: um quadradinho */
    texto(texto2, x, y + 16, claro, "600 12px", "center");
  }
  alvosNaTela = astros.map(a => { const q2 = p(a.v); return dentro(q2, 0) ? { a, x: q2[0], y: q2[1] } : null; }).filter((x): x is { a: Astro; x: number; y: number } => !!x);
}
let alvosNaTela: { a: Astro; x: number; y: number }[] = [];

/* ---------- cartão da direita ---------- */
function cartao() {
  const a = astros.find(x => x.nome === escolhido);
  $("ceu-cartao").hidden = !a;
  const fixo = !!a && seguido?.nome === a.nome;
  $("ceu-fixar").textContent = fixo ? "★ Seguindo" : "☆ Seguir"; $("ceu-fixar").setAttribute("aria-pressed", String(fixo));
  $("ceu-nome").textContent = a ? a.nome : "Céu";
  $("ceu-info").textContent = a ? a.info : "";
  $("ceu-ficha").hidden = !a;
  $("ceu-pos").textContent = a ? (a.alt < 0 ? "Abaixo do horizonte" : "Altura " + Math.round(a.alt) + "° · azimute " + Math.round(a.az) + "°") : "";
  $<HTMLButtonElement>("ceu-ir").disabled = !a || a.alt < 0 || !ligado();
}
function escolher(nome: string | null, centralizar = false) {
  escolhido = nome;
  const a = astros.find(x => x.nome === nome);
  if (a && centralizar) { seguir = false; $<HTMLInputElement>("ceu-seguir").checked = false; vista.az = a.az; vista.alt = Math.max(5, Math.min(89, a.alt)); }
  cartao(); sujo = true;
}

/* ---------- laço ---------- */
let ultimoCampo = "";
function quadro(t: number) {
  if (!visivel) return;
  requestAnimationFrame(quadro);
  const kc = JSON.stringify(campoDeVisao()); if (kc !== ultimoCampo) { ultimoCampo = kc; sujo = true; } /* a câmera ou a distância focal mudou */
  if (ligado()) { /* a mira desliza até a posição que a placa informa */
    if (!mira.pronta) { mira.alt = cena.alt; mira.az = cena.az; mira.pronta = true; Object.assign(trecho, { alt: mira.alt, az: mira.az, dalt: 0, daz: 0, palt: cena.alt, paz: cena.az, inicio: t }); sujo = true; }
    if (cena.alt !== trecho.palt || cena.az !== trecho.paz) { /* chegou leitura nova: parte de onde está e leva o tempo de uma leitura */
      Object.assign(trecho, { alt: mira.alt, az: mira.az, dalt: cena.alt - mira.alt, daz: ((cena.az - mira.az) % 360 + 540) % 360 - 180, palt: cena.alt, paz: cena.az, dur: Math.max(120, Math.min(1100, t - trecho.inicio)), inicio: t });
    }
    const k = Math.min(1, (t - trecho.inicio) / trecho.dur), alt = trecho.alt + trecho.dalt * k, az = (trecho.az + trecho.daz * k + 360) % 360;
    if (alt !== mira.alt || az !== mira.az) { mira.alt = alt; mira.az = az; sujo = true; }
    if (seguir) { const alt = Math.max(5, Math.min(89, mira.alt)); if (alt !== vista.alt || mira.az !== vista.az) { vista.alt = alt; vista.az = mira.az; sujo = true; } }
  }
  const dt = Math.min(100, t - antes); antes = t;
  const meta = ver("ceu-atmos") ? 1 : 0;
  if (atmosK !== meta) { atmosK = meta > atmosK ? Math.min(meta, atmosK + dt / 700) : Math.max(meta, atmosK - dt / 700); sujo = true; }
  if (tocando) { /* 10 minutos de céu por segundo */
    passo += dt;
    if (passo >= 60) { const novo = desvio + passo * 600; passo = 0; if (novo - base > LIMITE) base = novo; irPara(novo); }
  }
  if (cintila && t - ultimoBrilho > 60) { ultimoBrilho = t; sujo = true; }
  if (Date.now() - calculado > 5000) atualizar();
  if (sujo) { sujo = false; desenhar(); }
}
let atualizando = false;
async function atualizar() {
  if (atualizando) return; atualizando = true; calculado = Date.now();
  try { lstPlaca = ligado() ? { h: await lstHoras(), t: Date.now() } : null; } catch (e) { lstPlaca = null; }
  recalcular(); atualizando = false;
}

export function marcarPontos(p: { ra: number; dec: number }[]) { paradas = p; sujo = true; }
/** abre o mapa olhando para o meio das paradas */
export function verPontos() {
  document.querySelector<HTMLButtonElement>('[data-aba="ceu"]')!.click();
  if (!paradas.length) return;
  const m = Al.enu(paradas[1].ra, paradas[1].dec, lst, lat);
  seguir = false; $<HTMLInputElement>("ceu-seguir").checked = false;
  vista.az = azDe(m); vista.alt = Math.max(5, Math.min(89, altDe(m))); sujo = true;
}

/** a aba foi aberta ou fechada */
export function mostrarCeu(sim: boolean) {
  if (!tela || sim === visivel) return;
  visivel = sim; tela.hidden = !sim; tocando = false; $("ceu-data").hidden = true; $("ceu-ecl").hidden = true; atmosK = ver("ceu-atmos") ? 1 : 0; $("cena").style.visibility = sim ? "hidden" : "";
  document.body.classList.toggle("noceu", sim); $("ceu-ui").hidden = !sim;
  if (sim) { mira.pronta = false; recalcular(); calculado = 0; requestAnimationFrame(quadro); }
  else requestAnimationFrame(mostrarSeguido); /* voltando ao Início, o quadrado já aparece desenhado */
}

export function iniciarCeu() {
  tela = $<HTMLCanvasElement>("ceu"); ctx = tela.getContext("2d")!;
  const zoom = (k: number) => { vista.fov = Math.max(3, Math.min(150, vista.fov * k)); sujo = true; };
  let arr: { x: number; y: number; andou: number } | null = null;
  tela.addEventListener("pointerdown", e => { arr = { x: e.clientX, y: e.clientY, andou: 0 }; tela.setPointerCapture(e.pointerId); });
  tela.addEventListener("pointermove", e => {
    if (!arr) return;
    const dx = e.clientX - arr.x, dy = e.clientY - arr.y, k = vista.fov / tela.clientHeight;
    arr.andou += Math.abs(dx) + Math.abs(dy); arr.x = e.clientX; arr.y = e.clientY;
    if (arr.andou < 4) return;
    seguir = false; $<HTMLInputElement>("ceu-seguir").checked = false;
    preso = null; vista.az = (vista.az - dx * k / Math.max(0.35, Math.cos(vista.alt * G)) + 360) % 360; vista.alt = Math.max(5, Math.min(89, vista.alt + dy * k)); sujo = true;
  });
  tela.addEventListener("pointerup", e => {
    if (arr && arr.andou < 4) { /* clique: o astro mais perto */
      const r = tela.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      const perto = alvosNaTela.map(o => ({ o, d: Math.hypot(o.x - x, o.y - y) })).filter(v => v.d < 18).sort((a, b) => a.d - b.d || a.o.a.brilho - b.o.a.brilho)[0];
      escolher(perto ? perto.o.a.nome : null);
    }
    arr = null;
  });
  tela.addEventListener("pointercancel", () => (arr = null));
  tela.addEventListener("wheel", e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1 / 1.15 : 1.15); }, { passive: false });
  addEventListener("resize", () => (sujo = true));
  $("noite").addEventListener("click", () => (sujo = true));
  $("temas").addEventListener("click", () => (sujo = true));
  $("ceu-opcoes").onclick = () => { const p = $("ceu-pop"); p.hidden = !p.hidden; $("ceu-opcoes").setAttribute("aria-expanded", String(!p.hidden)); };
  $("ceu-mais").onclick = () => zoom(1 / 1.3); $("ceu-menos").onclick = () => zoom(1.3);
  const qtd = $<HTMLInputElement>("ceu-qtd"), padrao = [...OPCOES.map(id => $<HTMLInputElement>(id).defaultChecked), qtd.defaultValue] as const;
  const guardar = () => { sujo = true; try { localStorage.setItem(CHAVE, JSON.stringify({ ...Object.fromEntries(OPCOES.map(id => [id, ver(id)])), qtd: qtd.value })); } catch (e) {} };
  try { const g = JSON.parse(localStorage.getItem(CHAVE) || "{}"); for (const id of OPCOES) if (typeof g[id] === "boolean") $<HTMLInputElement>(id).checked = g[id]; if (g.qtd) qtd.value = g.qtd; } catch (e) {}
  OPCOES.forEach(id => $(id).addEventListener("change", guardar)); qtd.addEventListener("input", guardar);
  $("ceu-hora").addEventListener("input", () => { tocando = false; irPara(base + +$<HTMLInputElement>("ceu-hora").value * 60000); });
  iniciarData(); iniciarSeguido();
  $("ceu-eclipses").onclick = () => { const c = $("ceu-ecl"); c.hidden = !c.hidden; $("ceu-data").hidden = true; if (!c.hidden) listarEclipses(); };
  $("ceu-agora").onclick = () => { tocando = false; base = 0; preso = null; $("ceu-data").hidden = true; irPara(0); };
  $("ceu-tocar").onclick = () => { tocando = !tocando; passo = 0; mostrarTempo(); };
  $("ceu-padrao").onclick = () => { OPCOES.forEach((id, i) => ($<HTMLInputElement>(id).checked = padrao[i] as boolean)); qtd.value = padrao[OPCOES.length] as string; guardar(); };
  $("ceu-seguir").addEventListener("change", () => { seguir = $<HTMLInputElement>("ceu-seguir").checked; sujo = true; });
  $("ceu-busca").addEventListener("change", () => {
    const n = $<HTMLInputElement>("ceu-busca").value.trim().toLowerCase(); if (!n) return;
    const a = astros.find(x => x.nome.toLowerCase() === n) ?? astros.find(x => x.nome.toLowerCase().includes(n));
    if (a) { escolher(a.nome, true); $<HTMLInputElement>("ceu-busca").value = ""; $("ceu-achados").hidden = true; }
  });
  buscaCatalogo({
    q: $<HTMLInputElement>("ceu-busca"), lista: $("ceu-achados"), aviso: $("ceu-aviso"), servidor,
    locais: texto => {
      const n = texto.toLowerCase();
      return astros.filter(a => a.nome.toLowerCase().includes(n) && a.nome !== doCatalogo?.nome).slice(0, 5)
        .map((a): Achado => ({ nomes: [a.nome], ra: a.alvo[1], dec: a.alvo[2], maior: 0, menor: 0, det: a.info }));
    },
    escolher: (o, info) => {
      const nome = o.nomes[0];
      /* já está no mapa (pelo nome ou no mesmo lugar)? então é só selecionar */
      const ja = astros.find(a => a.nome === nome) ?? astros.find(a => !a.alvo[3] && Efem.separacao(a.alvo[1], a.alvo[2], o.ra, o.dec) < 0.03);
      if (!ja) { doCatalogo = { nome, info: info || "catálogo do ASTAP", ra: o.ra, dec: o.dec }; recalcular(); }
      escolher(ja ? ja.nome : nome, true);
      $<HTMLInputElement>("ceu-busca").value = "";
    },
  });
  $("ceu-ficha").onclick = () => { const a = astros.find(x => x.nome === escolhido); if (a) abrirFicha(a.alvo, a.nome === doCatalogo?.nome ? doCatalogo.info : ""); };
  /* o Go-To é o mesmo da aba Início, com as mesmas confirmações e travas (inclusive as do Sol) */
  $("ceu-ir").onclick = async () => {
    const a = astros.find(x => x.nome === escolhido); if (!a) return;
    await escolherAlvo(a.alvo, null, a.nome === doCatalogo?.nome ? doCatalogo.info : "");
    if (alvo === a.alvo) $("ir").click();
  };
}
