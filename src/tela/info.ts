// Ficha do objeto (botão "i"): monta os dados na hora, sem internet, e mostra numa janela. Usada no PC e no celular.
import * as Efem from "./efemerides";
import { CEU_PROFUNDO, ESTRELAS_INFO } from "./info-dados";
import { ESTRELAS, OBJETOS } from "./ceu-dados";

const R = Math.PI / 180, UA_KM = 149597870.7, RAIO_TERRA = 6378.14;
export type Movel = "sol" | "lua" | Efem.Planeta;
/** ra em horas e dec em graus, J2000 (ignorados quando o objeto se move) */
export type Objeto = { nome: string; ra: number; dec: number; movel?: Movel; extra?: string };
export type Local = { lat: number | null; lon: number | null };
export type Ficha = { titulo: string; tipo: string; linhas: [string, string][]; texto: string; nota: string };

/* ---------- formatação ---------- */
const num = (v: number, c = 0) => v.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
const anosLuz = (a: number) => a >= 1e6 ? num(a / 1e6, a < 1e7 ? 1 : 0) + " milhões de anos-luz" : num(a, a < 100 ? 1 : 0) + " anos-luz";
const tempoLuz = (s: number) => s < 90 ? num(s, 1) + " segundos" : s < 5400 ? Math.floor(s / 60) + " min " + Math.round(s % 60) + " s" : Math.floor(s / 3600) + " h " + Math.round(s % 3600 / 60) + " min";
const angulo = (seg: number) => seg >= 120 ? num(seg / 60, 1) + "′" : num(seg, 1) + "″";
const distKm = (km: number) => km >= 1e9 ? num(km / 1e9, 2) + " bilhões de km" : km >= 1e6 ? num(km / 1e6, 1) + " milhões de km" : num(Math.round(km / 100) * 100) + " km";
const hora = (t: Date, agora: Date) => {
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), d = Math.round((dia(t) - dia(agora)) / 86400000);
  return (d === 0 ? "hoje" : d === 1 ? "amanhã" : t.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })) + " " + t.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
const data = (t: Date) => t.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/* ---------- céu do observador ---------- */
const lst = (t: Date, lon: number) => ((((18.697374558 + 24.06570982441908 * (t.getTime() / 86400000 + 2440587.5 - 2451545) + lon / 15) % 24) + 24) % 24);
function altitude(ra: number, dec: number, lat: number, t: Date, lon: number) {
  const H = (lst(t, lon) - ra) * 15 * R;
  return Math.asin(Math.sin(lat * R) * Math.sin(dec * R) + Math.cos(lat * R) * Math.cos(dec * R) * Math.cos(H)) / R;
}
/** J2000 -> data de hoje (precessão aproximada) */
function deHoje(ra: number, dec: number, t: Date): [number, number] {
  const anos = (t.getTime() - Date.UTC(2000, 0, 1, 12)) / 31557600000;
  return [(ra + (3.075 + 1.336 * Math.sin(ra * 15 * R) * Math.tan(dec * R)) * anos / 3600 + 24) % 24, dec + 20.04 * Math.cos(ra * 15 * R) * anos / 3600];
}
function posicao(o: Objeto, t: Date, l: Local): [number, number] {
  if (o.movel === "sol") { const p = Efem.sol(t); return [p.ra, p.dec]; }
  if (o.movel === "lua") {
    const p = Efem.lua(t);
    if (l.lat === null || l.lon === null) return [p.ra, p.dec];
    const q = Efem.topocentrica(p, l.lat, lst(t, l.lon)); return [q.ra, q.dec];
  }
  if (o.movel) { const p = Efem.planeta(o.movel, t); return [p.ra, p.dec]; }
  return deHoje(o.ra, o.dec, t);
}
/** altura agora, próximo nascer e ocaso e a passagem mais alta nas próximas 24 h */
export function visibilidade(o: Objeto, agora: Date, l: Local): [string, string][] {
  if (l.lat === null || l.lon === null) return [["No seu céu", "preencha latitude e longitude para ver os horários"]];
  const { lat, lon } = l as { lat: number; lon: number };
  const h0 = o.movel === "sol" || o.movel === "lua" ? -0.833 : -0.567; /* refração (e o raio do disco no Sol e na Lua) */
  const alt = (t: Date) => altitude(...posicao(o, t, l), lat, t, lon);
  const passo = 600000, linhas: [string, string][] = [];
  let antes = alt(agora), max = antes, quando = agora, nasce: Date | null = null, poe: Date | null = null;
  linhas.push(["Altura agora", antes > h0 ? num(Math.max(0, antes)) + "° acima do horizonte" : "abaixo do horizonte"]);
  for (let i = 1; i <= 144; i++) {
    const t = new Date(agora.getTime() + i * passo), a = alt(t);
    const cruzou = () => new Date(t.getTime() - passo * (a - h0) / (a - antes));
    if (antes <= h0 && a > h0 && !nasce) nasce = cruzou();
    if (antes > h0 && a <= h0 && !poe) poe = cruzou();
    if (a > max) { max = a; quando = t; }
    antes = a;
  }
  if (nasce) linhas.push(["Nasce", hora(nasce, agora)]);
  if (poe) linhas.push(["Se põe", hora(poe, agora)]);
  if (!nasce && !poe) linhas.push(["Nas próximas 24 h", max > h0 ? "não se põe" : "não aparece no seu local"]);
  if (max > h0) linhas.push(["Mais alto", num(max) + "° " + (quando === agora ? "agora" : hora(quando, agora))]);
  return linhas;
}

