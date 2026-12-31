// Testa o Orion.exe (lançador sem janela preta). O navegador é suprimido; nada toca equipamento.
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const PORTA = 8797, EXE = path.resolve("Orion.exe"), LOG = path.resolve("logs", "servidor.log");
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const espera = ms => new Promise(r => setTimeout(r, ms));
const ps = comando => execFileSync("powershell", ["-NoProfile", "-Command", comando], { encoding: "utf8" }).trim();
/* uma conexão nova a cada chamada (sem reaproveitar), para não pegar conexão que o servidor derrubou ao encerrar */
const chamar = (metodo, caminho) => new Promise(resolve => {
  const r = http.request({ host: "127.0.0.1", port: PORTA, path: caminho, method: metodo, agent: false, headers: { "X-Tela": "1", "Content-Length": metodo === "POST" ? 2 : 0 } }, res => {
    const partes = []; res.on("data", d => partes.push(d)); res.on("end", () => resolve({ status: res.statusCode, texto: Buffer.concat(partes).toString() }));
  });
  r.on("error", () => resolve(null)); if (metodo === "POST") r.write("{}"); r.end();
});
const get = async () => (await chamar("GET", "/"))?.texto ?? null;
/* no Windows o nome da variável não diferencia maiúsculas: tira a original antes de trocar, senão ela vence */
const ambiente = env => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !Object.keys(env).some(n => n.toLowerCase() === k.toLowerCase()))), ...env });
const rodar = (env = {}) => {
  const t0 = Date.now();
  const p = spawn(EXE, [], { env: ambiente({ TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ...env }), stdio: "ignore" });
  const fim = new Promise(r => p.once("exit", c => r({ codigo: c, ms: Date.now() - t0 })));
  return { p, fim };
};

ok("Orion.exe existe", existsSync(EXE));
let l1;
try {
  // 1) abre o servidor escondido
  const pidAntes = new Set(ps("(Get-Process node -ErrorAction SilentlyContinue).Id").split(/\s+/));
  l1 = rodar();
  const r1 = await l1.fim;
  ok("o lançador termina sozinho sem erro (código 0)", r1.codigo === 0 && r1.ms < 8000, JSON.stringify(r1));
  const html = await get();
  ok("o servidor ficou rodando depois que o lançador saiu", !!html && html.includes("<title>Orion</title>"));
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
  const sair = await chamar("POST", "/sair");
  ok("/sair responde 200", sair?.status === 200, JSON.stringify(sair));
  let caiu = false; for (let i = 0; i < 20 && !caiu; i++) { await espera(250); caiu = (await get()) === null; }
  ok("o servidor encerra", caiu);

  // 4) sem Node: mostra o aviso na tela
  const sem = rodar({ PATH: "C:\\Windows\\System32", ProgramW6432: "C:\\nao-existe", ProgramFiles: "C:\\nao-existe", "ProgramFiles(x86)": "C:\\nao-existe", LOCALAPPDATA: "C:\\nao-existe" });
  /* logo depois de compilar, o antivírus pode segurar o .exe: espera a janela aparecer */
  let titulo = "";
  for (let i = 0; i < 20 && !titulo && sem.p.exitCode === null; i++) { await espera(1000); titulo = ps(`(Get-Process -Id ${sem.p.pid} -ErrorAction SilentlyContinue).MainWindowTitle`); }
  ok("sem Node.js aparece o aviso 'Orion' e o lançador espera", sem.p.exitCode === null && titulo === "Orion", `exit=${sem.p.exitCode} titulo=${titulo}`);
  sem.p.kill();
} finally {
  await chamar("POST", "/sair");
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
