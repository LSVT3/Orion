/* Faixa "Lua e clima" sobre o telescópio, na aba Início: a fase da Lua de agora (o clima é preenchido por clima.ts). */
import { $ } from "./base";
import { agora } from "./coordenadas";
import { campoT } from "./equipamento";
import { fase } from "./efemerides";
import { iniciarJanelaMapa } from "./janela-mapa";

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

/** a faixa só aparece na aba Início */
export function mostrarHud(sim: boolean) { $("hud").hidden = !sim; }

export function iniciarHud() {
  campoT("tlat").addEventListener("change", atualizarLua);
  setInterval(atualizarLua, 60000);
  atualizarLua();
  iniciarJanelaMapa();
}