/* ---------- Lua ---------- */
/** quanto a Lua está à frente do Sol, em graus (0 = nova, 180 = cheia) */
const elongacaoLua = (t: Date) => ((Efem.lua(t).lon - Efem.sol(t).lon) % 360 + 360) % 360;
function proximaFase(alvo: number, agora: Date): Date {
  const falta = (t: Date) => ((elongacaoLua(t) - alvo) % 360 + 540) % 360 - 180;
  const passo = 6 * 3600000;
  let a = agora.getTime(), fa = falta(agora);
  for (let i = 0; i < 130; i++) {
    const b = a + passo, fb = falta(new Date(b));
    if (fa < 0 && fb >= 0) {
      let ini = a, fim = b;
      for (let k = 0; k < 20; k++) { const m = (ini + fim) / 2; if (falta(new Date(m)) < 0) ini = m; else fim = m; }
      return new Date(fim);
    }
    a = b; fa = fb;
  }
  return new Date(a);
}
function nomeFase(e: number) {
  return ["Lua nova", "Crescente", "Quarto crescente", "Crescente gibosa", "Lua cheia", "Minguante gibosa", "Quarto minguante", "Minguante"][Math.floor(((e + 22.5) % 360) / 45)];
}

/* ---------- planetas ---------- */
type Fixo = { tipo: string; diametro: number; disco: number; dia: string; ano: string; luas: string; texto: string };
/* disco = diâmetro aparente em segundos de arco a 1 UA */
const PLANETA: Record<Efem.Planeta, Fixo> = {
  mercurio: { tipo: "Planeta rochoso", diametro: 4879, disco: 6.74, dia: "59 dias terrestres", ano: "88 dias", luas: "nenhuma", texto: "O menor planeta e o mais próximo do Sol. Só aparece perto do horizonte, no começo ou no fim da noite. Cuidado: ele fica sempre perto do Sol." },
  venus: { tipo: "Planeta rochoso", diametro: 12104, disco: 16.92, dia: "243 dias terrestres, girando ao contrário", ano: "225 dias", luas: "nenhuma", texto: "O objeto mais brilhante do céu depois do Sol e da Lua. Coberto por nuvens densas, mostra fases como a Lua." },
  marte: { tipo: "Planeta rochoso", diametro: 6779, disco: 9.36, dia: "24 h 37 min", ano: "687 dias", luas: "2 (Fobos e Deimos)", texto: "O Planeta Vermelho. Perto da oposição dá para ver calotas polares e manchas escuras na superfície." },
  jupiter: { tipo: "Planeta gigante gasoso", diametro: 139820, disco: 196.94, dia: "9 h 56 min", ano: "11,9 anos", luas: "mais de 90 (4 grandes: Io, Europa, Ganimedes e Calisto)", texto: "O maior planeta. Mesmo um telescópio pequeno mostra as faixas de nuvens e as quatro luas de Galileu." },
  saturno: { tipo: "Planeta gigante gasoso", diametro: 116460, disco: 165.6, dia: "10 h 34 min", ano: "29,4 anos", luas: "mais de 270 (a maior é Titã)", texto: "Famoso pelos anéis, feitos de blocos de gelo e rocha. A divisão de Cassini aparece em noites estáveis." },
  urano: { tipo: "Planeta gigante de gelo", diametro: 50724, disco: 65.8, dia: "17 h 14 min", ano: "84 anos", luas: "mais de 25", texto: "Gira quase deitado. No telescópio é um disquinho azul-esverdeado." },
  netuno: { tipo: "Planeta gigante de gelo", diametro: 49244, disco: 62.2, dia: "16 h 6 min", ano: "165 anos", luas: "16", texto: "O planeta mais distante, com os ventos mais fortes do Sistema Solar. Aparece como um ponto azulado." },
};

