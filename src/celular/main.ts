// Orion para celular: controla a montagem pelo Wi-Fi da placa. Não tem câmera, plate solve, guiagem nem clima.
// Os comandos da placa são os mesmos do programa do PC (src/tela).
import { angulo, d2, espera, num1, sexa } from "../tela/base";
import { lua, sol, planeta, topocentrica } from "../tela/efemerides";
import { ficha, mostrarFicha, iniciarFicha } from "../tela/info";
import { desenhar, iniciarCena } from "../tela/cena";
import { cena, setSimulando } from "../tela/estado";
import { REF_HZ } from "../tela/simulacao";
import { iniciarCeuCel, mostrarCeuCel } from "./ceu";
import { ALVOS, altura, hoje, lstEsperada, type Alvo } from "./astro";
import { nativo, simulado, type Tipo, type Transporte } from "./placa";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let tempoAviso = 0;
const aviso = (t: string) => { $("aviso").textContent = t; clearTimeout(tempoAviso); if (t) tempoAviso = window.setTimeout(() => { $("aviso").textContent = ""; }, 9000); };
const guardar = (k: string, v: string) => { try { localStorage.setItem("orion-cel:" + k, v); } catch (e) { /* sem armazenamento */ } };
const ler = (k: string) => { try { return localStorage.getItem("orion-cel:" + k); } catch (e) { return null; } };
const numero = (s: string) => { const t = s.trim().replace(",", "."); const v = Number(t); return t === "" || !isFinite(v) ? null : v; };
const hmsParaHoras = (t: string) => t.split(":").reduce((a, v, i) => a + Number(v) / 60 ** i, 0);

/* ---------- janela de confirmação ---------- */
let modalAtual: ((v: boolean) => void) | null = null;
function confirmar(texto: string, rotulo = "Confirmar", exigir = ""): Promise<boolean> {
  modalAtual?.(false);
  return new Promise(res => {
    const check = $<HTMLInputElement>("modal-check"), ok = $<HTMLButtonElement>("modal-ok");
    $("modal-texto").textContent = texto; ok.textContent = rotulo;
    $("modal-exige").hidden = !exigir; $("modal-exige-texto").textContent = exigir;
    check.checked = false; ok.disabled = !!exigir; check.onchange = () => { ok.disabled = !check.checked; };
    $("modal").hidden = false;
    modalAtual = v => { $("modal").hidden = true; modalAtual = null; res(v); };
    $("modal-cancelar").focus(); /* um toque sem querer cancela, não confirma */
  });
}

/* ---------- estado ---------- */
let tr: Transporte | null = null, alvo: Alvo | null = null, sincronizado = false, taxaAtual: string | null = null, rastrearAoChegar = 0;
const tenta = (f: () => Promise<unknown>) => async () => { try { await f(); } catch (e) { aviso(e.message); } };
const cmd = (c: string, t: Tipo = "#"): Promise<string> => { if (!tr) throw new Error("Placa não conectada."); return tr.enviar(c, t); };
const local = () => { const lat = numero($<HTMLInputElement>("lat").value), lon = numero($<HTMLInputElement>("lon").value); return lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180 ? null : { lat, lon }; };

/* ---------- Parar: não espera a fila ---------- */
async function parar() {
  if (modalAtual) modalAtual(false);
  rastrearAoChegar = 0; vez++; $("prog").hidden = true; $("prog-txt").hidden = true;
  if (!tr) return;
  try { await tr.parar(); aviso("Comando de parar enviado."); } catch (e) { aviso("Falha ao parar. Desligue a energia."); }
}

