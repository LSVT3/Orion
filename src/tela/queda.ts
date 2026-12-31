// Faixa vermelha no topo quando a placa ou a câmera perdem a conexão.
import { $ } from "./base";

const caidas = new Set<"placa" | "câmera">();
function mostrar() {
  $("aviso-queda").hidden = !caidas.size;
  $("aviso-queda-txt").textContent = "⚠ " + (caidas.size > 1 ? "Placa e câmera desconectadas" : caidas.has("placa") ? "Placa desconectada" : "Câmera desconectada");
}
export function caiu(o: "placa" | "câmera") { caidas.add(o); mostrar(); }
export function voltou(o: "placa" | "câmera") { caidas.delete(o); mostrar(); }
export function iniciarQueda() { $("aviso-queda").onclick = () => document.querySelector<HTMLButtonElement>('[data-aba="conexao"]:not(.on)')?.click(); }
