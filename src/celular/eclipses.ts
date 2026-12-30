// Aba Eclipses do celular: o próximo eclipse visível com o disco no máximo, e a lista dos seguintes. Mesmo cálculo do programa do PC.
import { proximosEventos, type EclipseLunar, type EclipseSolar, type Evento } from "../tela/eclipses";

const dm = (d: Date, ano: boolean) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", ...(ano ? { year: "numeric" } : {}) });
const hm = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const pct = (v: number) => Math.round(v * 100) + "%";
const $ = (id: string) => document.getElementById(id)!;

function descricao(e: Evento, temLocal: boolean): { titulo: string; detalhe: string } {
  if (e.tipo === "fase") return { titulo: "", detalhe: "" };
  if (e.tipo === "solar") {
    const s = e.solar;
    if (s === "global") return { titulo: "Eclipse solar", detalhe: temLocal ? "não visível daqui" : "a visibilidade depende do local" };
    if (!s.visivel) return { titulo: "Eclipse solar", detalhe: "não visível daqui (Sol abaixo do horizonte)" };
    const nome = s.perto ? (s.tipo === "parcial" ? "parcial (quase anular)" : s.tipo + " (no limite)") : s.tipo;
    return { titulo: "Eclipse solar " + nome, detalhe: "máximo " + hm(s.max) + " · " + pct(s.cobertura) + " coberto" };
  }
  const l = e.lunar;
  const vis = l.visivel === null ? "" : l.visivel ? " · Lua a " + Math.round(l.altura!) + "°" : " · Lua abaixo do horizonte";
  return { titulo: "Eclipse lunar " + l.tipo, detalhe: "máximo " + hm(l.max) + vis };
}

function discoSolar(c: HTMLCanvasElement, e: EclipseSolar) {
  const x = c.getContext("2d")!, W = c.width, cx = W / 2, cy = W / 2, esc = W * 0.34 / e.rs;
  x.clearRect(0, 0, W, W);
  const brilho = x.createRadialGradient(cx, cy, W * 0.28, cx, cy, W * 0.5); brilho.addColorStop(0, "rgba(255,200,90,.45)"); brilho.addColorStop(1, "rgba(255,200,90,0)");
  x.fillStyle = brilho; x.fillRect(0, 0, W, W);
  const sol = x.createRadialGradient(cx, cy, 0, cx, cy, e.rs * esc); sol.addColorStop(0, "#fff6d6"); sol.addColorStop(0.75, "#ffd36b"); sol.addColorStop(1, "#f0a53a");
  x.fillStyle = sol; x.beginPath(); x.arc(cx, cy, e.rs * esc, 0, 7); x.fill();
  x.fillStyle = "#0a0a0c"; x.beginPath(); x.arc(cx - e.dx * esc, cy - e.dy * esc, e.rl * esc, 0, 7); x.fill(); /* norte para cima, leste para a esquerda */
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

export function mostrarEclipses(lat: number | null, lon: number | null) {
  const agora = new Date(), ano = agora.getFullYear();
  const todos = proximosEventos(agora, lat, lon, 14).filter(e => e.tipo !== "fase");
  $("ev-lista").innerHTML = todos.length ? todos.slice(0, 6).map(e => {
    const d = descricao(e, lat !== null);
    return `<li><i>${e.tipo === "solar" ? "◉" : "◍"}</i><span><b>${d.titulo}</b><small>${d.detalhe}</small></span><small class="ev-data">${dm(e.t, e.t.getFullYear() !== ano)}</small></li>`;
  }).join("") : `<li><span></span><span><small>Nenhum eclipse nos próximos 14 meses.</small></span></li>`;
  const destaque = todos.find(e => (e.tipo === "solar" && e.solar !== "global" && e.solar.visivel) || (e.tipo === "lunar" && e.lunar.visivel !== false && lat !== null));
  const caixa = $("ev-destaque"), disco = $("ev-disco") as HTMLCanvasElement;
  caixa.hidden = !destaque;
  if (destaque?.tipo === "solar" && destaque.solar !== "global") {
    const s = destaque.solar; discoSolar(disco, s);
    $("ev-dest-txt").innerHTML = `<b>Eclipse solar ${s.perto ? (s.tipo === "parcial" ? "parcial, quase anular" : s.tipo + ", no limite") : s.tipo}</b>`
      + `<span>${dm(s.max, true)} · máximo às ${hm(s.max)}</span><span>cerca de ${pct(s.cobertura)} do Sol coberto${s.ini && s.fim ? " · de " + hm(s.ini) + " às " + hm(s.fim) : ""}</span>`;
  } else if (destaque?.tipo === "lunar") {
    const l = destaque.lunar; discoLunar(disco, l);
    $("ev-dest-txt").innerHTML = `<b>Eclipse lunar ${l.tipo}</b><span>${dm(l.max, true)} · máximo às ${hm(l.max)}</span><span>Lua a ${Math.round(l.altura ?? 0)}° de altura nesse momento</span>`;
  }
  $("ev-aviso").textContent = lat === null ? "Preencha latitude e longitude em Ajustes para ver o que dá para observar daí." : "";
}
