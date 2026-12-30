// Aba Configurações: aparência do programa. A escolha fica guardada neste computador.
import { $ } from "./base";

const CHAVE = "onstepbr:tema";
/** as cores de cada tema ficam no CSS (body[data-tema]); aqui só o nome e as três da amostra */
const TEMAS: [string, string, string, string, string][] = [
  ["", "Verde-água", "#0b3d45", "#175057", "#7df0c1"],
  ["azul", "Azul noite", "#111f3d", "#223a66", "#7ab8ff"],
  ["grafite", "Grafite", "#1d2024", "#34393f", "#e8eaed"],
  ["roxo", "Roxo", "#231a3d", "#3d2e66", "#c4a5ff"],
  ["ambar", "Âmbar", "#2a1f12", "#4d3a20", "#ffc163"],
  ["preto", "Preto", "#000000", "#1c1f22", "#5fd4ff"],
];

function aplicar(tema: string) {
  if (tema) document.body.dataset.tema = tema; else delete document.body.dataset.tema;
  document.querySelectorAll<HTMLButtonElement>("#temas button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.valor === tema)));
}
export function iniciarConfig() {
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