/* ---------- Sincronizar data, hora e local ---------- */
const dms = (v: number, casas: number) => { const t = Math.round(Math.abs(v) * 60); return (v < 0 ? "-" : "+") + String(Math.floor(t / 60)).padStart(casas, "0") + "*" + d2(t % 60); };
const dataHoraDaPlaca = (lc: string, lh: string) => { const [mm, dd, aa] = lc.split("/").map(Number), [h, m, s] = lh.split(":").map(Number); return new Date(2000 + aa, mm - 1, dd, h, m, s); };
const duracao = (s: number) => s < 120 ? Math.round(s) + " s" : s < 7200 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h";
async function sincronizar() {
  if (!tr) return aviso("Conecte a placa ou use a simulação.");
  const l = local();
  if (!l) { abrirAba("ajustes"); return aviso("Preencha a latitude e a longitude do local (em graus; sul e oeste são negativos)."); }
  const previa = new Date(), mp = Math.abs(previa.getTimezoneOffset());
  const fuso = "UTC" + (previa.getTimezoneOffset() > 0 ? "−" : "+") + d2(Math.floor(mp / 60)) + (mp % 60 ? ":" + d2(mp % 60) : "");
  if (!await confirmar("Enviar para a placa a data e hora deste celular (" + fuso + ") e o local " + num1(l.lat, 4) + "° / " + num1(l.lon, 4) + "°?", "Sincronizar")) return;
  aviso("Enviando data, hora e local...");
  const t = new Date(), min = t.getTimezoneOffset(), m = Math.abs(min); /* hora tirada depois da confirmação */
  const r = [await cmd(":SG" + (min < 0 ? "-" : "+") + d2(Math.floor(m / 60)) + ":" + d2(m % 60) + "#", "1"),
    await cmd(":SC" + d2(t.getMonth() + 1) + "/" + d2(t.getDate()) + "/" + d2(t.getFullYear() % 100) + "#", "1")];
  await espera(250); /* algumas placas ainda respondem um texto depois do :SC# */
  r.push(await cmd(":SL" + [t.getHours(), t.getMinutes(), t.getSeconds()].map(d2).join(":") + "#", "1"));
  if (!r.every(x => x === "1")) throw new Error("A placa recusou a data, a hora ou o fuso.");
  if ((await cmd(":St" + dms(l.lat, 2) + "#", "1")) !== "1") throw new Error("A placa recusou a latitude.");
  await espera(250);
  const dif = Math.abs(dataHoraDaPlaca(await cmd(":GC#"), await cmd(":GL#")).getTime() - Date.now()) / 1000;
  if (dif > 10) throw new Error("A placa não guardou a hora certa (diferença de " + duracao(dif) + ").");
  let nota = "";
  if (tr.nome === "simulacao") await cmd(":Sg" + dms(-l.lon, 3) + "#", "1");
  else {
    /* o sinal da longitude varia entre firmwares: envia, confere a hora sideral e, se não bater, tenta o sinal contrário */
    let oeste = ler("longitude-oeste") !== "0";
    const tentar = async (o: boolean) => {
      if ((await cmd(":Sg" + dms(o ? -l.lon : l.lon, 3) + "#", "1")) !== "1") throw new Error("A placa recusou a longitude.");
      await espera(400);
      const lst = hmsParaHoras(await cmd(":GS#")), esp = lstEsperada(new Date(), l.lon); let d = Math.abs(lst - esp); d = Math.min(d, 24 - d);
      return d * 60 < 1.5; /* diferença em minutos de tempo */
    };
    if (!await tentar(oeste)) {
      if (!await tentar(!oeste)) throw new Error("A hora sideral da placa não bate com a longitude informada. Confira a longitude, a data e o fuso.");
      oeste = !oeste; nota = " O sinal da longitude foi ajustado sozinho para o que a placa espera.";
    }
    guardar("longitude-oeste", oeste ? "1" : "0");
    const latPlaca = angulo(await cmd(":Gt#"));
    if (Math.abs(latPlaca - l.lat) > 0.03) nota += " Atenção: a placa guardou latitude " + num1(latPlaca, 3) + "°.";
  }
  sincronizado = true; $("sincronizar").classList.remove("pri");
  aviso("Placa sincronizada: " + t.toLocaleString("pt-BR") + "." + nota);
}
async function exigirSync(): Promise<boolean> {
  if (sincronizado) return true;
  $("sincronizar").classList.add("pri");
  if (await confirmar("O Go-To só funciona depois de sincronizar: a placa precisa da data, hora e local certos.", "Sincronizar agora")) await sincronizar();
  return sincronizado;
}