/* ---------- objetos fixos ---------- */
const tabela = (t: string) => new Map(t.trim().split("\n").map(l => { const [chave, ...r] = l.split("|"); return [chave, r] as const; }));
const PROFUNDO = tabela(CEU_PROFUNDO), ESTRELA = tabela(ESTRELAS_INFO);
/** distância em graus (AR em horas) */
const perto = (o: Objeto, raGraus: number, dec: number) => Efem.separacao(o.ra, o.dec, raGraus / 15, dec);
function maisPerto<T>(lista: T[], d: (x: T) => number, limite: number): T | undefined {
  let melhor: T | undefined, m = limite;
  for (const x of lista) { const v = d(x); if (v <= m) { m = v; melhor = x; } }
  return melhor;
}
/** acha a ficha de céu profundo pelo nome (M31, "M 31") ou, se não der, pela posição */
function chaveProfundo(o: Objeto): string | undefined {
  const m = o.nome.match(/^M ?(\d{1,3})(?!\d)/i);
  if (m && PROFUNDO.has("M" + m[1])) return "M" + m[1];
  return maisPerto(OBJETOS.filter(x => PROFUNDO.has(x[2])), x => perto(o, x[0], x[1]), 0.12)?.[2];
}

export function ficha(o: Objeto, agora: Date, l: Local): Ficha {
  const vis = () => visibilidade(o, agora, l);
  if (o.movel === "lua") {
    const p = Efem.lua(agora), km = p.dist * RAIO_TERRA, e = elongacaoLua(agora);
    return {
      titulo: "Lua", tipo: "Satélite natural da Terra", texto: "Seu diâmetro é de 3.474 km, cerca de um quarto do da Terra. Mostra sempre a mesma face e se afasta uns 3,8 cm por ano. O melhor relevo aparece junto à linha entre o dia e a noite.",
      linhas: [["Distância agora", distKm(km)], ["A luz leva", tempoLuz(km / 299792.458)], ["Fase", nomeFase(e) + ", " + Math.round(Efem.fase(agora).iluminada * 100) + "% iluminada"],
        ["Idade da lunação", num(e / 360 * 29.53, 1) + " dias"], ["Tamanho no céu", angulo(2 * Math.asin(1737.4 / km) / R * 3600)],
        ["Próxima cheia", data(proximaFase(180, agora))], ["Próxima nova", data(proximaFase(0, agora))], ...vis()],
      nota: "Calculado sem internet; a distância pode diferir em algumas centenas de km.",
    };
  }
  if (o.movel === "sol") {
    const p = Efem.sol(agora), km = p.dist * UA_KM;
    return {
      titulo: "Sol", tipo: "Estrela anã amarela (classe G2)", texto: "Tem 1,39 milhão de km de diâmetro (109 Terras lado a lado) e 99,8% da massa do Sistema Solar. A superfície está a cerca de 5.500 °C e o núcleo a 15 milhões de °C. NUNCA observe sem filtro solar certificado.",
      linhas: [["Distância agora", distKm(km)], ["A luz leva", tempoLuz(p.dist * 499.005)], ["Tamanho no céu", angulo(1919.26 / p.dist)], ["Magnitude", "−26,7"], ["Idade", "cerca de 4,6 bilhões de anos"], ...vis()],
      nota: "Calculado sem internet.",
    };
  }
  if (o.movel) {
    const f = PLANETA[o.movel], p = Efem.planeta(o.movel, agora);
    const linhas: [string, string][] = [["Distância da Terra", distKm(p.dist * UA_KM)], ["Distância do Sol", distKm(p.dsol * UA_KM)], ["A luz leva", tempoLuz(p.dist * 499.005)],
      ["Magnitude", num(p.mag, 1).replace("-", "−")], ["Tamanho no céu", angulo(f.disco / p.dist)], ["Iluminado", Math.round(p.iluminada * 100) + "%"], ["Afastamento do Sol", num(p.elongacao) + "°"]];
    if (o.movel === "saturno") linhas.push(["Abertura dos anéis", num(Efem.aneis(agora), 1) + "°"]);
    linhas.push(["Diâmetro", num(f.diametro) + " km"], ["Um dia dura", f.dia], ["Um ano dura", f.ano], ["Luas", f.luas], ...vis());
    return { titulo: Efem.NOME_PLANETA[o.movel], tipo: f.tipo, linhas, texto: f.texto, nota: "Posição e distância calculadas sem internet (erro de poucos minutos de arco)." };
  }

  const coords: [string, string][] = [];
  const estrela = maisPerto(ESTRELAS.filter(e => typeof e[4] === "string"), e => perto(o, e[0] as number, e[1] as number), 0.08);
  const chave = chaveProfundo(o);
  if (estrela && !chave) {
    const nome = estrela[4] as string, d = ESTRELA.get(nome), mag = ["Magnitude", num(estrela[2] as number, 1).replace("-", "−")] as [string, string];
    if (d) {
      const al = Number(d[0].replace(",", "."));
      return { titulo: nome, tipo: "Estrela · " + d[1], texto: d[3], linhas: [["Distância", anosLuz(al)], ["A luz que chega saiu há", num(al, al < 100 ? 1 : 0) + " anos"], mag, ["Classe espectral", d[2]], ...vis()], nota: "Distâncias aproximadas." };
    }
    return { titulo: nome, tipo: "Estrela", texto: "", linhas: [mag, ...coords, ...vis()], nota: "Ainda não há ficha detalhada desta estrela." };
  }
  if (chave) {
    const [tipo, constelacao, dist, mag, texto] = PROFUNDO.get(chave)!, al = Number(dist);
    const apelido = OBJETOS.find(x => x[2] === chave)?.[4];
    const linhas: [string, string][] = [["Constelação", constelacao], ["Distância", anosLuz(al)], ["A luz que chega saiu há", al >= 1e6 ? num(al / 1e6, al < 1e7 ? 1 : 0) + " milhões de anos" : num(al) + " anos"], ["Magnitude", mag]];
    if (o.extra) linhas.push(["No catálogo", o.extra]);
    return { titulo: apelido ? chave + " · " + apelido : chave, tipo, texto, linhas: [...linhas, ...vis()], nota: "Distância e magnitude aproximadas; variam conforme a fonte." };
  }
  const [ra, dec] = deHoje(o.ra, o.dec, agora), hm = Math.round(ra * 60), dm = Math.round(Math.abs(dec) * 60);
  if (o.extra) coords.push(["No catálogo", o.extra]);
  coords.push(["AR (hoje)", Math.floor(hm / 60) % 24 + "h " + hm % 60 + "m"], ["Dec (hoje)", (dec < 0 ? "−" : "+") + Math.floor(dm / 60) + "° " + dm % 60 + "′"]);
  return { titulo: o.nome, tipo: "Objeto do catálogo ou coordenadas", texto: "", linhas: [...coords, ...vis()], nota: "Ainda não há dados de distância para este objeto." };
}

/* ---------- janela ---------- */
const el = (id: string) => document.getElementById(id)!;
export function fecharFicha() { el("ficha").hidden = true; }
export function mostrarFicha(f: Ficha) {
  el("ficha-titulo").textContent = f.titulo; el("ficha-tipo").textContent = f.tipo;
  const dados = el("ficha-dados"); dados.textContent = "";
  for (const [rotulo, valor] of f.linhas) {
    const a = document.createElement("span"), b = document.createElement("b");
    a.textContent = rotulo; b.textContent = valor; dados.append(a, b);
  }
  el("ficha-texto").textContent = f.texto; el("ficha-nota").textContent = f.nota;
  el("ficha").hidden = false; el("ficha-fechar").focus({ preventScroll: true });
  (el("ficha").firstElementChild as HTMLElement).scrollTop = 0; /* sempre abre no começo */
}
export function iniciarFicha() {
  el("ficha-fechar").onclick = fecharFicha;
  el("ficha").addEventListener("click", e => { if (e.target === el("ficha")) fecharFicha(); });
  addEventListener("keydown", e => { if (e.key === "Escape") fecharFicha(); });
}
