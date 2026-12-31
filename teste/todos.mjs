// Roda todos os testes, um por vez, sem parar na primeira falha, e mostra o resumo no fim.
// Uso: npm test  (antes: npm run build e npm run celular)
import { spawn } from "node:child_process";

const TESTES = ["efemerides", "alinhamento", "catalogo", "simulacao", "alca-painel", "clima", "eclipses", "eventos", "tppa-ir", "ceu-campo", "info",
  "servidor", "phd2", "guiagem-ui", "camera-fits", "queda", "janela-app", "app", "lancador", "lancador-splash", "celular"];
/* mostra a saída na hora e guarda o que foi escrito, para o resumo */
const rodar = nome => new Promise(fim => {
  const p = spawn(process.execPath, ["teste/" + nome + ".mjs"], { stdio: ["inherit", "pipe", "pipe"], timeout: 300000 });
  let saida = "";
  for (const [de, para] of [[p.stdout, process.stdout], [p.stderr, process.stderr]]) de.on("data", d => { saida += d; para.write(d); });
  p.on("close", (codigo, sinal) => fim({ codigo, sinal, saida }));
});
const falhas = [];
for (const nome of TESTES) {
  console.log("\n=== " + nome);
  const r = await rodar(nome);
  if (r.codigo === 0) continue;
  falhas.push(nome + (r.sinal ? " (demorou demais)" : ""));
  if (!process.env.GITHUB_ACTIONS) continue;
  /* anotação do GitHub: aparece no resumo da execução, sem precisar abrir o log */
  const linhas = r.saida.split(/\r?\n/).filter(l => /^FALH|Error/.test(l));
  const texto = (linhas.length ? linhas : r.saida.trim().split(/\r?\n/).slice(-5)).slice(0, 8).join("\n");
  console.log("::error title=teste " + nome + "::" + texto.replace(/%/g, "%25").replace(/\n/g, "%0A").slice(0, 3000));
}
console.log(falhas.length ? "\nFALHARAM: " + falhas.join(", ") : "\nTodos os " + TESTES.length + " testes passaram.");
process.exit(falhas.length ? 1 : 0);
