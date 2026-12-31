// Sons curtos de aviso, gerados na hora (sem arquivos). Liga e desliga nas Configurações.
import { $ } from "./base";

const CHAVE = "onstepbr:som";
/* cada som: [frequência em Hz, início e duração em segundos] */
const SONS = {
  chegou: [[660, 0, 0.14], [880, 0.14, 0.14], [1320, 0.28, 0.3]],
  conectou: [[520, 0, 0.12], [780, 0.12, 0.2]],
  desconectou: [[780, 0, 0.12], [520, 0.12, 0.2]],
  caiu: [[440, 0, 0.22], [330, 0.28, 0.22], [220, 0.56, 0.4]],
  parar: [[240, 0, 0.18]],
  fotos: [[780, 0, 0.12], [980, 0.16, 0.12], [780, 0.32, 0.12], [1180, 0.48, 0.34]],
  alinhamento: [[590, 0, 0.16], [740, 0.18, 0.16], [880, 0.36, 0.32]],
  estrela: [[880, 0, 0.14], [440, 0.2, 0.14], [880, 0.4, 0.14], [440, 0.6, 0.3]],
} as const;

let audio: AudioContext | null = null, ligado = true;

export function som(nome: keyof typeof SONS) {
  (window as any).__sons?.push(nome); /* os testes conferem por aqui */
  if (!ligado) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
    for (const [freq, inicio, dura] of SONS[nome]) {
      const t = audio.currentTime + inicio, o = audio.createOscillator(), g = audio.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + dura);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dura + 0.02);
    }
  } catch (e) {} /* sem áudio no computador: o resto segue igual */
}

export function iniciarSom() {
  const caixa = $<HTMLInputElement>("som");
  try { ligado = localStorage.getItem(CHAVE) !== "nao"; } catch (e) {}
  caixa.checked = ligado;
  caixa.onchange = () => {
    ligado = caixa.checked; try { localStorage.setItem(CHAVE, ligado ? "sim" : "nao"); } catch (e) {}
    if (ligado) som("conectou");
  };
}
