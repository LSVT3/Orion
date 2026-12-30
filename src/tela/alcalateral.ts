/* Alça na borda esquerda do painel da direita: aparece com o mouse em cima, arrasta para escolher a largura;
   puxando até o fim para a direita o painel recolhe (e a mesma alça o traz de volta). Duplo clique volta ao padrão. */
const CHAVE = "orion-largura-painel";
const MARGEM = 28;      /* distância do painel até a borda direita (igual ao CSS de .dir) */
const MINIMA = 260;     /* largura mínima enquanto aberto */
const RECOLHE = 170;    /* puxar abaixo disso recolhe o painel */
const RESERVA = 300;    /* sobra para o lado esquerdo (estado e medidas) */

export function iniciarAlcaLateral() {
  const palco = document.querySelector<HTMLElement>(".palco")!, dir = palco.querySelector<HTMLElement>(".dir")!;
  const alca = document.createElement("div");
  alca.className = "alca-dir"; alca.setAttribute("role", "separator"); alca.setAttribute("aria-orientation", "vertical");
  alca.tabIndex = 0; alca.title = "Arraste para mudar o tamanho do painel (duplo clique volta ao padrão)";
  palco.appendChild(alca);

  let largura: number | null = null, recolhido = false; /* null = tamanho padrão */
  /* só a largura é lembrada; o "recolhido" não, para o app nunca abrir com o painel escondido (um valor "0" antigo é ignorado) */
  try { const t = localStorage.getItem(CHAVE); if (t && t !== "0") largura = Math.max(MINIMA, Number(t) || 0) || null; } catch (e) {}

  const maxima = () => Math.max(MINIMA, palco.clientWidth - 2 * MARGEM - RESERVA);
  function aplicar() {
    dir.classList.toggle("recolhido", recolhido);
    if (largura === null) palco.style.removeProperty("--larg-dir"); else palco.style.setProperty("--larg-dir", Math.min(largura, maxima()) + "px");
    posicionar();
  }
  function posicionar() {
    const x = recolhido ? palco.clientWidth - MARGEM : dir.offsetLeft;
    alca.style.left = Math.max(0, x - 9) + "px";
    alca.setAttribute("aria-valuenow", String(recolhido ? 0 : Math.round(dir.offsetWidth)));
  }
  function salvar() { if (recolhido) return; try { localStorage.setItem(CHAVE, largura === null ? "" : String(Math.round(largura))); } catch (e) {} }
  function definir(w: number) {
    if (w < RECOLHE) { recolhido = true; } else { recolhido = false; largura = Math.min(maxima(), Math.max(MINIMA, w)); }
    aplicar();
  }
  const larguraAtual = () => recolhido ? 0 : dir.offsetWidth;

  alca.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    alca.setPointerCapture(e.pointerId); alca.classList.add("puxando"); e.preventDefault();
  });
  alca.addEventListener("pointermove", e => {
    if (!alca.hasPointerCapture(e.pointerId)) return;
    definir(palco.getBoundingClientRect().right - MARGEM - e.clientX);
  });
  const soltou = (e: PointerEvent) => { if (alca.hasPointerCapture(e.pointerId)) alca.releasePointerCapture(e.pointerId); alca.classList.remove("puxando"); salvar(); };
  alca.addEventListener("pointerup", soltou); alca.addEventListener("pointercancel", soltou);
  alca.addEventListener("dblclick", () => { recolhido = false; largura = null; aplicar(); salvar(); });
  alca.addEventListener("keydown", e => {
    const passo = e.shiftKey ? 80 : 24; let w = larguraAtual();
    if (e.key === "ArrowLeft") w += passo; else if (e.key === "ArrowRight") w -= passo;
    else if (e.key === "Home") { recolhido = false; largura = null; aplicar(); salvar(); e.preventDefault(); return; }
    else return;
    e.preventDefault(); definir(recolhido && w >= RECOLHE ? Math.max(MINIMA, w) : w); salvar();
  });

  new ResizeObserver(posicionar).observe(dir); new ResizeObserver(() => { if (largura !== null) aplicar(); else posicionar(); }).observe(palco);
  window.addEventListener("orion:abrir-painel", () => { if (recolhido) { recolhido = false; aplicar(); } }); /* escolher uma aba reabre o painel recolhido */
  aplicar();
}
