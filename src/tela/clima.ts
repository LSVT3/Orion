/* Clima do local: widgets no Início e aba Clima (detalhes, previsão por hora e mapa de nuvens). Os dados vêm do servidor (/clima). */
type Hora = { time: string[]; temperature_2m: number[]; dew_point_2m: number[]; cloud_cover: number[]; cloud_cover_low: number[]; cloud_cover_mid: number[]; cloud_cover_high: number[]; wind_speed_10m: number[]; precipitation_probability: number[] };
type Atual = { time: string; temperature_2m: number; relative_humidity_2m: number; dew_point_2m: number; cloud_cover: number; pressure_msl: number; wind_speed_10m: number; wind_gusts_10m: number; is_day: number };
type Resposta = { atualizado: number; lat: string; lon: string; offline: boolean; dados: { current: Atual; hourly: Hora } };

const el = (id: string) => document.getElementById(id)!;
const n0 = (v: number) => String(Math.round(v)).replace("-0", "0");
const n1 = (v: number) => v.toFixed(1).replace(".", ",");
const hhmm = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/* ícones simples (traço), no estilo do resto do app */
const SVG: Record<string, string> = {
  nuvem: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.2 4.4 4.4 0 0 0 7 18z"/>',
  termometro: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
  gota: '<path d="M12 3.5s6 6.2 6 10.3a6 6 0 0 1-12 0C6 9.7 12 3.5 12 3.5z"/>',
  vento: '<path d="M3 9h10a2.5 2.5 0 1 0-2.4-3.2M3 13h14a2.5 2.5 0 1 1-2.4 3.2M3 17h6"/>',
  orvalho: '<path d="M12 3s5 5.2 5 8.6a5 5 0 0 1-10 0C7 8.2 12 3 12 3z"/><path d="M4 20h16M7 17.5h10"/>',
  pressao: '<circle cx="12" cy="12" r="8"/><path d="M12 12l3.5-3.5M12 7v1M7 12h1M17 12h-1"/>',
  lua: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
  atualizar: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  mapa: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
};
export const icone = (nome: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[nome]}</svg>`;

type Nivel = "bom" | "atencao" | "ruim";
/* "dá para observar?": nuvens, vento e risco de orvalho (temperatura perto do ponto de orvalho) */
export function avaliar(c: Atual): { nivel: Nivel; texto: string; motivos: string[]; margem: number } {
  const margem = c.temperature_2m - c.dew_point_2m, motivos: string[] = [];
  let nivel: Nivel = "bom";
  const sobe = (n: Nivel) => { if (n === "ruim" || (n === "atencao" && nivel === "bom")) nivel = n; };
  if (c.cloud_cover >= 70) { sobe("ruim"); motivos.push("muitas nuvens (" + n0(c.cloud_cover) + "%)"); } else if (c.cloud_cover >= 30) { sobe("atencao"); motivos.push("nuvens parciais (" + n0(c.cloud_cover) + "%)"); }
  if (c.wind_speed_10m >= 40) { sobe("ruim"); motivos.push("vento forte (" + n0(c.wind_speed_10m) + " km/h)"); } else if (c.wind_speed_10m >= 25) { sobe("atencao"); motivos.push("vento moderado (" + n0(c.wind_speed_10m) + " km/h)"); }
  if (margem < 2) { sobe("atencao"); motivos.push("risco de orvalho: a temperatura está só " + n1(margem) + " °C acima do ponto de orvalho"); }
  const texto = nivel === "bom" ? "Boas condições para observar" : nivel === "atencao" ? "Atenção: " + motivos.join("; ") : "Condições ruins: " + motivos.join("; ");
  return { nivel, texto, motivos, margem };
}

export function iniciarClima(dep: { servidor: (rota: string, corpo: string) => Promise<any>; aba: (nome: string) => void }) {
  let ultimo: Resposta | null = null, buscando = false, mapaLat = "", mapaLon = "";
  const campos = () => {
    const a = (document.getElementById("tlat") as HTMLInputElement).value.trim(), b = (document.getElementById("tlon") as HTMLInputElement).value.trim();
    const lat = +a, lon = +b;
    return a === "" || b === "" || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) ? null : { lat, lon };
  };
  const estado = (t: string) => { el("clima-status").textContent = t; el("w-status").textContent = t; };

  function desenhar(r: Resposta) {
    const c = r.dados.current, h = r.dados.hourly, v = avaliar(c);
    const quando = (r.offline ? "Sem internet: dados de " : "Atualizado às ") + hhmm(r.atualizado);
    estado(quando);
    el("clima-status").classList.toggle("sem-rede", r.offline); el("w-status").classList.toggle("sem-rede", r.offline);
    el("w-nuvens").textContent = n0(c.cloud_cover) + "%"; el("w-temp").textContent = n1(c.temperature_2m) + " °C";
    el("w-umid").textContent = n0(c.relative_humidity_2m) + "%"; el("w-vento").textContent = n0(c.wind_speed_10m) + " km/h";
    for (const id of ["w-veredito", "clima-veredito"]) { const e = el(id); e.textContent = v.texto; e.className = "cl-veredito " + v.nivel; }
    el("w-orvalho").hidden = v.margem >= 2;
    /* detalhes */
    el("cl-orvalho").textContent = n1(c.dew_point_2m) + " °C (margem " + n1(v.margem) + " °C)";
    el("cl-pressao").textContent = n0(c.pressure_msl) + " hPa";
    el("cl-rajada").textContent = n0(c.wind_speed_10m) + " km/h (rajadas até " + n0(c.wind_gusts_10m) + ")";
    const i0 = Math.max(0, h.time.findIndex(t => t >= c.time.slice(0, 13) + ":00"));
    el("cl-camadas").textContent = "baixas " + n0(h.cloud_cover_low[i0]) + "% · médias " + n0(h.cloud_cover_mid[i0]) + "% · altas " + n0(h.cloud_cover_high[i0]) + "%";
    el("cl-dia").innerHTML = (c.is_day ? icone("sol") + " Dia" : icone("lua") + " Noite");
    /* previsão das próximas horas */
    const horas: string[] = [];
    for (let i = i0; i < Math.min(h.time.length, i0 + 24); i++) {
      const margem = h.temperature_2m[i] - h.dew_point_2m[i];
      horas.push(`<div class="cl-h${margem < 2 ? " orvalho" : ""}" title="Nuvens ${n0(h.cloud_cover[i])}% · chuva ${n0(h.precipitation_probability[i] ?? 0)}% · vento ${n0(h.wind_speed_10m[i])} km/h · orvalho a ${n1(margem)} °C">` +
        `<span>${h.time[i].slice(11, 13)}h</span><div class="cl-barra"><i style="height:${Math.round(h.cloud_cover[i])}%"></i></div>` +
        `<b>${n0(h.cloud_cover[i])}%</b><span>${n0(h.temperature_2m[i])}°</span></div>`);
    }
    el("cl-horas").innerHTML = horas.join("");
  }

  async function atualizar(manual = false) {
    const loc = campos();
    if (!loc) { estado("Preencha latitude e longitude nas Configurações"); return; }
    if (buscando) return; buscando = true; el("cl-atualizar").classList.add("girando");
    try {
      const r = await dep.servidor("/clima", JSON.stringify(loc));
      if (r.indisponivel) throw new Error(r.erro);
      ultimo = r; desenhar(r); mapa();
    }
    catch (e: any) { estado(manual || !ultimo ? "Clima indisponível: " + e.message : "Sem internet: mantendo os dados de " + hhmm(ultimo.atualizado)); }
    finally { buscando = false; el("cl-atualizar").classList.remove("girando"); }
  }

  const urlMapa = (lat: string, lon: string) => `https://embed.windy.com/embed2.html?lat=${lat}&lon=${lon}&detailLat=${lat}&detailLon=${lon}&zoom=6&level=surface&overlay=satellite&product=satellite&marker=true&calendar=now&type=map&location=coordinates&metricWind=km%2Fh&metricTemp=%C2%B0C`;
  /* mapa de nuvens (Windy, precisa de internet): só carrega quando a aba é aberta ou o local muda */
  function mapa() {
    const loc = campos(); if (!loc || (el("painel-clima").style.display === "none")) return;
    const lat = loc.lat.toFixed(2), lon = loc.lon.toFixed(2);
    if (lat === mapaLat && lon === mapaLon) return;
    mapaLat = lat; mapaLon = lon;
    (el("cl-mapa") as HTMLIFrameElement).src = urlMapa(lat, lon);
  }

  /* o ícone de mapa ao lado do aviso do clima, na faixa do Início: abre e fecha o mapa de nuvens logo abaixo */
  el("w-mapa").innerHTML = icone("mapa");
  el("w-mapa").onclick = () => {
    const quadro = el("w-mapa-quadro") as HTMLIFrameElement, abrir = !!quadro.hidden, loc = campos();
    if (abrir && !loc) { estado("Preencha latitude e longitude nas Configurações"); return; }
    quadro.hidden = !abrir; el("w-mapa").classList.toggle("on", abrir); el("w-mapa").setAttribute("aria-expanded", String(abrir));
    if (abrir && loc) { const lat = loc.lat.toFixed(2), lon = loc.lon.toFixed(2), alvo = urlMapa(lat, lon); if (quadro.dataset.url !== alvo) { quadro.dataset.url = alvo; quadro.src = alvo; } }
  };
  el("cl-atualizar").onclick = () => { void atualizar(true); };
  const aoAbrir = () => { mapa(); if (!ultimo || Date.now() - ultimo.atualizado > 10 * 60000) void atualizar(); };
  el("w-clima").onclick = () => { dep.aba("clima"); aoAbrir(); };
  for (const id of ["tlat", "tlon"]) document.getElementById(id)!.addEventListener("change", () => { setTimeout(() => void atualizar(), 300); });
  setInterval(() => void atualizar(), 15 * 60000);
  setTimeout(() => void atualizar(), 1500);
}