/* ---------- alvo e Go-To ---------- */
const ERROS = ["", "abaixo do horizonte", "alto demais", "placa em espera", "montagem estacionada", "já há um movimento", "fora dos limites", "falha de hardware", "já em movimento", "erro não especificado"];
const TAXAS: Record<string, string> = { sideral: ":TQ#", lunar: ":TL#", solar: ":TS#", king: ":TK#" };
const NOME_TAXA: Record<string, string> = { sideral: "Sideral", lunar: "Lunar", solar: "Solar", king: "King" };
const modoTaxa = () => $<HTMLSelectElement>("taxasel").value;

function escolher(a: Alvo) {
  alvo = a; $("alvo-ficha").hidden = false; $("alvo-nome").textContent = a.nome; $("alvo-info").textContent = a.info || a.tipo;
  abrirAba("inicio");
}
/* botão "i": ficha do objeto com os dados do momento */
function abrirFicha(a: Alvo) {
  const l = local(), movel = a.tipo === "planeta" ? a.planeta : a.tipo === "sol" || a.tipo === "lua" ? a.tipo : undefined;
  mostrarFicha(ficha({ nome: a.nome, ra: a.ra, dec: a.dec, movel }, new Date(), { lat: l ? l.lat : null, lon: l ? l.lon : null }));
}
/* posição "de hoje" (a que a placa espera); Sol e Lua são calculados na hora, a Lua com paralaxe */
async function coordsData(a: Alvo): Promise<[number, number]> {
  if (a.tipo === "sol") { const p = sol(new Date()); return [p.ra, p.dec]; }
  if (a.tipo === "lua") { const t = topocentrica(lua(new Date()), angulo(await cmd(":Gt#")), hmsParaHoras(await cmd(":GS#"))); return [t.ra, t.dec]; }
  if (a.planeta) { const p = planeta(a.planeta); return [p.ra, p.dec]; }
  return hoje(a.ra, a.dec);
}
async function alturaPlaca(ra: number, dec: number) { return altura(ra, dec, angulo(await cmd(":Gt#")), hmsParaHoras(await cmd(":GS#"))); }
let destino: { ra: number; dec: number } | null = null;
async function definirAlvo() {
  const [ra, dec] = await coordsData(alvo!);
  const ok1 = await cmd(":Sr" + sexa(ra) + "#", "1"), g = sexa(dec).split(":");
  const ok2 = await cmd(":Sd" + (dec < 0 ? "-" : "+") + g[0] + "*" + g[1] + ":" + g[2] + "#", "1");
  if (ok1 !== "1" || ok2 !== "1") throw new Error("A placa não aceitou as coordenadas.");
  destino = { ra, dec };
}
async function ajustarTaxa(a: Alvo) {
  const q = modoTaxa() !== "auto" ? modoTaxa() : a.tipo === "lua" ? "lunar" : a.tipo === "sol" ? "solar" : "sideral";
  if (taxaAtual === q) return;
  await cmd(TAXAS[q], ""); taxaAtual = q;
}
async function ir() {
  if (!alvo) return aviso("Escolha um alvo na aba Céu.");
  if (!tr) return aviso("Conecte a placa ou use a simulação.");
  if (!await exigirSync()) return;
  const a = alvo, ehSol = a.tipo === "sol";
  if (a.tipo === "sol" || a.tipo === "lua" || a.tipo === "planeta") { const [ra, dec] = await coordsData(a), h = await alturaPlaca(ra, dec); if (h < 0) return aviso((ehSol ? "O Sol" : a.tipo === "lua" ? "A Lua" : a.nome) + " está abaixo do horizonte agora."); }
  const texto = ehSol ? "Apontar para o SOL? A luz do Sol sem filtro causa cegueira. Só continue com filtro solar certificado no telescópio, na luneta guia e no buscador." : "Apontar para " + a.nome + "?";
  const exige = ehSol ? "Confirmo que o telescópio, a luneta guia e o buscador têm filtro solar certificado, bem fixo, e que estou ao lado do telescópio." : "";
  if (!await confirmar(texto, ehSol ? "Apontar ao Sol" : "Apontar", exige)) return;
  await definirAlvo();
  const r = await cmd(":MS#", "1");
  if (r === "0") { await ajustarTaxa(a); rastrearAoChegar = Date.now(); marcarMovimento(); acompanharGoto(); }
  aviso(r === "0" ? "Indo para " + a.nome + "." : "Não foi: " + (ERROS[+r] || r) + ".");
}

