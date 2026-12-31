// Aba Guiagem: gráficos e controles do PHD2. O PHD2 guia sozinho; aqui só mostramos o que ele informa e mandamos comandos simples.
type Passo = { n: number; t: number; raPx: number; decPx: number; raMs: number; decMs: number; snr: number; hfd: number; massa: number; raLimitado: boolean; decLimitado: boolean };
type Snap = {
  conectado: boolean; host: string; porta: number; versao: string; estado: string; escala: number | null; passos: Passo[]; seq: number;
  alertas: { t: number; tipo: string; msg: string }[]; assentando: { distancia: number; tempo: number; tempoMax: number } | null; erro: string;
};
type Dep = {
  servidor: (rota: string, corpo: string) => Promise<any>;
  confirmar: (texto: string, rotulo?: string, exigir?: string) => Promise<boolean>;
  aviso: (t: string) => void;
};

const SVGNS = "http://www.w3.org/2000/svg";
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (v: number, c = 2) => v.toFixed(c).replace(".", ",");
const com = (v: number, c = 2) => (v >= 0 ? "+" : "−") + num(Math.abs(v), c); /* com sinal explícito */
function no<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, pai?: Element) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  pai?.appendChild(n);
  return n;
}
const settle = { pixels: 1.5, time: 10, timeout: 60 };
const ATIVOS = ["Guiding", "Looping", "LostLock", "Calibrating", "Paused"]; /* estados em que o PHD2 pode estar mexendo na montagem ou olhando a estrela */
const NOME_ESTADO: Record<string, string> = {
  Guiding: "● Guiando", Calibrating: "◐ Calibrando", Looping: "◌ Em loop (fotografando)", Selected: "◎ Estrela selecionada",
  LostLock: "⚠ Estrela perdida", Paused: "⏸ Pausado", Stopped: "■ Parado", Conectado: "● Conectado", Conectando: "◌ Conectando...", Desconectado: "○ Desconectado",
};

