// Roda todos os testes, um por vez, sem parar na primeira falha, e mostra o resumo no fim.
// Uso: npm test  (antes: npm run build e npm run celular)
import { spawnSync } from "node:child_process";

const TESTES = ["efemerides", "alinhamento", "catalogo", "simulacao", "alca-painel", "clima", "eclipses", "eventos", "tppa-ir", "ceu-campo", "info",
  "servidor", "phd2", "guiagem-ui", "camera-fits", "janela-app", "lancador", "lancador-splash", "celular"];
const falhas = [];
for (const nome of TESTES) {
  console.log("\n=== " + nome);
  const r = spawnSync(process.execPath, ["teste/" + nome + ".mjs"], { stdio: "inherit", timeout: 300000 });
  if (r.status !== 0) falhas.push(nome + (r.error ? " (" + r.error.message + ")" : ""));
}
console.log(falhas.length ? "\nFALHARAM: " + falhas.join(", ") : "\nTodos os " + TESTES.length + " testes passaram.");
process.exit(falhas.length ? 1 : 0);
