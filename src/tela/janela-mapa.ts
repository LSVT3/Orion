/* Mapa de nuvens numa janela solta, na aba Início: arraste pela barra para mudar de lugar e pelo canto para
   mudar o tamanho. O lugar e o tamanho são lembrados. Quem abre e fecha é o ícone de mapa do clima (clima.ts). */
import { $ } from "./base";

type Caixa = { x: number; y: number; l: number; a: number };
const CHAVE = "orion-janela-mapa";

export function iniciarJanelaMapa() {
  const janela = $("mapa-janela"), barra = $("mapa-barra"), canto = $("mapa-canto"), quadro = $("w-mapa-quadro"), hud = $("hud");
  let caixa: Caixa | null = null; /* null = lugar padrão: à direita, ao lado dos controles */
  try { const c = JSON.parse(localStorage.getItem(CHAVE) || "null"); if (c && c.l > 0 && c.a > 0 && isFinite(c.x) && isFinite(c.y)) caixa = c; } catch (e) {}
  const padrao = (): Caixa => {
    const dir = document.querySelector<HTMLElement>(".dir")?.getBoundingClientRect();
    const l = 440, a = 320;
    return { x: (dir && dir.width ? dir.left : innerWidth) - l - 16, y: 84, l, a };
  };
  const dentro = (c: Caixa): Caixa => { /* nunca sai da tela nem cobre o Home e o Parar, no canto de baixo */
    const l = Math.max(260, Math.min(c.l, innerWidth - 16)), a = Math.max(180, Math.min(c.a, innerHeight - 16));
    const x = Math.max(8, Math.min(c.x, innerWidth - l - 8));
    const y = Math.max(8, Math.min(c.y, innerHeight - a - (x < 190 ? 120 : 8)));
    return { x, y, l, a };
  };
  const aplicar = () => {
    const mostra = !quadro.hidden && !hud.hidden;
    janela.hidden = !mostra;
    if (!mostra) return;
    const c = dentro(caixa ?? padrao());
    Object.assign(janela.style, { left: c.x + "px", top: c.y + "px", width: c.l + "px", height: c.a + "px" });
  };
  const atual = (): Caixa => ({ x: janela.offsetLeft, y: janela.offsetTop, l: janela.offsetWidth, a: janela.offsetHeight });
  const definir = (c: Caixa) => { caixa = dentro(c); aplicar(); };
  const salvar = () => { try { caixa ? localStorage.setItem(CHAVE, JSON.stringify(caixa)) : localStorage.removeItem(CHAVE); } catch (e) {} };
  const arrastar = (alvo: HTMLElement, mover: (c: Caixa, dx: number, dy: number) => Caixa) => {
    let ini: { x: number; y: number; c: Caixa } | null = null;
    alvo.addEventListener("pointerdown", e => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      ini = { x: e.clientX, y: e.clientY, c: atual() }; alvo.setPointerCapture(e.pointerId); janela.classList.add("puxando"); e.preventDefault();
    });
    alvo.addEventListener("pointermove", e => { if (ini && (e.clientX !== ini.x || e.clientY !== ini.y || caixa)) definir(mover(ini.c, e.clientX - ini.x, e.clientY - ini.y)); });
    const soltou = () => { if (!ini) return; ini = null; janela.classList.remove("puxando"); salvar(); };
    alvo.addEventListener("pointerup", soltou); alvo.addEventListener("pointercancel", soltou);
    alvo.addEventListener("keydown", e => { /* pelo teclado: setas */
      const d: Record<string, [number, number]> = { ArrowRight: [40, 0], ArrowLeft: [-40, 0], ArrowDown: [0, 40], ArrowUp: [0, -40] };
      if (!d[e.key]) return;
      e.preventDefault(); definir(mover(atual(), ...d[e.key])); salvar();
    });
  };
  arrastar(barra, (c, dx, dy) => ({ ...c, x: c.x + dx, y: c.y + dy }));
  arrastar(canto, (c, dx, dy) => ({ ...c, l: Math.min(c.l + dx, innerWidth - c.x - 8), a: Math.min(c.a + dy, innerHeight - c.y - 8) }));
  barra.addEventListener("dblclick", () => { caixa = null; salvar(); aplicar(); });
  $("mapa-fechar").onclick = () => $("w-mapa").click();
  addEventListener("resize", aplicar);
  for (const e of [quadro, hud]) new MutationObserver(aplicar).observe(e, { attributes: true, attributeFilter: ["hidden"] });
  aplicar();
}
