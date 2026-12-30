/* Cartão "Próximos eventos" no Início: o próximo eclipse em destaque (com um disquinho do Sol ou da Lua no momento do máximo)
   e a lista das próximas fases da Lua e eclipses. Estimativas calculadas offline para o local preenchido nas Configurações. */
import { $ } from "./base";
import { agora } from "./coordenadas";
import { campoT } from "./equipamento";
import { NOME_FASE, proximosEventos, type EclipseLunar, type EclipseSolar, type Evento } from "./eclipses";

const dm = (d: Date, ano: boolean) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(ano ? { year: "numeric" } : {}) });
const hm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const pct = (v: number) => Math.round(v * 100) + "%";

function localDoUsuario(): { lat: number | null; lon: number | null } {
  const a = campoT("tlat").value.trim(), b = campoT("tlon").value.trim(), lat = +a, lon = +b;
  return a === "" || b === "" || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) ? { lat: null, lon: null } : { lat, lon };
}

function descricao(e: Evento, temLocal: boolean): { titulo: string; detalhe: string; eclipse: boolean } {
  if (e.tipo === "fase") return { titulo: NOME_FASE[e.fase], detalhe: hm(e.t), eclipse: false };
  if (e.tipo === "solar") {
    const s = e.solar;
    if (s === "global") return { titulo: "Eclipse solar", detalhe: temLocal ? "não visível daqui" : "a visibilidade depende do local", eclipse: true };
    if (!s.visivel) return { titulo: "Eclipse solar", detalhe: "não visível daqui (Sol abaixo do horizonte)", eclipse: true };
    const nome = s.perto ? (s.tipo === "parcial" ? "parcial (quase anular)" : s.tipo + " (no limite)") : s.tipo;
    return { titulo: "Eclipse solar " + nome, detalhe: "máximo " + hm(s.max) + " · " + pct(s.cobertura) + " coberto", eclipse: true };
  }
  const l = e.lunar;
  const vis = l.visivel === null ? "" : l.visivel ? " · Lua a " + Math.round(l.altura!) + "°" : " · Lua abaixo do horizonte";
  return { titulo: "Eclipse lunar " + l.tipo, detalhe: "máximo " + hm(l.max) + vis, eclipse: true };
}

function discoSolar(c: HTMLCanvasElement, e: EclipseSolar) {
  const x = c.getContext("2d")!, W = c.width, cx = W / 2, cy = W / 2, esc = W * 0.34 / e.rs;
  x.clearRect(0, 0, W, W);
  const brilho = x.createRadialGradient(cx, cy, W * 0.28, cx, cy, W * 0.5); brilho.addColorStop(0, "rgba(255,200,90,.45)"); brilho.addColorStop(1, "rgba(255,200,90,0)");
  x.fillStyle = brilho; x.fillRect(0, 0, W, W);
  const sol = x.createRadialGradient(cx, cy, 0, cx, cy, e.rs * esc); sol.addColorStop(0, "#fff6d6"); sol.addColorStop(0.75, "#ffd36b"); sol.addColorStop(1, "#f0a53a");
  x.fillStyle = sol; x.beginPath(); x.arc(cx, cy, e.rs * esc, 0, 7); x.fill();
  /* a Lua em relação ao Sol: norte para cima, leste para a esquerda */
  x.fillStyle = "#0a0a0c"; x.beginPath(); x.arc(cx - e.dx * esc, cy - e.dy * esc, e.rl * esc, 0, 7); x.fill();
  x.strokeStyle = "rgba(255,255,255,.14)"; x.lineWidth = 1; x.stroke();
}
function discoLunar(c: HTMLCanvasElement, e: EclipseLunar) {
  const x = c.getContext("2d")!, W = c.width, cx = W / 2, cy = W / 2, esc = W * 0.4 / e.ru, mx = cx - e.dx * esc, my = cy - e.dy * esc;
  x.clearRect(0, 0, W, W);
  x.fillStyle = "#d8d4cb"; x.beginPath(); x.arc(mx, my, e.rm * esc, 0, 7); x.fill();
  x.save(); x.beginPath(); x.arc(mx, my, e.rm * esc, 0, 7); x.clip();
  x.fillStyle = "rgba(20,12,10,.32)"; x.beginPath(); x.arc(cx, cy, e.ru * esc * 1.8, 0, 7); x.fill(); /* penumbra */
  x.fillStyle = "rgba(110,36,26,.82)"; x.beginPath(); x.arc(cx, cy, e.ru * esc, 0, 7); x.fill(); /* umbra */
  x.restore();
  x.strokeStyle = "rgba(255,255,255,.16)"; x.setLineDash([3, 4]); x.beginPath(); x.arc(cx, cy, e.ru * esc, 0, 7); x.stroke();
}