/* barra de progresso: compara a posição da placa com o destino enviado */
let vez = 0;
const tempo = (s: number) => s < 60 ? Math.max(1, Math.round(s)) + " s" : Math.floor(s / 60) + " min " + Math.round(s % 60) + " s";
async function falta() {
  const ra = angulo(await cmd(":GR#")), dec = angulo(await cmd(":GD#"));
  return Math.max(Math.abs(((((ra - destino!.ra + 12) % 24) + 24) % 24) - 12) * 15, Math.abs(dec - destino!.dec));
}
function mostrarProgresso(f: number, texto: string) {
  $("prog").hidden = false; $("prog-txt").hidden = false;
  ($("prog").firstElementChild as HTMLElement).style.width = Math.round(f * 100) + "%";
  $("prog-txt").textContent = Math.round(f * 100) + "% · " + texto;
}
async function acompanharGoto() {
  if (!destino) return;
  const minha = ++vez, t0 = Date.now();
  const fim = () => { if (minha === vez) { $("prog").hidden = true; $("prog-txt").hidden = true; } };
  try {
    const total = Math.max(0.01, await falta()); let f = 0;
    mostrarProgresso(0, "calculando o tempo...");
    for (;;) {
      await espera(500); if (minha !== vez) return;
      const parado = (await cmd(":GU#")).includes("N") && Date.now() - t0 > 1500, resta = await falta();
      if (minha !== vez) return;
      if (parado) { mostrarProgresso(resta < 1 ? 1 : f, resta < 1 ? "chegou" : "parou antes de chegar"); await espera(3000); return fim(); }
      f = Math.max(f, Math.min(0.99, 1 - resta / total));
      const s = (Date.now() - t0) / 1000, andou = total - resta;
      mostrarProgresso(f, s > 1.5 && andou > 0.05 ? "faltam cerca de " + tempo(resta * s / andou) : "calculando o tempo...");
    }
  } catch (e) { fim(); }
}

