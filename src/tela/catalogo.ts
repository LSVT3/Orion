// Busca de alvos no catálogo do ASTAP (todos os ~31 mil objetos) e coordenadas digitadas à mão (AR e Dec).
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const nf = (v: number, c = 0) => v.toFixed(c).replace(".", ",");

/* ---------- leitura de coordenadas digitadas ---------- */
type Partes = { negativo: boolean; valor: number; graus: boolean };
/** aceita "05:35:17.4", "05 35 17", "5h35m17s", "-05° 23′ 28″", "+41 16 09", "5,588", "−5.39"... ou devolve null */
function partes(texto: string): Partes | null {
  const s = texto.replace(/[−–—]/g, "-").replace(/,/g, ".").trim();
  if (!s || !/^[+\-\s]*\d/.test(s)) return null; /* tem de começar por um número (senão "M31" viraria 31) */
  const nums = s.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length > 3) return null;
  if (s.replace(/\d+(?:\.\d+)?/g, "").replace(/[hmsd°º'′″":+\-\s]/gi, "")) return null; /* sobrou texto que não é coordenada */
  const n = nums.map(Number);
  if (n.length > 1 && (!Number.isInteger(n[0]) || (n.length === 3 && !Number.isInteger(n[1])))) return null; /* só o último campo pode ter casas decimais */
  if ((n[1] ?? 0) >= 60 || (n[2] ?? 0) >= 60) return null;
  const negativo = s.includes("-");
  return { negativo, valor: n[0] + (n[1] ?? 0) / 60 + (n[2] ?? 0) / 3600, graus: /[°º]|\dd/i.test(s) };
}
/** ascensão reta em HORAS (0 a 24); com ° ou "d" é lida como graus. null se não entender. */
export function lerRA(texto: string): number | null {
  const p = partes(texto); if (!p || p.negativo) return null;
  const h = p.graus ? p.valor / 15 : p.valor;
  return h >= 0 && h < 24 ? h : null;
}
/** declinação em GRAUS (-90 a +90). null se não entender. */
export function lerDec(texto: string): number | null {
  const p = partes(texto); if (!p) return null;
  const d = p.negativo ? -p.valor : p.valor;
  return Math.abs(d) <= 90 ? d : null;
}
export const formatarRA = (h: number) => { const t = Math.round(h * 3600); return String(Math.floor(t / 3600) % 24).padStart(2, "0") + "h" + String(Math.floor(t / 60) % 60).padStart(2, "0") + "m" + String(t % 60).padStart(2, "0") + "s"; };
export const formatarDec = (d: number) => { const t = Math.round(Math.abs(d) * 60); return (d < 0 ? "−" : "+") + String(Math.floor(t / 60)).padStart(2, "0") + "°" + String(t % 60).padStart(2, "0") + "′"; }; /* arredonda ao minuto de arco mais próximo */

/* ---------- tela ---------- */
type Obj = { nomes: string[]; ra: number; dec: number; maior: number; menor: number };
type Dep = {
  servidor: (rota: string, corpo: string) => Promise<any>;
  escolher: (nome: string, ra: number, dec: number, info: string) => void;   /* ra em horas e dec em graus, J2000 */
  paraJ2000: (ra: number, dec: number) => [number, number];
};

/** um resultado da busca; `det` vem preenchido nos objetos que a própria tela já conhece */
export type Achado = Obj & { det?: string };
type Busca = {
  q: HTMLInputElement; lista: HTMLElement; aviso: HTMLElement; servidor: Dep["servidor"];
  escolher: (o: Achado, info: string) => void;
  locais?: (texto: string) => Achado[];   /* aparecem na hora, antes dos do ASTAP */
};

/** caixa de busca no catálogo do ASTAP (usada no Início e na aba Céu) */
export function buscaCatalogo({ q, lista, aviso, servidor, escolher, locais }: Busca) {
  let resultados: Achado[] = [], seq = 0, espera: number | undefined;

  const tamanho = (o: Obj) => o.maior ? `${nf(o.maior)}′ × ${nf(o.menor)}′` : "";
  const resumo = (o: Achado) => o.det ?? [o.nomes.slice(1, 3).join(", "), tamanho(o)].filter(Boolean).join(" · ");
  function usar(o: Achado) {
    clearTimeout(espera); seq++; lista.hidden = true; aviso.textContent = ""; q.value = o.nomes[0];
    escolher(o, resumo(o));
  }
  function mostrar() {
    lista.replaceChildren();
    for (const o of resultados) {
      const b = document.createElement("button"); b.type = "button"; b.className = "cat-item"; b.setAttribute("role", "option");
      const nome = document.createElement("b"); nome.textContent = o.nomes[0];
      const det = document.createElement("small"); det.textContent = o.det ?? [o.nomes.slice(1, 3).join(", "), `AR ${formatarRA(o.ra)} · Dec ${formatarDec(o.dec)}`, tamanho(o)].filter(Boolean).join(" · ");
      b.append(nome, det); b.onclick = () => usar(o); lista.appendChild(b);
    }
    lista.hidden = !resultados.length;
  }
  q.addEventListener("input", () => {
    clearTimeout(espera);
    const texto = q.value.trim(), meu = ++seq;
    if (texto.length < 2) { resultados = []; lista.hidden = true; aviso.textContent = ""; return; }
    const meus = locais?.(texto) ?? [];
    resultados = meus; mostrar(); aviso.textContent = "";
    espera = window.setTimeout(async () => {
      try {
        const r = await servidor("/catalogo", JSON.stringify({ q: texto, limite: 30 }));
        if (meu !== seq) return; /* chegou uma resposta mais nova */
        const doCatalogo: Achado[] = r.resultados;
        resultados = [...meus, ...doCatalogo]; mostrar();
        aviso.textContent = !r.total ? "Nada encontrado no catálogo do ASTAP." : r.total > doCatalogo.length ? `${doCatalogo.length} de ${r.total} resultados. Digite mais para refinar.` : `${r.total} resultado${r.total > 1 ? "s" : ""}.`;
      } catch (e: any) { if (meu === seq) aviso.textContent = e.message; }
    }, 220);
  });
  q.addEventListener("keydown", e => {
    if (e.key === "Enter" && resultados[0] && !lista.hidden) { e.preventDefault(); usar(resultados[0]); }
    if (e.key === "Escape") lista.hidden = true;
  });
  document.addEventListener("click", e => { if (!(e.target as HTMLElement).closest(".busca")) lista.hidden = true; });
}

export function iniciarCatalogo(dep: Dep) {
  buscaCatalogo({ q: el<HTMLInputElement>("cat-q"), lista: el("cat-lista"), aviso: el("cat-aviso"), servidor: dep.servidor,
    escolher: (o, info) => dep.escolher(o.nomes[0], o.ra, o.dec, info) });

  /* coordenadas digitadas */
  el("coord-usar").onclick = () => {
    const erro = el("coord-erro"); erro.textContent = "";
    const ra = lerRA(el<HTMLInputElement>("coord-ra").value), dec = lerDec(el<HTMLInputElement>("coord-dec").value);
    if (ra === null) { erro.textContent = "Não entendi a AR. Exemplos: 05:35:17, 5h35m17s ou 5,588 (em horas, de 0 a 24)."; return; }
    if (dec === null) { erro.textContent = "Não entendi a Dec. Exemplos: -05:23:28, -05° 23′ 28″ ou -5,39 (em graus, de -90 a +90)."; return; }
    const [r2, d2] = el<HTMLSelectElement>("coord-epoca").value === "hoje" ? dep.paraJ2000(ra, dec) : [ra, dec];
    const nome = el<HTMLInputElement>("coord-nome").value.trim() || `AR ${formatarRA(ra)} · Dec ${formatarDec(dec)}`;
    dep.escolher(nome, r2, d2, "coordenadas digitadas");
  };
}
