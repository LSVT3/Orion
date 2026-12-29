// Barra de progresso do Go-To, com estimativa do tempo que falta.
// Compara a posição que a placa informa (:GR# e :GD#) com o destino enviado a ela. Os dois eixos andam ao mesmo tempo,
// então o que falta é a maior das duas diferenças. É uma estimativa: a placa acelera, freia e pode virar no meridiano.
import { $, espera, angulo } from "./base";
import { cmd } from "./comunicacao";

let destino: { ra: number, dec: number } | null = null, vez = 0;
/** guarda o destino que acabou de ser enviado à placa (AR em horas, Dec em graus) */
export const definirDestino = (ra: number, dec: number) => { destino = { ra, dec }; };

const falta = async () => {
  const ra = angulo(await cmd(":GR#")), dec = angulo(await cmd(":GD#"));
  const dra = Math.abs(((((ra - destino!.ra + 12) % 24) + 24) % 24) - 12) * 15;
  return Math.max(dra, Math.abs(dec - destino!.dec));
};
const tempo = (s: number) => s < 60 ? Math.max(1, Math.round(s)) + " s" : Math.floor(s / 60) + " min " + Math.round(s % 60) + " s";
function mostrar(f: number, texto: string) {
  $("goto-prog").hidden = false;
  $("goto-barra").style.width = Math.round(f * 100) + "%";
  $("goto-texto").textContent = Math.round(f * 100) + "% · " + texto;
}
export function esconderProgresso() { vez++; $("goto-prog").hidden = true; }

/** chamar logo depois que a placa aceitar o :MS#; segue sozinho até a montagem parar */
export async function acompanharGoto() {
  if (!destino) return;
  const minha = ++vez, t0 = Date.now();
  try {
    const total = Math.max(0.01, await falta());
    let f = 0;
    mostrar(0, "calculando o tempo...");
    for (;;) {
      await espera(500);
      if (minha !== vez) return;
      const parado = (await cmd(":GU#")).includes("N") && Date.now() - t0 > 1500, resta = await falta();
      if (minha !== vez) return;
      if (parado) {
        if (resta < 1) mostrar(1, "chegou"); else mostrar(f, "parou antes de chegar");
        await espera(3000);
        if (minha === vez) esconderProgresso();
        return;
      }
      f = Math.max(f, Math.min(0.99, 1 - resta / total)); /* a barra não anda para trás */
      const s = (Date.now() - t0) / 1000, andou = total - resta;
      mostrar(f, s > 1.5 && andou > 0.05 ? "faltam cerca de " + tempo(resta * s / andou) : "calculando o tempo...");
    }
  } catch (e) { if (minha === vez) esconderProgresso(); } /* sem posição, sem barra: o aviso de erro vem da leitura normal */
}
export function iniciarProgresso() { $("parar").addEventListener("click", esconderProgresso); }
