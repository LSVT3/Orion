// Roda todos os testes (vários ao mesmo tempo no PC, um por vez no GitHub; TESTES_JUNTOS muda isso), sem parar na primeira falha, e mostra o resumo no fim.
// Uso: npm test  (antes: npm run build e npm run celular)
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";

const TESTES = ["efemerides", "alinhamento", "catalogo", "simulacao", "alca-painel", "clima", "eclipses", "eventos", "tppa-ir", "ceu-campo", "info",
  "servidor", "phd2", "guiagem-ui", "camera-fits", "queda", "janela-app", "app", "lancador", "lancador-splash", "celular"];
/* a máquina do GitHub é bem mais lenta: o simulacao leva mais de 3 min num PC bom */
const LIMITE = 10 * 60000, NO_GITHUB = !!process.env.GITHUB_ACTIONS;
/* estes abrem o programa de verdade (janelas, processos e o mesmo logs/servidor.log): rodam um por vez, no fim */
const SOZINHOS = ["janela-app", "app", "lancador", "lancador-splash"];
/* vários ao mesmo tempo só no PC de quem desenvolve; a máquina do GitHub é fraca e faria testes falharem à toa */
const JUNTOS = NO_GITHUB ? 1 : Number(process.env.TESTES_JUNTOS) || Math.max(1, Math.min(4, Math.floor(availableParallelism() / 3)));
/* a saída de cada teste sai inteira quando ele termina, para não se misturar com a dos outros */
const rodar = nome => new Promise(fim => {
  const p = spawn(process.execPath, ["teste/" + nome + ".mjs"], { stdio: ["ignore", "pipe", "pipe"], timeout: LIMITE });
  const inicio = Date.now();
  let saida = "";
  for (const de of [p.stdout, p.stderr]) de.on("data", d => saida += d);
  p.on("close", (codigo, sinal) => fim({ codigo, sinal, saida, segundos: Math.round((Date.now() - inicio) / 1000) }));
});
const mostrar = (titulo, r) => console.log("\n=== " + titulo + "\n" + r.saida.trimEnd() + "\n(" + titulo + ": " + r.segundos + " s)");
const erros = r => r.saida.split(/\r?\n/).filter(x => /^FALH|Error/.test(x));
const falhas = [];
async function testar(nome) {
  let r = await rodar(nome);
  mostrar(nome, r);
  if (r.codigo === 0) return;
  if (NO_GITHUB || JUNTOS > 1) { /* uma segunda tentativa: só reprova o que falha duas vezes; o que passa na segunda fica anotado */
    const antes = r;
    r = await rodar(nome);
    mostrar(nome + " (segunda tentativa)", r);
    if (r.codigo === 0) {
      const motivo = antes.sinal ? "Na primeira, demorou demais." : erros(antes).slice(0, 4).join(" | ");
      console.log((NO_GITHUB ? "::warning title=teste " + nome + " instável::" : "AVISO " + nome + " instável: ") + "passou na segunda tentativa. " + motivo.replace(/%/g, "%25"));
      return;
    }
  }
  falhas.push(nome + (r.sinal ? " (demorou demais)" : ""));
  if (!NO_GITHUB) return;
  /* anotação do GitHub: aparece no resumo da execução, sem precisar abrir o log */
  const linhas = erros(r);
  const texto = (r.sinal ? "DEMOROU DEMAIS (cortado em " + LIMITE / 60000 + " min)\n" : "") + (linhas.length ? linhas : r.saida.trim().split(/\r?\n/).slice(-5)).slice(0, 8).join("\n");
  console.log("::error title=teste " + nome + "::" + texto.replace(/%/g, "%25").replace(/\n/g, "%0A").slice(0, 3000));
}
const comeco = Date.now();
const fila = TESTES.filter(x => JUNTOS === 1 || !SOZINHOS.includes(x));
await Promise.all(Array.from({ length: JUNTOS }, async () => { while (fila.length) await testar(fila.shift()); }));
if (JUNTOS > 1) for (const nome of TESTES.filter(x => SOZINHOS.includes(x))) await testar(nome);
console.log("\nTempo total: " + Math.round((Date.now() - comeco) / 1000) + " s, até " + JUNTOS + " ao mesmo tempo.");
console.log(falhas.length ? "\nFALHARAM: " + falhas.join(", ") : "\nTodos os " + TESTES.length + " testes passaram.");
process.exit(falhas.length ? 1 : 0);