/** passo "bonito" para os números do eixo */
function passoNice(faixa: number, alvo = 4) {
  const bruto = faixa / alvo, p = Math.pow(10, Math.floor(Math.log10(bruto))), f = bruto / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export function iniciarGuiagem(dep: Dep) {
  let snap: Snap | null = null;
  let passos: Passo[] = [], ultima = 0, janela = 120, idxHover = -1, pausadoLocal = false;
  /* mensagem escrita pelo app: um alerta do PHD2 só a substitui se for mais novo */
  let sobre = false; /* o mouse ou o foco estão no gráfico: não redesenha, senão a mira e a dica somem a cada segundo */
  let manual = { texto: "", t: 0 };
  const avisoG = (texto: string) => { manual = { texto, t: Date.now() }; el("g-aviso").textContent = texto; };
  const CHAVE = "onstepbr:phd2";
  try { const j = JSON.parse(localStorage.getItem(CHAVE) || "{}"); if (j.host) el<HTMLInputElement>("g-host").value = j.host; if (j.porta) el<HTMLInputElement>("g-porta").value = j.porta; } catch (e) { /* sem armazenamento */ }

  const fator = () => snap?.escala ?? 1;
  const un = () => (snap?.escala ? "″" : " px");
  const recorte = () => passos.slice(-janela);

  /* ---------- estatísticas ---------- */
  function rms(v: number[]) { return v.length ? Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length) : 0; }
  function atualizarTiles() {
    const j = recorte(), k = fator();
    const ra = rms(j.map(p => p.raPx * k)), dec = rms(j.map(p => p.decPx * k));
    const t = (id: string, v: string) => (el(id).textContent = v);
    t("g-rms-ra", j.length ? num(ra) + un() : "—"); t("g-rms-dec", j.length ? num(dec) + un() : "—"); t("g-rms-tot", j.length ? num(Math.hypot(ra, dec)) + un() : "—");
    const u = j[j.length - 1];
    t("g-snr", u ? num(u.snr, 1) : "—"); t("g-hfd", u ? num(u.hfd, 1) : "—"); t("g-n", String(j.length));
  }

  /* ---------- gráfico principal (erro + pulsos) ---------- */
  const tip = () => el("g-tip");
  function desenharGrafico() {
    const alvo = el("g-grafico"), svgAntigo = alvo.querySelector("svg"); svgAntigo?.remove();
    const j = recorte(), W = Math.max(320, alvo.clientWidth || 640), H = 290;
    const m = { e: 50, d: 74, t: 10, b: 22 }, yE0 = m.t, hE = 170, yP0 = yE0 + hE + 26, hP = 62;
    const svg = no("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", tabindex: 0, "aria-label": "Erro de guiagem em AR e Dec e pulsos de correção ao longo do tempo" });
    alvo.insertBefore(svg, tip());
    const k = fator(), uni = snap?.escala ? "″" : "px";
    if (!j.length) { no("text", { x: W / 2, y: H / 2, "text-anchor": "middle", class: "g-txt" }, svg).textContent = "Sem dados de guiagem ainda."; return; }

    const tMin = j[0].t, tMax = j[j.length - 1].t, dt = Math.max(1, tMax - tMin);
    const x = (t: number) => m.e + ((t - tMin) / dt) * (W - m.e - m.d);
    const maxE = Math.max(snap?.escala ? 0.5 : 0.4, ...j.map(p => Math.max(Math.abs(p.raPx * k), Math.abs(p.decPx * k)))) * 1.12;
    const passoE = passoNice(2 * maxE, 4), yEmax = Math.ceil(maxE / passoE) * passoE;
    const yE = (v: number) => yE0 + hE / 2 - (v / yEmax) * (hE / 2);
    const maxP = Math.max(50, ...j.map(p => Math.max(Math.abs(p.raMs), Math.abs(p.decMs)))), passoP = passoNice(2 * maxP, 2), yPmax = Math.ceil(maxP / passoP) * passoP;
    const yP = (v: number) => yP0 + hP / 2 - (v / yPmax) * (hP / 2);

    /* grade: discreta; o zero é a única linha mais forte */
    for (let v = -yEmax; v <= yEmax + 1e-9; v += passoE) {
      no("line", { x1: m.e, x2: W - m.d, y1: yE(v), y2: yE(v), class: Math.abs(v) < 1e-9 ? "g-zero" : "g-grade" }, svg);
      no("text", { x: m.e - 8, y: yE(v) + 4, "text-anchor": "end", class: "g-txt" }, svg).textContent = (v > 0 ? "+" : "") + num(v, passoE < 1 ? 1 : 0);
    }
    for (const v of [-yPmax, 0, yPmax]) {
      no("line", { x1: m.e, x2: W - m.d, y1: yP(v), y2: yP(v), class: v === 0 ? "g-zero" : "g-grade" }, svg);
      no("text", { x: m.e - 8, y: yP(v) + 4, "text-anchor": "end", class: "g-txt" }, svg).textContent = (v > 0 ? "+" : "") + String(Math.round(v));
    }
    no("text", { x: m.e, y: yE0 - 1, class: "g-txt g-eixo" }, svg).textContent = `Erro (${uni})`;
    no("text", { x: m.e, y: yP0 - 6, class: "g-txt g-eixo" }, svg).textContent = "Pulso (ms): leste/norte acima do zero";
    for (let i = 0; i <= 4; i++) {
      const tt = tMin + (dt * i) / 4;
      no("text", { x: x(tt), y: yP0 + hP + 16, "text-anchor": i === 0 ? "start" : i === 4 ? "end" : "middle", class: "g-txt" }, svg).textContent = i === 4 ? "agora" : "−" + Math.round(tMax - tt) + " s";
    }

    /* pulsos: barras finas ancoradas no zero */
    const larg = Math.max(1.2, Math.min(4, ((W - m.e - m.d) / j.length) * 0.4));
    for (const p of j) {
      for (const [v, desloc, cls] of [[p.raMs, -larg, "g-ra"], [p.decMs, 0, "g-dec"]] as [number, number, string][]) {
        if (!v) continue;
        const y1 = yP(Math.max(0, v)), y2 = yP(Math.min(0, v));
        no("rect", { x: x(p.t) + desloc, y: y1, width: larg, height: Math.max(1, y2 - y1), rx: 1, class: "g-barra " + cls }, svg);
      }
    }
    /* linhas de erro, 2px */
    for (const [campo, cls] of [["raPx", "g-ra"], ["decPx", "g-dec"]] as ["raPx" | "decPx", string][])
      no("polyline", { points: j.map(p => `${x(p.t).toFixed(1)},${yE(p[campo] * k).toFixed(1)}`).join(" "), class: "g-linha " + cls, fill: "none" }, svg);
    /* rótulos diretos no fim das linhas (texto em tinta de texto, a cor só na chave) */
    const u = j[j.length - 1];
    const rot = [["RA", u.raPx * k, "g-ra"], ["Dec", u.decPx * k, "g-dec"]] as [string, number, string][];
    if (Math.abs(rot[0][1] - rot[1][1]) / yEmax * hE < 14) rot[rot[0][1] >= rot[1][1] ? 1 : 0][1] -= (yEmax * 14) / hE; /* evita um texto em cima do outro */
    for (const [nome, v, cls] of rot) {
      no("circle", { cx: x(u.t), cy: yE(v), r: 4, class: "g-ponto " + cls }, svg);
      no("line", { x1: W - m.d + 6, x2: W - m.d + 20, y1: yE(v), y2: yE(v), class: "g-linha " + cls }, svg);
      no("text", { x: W - m.d + 24, y: yE(v) + 4, class: "g-txt g-forte" }, svg).textContent = `${nome} ${com(v)}`;
    }

    /* hover: mira vertical que gruda no passo mais próximo + tooltip com os dois valores */
    const mira = no("line", { y1: yE0, y2: yP0 + hP, class: "g-mira", visibility: "hidden" }, svg);
    const pts = [no("circle", { r: 4, class: "g-ponto g-ra", visibility: "hidden" }, svg), no("circle", { r: 4, class: "g-ponto g-dec", visibility: "hidden" }, svg)];
    const mostrar = (i: number) => {
      idxHover = i; const p = j[i], xx = x(p.t);
      mira.setAttribute("x1", String(xx)); mira.setAttribute("x2", String(xx)); mira.setAttribute("visibility", "visible");
      pts[0].setAttribute("cx", String(xx)); pts[0].setAttribute("cy", String(yE(p.raPx * k))); pts[1].setAttribute("cx", String(xx)); pts[1].setAttribute("cy", String(yE(p.decPx * k)));
      pts.forEach(q => q.setAttribute("visibility", "visible"));
      const t = tip(); t.hidden = false; t.replaceChildren();
      const linha = (rotulo: string, valor: string, cls = "") => {
        const d = document.createElement("div"); d.className = "g-tip-linha";
        if (cls) { const c = document.createElement("i"); c.className = "g-chave " + cls; d.appendChild(c); }
        const b = document.createElement("b"); b.textContent = valor; const s = document.createElement("span"); s.textContent = rotulo; d.append(b, s); t.appendChild(d);
      };
      const cab = document.createElement("div"); cab.className = "g-tip-cab"; cab.textContent = `${num(p.t, 1)} s · passo ${p.n}`; t.appendChild(cab);
      linha("RA" + (p.raMs ? ` · pulso ${Math.abs(p.raMs)} ms ${p.raMs > 0 ? "leste" : "oeste"}` : ""), com(p.raPx * k) + un(), "g-ra");
      linha("Dec" + (p.decMs ? ` · pulso ${Math.abs(p.decMs)} ms ${p.decMs > 0 ? "norte" : "sul"}` : ""), com(p.decPx * k) + un(), "g-dec");
      linha(`SNR ${num(p.snr, 1)} · HFD ${num(p.hfd, 1)}`, "");
      t.style.left = Math.min(xx + 12, W - 190) + "px"; t.style.top = "24px";
    };
    const esconder = () => { mira.setAttribute("visibility", "hidden"); pts.forEach(q => q.setAttribute("visibility", "hidden")); tip().hidden = true; idxHover = -1; };
    const maisPerto = (cx: number) => { const r = svg.getBoundingClientRect(), tv = tMin + ((cx - r.left) * (W / r.width) - m.e) / (W - m.e - m.d) * dt; let b = 0; j.forEach((p, i) => { if (Math.abs(p.t - tv) < Math.abs(j[b].t - tv)) b = i; }); return b; };
    svg.addEventListener("pointermove", e => mostrar(maisPerto(e.clientX)));
    svg.addEventListener("pointerenter", () => { sobre = true; });
    svg.addEventListener("pointerleave", () => { esconder(); sobre = false; desenharGrafico(); });
    svg.addEventListener("focus", () => { sobre = true; });
    svg.addEventListener("keydown", e => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); mostrar(Math.max(0, Math.min(j.length - 1, (idxHover < 0 ? j.length - 1 : idxHover) + (e.key === "ArrowLeft" ? -1 : 1)))); }
      if (e.key === "Escape") { esconder(); sobre = false; svg.blur(); desenharGrafico(); }
    });
    svg.addEventListener("blur", () => { esconder(); sobre = false; desenharGrafico(); });
  }

  /* ---------- gráfico do alvo (cada ponto = um passo; o mais novo é maior) ---------- */
  function desenharAlvo() {
    const alvo = el("g-alvo"); alvo.querySelector("svg")?.remove();
    const j = passos.slice(-60), k = fator(), S = 220, c = S / 2;
    const svg = no("svg", { viewBox: `0 0 ${S} ${S}`, width: S, height: S, role: "img", "aria-label": "Posição da estrela em relação ao ponto de guiagem nos últimos passos" });
    alvo.appendChild(svg);
    const maxA = Math.max(snap?.escala ? 1 : 0.8, ...j.map(p => Math.max(Math.abs(p.raPx * k), Math.abs(p.decPx * k)))) * 1.1, passo = passoNice(maxA, 2), R = Math.ceil(maxA / passo) * passo, esc = (c - 18) / R;
    for (let r = passo; r <= R + 1e-9; r += passo) {
      no("circle", { cx: c, cy: c, r: r * esc, class: "g-grade", fill: "none" }, svg);
      no("text", { x: c + r * esc + 3, y: c + 12, class: "g-txt" }, svg).textContent = num(r, passo < 1 ? 1 : 0) + (snap?.escala ? "″" : "");
    }
    no("line", { x1: 6, x2: S - 6, y1: c, y2: c, class: "g-zero" }, svg); no("line", { x1: c, x2: c, y1: 6, y2: S - 6, class: "g-zero" }, svg);
    no("text", { x: S - 8, y: c - 5, "text-anchor": "end", class: "g-txt g-eixo" }, svg).textContent = "RA";
    no("text", { x: c + 5, y: 14, class: "g-txt g-eixo" }, svg).textContent = "Dec";
    j.forEach((p, i) => {
      const nv = i === j.length - 1;
      const ponto = no("circle", { cx: c + p.raPx * k * esc, cy: c - p.decPx * k * esc, r: nv ? 5 : 3, class: "g-alvo-ponto" + (nv ? " g-novo" : ""), opacity: nv ? 1 : 0.25 + 0.6 * (i / j.length) }, svg);
      no("title", {}, ponto).textContent = `RA ${com(p.raPx * k)}${un()} · Dec ${com(p.decPx * k)}${un()}`;
    });
  }

  /* ---------- tabela (alternativa ao gráfico) ---------- */
  function desenharTabela() {
    const corpo = el("g-tabela").querySelector("tbody")!; corpo.replaceChildren();
    const k = fator();
    passos.slice(-30).reverse().forEach(p => {
      const tr = document.createElement("tr");
      [num(p.t, 1), com(p.raPx * k), com(p.decPx * k), String(p.raMs), String(p.decMs), num(p.snr, 1), num(p.hfd, 1)].forEach(v => { const td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      corpo.appendChild(tr);
    });
  }

  /* ---------- estado e botões ---------- */
  function atualizarEstado() {
    const s = snap, conectado = !!s?.conectado, est = s?.estado ?? "Desconectado";
    let texto = NOME_ESTADO[est] ?? "● " + est;
    if (s?.assentando) texto += ` · assentando (${num(s.assentando.distancia, 1)} px, ${num(s.assentando.tempo, 0)} de ${num(s.assentando.tempoMax, 0)} s)`;
    if (est === "LostLock" && el("g-estado").dataset.estado !== "LostLock") som("estrela");
    el("g-estado").textContent = texto; el("g-estado").dataset.estado = est;
    el("g-conectar").textContent = conectado ? "Desconectar" : "Conectar ao PHD2";
    el<HTMLInputElement>("g-host").disabled = el<HTMLInputElement>("g-porta").disabled = conectado;
    const ligar = (id: string, ok: boolean) => (el<HTMLButtonElement>(id).disabled = !ok);
    ligar("g-buscar", conectado); ligar("g-loop", conectado); ligar("g-parar", conectado); ligar("g-guiar", conectado && est !== "Guiding" && est !== "Calibrating");
    ligar("g-pausar", conectado && (est === "Guiding" || est === "Paused")); ligar("g-dither", conectado && est === "Guiding");
    el("g-pausar").textContent = est === "Paused" ? "Continuar" : "Pausar";
    el("g-versao").textContent = s?.versao ? "PHD2 " + s.versao + (s.escala ? ` · ${num(s.escala)}″/pixel` : " · sem calibração (valores em pixels)") : "";
    const agora = Date.now(), recente = s?.alertas.filter(a => agora - a.t < 30000).pop();
    if (s && !conectado && s.erro) el("g-aviso").textContent = s.erro; else if (recente && recente.t > manual.t) el("g-aviso").textContent = recente.msg;
  }
  function renderTudo() { atualizarEstado(); atualizarTiles(); if (!sobre) desenharGrafico(); desenharAlvo(); desenharTabela(); }

  async function consultar() {
    try {
      const s: Snap = await dep.servidor("/phd2/estado", JSON.stringify({ desde: ultima }));
      if (s.seq < ultima) { passos = []; ultima = 0; return consultar(); } /* o servidor reiniciou */
      snap = s;
      if (s.passos.length) { passos.push(...s.passos); passos = passos.slice(-1500); ultima = s.seq; }
      if (!s.conectado) { passos = []; ultima = 0; }
      pausadoLocal = s.estado === "Paused";
      renderTudo();
    } catch (e) { /* o programa fechou: o resto da tela já avisa */ }
  }
  setInterval(consultar, 1000); consultar();
  new ResizeObserver(() => { if (!sobre && el("painel-guiagem").offsetParent) desenharGrafico(); }).observe(el("g-grafico"));

  const cmd = async (metodo: string, params: unknown[] = []) => (await dep.servidor("/phd2/comando", JSON.stringify({ metodo, params }))).resultado;
  const tenta = (f: () => Promise<unknown>) => async () => { try { await f(); } catch (e: any) { avisoG(e.message); dep.aviso(e.message); } await consultar(); };

  el("g-conectar").onclick = tenta(async () => {
    if (snap?.conectado) { await dep.servidor("/phd2/desconectar", "{}"); return; }
    const host = el<HTMLInputElement>("g-host").value.trim(), porta = +el<HTMLInputElement>("g-porta").value;
    try { localStorage.setItem(CHAVE, JSON.stringify({ host, porta })); } catch (e) { /* sem armazenamento */ }
    avisoG("");
    await dep.servidor("/phd2/conectar", JSON.stringify({ host, porta }));
  });
  el("g-buscar").onclick = tenta(async () => { const r = await cmd("find_star"); dep.aviso("Estrela encontrada em " + (Array.isArray(r) ? r.map((v: number) => num(v, 1)).join(", ") : "") + "."); });
  el("g-loop").onclick = tenta(() => cmd("loop"));
  el("g-parar").onclick = tenta(async () => { await cmd("stop_capture"); dep.aviso("Guiagem parada no PHD2."); });
  el("g-pausar").onclick = tenta(() => cmd("set_paused", [!pausadoLocal]));
  el("g-guiar").onclick = tenta(async () => {
    if (!await dep.confirmar("Iniciar a guiagem? O PHD2 vai mandar pulsos de correção à montagem. Se ainda não calibrou (ou se marcou Recalibrar), ele antes calibra, e a calibração move a montagem alguns minutos de arco.", "Iniciar guiagem", "Estou ao lado do telescópio e ele está livre para se mexer."))return;
    await cmd("guide", [settle, el<HTMLInputElement>("g-recal").checked]);
    dep.aviso("Guiagem pedida ao PHD2.");
  });
  el("g-dither").onclick = tenta(async () => {
    if (!await dep.confirmar("Fazer um dither de 5 pixels? A montagem se desloca alguns segundos de arco e o PHD2 espera assentar.", "Fazer dither"))return;
    await cmd("dither", [5, false, settle]);
  });
  el<HTMLSelectElement>("g-janela").onchange = () => { janela = +el<HTMLSelectElement>("g-janela").value; renderTudo(); };

  /* antes de apontar o telescópio para outro lugar: para a guiagem (a estrela sairia do campo) */
  return {
    async pararGuiagemSeAtiva(): Promise<boolean> {
      if (!snap?.conectado || !ATIVOS.includes(snap.estado)) return false;
      await cmd("stop_capture");
      avisoG("Guiagem parada para apontar o telescópio. Inicie de novo depois.");
      return true;
    },
  };
}import { som } from "./som";