/* ---------- setas: segurar para mover, soltou, parou ---------- */
const VEL = ["2", "5", "6", "7"]; let vel = 0;
function segurar(b: HTMLElement, d: string) {
  let ativo = false;
  const solta = async () => {
    if (!ativo) return; ativo = false;
    try { await tr!.parar(); cmd(":Q" + d + "#", "").catch(() => {}); } catch (x) { aviso("Falha ao parar. Desligue a energia."); } /* o :Q na fila cobre um :M que ainda não saiu */
  };
  b.addEventListener("pointerdown", async e => {
    if (e.button !== 0) return;
    if (!tr) return aviso("Conecte a placa ou use a simulação.");
    ativo = true; marcarMovimento(); b.setPointerCapture(e.pointerId);
    try { await cmd(":R" + VEL[vel] + "#", ""); if (!ativo) return; await cmd(":M" + d + "#", ""); } catch (x) { aviso(x.message); }
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => b.addEventListener(ev, solta));
  b.addEventListener("contextmenu", e => e.preventDefault());
  addEventListener("blur", solta); document.addEventListener("visibilitychange", () => { if (document.hidden) solta(); }); addEventListener("pagehide", solta);
}
function aplicarVel(v: number) { vel = v; document.querySelectorAll<HTMLButtonElement>("[data-vel]").forEach(b => b.classList.toggle("on", b.dataset.vel === String(v))); guardar("vel", String(v)); }

/* ---------- leitura periódica da placa ---------- */
let lendo = false, lendoRapido = false, movendoAte = 0, ultimaPosicao = "";
/* enquanto a montagem se mexe, a posição é lida várias vezes por segundo (o telescópio na tela anda contínuo) */
const marcarMovimento = () => { movendoAte = Date.now() + 2000; };
async function lerPosicao() {
  const alt = await cmd(":GA#"), az = await cmd(":GZ#"), lado = await cmd(":Gm#");
  cena.alt = angulo(alt); cena.az = angulo(az); cena.lado = lado; /* tudo junto, para o desenho nunca ver uma posição pela metade */
  if (alt + az + lado !== ultimaPosicao) { if (ultimaPosicao) marcarMovimento(); ultimaPosicao = alt + az + lado; }
}
function mostrarTaxa(u: string, gt: string) {
  taxaAtual = u.includes("(") ? "lunar" : u.includes("O") ? "solar" : u.includes("k") ? "king" : "sideral"; /* a placa é quem manda */
  const v = parseFloat(gt), rastr = !u.includes("n");
  if (!rastr || !(v > 0)) { $("p-taxa").textContent = "Desligado"; return; }
  const esp = REF_HZ[taxaAtual];
  $("p-taxa").textContent = NOME_TAXA[taxaAtual] + " · " + v.toFixed(3).replace(".", ",") + " Hz" + (Math.abs(v - esp) <= 0.3 ? "" : " ⚠ esperado ≈" + esp.toFixed(3).replace(".", ","));
}
let contaTaxa = 0;
async function ler1s() {
  if (lendo || !tr) return; lendo = true;
  try {
    await lerPosicao();
    $("p-ra").textContent = await cmd(":GR#"); $("p-dec").textContent = (await cmd(":GD#")).replace("*", "°");
    const u = await cmd(":GU#"), rastreando = !u.includes("n");
    if (!u.includes("N")) marcarMovimento();
    cena.altaz = u.includes("A"); cena.casa = u.includes("H");
    if (++contaTaxa % 5 === 1) mostrarTaxa(u, rastreando ? await cmd(":GT#") : "0"); /* a cada 5 s lê a taxa de rastreio real e confere */
    /* Go-To pedido e a montagem já parou: liga o rastreio (a placa pode ou não ligar sozinha) */
    if (rastrearAoChegar && Date.now() - rastrearAoChegar > 1500 && u.includes("N")) {
      rastrearAoChegar = 0;
      if (u.includes("n") && (await cmd(":Te#", "1")) === "1") aviso("Chegou ao alvo. Rastreio ligado.");
    }
    $("unpark").hidden = !u.includes("P"); /* Liberar só aparece quando a placa diz que está estacionada */
    $("estado").textContent = u.includes("h") ? "Indo ao home" : u.includes("I") ? "Estacionando" : !u.includes("N") ? "Indo ao alvo" : u.includes("P") ? "Estacionado" : rastreando ? "Rastreando" : "Parado";
  } catch (e) { aviso(e.message); }
  lendo = false;
}

/* ---------- conexão ---------- */
async function ligar(t: Transporte, host = "", porta = 0) {
  aviso("Conectando...");
  try {
    await t.conectar(host, porta); tr = t; sincronizado = false; taxaAtual = null; contaTaxa = 0;
    setSimulando(t.nome === "simulacao"); /* na simulação os eixos do desenho vêm da própria simulação */
    const nome = await cmd(":GVP#");
    cena.lat = angulo(await cmd(":Gt#"));
    $("modo").textContent = (t.nome === "simulacao" ? "Simulação: " : "Conectado: ") + nome;
    $("conectar").textContent = "Desconectar"; $("sincronizar").classList.add("pri");
    aviso(t.nome === "simulacao" ? "" : "Conectado. Teste as setas em 1× primeiro.");
    ler1s();
  } catch (e) { tr = null; aviso(e.message); }
}
async function conectarWifi() {
  if (tr) { if (await confirmar("Desconectar da placa? O telescópio para e a tela recarrega.", "Desconectar")) { await parar().catch(() => {}); location.reload(); } return; }
  const t = nativo();
  if (!t) return aviso("A conexão com a placa só funciona no app Android.");
  const porta = Number($<HTMLInputElement>("porta").value);
  guardar("ip", $<HTMLInputElement>("ip").value); guardar("porta", String(porta));
  await ligar(t, $<HTMLInputElement>("ip").value.trim(), porta);
}

/* ---------- lista de alvos (aba Céu) ---------- */
function posicaoLocal(a: Alvo, l: { lat: number; lon: number }): [number, number] {
  const lst = lstEsperada(new Date(), l.lon);
  if (a.tipo === "sol") { const p = sol(new Date()); return [p.ra, p.dec]; }
  if (a.tipo === "lua") { const t = topocentrica(lua(new Date()), l.lat, lst); return [t.ra, t.dec]; }
  if (a.planeta) { const p = planeta(a.planeta); return [p.ra, p.dec]; }
  return hoje(a.ra, a.dec);
}
function desenharAlvos() {
  const l = local(), q = $<HTMLInputElement>("busca").value.trim().toLowerCase(), soAcima = $<HTMLInputElement>("so-acima").checked && !!l;
  const linhas = ALVOS.filter(a => !q || a.nome.toLowerCase().includes(q) || a.info.toLowerCase().includes(q)).map(a => {
    let h: number | null = null;
    if (l) { const [ra, dec] = posicaoLocal(a, l); h = altura(ra, dec, l.lat, lstEsperada(new Date(), l.lon)); }
    return { a, h };
  }).filter(x => !soAcima || x.h! >= 0);
  linhas.sort((x, y) => l ? y.h! - x.h! : x.a.nome.localeCompare(y.a.nome, "pt-BR", { numeric: true }));
  const ul = $("lista-alvos"); ul.textContent = "";
  for (const { a, h } of linhas.slice(0, 150)) {
    const li = document.createElement("li"), b = document.createElement("button");
    if (h !== null && h < 0) li.className = "baixo";
    b.innerHTML = `<div><span></span><small></small></div><em></em>`;
    b.querySelector("span")!.textContent = a.nome; b.querySelector("small")!.textContent = a.info;
    b.querySelector("em")!.textContent = h === null ? "" : (h >= 0 ? "↑ " : "↓ ") + Math.round(Math.abs(h)) + "°";
    b.onclick = () => escolher(a);
    const i = document.createElement("button"); i.type = "button"; i.className = "info-btn"; i.textContent = "i";
    i.setAttribute("aria-label", "Informações de " + a.nome); i.onclick = () => abrirFicha(a);
    li.append(b, i); ul.append(li);
  }
}

/* ---------- abas e ajustes ---------- */
function abrirAba(nome: string) {
  document.querySelectorAll<HTMLElement>(".aba").forEach(s => s.classList.toggle("on", s.id === "aba-" + nome));
  document.querySelectorAll<HTMLButtonElement>("#abas button").forEach(b => b.classList.toggle("on", b.dataset.aba === nome));
  document.body.classList.toggle("inicio", nome === "inicio");
  const destino = nome === "inicio" ? $("palco") : document.body; /* a mensagem fica no telescópio (Início) ou no rodapé (outras abas) */
  if ($("aviso").parentElement !== destino) destino.append($("aviso"));
  if (nome === "ceu") desenharAlvos();
  $("corpo").scrollTop = 0;
  verCeu(vistaCeu); /* o mapa só desenha quando está à mostra */
}

let vistaCeu = "mapa";
function verCeu(qual: string) {
  vistaCeu = qual;
  document.querySelectorAll<HTMLButtonElement>("#ceu-modos button").forEach(b => b.classList.toggle("on", b.dataset.ver === qual));
  $("ceu-mapa").hidden = qual !== "mapa"; $("ceu-lista").hidden = qual !== "lista";
  $("aba-ceu").classList.toggle("mapa", qual === "mapa");
  mostrarCeuCel(qual === "mapa" && $("aba-ceu").classList.contains("on"));
}
function iniciar() {
  $("palco").append($("aviso")); /* o app abre no Início */
  for (const k of ["ip", "porta", "lat", "lon"]) { const v = ler(k); if (v) $<HTMLInputElement>(k).value = v; }
  const t = ler("taxa"); if (t && [...$<HTMLSelectElement>("taxasel").options].some(o => o.value === t)) $<HTMLSelectElement>("taxasel").value = t;
  if (ler("noite") === "1") document.body.classList.add("noite");
  aplicarVel(Math.min(3, Math.max(0, Number(ler("vel")) || 0)));
  /* local: digitado (com o botão ± porque o teclado numérico do celular não tem o menos) ou pelo GPS */
  const mudouLocal = (k: string) => { guardar(k, $<HTMLInputElement>(k).value); sincronizado = false; };
  for (const k of ["lat", "lon"]) $<HTMLInputElement>(k).addEventListener("change", () => { guardar("gps", "0"); mudouLocal(k); });
  document.querySelectorAll<HTMLButtonElement>("[data-sinal]").forEach(b => b.onclick = () => {
    const e = $<HTMLInputElement>(b.dataset.sinal!), v = e.value.trim();
    e.value = v.startsWith("-") ? v.slice(1) : "-" + v;
    e.dispatchEvent(new Event("change"));
  });
  const localizar = (pedido: boolean) => {
    if (!navigator.geolocation) { if (pedido) aviso("Este aparelho não informa a localização."); return; }
    if (pedido) aviso("Procurando a localização...");
    navigator.geolocation.getCurrentPosition(p => {
      const antes = local(), lat = p.coords.latitude, lon = p.coords.longitude;
      if (antes && Math.abs(antes.lat - lat) < 0.01 && Math.abs(antes.lon - lon) < 0.01) { if (pedido) aviso("Local atualizado."); guardar("gps", "1"); return; }
      for (const [k, v] of [["lat", lat], ["lon", lon]] as const) { $<HTMLInputElement>(k).value = v.toFixed(4).replace(".", ","); mudouLocal(k); }
      guardar("gps", "1"); aviso("Local preenchido pela localização do celular.");
    }, e => { if (pedido) aviso(e.code === 1 ? "Permita o acesso à localização nas configurações do celular." : "Não consegui a localização. Ligue o GPS e tente de novo."); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 600000 });
  };
  $("gps").onclick = () => localizar(true);
  /* ao abrir: puxa sozinho se ainda não há local, ou se o último veio do GPS (o telescópio pode ter mudado de lugar) */
  if (!local() || ler("gps") === "1") localizar(false);

  document.querySelectorAll<HTMLButtonElement>("#abas button").forEach(b => b.onclick = () => abrirAba(b.dataset.aba!));
  iniciarCeuCel({ local, escolher, mira: () => (tr ? { alt: cena.alt, az: cena.az } : null) });
  document.querySelectorAll<HTMLButtonElement>("#ceu-modos button").forEach(b => b.onclick = () => verCeu(b.dataset.ver!));
  document.querySelectorAll<HTMLButtonElement>("[data-vel]").forEach(b => b.onclick = () => aplicarVel(+b.dataset.vel!));
  document.querySelectorAll<HTMLButtonElement>("[data-dir]").forEach(b => segurar(b, b.dataset.dir!));
  $("parar").onclick = parar;
  iniciarFicha();
  $("alvo-ficha").onclick = () => { if (alvo) abrirFicha(alvo); };
  $("sincronizar").onclick = tenta(sincronizar);
  $("aviso-sync").onclick = tenta(sincronizar);
  setInterval(() => { $("aviso-sync").hidden = !tr || sincronizado; }, 400); /* faixa no topo enquanto há uma conexão sem sincronizar */
  $("ir").onclick = tenta(ir);
  $("busca").oninput = desenharAlvos; $("so-acima").onchange = desenharAlvos;
  $("conectar").onclick = tenta(conectarWifi);
  $("simular").onclick = tenta(async () => { if (!tr) await ligar(simulado()); });
  $("noite").onclick = () => { document.body.classList.toggle("noite"); guardar("noite", document.body.classList.contains("noite") ? "1" : "0"); };
  $("home").onclick = tenta(async () => { if (!tr) return aviso("Conecte a placa ou use a simulação."); if (await confirmar("Mover para o home?", "Mover")) { await cmd(":hC#", ""); aviso("Home solicitado."); } });
  $("unpark").onclick = tenta(async () => { aviso((await cmd(":hR#", "1")) === "1" ? "Montagem liberada." : "A placa recusou o comando."); });
  $("sync").onclick = tenta(async () => {
    if (!tr) return aviso("Conecte a placa ou use a simulação.");
    if (!alvo) return aviso("Escolha o objeto que está centralizado.");
    if (alvo.tipo === "lua" || alvo.tipo === "sol" || alvo.tipo === "planeta") return aviso("Para sincronizar, use uma estrela ou objeto fixo (não " + (alvo.tipo === "planeta" ? "um planeta" : "a Lua nem o Sol") + ").");
    if (!await confirmar(alvo.nome + " está no centro da imagem? O Sync corrige a posição da montagem.", "Sincronizar")) return;
    await definirAlvo(); await cmd(":CS#", ""); aviso("Sync enviado.");
  });
  $("taxasel").onchange = tenta(async () => {
    guardar("taxa", modoTaxa());
    if (!tr) return;
    if (modoTaxa() === "auto") return aviso(alvo ? "Rastreio automático: segue o alvo." : "Rastreio automático: segue o alvo que você escolher.");
    await cmd(TAXAS[modoTaxa()], ""); taxaAtual = modoTaxa(); aviso("Rastreio " + NOME_TAXA[modoTaxa()].toLowerCase() + " pedido à placa.");
  });
  /* velocidade do Go-To (só muda a velocidade das viagens; não move nada) */
  $("gotovel").onchange = tenta(async () => {
    const v = $<HTMLSelectElement>("gotovel").value;
    if (!v) return;
    if (!tr) { $<HTMLSelectElement>("gotovel").value = ""; return aviso("Conecte a placa ou use a simulação."); }
    await cmd(":SX93," + v + "#", ""); aviso("Velocidade do Go-To ajustada.");
  });
  setInterval(ler1s, 1000);
  setInterval(async () => { /* leitura rápida só enquanto algo se move */
    if (lendoRapido || !tr || Date.now() > movendoAte) return; lendoRapido = true;
    try { await lerPosicao(); } catch (e) { /* a leitura de 1 s avisa se houver erro */ }
    lendoRapido = false;
  }, 250);
  cena.zoom = 0.85; /* a tela é pequena: afasta um pouco para o telescópio e o compasso caberem */
  iniciarCena(); desenhar();
  (window as any).__celular = { escolher, alvos: ALVOS, estado: () => ({ conectado: !!tr, sincronizado, alvo: alvo?.nome ?? null }) }; /* ganchos dos testes */
}
$("modal-ok").onclick = () => modalAtual?.(true);
$("modal-cancelar").onclick = () => modalAtual?.(false);
$("modal").addEventListener("click", e => { if (e.target === $("modal")) modalAtual?.(false); });
iniciar();