function desenhar() {
  const { lat, lon } = localDoUsuario(), agoraT = agora(), anoAgora = agoraT.getFullYear();
  const todos = proximosEventos(agoraT, lat, lon, 14).filter(e => e.tipo !== "fase"), lista = todos.slice(0, 6); /* só eclipses */
  $("ev-lista").innerHTML = lista.length ? lista.map(e => {
    const d = descricao(e, lat !== null), glifo = e.tipo === "solar" ? "◉" : "◍";
    return `<li class="${d.eclipse ? "eclipse" : ""}"><i>${glifo}</i><span><b>${d.titulo}</b><small>${d.detalhe}</small></span><small class="ev-data">${dm(e.t, e.t.getFullYear() !== anoAgora)}</small></li>`;
  }).join("") : `<li><span></span><span><small>Nenhum eclipse nos próximos 14 meses.</small></span></li>`;
  /* destaque: o próximo eclipse que dá para ver daqui */
  const destaque = todos.find(e => (e.tipo === "solar" && e.solar !== "global" && e.solar.visivel) || (e.tipo === "lunar" && e.lunar.visivel !== false && lat !== null));
  const caixa = $("ev-destaque"), disco = $<HTMLCanvasElement>("ev-disco");
  caixa.hidden = !destaque;
  if (destaque?.tipo === "solar" && destaque.solar !== "global") {
    const s = destaque.solar; discoSolar(disco, s);
    $("ev-dest-txt").innerHTML = `<b>Eclipse solar ${s.perto ? (s.tipo === "parcial" ? "parcial, quase anular" : s.tipo + ", no limite") : s.tipo}</b>`
      + `<span>${dm(s.max, true)} · máximo às ${hm(s.max)}</span><span>cerca de ${pct(s.cobertura)} do Sol coberto${s.ini && s.fim ? " · de " + hm(s.ini) + " às " + hm(s.fim) : ""}</span>`
      + (s.perto ? `<span>Perto do limite entre anular e parcial: a precisão do cálculo não deixa afirmar.</span>` : "");
    disco.setAttribute("aria-label", "O Sol com a Lua na frente, no máximo do eclipse");
  } else if (destaque?.tipo === "lunar") {
    const l = destaque.lunar; discoLunar(disco, l);
    $("ev-dest-txt").innerHTML = `<b>Eclipse lunar ${l.tipo}</b><span>${dm(l.max, true)} · máximo às ${hm(l.max)}</span><span>Lua a ${Math.round(l.altura ?? 0)}° de altura nesse momento</span>`;
    disco.setAttribute("aria-label", "A Lua entrando na sombra da Terra, no máximo do eclipse");
  }
  $("ev-aviso").textContent = lat === null ? "Preencha latitude e longitude nas Configurações para ver o que dá para observar daí." : "Estimativas; os horários podem variar alguns minutos.";
}

export function iniciarEventos() {
  const atualizar = () => { try { desenhar(); } catch (e) { $("ev-aviso").textContent = "Não consegui calcular os eventos."; } };
  for (const id of ["tlat", "tlon"]) campoT(id).addEventListener("change", () => setTimeout(atualizar, 100));
  setInterval(atualizar, 60000);
  atualizar();
}
