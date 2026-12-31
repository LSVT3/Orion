// Escolha do local num mapa (Configurações): arraste, aproxime e clique no seu lugar. Os quadrados do mapa vêm do
// OpenStreetMap, então precisa de internet; sem ela, dá para digitar latitude e longitude como antes.
import { $ } from "./base";

const LADO = 256, ZMIN = 2, ZMAX = 18;
const paraMundo = (lat: number, lon: number, z: number) => {
  const n = LADO * 2 ** z, s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const paraLugar = (x: number, y: number, z: number) => {
  const n = LADO * 2 ** z;
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, ((x / n * 360) % 360 + 360) % 360 - 180];
};

export function iniciarMapaLocal() {
  const janela = $("mapa"), area = $("mapa-area"), quadros = $("mapa-quadros"), pino = $("mapa-pino"), aviso = $("mapa-aviso");
  const campo = (id: string) => $<HTMLInputElement>(id);
  let z = 4, centro = [-15, -52], escolhido: number[] | null = null;
  const imagens = new Map<string, HTMLImageElement>();

  function desenhar() {
    const W = area.clientWidth, H = area.clientHeight, [cx, cy] = paraMundo(centro[0], centro[1], z), x0 = cx - W / 2, y0 = cy - H / 2, n = 2 ** z;
    const usadas = new Set<string>();
    for (let ty = Math.floor(y0 / LADO); ty <= Math.floor((y0 + H) / LADO); ty++)
      for (let tx = Math.floor(x0 / LADO); tx <= Math.floor((x0 + W) / LADO); tx++) {
        if (ty < 0 || ty >= n) continue;
        const chave = z + "/" + tx + "/" + ty; usadas.add(chave);
        let img = imagens.get(chave);
        if (!img) {
          img = new Image(); img.alt = ""; img.draggable = false;
          img.onload = () => { aviso.textContent = ""; };
          img.onerror = () => { aviso.textContent = "Não consegui carregar o mapa. Precisa de internet; dá para digitar a latitude e a longitude."; };
          img.src = "https://tile.openstreetmap.org/" + z + "/" + (((tx % n) + n) % n) + "/" + ty + ".png";
          imagens.set(chave, img); quadros.appendChild(img);
        }
        img.style.left = Math.round(tx * LADO - x0) + "px"; img.style.top = Math.round(ty * LADO - y0) + "px";
      }
    for (const [chave, img] of imagens) if (!usadas.has(chave)) { img.remove(); imagens.delete(chave); }
    pino.hidden = !escolhido;
    if (escolhido) { const [px, py] = paraMundo(escolhido[0], escolhido[1], z); pino.style.left = px - x0 + "px"; pino.style.top = py - y0 + "px"; }
    $("mapa-coord").textContent = escolhido ? "Latitude " + escolhido[0].toFixed(4) + " · longitude " + escolhido[1].toFixed(4) : "Clique no mapa para marcar o seu local.";
    $<HTMLButtonElement>("mapa-usar").disabled = !escolhido;
  }
  /** aproxima ou afasta mantendo parado o ponto (px, py) da janela */
  function ampliar(passo: number, px = area.clientWidth / 2, py = area.clientHeight / 2) {
    const novo = Math.max(ZMIN, Math.min(ZMAX, z + passo)); if (novo === z) return;
    const [cx, cy] = paraMundo(centro[0], centro[1], z), dx = px - area.clientWidth / 2, dy = py - area.clientHeight / 2;
    const [lat, lon] = paraLugar(cx + dx, cy + dy, z), [nx, ny] = paraMundo(lat, lon, novo);
    z = novo; centro = paraLugar(nx - dx, ny - dy, z); desenhar();
  }
  const marcar = (lat: number, lon: number, aproximar = false) => { escolhido = [lat, lon]; if (aproximar) { centro = [lat, lon]; z = 13; } desenhar(); };
  const fechar = () => { janela.hidden = true; };

  $("abrir-mapa").onclick = () => {
    const lat = +campo("tlat").value, lon = +campo("tlon").value;
    janela.hidden = false; aviso.textContent = "";
    if (campo("tlat").value.trim() && campo("tlon").value.trim() && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) marcar(lat, lon, true); else desenhar();
  };
  let arr: { x: number; y: number; andou: number } | null = null;
  area.addEventListener("pointerdown", e => { if ((e.target as HTMLElement).closest("button")) return; arr = { x: e.clientX, y: e.clientY, andou: 0 }; area.setPointerCapture(e.pointerId); });
  area.addEventListener("pointermove", e => {
    if (!arr) return;
    const dx = e.clientX - arr.x, dy = e.clientY - arr.y; arr.andou += Math.abs(dx) + Math.abs(dy); arr.x = e.clientX; arr.y = e.clientY;
    if (arr.andou < 5) return;
    const [cx, cy] = paraMundo(centro[0], centro[1], z); centro = paraLugar(cx - dx, cy - dy, z); desenhar();
  });
  area.addEventListener("pointerup", e => {
    if (arr && arr.andou < 5) {
      const r = area.getBoundingClientRect(), [cx, cy] = paraMundo(centro[0], centro[1], z);
      const [lat, lon] = paraLugar(cx + e.clientX - r.left - r.width / 2, cy + e.clientY - r.top - r.height / 2, z); marcar(lat, lon);
    }
    arr = null;
  });
  area.addEventListener("pointercancel", () => (arr = null));
  area.addEventListener("wheel", e => { e.preventDefault(); const r = area.getBoundingClientRect(); ampliar(e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  $("mapa-mais").onclick = () => ampliar(1); $("mapa-menos").onclick = () => ampliar(-1);
  $("mapa-aqui").hidden = navigator.userAgent.includes("Electron");
  $("mapa-aqui").onclick = () => {
    aviso.textContent = "Procurando a sua localização...";
    navigator.geolocation.getCurrentPosition(p => { aviso.textContent = ""; marcar(p.coords.latitude, p.coords.longitude, true); },
      () => { aviso.textContent = "Não consegui a localização. Permita o acesso no navegador ou clique no mapa."; }, { timeout: 10000 });
  };
  $("mapa-usar").onclick = () => {
    if (!escolhido) return;
    for (const [id, v] of [["tlat", escolhido[0]], ["tlon", escolhido[1]]] as const) {
      campo(id).value = v.toFixed(4); campo(id).dispatchEvent(new Event("input", { bubbles: true })); campo(id).dispatchEvent(new Event("change", { bubbles: true }));
    }
    fechar();
  };
  $("mapa-cancelar").onclick = fechar;
  janela.addEventListener("click", e => { if (e.target === janela) fechar(); });
  addEventListener("keydown", e => { if (e.key === "Escape") fechar(); });
}
