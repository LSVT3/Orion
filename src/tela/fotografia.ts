// Aba Fotografia: a central das fotos. Pasta de destino, temporizador, ISO, exposição, quantidade e a prévia de cada uma.
import { som } from "./som";
import { $, aviso, espera } from "./base";
import { camera } from "./estado";
import { servidor } from "./comunicacao";
import { focalMm } from "./equipamento";

const CHAVE = "onstepbr:fotografia", CAMPOS = ["fo-pasta", "fo-nome", "fo-qtd", "fo-expo", "fo-iso", "fo-atraso", "fo-intervalo"];
let rodando = false, parar = false;

const campo = (id: string) => $<HTMLInputElement>(id);
const numero = (id: string, min: number, max: number) => Math.max(min, Math.min(max, Number(campo(id).value.replace(",", ".")) || min));
const status = (t: string) => { $("fo-status").textContent = t; };
const guardar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(CAMPOS.map(id => [id, campo(id).value])))); } catch (e) {} };

/** espera contando os segundos na tela; sai na hora se mandarem parar */
async function contar(segundos: number, texto: (resta: number) => string) {
  const fim = Date.now() + segundos * 1000;
  while (!parar && Date.now() < fim) { status(texto(Math.ceil((fim - Date.now()) / 1000))); await espera(200); }
}
function botoes() {
  $<HTMLButtonElement>("fo-iniciar").disabled = rodando;
  $("fo-parar").hidden = !rodando;
}
/** mostra uma foto grande no palco (a aba Fotografia troca o 3D pela última foto) */
function mostrarGrande(url: string, legenda: string, botao?: HTMLElement) {
  const img = $<HTMLImageElement>("fo-img"); img.src = url; img.hidden = false; $("fo-vazio").hidden = true; $("fo-legenda").textContent = legenda;
  document.querySelectorAll("#fo-fotos button").forEach(x => x.classList.toggle("on", x === botao));
}
function miniatura(url: string, texto: string, legenda: string) {
  const b = document.createElement("button"), img = document.createElement("img"), s = document.createElement("small");
  img.src = url; img.alt = texto; s.textContent = texto; b.append(img, s); b.title = texto;
  b.onclick = () => mostrarGrande(url, legenda, b);
  const lista = $("fo-fotos"); lista.prepend(b);
  while (lista.childElementCount > 60) lista.lastElementChild!.remove();
  mostrarGrande(url, legenda, b); lista.scrollLeft = 0;
}
/** a aba Fotografia mostra a última foto no palco, no lugar do telescópio 3D */
export function mostrarFotos(sim: boolean) {
  $("fo-palco").hidden = !sim; document.body.classList.toggle("nofoto", sim);
}

async function rodada() {
  if (rodando) return;
  if (!camera) { status("Conecte a câmera primeiro."); return; }
  const total = Math.round(numero("fo-qtd", 1, 999)), expo = numero("fo-expo", 0.001, 900), atraso = numero("fo-atraso", 0, 3600), intervalo = numero("fo-intervalo", 0, 3600);
  rodando = true; parar = false; botoes(); guardar();
  let feitas = 0; $("fo-prog").hidden = false; $("fo-barra").style.width = "0%";
  try {
    await contar(atraso, r => "Começa em " + r + " s");
    for (let i = 1; i <= total && !parar; i++) {
      if (i > 1) await contar(intervalo, r => "Próxima foto em " + r + " s (" + feitas + " de " + total + " prontas)");
      if (parar) break;
      const t0 = Date.now(), relogio = setInterval(() => status("Foto " + i + " de " + total + " · " + Math.round((Date.now() - t0) / 1000) + " s de " + String(expo).replace(".", ",") + " s"), 500);
      status("Foto " + i + " de " + total + "...");
      let r: any;
      try { r = await servidor("/camera/foto-salvar", JSON.stringify({ segundos: expo, iso: campo("fo-iso").value, pasta: campo("fo-pasta").value, nome: campo("fo-nome").value, numero: i, focal: focalMm() || "" })); }
      finally { clearInterval(relogio); }
      feitas++;
      const arquivo = r.arquivo.split(/[\\/]/).pop()!;
      const iso = campo("fo-iso").value || "ISO da câmera", legenda = "Foto " + i + " de " + total + " · " + String(expo).replace(".", ",") + " s · " + (/^\d/.test(iso) ? "ISO " + iso : iso);
      miniatura(r.previa, arquivo, legenda);
      $("fo-barra").style.width = Math.round(feitas / total * 100) + "%";
      $<HTMLImageElement>("previa-img").src = r.previa; $("previa-txt").textContent = i + " de " + total + " · " + arquivo; $("previa").hidden = false; /* a janelinha de prévia vale nas outras abas */
    }
    status((parar ? "Parado: " : "Pronto: ") + feitas + " de " + total + " fotos salvas."); if (!parar) som("fotos");
  } catch (e: any) {
    status(parar ? "Parado: " + feitas + " de " + total + " fotos salvas." : e.message); if (!parar) aviso(e.message);
  }
  rodando = false; botoes();
}

export function iniciarFotografia() {
  try { const g = JSON.parse(localStorage.getItem(CHAVE) || "{}"); for (const id of CAMPOS) if (typeof g[id] === "string") campo(id).value = g[id]; } catch (e) {}
  CAMPOS.forEach(id => $(id).addEventListener("change", guardar));
  if (!campo("fo-pasta").value) servidor("/pasta/padrao", "{}").then((r: any) => { if (!campo("fo-pasta").value) campo("fo-pasta").value = r.pasta; }).catch(() => {});
  $("fo-escolher").onclick = async () => {
    status("Escolha a pasta na janela do Windows (pode abrir atrás do Orion).");
    try { const r = await servidor("/pasta/escolher", JSON.stringify({ atual: campo("fo-pasta").value })); if (r.pasta) { campo("fo-pasta").value = r.pasta; guardar(); } status(""); }
    catch (e: any) { status(e.message); }
  };
  $("fo-conectar").onclick = () => $("camconectar").click(); /* a mesma conexão da aba Equipamento */
  new MutationObserver(() => { $("fo-camera").textContent = $("camnome").textContent; }).observe($("camnome"), { childList: true, characterData: true, subtree: true });
  $("fo-iniciar").onclick = () => void rodada();
  const interromper = () => { if (!rodando) return; parar = true; status("Parando..."); servidor("/camera/cancelar", "{}").catch(() => {}); };
  $("fo-parar").onclick = interromper;
  $("parar").addEventListener("click", interromper);
  botoes();
}
