// Layout personalizável: arrastar e redimensionar os cartões, reordenar as abas, salvar layouts com nome e redefinir.
// Os cartões ficam dentro de suas abas (para aparecerem só na aba certa); os que você mexe passam a ter posição fixa na janela.
// A barra de botões de baixo (Parar) NÃO participa: fica sempre no lugar e por cima de tudo.
type PosCartao = { x: number; y: number; w: number }; /* frações da janela, para acompanhar o redimensionamento */
type Layout = { cartoes: Record<string, PosCartao>; abas: string[] };
type Dependencias = {
  confirmar: (texto: string, rotulo?: string) => Promise<boolean>;
  perguntarNome: (texto: string, inicial: string) => Promise<string | null>;
  aviso: (texto: string) => void;
};

const CHAVE_ATIVO = "onstepbr:layout-ativo", CHAVE_LISTA = "onstepbr:layouts", CHAVE_SEL = "onstepbr:layout-selecionado";
const ESTREITA = 980; /* abaixo disso a tela já é de uma coluna só: sem posições livres */
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function ler<T>(chave: string, padrao: T): T {
  try { const t = localStorage.getItem(chave); return t ? (JSON.parse(t) as T) : padrao; } catch (e) { return padrao; }
}
function gravar(chave: string, valor: unknown) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* sem armazenamento: segue sem salvar */ } }

