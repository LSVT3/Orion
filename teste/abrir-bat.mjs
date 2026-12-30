// Roda o Abrir.bat de verdade (sem abrir o navegador), pede a tela e encerra tudo.
import { spawn, execSync } from "node:child_process";
import path from "node:path";

const p = spawn("cmd.exe", ["/c", path.resolve("Abrir.bat")], { env: { ...process.env, TELESCOPIO_SEM_NAVEGADOR: "1", TELESCOPIO_PORTA: "8793" }, stdio: ["pipe", "pipe", "pipe"] });
let saida = ""; p.stdout.on("data", d => saida += d); p.stderr.on("data", d => saida += d);
await new Promise(r => setTimeout(r, 3000));
let ok = false, detalhe = "";
try {
  const r = await fetch("http://127.0.0.1:8793/");
  const t = await r.text();
  ok = r.status === 200 && t.includes("<title>Orion</title>");
  detalhe = "GET / -> " + r.status;
} catch (e) { detalhe = "sem resposta: " + e.message; }
try { execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: "ignore" }); } catch {}
console.log((ok ? "OK   " : "FALHOU ") + "Abrir.bat sobe o servidor (" + detalhe + ")");
console.log("--- saída da janela:\n" + saida.trim());
process.exit(ok ? 0 : 1);
