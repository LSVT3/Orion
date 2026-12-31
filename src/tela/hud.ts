/* Faixa "Lua e clima" sobre o telescópio, na aba Início: a fase da Lua de agora (o clima é preenchido por clima.ts). */
import { $ } from "./base";
import { agora } from "./coordenadas";
import { campoT } from "./equipamento";
import { fase } from "./efemerides";

function nomeDaFase(i: number, cres: boolean) {
  if (i < 0.03) return "Lua nova";
  if (i > 0.97) return "Lua cheia";
  if (Math.abs(i - 0.5) < 0.06) return cres ? "Quarto crescente" : "Quarto minguante";
  if (i < 0.5) return cres ? "Lua crescente" : "Lua minguante";
  return cres ? "Gibosa crescente" : "Gibosa minguante";
}

/** disco da Lua com a parte iluminada do lado certo (no hemisfério sul a Lua crescente é iluminada à esquerda) */
function desenharLua(c: HTMLCanvasElement, iluminada: number, crescente: boolean, sul: boolean) {
  const x = c.getContext("2d")!, W = c.width, cx = W / 2, cy = W / 2, r = W * 0.42;
  x.clearRect(0, 0, W, W);
  x.fillStyle = "#33373b"; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); /* lado escuro */
  const direita = crescente !== sul, rx = r * Math.abs(1 - 2 * iluminada), fina = iluminada < 0.5;
  x.fillStyle = "#ece9e0"; x.beginPath();
  if (direita) { x.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, false); x.ellipse(cx, cy, rx, r, 0, Math.PI / 2, -Math.PI / 2, fina); }
  else { x.arc(cx, cy, r, Math.PI / 2, Math.PI * 1.5, false); x.ellipse(cx, cy, rx, r, 0, -Math.PI / 2, Math.PI / 2, fina); }
  x.closePath(); x.fill();
  x.strokeStyle = "rgba(255,255,255,.18)"; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke();
}

function atualizarLua() {
  const f = fase(agora()), lat = campoT("tlat").value.trim();
  const sul = lat === "" || !isFinite(+lat) ? true : +lat < 0; /* sem local, assume hemisfério sul (Brasil) */
  desenharLua($<HTMLCanvasElement>("hud-lua-disco"), f.iluminada, f.crescente, sul);
  $("hud-lua-nome").textContent = nomeDaFase(f.iluminada, f.crescente);
  $("hud-lua-pct").textContent = Math.round(f.iluminada * 100) + "% iluminada";
}

/* mapa de nuvens ampliável: a alça muda a largura e a altura; o tamanho escolhido é lembrado */
const CHAVE_MAPA = "orion-tamanho-mapa";
function iniciarAlcaMapa() {
  const hud = $("hud"), alca = $("hud-alca"), mapa = $<HTMLIFrameElement>("w-mapa-quadro");
  let tam: { l: number; a: number } | null = null; /* null = tamanho normal, dentro da coluna */
  try { const t = JSON.parse(localStorage.getItem(CHAVE_MAPA) || "null"); if (t && t.l > 0 && t.a > 0) tam = t; } catch (e) {}
  function aplicar() {
    alca.hidden = mapa.hidden;
    /* mapa aberto: o cartão do astro sobe para dentro do clima, ao lado do mapa, para caber na tela */
    const astro = $("seguido");
    if (!mapa.hidden && document.body.classList.contains("seguindo")) { if (astro.parentElement !== hud) hud.appendChild(astro); }
    else if (astro.parentElement === hud) hud.after(astro);
    /* com um astro seguido embaixo, o mapa não flutua (cobriria o cartão): abre para o lado, no tamanho escolhido */
    hud.classList.toggle("grande", !mapa.hidden && tam !== null && !document.body.classList.contains("seguindo"));
    if (tam) { hud.style.setProperty("--hud-larg", tam.l + "px"); hud.style.setProperty("--hud-mapa", tam.a + "px"); }
  }
  const salvar = () => { try { localStorage.setItem(CHAVE_MAPA, JSON.stringify(tam)); } catch (e) {} };
  const definir = (l: number, a: number) => {
    tam = { l: Math.round(Math.max(300, Math.min(l, innerWidth - 48))), a: Math.round(Math.max(140, Math.min(a, innerHeight - 340))) };
    aplicar();
  };
  const normal = () => { tam = null; aplicar(); salvar(); };
  let inicio: { x: number; y: number; l: number; a: number } | null = null, moveu = false;
  alca.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    inicio = { x: e.clientX, y: e.clientY, l: hud.offsetWidth, a: mapa.offsetHeight }; moveu = false;
    alca.setPointerCapture(e.pointerId); hud.classList.add("puxando"); e.preventDefault();
  });
  alca.addEventListener("pointermove", e => {
    if (!inicio || (!moveu && e.clientX === inicio.x && e.clientY === inicio.y)) return;
    moveu = true; definir(inicio.l + e.clientX - inicio.x, inicio.a + e.clientY - inicio.y);
  });
  const soltou = () => { if (!inicio) return; inicio = null; hud.classList.remove("puxando"); if (moveu) salvar(); };
  alca.addEventListener("pointerup", soltou); alca.addEventListener("pointercancel", soltou);
  alca.addEventListener("dblclick", normal);
  alca.addEventListener("keydown", e => {
    const d: Record<string, [number, number]> = { ArrowRight: [40, 0], ArrowLeft: [-40, 0], ArrowDown: [0, 40], ArrowUp: [0, -40] };
    if (e.key === "Home") { e.preventDefault(); normal(); return; }
    if (!d[e.key]) return;
    e.preventDefault(); definir(hud.offsetWidth + d[e.key][0], mapa.offsetHeight + d[e.key][1]); salvar();
  });
  let seguia = false; /* começou ou parou de seguir com o mapa aberto */
  new MutationObserver(() => { const s = document.body.classList.contains("seguindo"); if (s !== seguia) { seguia = s; aplicar(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => { aplicar(); if (!mapa.hidden) mapa.scrollIntoView({ block: "nearest" }); }).observe(mapa, { attributes: true, attributeFilter: ["hidden"] });
  aplicar();
}

/** a faixa só aparece na aba Início */
export function mostrarHud(sim: boolean) { $("hud").hidden = !sim; }

export function iniciarHud() {
  campoT("tlat").addEventListener("change", atualizarLua);
  setInterval(atualizarLua, 60000);
  atualizarLua();
  iniciarAlcaMapa();
}