export function iniciarLayout(dep: Dependencias) {
  const cartoes = [...document.querySelectorAll<HTMLElement>(".card[data-card]")];
  const nav = document.querySelector<HTMLElement>(".abas")!;
  const abasPadrao = [...nav.querySelectorAll<HTMLElement>("[data-aba]")].map(b => b.dataset.aba!);
  let ativo: Layout = ler<Layout>(CHAVE_ATIVO, { cartoes: {}, abas: [] });
  let editando = false;

  /* ---------- aplicar ---------- */
  const limpar = (c: HTMLElement) => {
    ["position", "left", "top", "width", "margin", "zIndex", "maxHeight", "overflow"].forEach(p => ((c.style as any)[p] = ""));
  };
  const fixar = (c: HTMLElement, x: number, y: number, w: number) => {
    Object.assign(c.style, { position: "fixed", left: x + "px", top: y + "px", width: w + "px", margin: "0", zIndex: "5", maxHeight: "calc(100vh - 16px)", overflow: "auto" });
  };
  function aplicarCartoes() {
    for (const c of cartoes) {
      const p = ativo.cartoes[c.dataset.card!];
      if (!p || innerWidth < ESTREITA) { limpar(c); continue; }
      const w = Math.max(220, Math.min(p.w * innerWidth, innerWidth - 16));
      fixar(c, Math.max(0, Math.min(p.x * innerWidth, innerWidth - 80)), Math.max(0, Math.min(p.y * innerHeight, innerHeight - 60)), w);
    }
  }
  function aplicarAbas() {
    const ordem = ativo.abas.length ? ativo.abas : abasPadrao;
    const botoes = new Map([...nav.querySelectorAll<HTMLElement>("[data-aba]")].map(b => [b.dataset.aba!, b]));
    [...ordem, ...abasPadrao.filter(a => !ordem.includes(a))].forEach(a => { const b = botoes.get(a); if (b) nav.appendChild(b); });
  }
  const aplicar = () => { aplicarAbas(); aplicarCartoes(); };
  const persistir = () => gravar(CHAVE_ATIVO, ativo);
  const abasAtuais = () => [...nav.querySelectorAll<HTMLElement>("[data-aba]")].map(b => b.dataset.aba!);

  /* ---------- alças (aparecem só no modo de edição) ---------- */
  for (const c of cartoes) {
    const alca = document.createElement("div");
    alca.className = "alca"; alca.title = "Arraste para mover este cartão"; alca.textContent = "⠿";
    const canto = document.createElement("div");
    canto.className = "canto"; canto.title = "Arraste para mudar a largura";
    c.append(alca, canto);

    const guardar = () => {
      const r = c.getBoundingClientRect();
      ativo.cartoes[c.dataset.card!] = { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth };
      persistir(); sincronizarSelecao();
    };
    alca.addEventListener("pointerdown", e => {
      if (e.button !== 0 || innerWidth < ESTREITA) return;
      e.preventDefault(); alca.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      fixar(c, r.left, r.top, r.width);
      const mover = (m: PointerEvent) => {
        c.style.left = Math.max(-r.width + 80, Math.min(m.clientX - dx, innerWidth - 80)) + "px";
        c.style.top = Math.max(0, Math.min(m.clientY - dy, innerHeight - 60)) + "px";
      };
      const soltar = () => { alca.removeEventListener("pointermove", mover); alca.removeEventListener("pointerup", soltar); alca.removeEventListener("pointercancel", soltar); guardar(); };
      alca.addEventListener("pointermove", mover); alca.addEventListener("pointerup", soltar); alca.addEventListener("pointercancel", soltar);
    });
    canto.addEventListener("pointerdown", e => {
      if (e.button !== 0 || innerWidth < ESTREITA) return;
      e.preventDefault(); canto.setPointerCapture(e.pointerId);
      const r = c.getBoundingClientRect(), x0 = e.clientX;
      fixar(c, r.left, r.top, r.width);
      const mover = (m: PointerEvent) => { c.style.width = Math.max(220, Math.min(r.width + (m.clientX - x0), innerWidth - r.left - 8)) + "px"; };
      const soltar = () => { canto.removeEventListener("pointermove", mover); canto.removeEventListener("pointerup", soltar); canto.removeEventListener("pointercancel", soltar); guardar(); };
      canto.addEventListener("pointermove", mover); canto.addEventListener("pointerup", soltar); canto.addEventListener("pointercancel", soltar);
    });
  }

  /* ---------- abas arrastáveis ---------- */
  let suprimirClique = false;
  nav.addEventListener("click", e => { if (suprimirClique) { e.stopPropagation(); e.preventDefault(); suprimirClique = false; } }, true);
  nav.addEventListener("pointerdown", e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-aba]");
    if (!editando || !b || e.button !== 0) return;
    const x0 = e.clientX; let arrastando = false;
    /* acompanha o ponteiro pela janela toda: reordenar tira e põe o botão no HTML, o que soltaria um pointer capture */
    const mover = (m: PointerEvent) => {
      if (!arrastando && Math.abs(m.clientX - x0) < 6) return;
      if (!arrastando) { arrastando = true; b.classList.add("arrastando"); }
      const outros = [...nav.querySelectorAll<HTMLElement>("[data-aba]")].filter(o => o !== b);
      const depois = outros.find(o => { const r = o.getBoundingClientRect(); return m.clientX < r.left + r.width / 2; }) ?? null;
      if (b.nextElementSibling !== depois) nav.insertBefore(b, depois);
    };
    const soltar = () => {
      removeEventListener("pointermove", mover); removeEventListener("pointerup", soltar); removeEventListener("pointercancel", soltar);
      b.classList.remove("arrastando");
      if (arrastando) { suprimirClique = true; setTimeout(() => (suprimirClique = false), 0); ativo.abas = abasAtuais(); persistir(); sincronizarSelecao(); }
    };
    addEventListener("pointermove", mover); addEventListener("pointerup", soltar); addEventListener("pointercancel", soltar);
  });

  /* ---------- layouts salvos ---------- */
  const lista = () => ler<Record<string, Layout>>(CHAVE_LISTA, {});
  const copia = (l: Layout): Layout => JSON.parse(JSON.stringify(l));
  const selecionado = () => ler<string>(CHAVE_SEL, "");
  function montarLista() {
    const sel = el<HTMLSelectElement>("layout-sel"), nomes = Object.keys(lista()).sort(), atual = selecionado();
    sel.innerHTML = "";
    const op = (v: string, t: string) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); };
    op("", "Layout atual (sem nome)");
    nomes.forEach(n => op(n, n));
    sel.value = nomes.includes(atual) ? atual : "";
  }
  /* "salvo" = o layout atual é igual ao da lista; senão mostra que mudou */
  function sincronizarSelecao() {
    const nome = el<HTMLSelectElement>("layout-sel")?.value, salvo = nome ? lista()[nome] : null;
    const mudou = !!salvo && JSON.stringify(salvo) !== JSON.stringify(ativo);
    el("layout-estado").textContent = nome ? (mudou ? "alterado desde que foi salvo" : "salvo") : "";
  }
  async function nomeNovo(): Promise<string | null> {
    const existentes = Object.keys(lista()); let n = existentes.length + 1;
    while (existentes.includes("Layout " + n)) n++;
    const nome = await dep.perguntarNome("Nome do layout:", "Layout " + n);
    if (!nome) return null;
    if (lista()[nome] && !(await dep.confirmar("Já existe um layout chamado \"" + nome + "\". Substituir?", "Substituir"))) return null;
    return nome;
  }
  function guardarComo(nome: string) {
    const todos = lista(); todos[nome] = copia(ativo); gravar(CHAVE_LISTA, todos); gravar(CHAVE_SEL, nome);
    montarLista(); sincronizarSelecao(); dep.aviso("Layout \"" + nome + "\" salvo.");
  }
  el<HTMLSelectElement>("layout-sel").addEventListener("change", () => {
    const nome = el<HTMLSelectElement>("layout-sel").value; gravar(CHAVE_SEL, nome);
    if (nome && lista()[nome]) { ativo = copia(lista()[nome]); persistir(); aplicar(); }
    sincronizarSelecao();
  });
  el("layout-salvar").addEventListener("click", async () => {
    const nome = el<HTMLSelectElement>("layout-sel").value || await nomeNovo();
    if (nome) guardarComo(nome);
  });
  el("layout-novo").addEventListener("click", async () => { const nome = await nomeNovo(); if (nome) guardarComo(nome); });
  el("layout-excluir").addEventListener("click", async () => {
    const nome = el<HTMLSelectElement>("layout-sel").value;
    if (!nome) return dep.aviso("Escolha na lista o layout que quer excluir.");
    if (!await dep.confirmar("Excluir o layout \"" + nome + "\"? A tela continua como está agora.", "Excluir")) return;
    const todos = lista(); delete todos[nome]; gravar(CHAVE_LISTA, todos); gravar(CHAVE_SEL, "");
    montarLista(); sincronizarSelecao(); dep.aviso("Layout \"" + nome + "\" excluído.");
  });
  el("layout-redefinir").addEventListener("click", async () => {
    if (!await dep.confirmar("Voltar todos os cartões e abas para a posição original? Os layouts salvos continuam na lista.", "Redefinir")) return;
    ativo = { cartoes: {}, abas: [] }; persistir(); gravar(CHAVE_SEL, ""); aplicar(); montarLista(); sincronizarSelecao();
    dep.aviso("Layout redefinido para o padrão.");
  });

  /* ---------- modo de edição ---------- */
  function editar(ligar: boolean) {
    editando = ligar; document.body.classList.toggle("editando", ligar);
    el("barra-layout").hidden = !ligar; el("layout").classList.toggle("on", ligar);
    if (ligar) { montarLista(); sincronizarSelecao(); }
  }
  el("layout").addEventListener("click", () => editar(!editando));
  el("layout-fechar").addEventListener("click", () => editar(false));
  addEventListener("keydown", e => { if (e.key === "Escape" && editando && el("modal").hidden) editar(false); });
  addEventListener("resize", aplicarCartoes);

  aplicar();
}
