// Testa o OnStepBR.exe (lançador sem janela preta). O navegador é suprimido; nada toca equipamento.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const PORTA = 8797, EXE = path.resolve("OnStepBR.exe"), LOG = path.resolve("logs", "servidor.log");
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ps = comando => execFileSync("powershell", ["-NoProfile", "-Command", comando], { encoding: "utf8" }).trim();
const get = () => fetch(`http://127.0.0.1:${PORTA}/`).then(r => r.text()).catch(() => null);
const rodar = (env = {}) => {
  const t0 = Date.now();
  const p = spawn(EXE, [], { env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ...env }, stdio: "ignore" });
  const fim = new Promise(r => p.once("exit", c => r({ codigo: c, ms: Date.now() - t0 })));
  return { p, fim };
};

ok("OnStepBR.exe existe", existsSync(EXE));
let l1;
try {
  // 1) abre o servidor escondido
  const pidAntes = new Set(ps("(Get-Process node -ErrorAction SilentlyContinue).Id").split(/\s+/));
  l1 = rodar();
  const r1 = await l1.fim;
  ok("o lançador termina sozinho sem erro (código 0)", r1.codigo === 0 && r1.ms < 8000, JSON.stringify(r1));
  const html = await get();
  ok("o servidor ficou rodando depois que o lançador saiu", !!html && html.includes("<title>OnStepBR</title>"));
  const pid = ps(`(Get-NetTCPConnection -LocalPort ${PORTA} -State Listen).OwningProcess`);
  ok("quem escuta a porta é o node.exe", /node/i.test(ps(`(Get-Process -Id ${pid}).ProcessName`)), pid);
  ok("sem janela: o servidor não tem janela própria", ps(`(Get-Process -Id ${pid}).MainWindowHandle`) === "0");
  ok("sem janela: nenhuma janela com título de console do node", ps(`@(Get-Process | Where-Object { $_.MainWindowTitle -match 'node\\.exe|servidor\\.cjs' }).Count`) === "0");

  // 2) abrir de novo com ele rodando: não duplica
  const r2 = await rodar().fim;
  ok("segunda abertura sai sem erro (já estava rodando)", r2.codigo === 0, JSON.stringify(r2));
  ok("continua um único servidor na porta", ps(`@(Get-NetTCPConnection -LocalPort ${PORTA} -State Listen).Count`) === "1");
  const log = existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
  ok("registro em logs/servidor.log", /iniciado na porta 8797/.test(log) && /ja estava rodando/.test(log), log.slice(-200));

  // 3) Fechar encerra tudo
  const sair = await fetch(`http://127.0.0.1:${PORTA}/sair`, { method: "POST", headers: { "X-Tela": "1" }, body: "{}" });
  ok("/sair responde 200", sair.status === 200);
  let caiu = false; for (let i = 0; i < 20 && !caiu; i++) { await espera(250); caiu = (await get()) === null; }
  ok("o servidor encerra", caiu);

  // 4) sem Node: mostra o aviso na tela
  const sem = rodar({ PATH: "C:\\Windows\\System32", ProgramFiles: "C:\\nao-existe", "ProgramFiles(x86)": "C:\\nao-existe", LOCALAPPDATA: "C:\\nao-existe" });
  await espera(2500);
  const titulo = ps(`(Get-Process -Id ${sem.p.pid} -ErrorAction SilentlyContinue).MainWindowTitle`);
  ok("sem Node.js aparece o aviso 'OnStepBR' e o lançador espera", sem.p.exitCode === null && titulo === "OnStepBR", `exit=${sem.p.exitCode} titulo=${titulo}`);
  sem.p.kill();
} finally {
  await fetch(`http://127.0.0.1:${PORTA}/sair`, { method: "POST", headers: { "X-Tela": "1" }, body: "{}" }).catch(() => {});
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
