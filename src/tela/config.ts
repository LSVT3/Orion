// Aba Configurações: aparência do programa. A escolha fica guardada neste computador.
import { $ } from "./base";
import { cena } from "./estado";
import type { Modelo } from "./modelos3d";

const CHAVE = "onstepbr:tema", CHAVE_FUNDO = "onstepbr:fundo";
const FUNDOS: [string, string][] = [["", "Montanhas"], ["colinas", "Colinas"], ["horizonte", "Horizonte"], ["estrelas", "Céu estrelado"], ["liso", "Só o degradê"]];
/** as cores de cada tema ficam no CSS (body[data-tema]); aqui só o nome e as três da amostra */
const TEMAS: [string, string, string, string, string][] = [
  ["", "Instrumento", "#1b1d20", "#2e3237", "#c4564a"],
  ["agua", "Verde-água", "#0b3d45", "#175057", "#7df0c1"],
  ["azul", "Azul noite", "#111f3d", "#223a66", "#7ab8ff"],
  ["roxo", "Roxo", "#231a3d", "#3d2e66", "#c4a5ff"],
  ["ambar", "Âmbar", "#2a1f12", "#4d3a20", "#ffc163"],
  ["preto", "Preto", "#000000", "#1c1f22", "#5fd4ff"],
];

function aplicar(tema: string) {
  if (tema) document.body.dataset.tema = tema; else delete document.body.dataset.tema;
  document.querySelectorAll<HTMLButtonElement>("#temas button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.valor === tema)));
}
function aplicarFundo(fundo: string) {
  if (fundo) document.body.dataset.fundo = fundo; else delete document.body.dataset.fundo;
  document.querySelectorAll<HTMLButtonElement>("#fundos button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.valor === fundo)));
}
/** estrelas sempre nos mesmos lugares (sorteio com semente fixa) */
function semearEstrelas() {
  let n = 7;
  const sorte = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (const caixa of document.querySelectorAll<HTMLElement>(".f-estrelas"))
    for (let i = 0; i < 160; i++) {
      const e = document.createElement("i"), t = sorte() < 0.92 ? 1 + sorte() : 2.5 + sorte();
      e.style.cssText = `left:${sorte() * 100}%;top:${sorte() * 100}%;width:${t}px;height:${t}px;opacity:${0.25 + sorte() * 0.55}`;
      caixa.appendChild(e);
    }
}
const CHAVE_MODELO = "onstepbr:modelo", CHAVE_SEGREDO = "onstepbr:espaciais";
/** telescópio desenhado na tela. O Hubble é o segredo: aparece com 5 cliques no título do cartão */
function iniciarModelos() {
  const ler = (k: string) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
  const guardar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const aplicarModelo = (m: Modelo) => {
    cena.modelo = m;
    document.querySelectorAll<HTMLButtonElement>("#modelos button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.valor === m)));
  };
  const botao = (valor: Modelo, nome: string) => {
    const b = document.createElement("button");
    b.dataset.valor = valor; b.textContent = nome; b.onclick = () => { aplicarModelo(valor); guardar(CHAVE_MODELO, valor); };
    $("modelos").appendChild(b);
  };
  botao("", "Meu 130/900"); botao("dobson", "Dobson 203/1200");
  let abertos = false;
  const abrirSegredo = () => { if (abertos) return; abertos = true; botao("hubble", "Hubble"); guardar(CHAVE_SEGREDO, "1"); };
  if (ler(CHAVE_SEGREDO)) abrirSegredo();
  let cliques = 0, ultimo = 0;
  $("modelos-titulo").onclick = () => {
    cliques = Date.now() - ultimo < 1200 ? cliques + 1 : 1; ultimo = Date.now();
    if (cliques >= 5) { abrirSegredo(); aplicarModelo(cena.modelo); }
  };
  const salvo = ler(CHAVE_MODELO) as Modelo;
  aplicarModelo(["dobson", "hubble"].includes(salvo) ? salvo : "");
}
export function iniciarConfig() {
  iniciarModelos();
  semearEstrelas();
  for (const [valor, nome] of FUNDOS) {
    const b = document.createElement("button");
    b.dataset.valor = valor; b.textContent = nome;
    b.onclick = () => { aplicarFundo(valor); try { localStorage.setItem(CHAVE_FUNDO, valor); } catch (e) {} };
    $("fundos").appendChild(b);
  }
  let fundo = ""; try { fundo = localStorage.getItem(CHAVE_FUNDO) || ""; } catch (e) {}
  aplicarFundo(FUNDOS.some(f => f[0] === fundo) ? fundo : "");
  for (const [valor, nome, fundo, botao, destaque] of TEMAS) {
    const b = document.createElement("button"), amostra = document.createElement("i"), rotulo = document.createElement("span");
    b.dataset.valor = valor; rotulo.textContent = nome;
    amostra.style.background = `linear-gradient(135deg,${fundo} 0 45%,${botao} 45% 70%,${destaque} 70%)`;
    b.append(amostra, rotulo);
    b.onclick = () => { aplicar(valor); try { localStorage.setItem(CHAVE, valor); } catch (e) {} };
    $("temas").appendChild(b);
  }
  let salvo = ""; try { salvo = localStorage.getItem(CHAVE) || ""; } catch (e) {}
  aplicar(TEMAS.some(t => t[0] === salvo) ? salvo : "");
}
