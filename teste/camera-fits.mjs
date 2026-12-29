// Teste da ponte camera.ps1 com a CÂMERA FALSA: protocolo, arquivo FITS e abortar.
// Não testa o driver ASCOM de verdade (não há câmera nesta máquina).
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", "camera.ps1", "-Falsa"], { windowsHide: true });
let resto = "", id = 0; const esperando = new Map();
p.stdout.setEncoding("utf8");
p.stdout.on("data", d => { resto += d; let i; while ((i = resto.indexOf("\n")) >= 0) { const l = resto.slice(0, i).trim(); resto = resto.slice(i + 1); try { const m = JSON.parse(l); esperando.get(m.id)?.(m); } catch {} } });
p.stderr.on("data", d => console.log("stderr:", d.toString()));
const chamar = (cmd, dados = {}) => new Promise(r => { const n = ++id; esperando.set(n, r); p.stdin.write(JSON.stringify({ id: n, cmd, ...dados }) + "\n"); });
const espera = ms => new Promise(r => setTimeout(r, ms));

const arq = path.join(tmpdir(), "teste-fits-" + process.pid + ".fits");
try {
  let r = await chamar("pronto"); ok("sem câmera conectada dá erro", !r.ok && /Conecte a camera/.test(r.erro), JSON.stringify(r));
  r = await chamar("conectar"); ok("conecta na câmera falsa", r.ok && r.r.nome === "Camera falsa (teste)", JSON.stringify(r));
  const i = r.r.info ?? {};
  ok("lê resolução e pixel da câmera", i.resX === 64 && i.resY === 48 && i.pixX === 3.76 && i.pixY === 3.76, JSON.stringify(i));
  ok("lê binning máximo, tipo de sensor e descrição", i.maxBin === 4 && i.tipo === 1 && i.descricao === "Camera falsa para testes", JSON.stringify(i));

  r = await chamar("expor", { segundos: 0.8 }); ok("inicia exposição", r.ok, JSON.stringify(r));
  r = await chamar("pronto"); ok("ainda não está pronta no início", r.ok && r.r.pronto === false, JSON.stringify(r));
  await espera(1000);
  r = await chamar("pronto"); ok("fica pronta depois do tempo", r.ok && r.r.pronto === true, JSON.stringify(r));

  r = await chamar("salvar", { caminho: arq, focal: 530 }); ok("salva FITS", r.ok, JSON.stringify(r));
  const b = readFileSync(arq);
  ok("tamanho múltiplo de 2880", b.length % 2880 === 0, String(b.length));
  const cab = b.subarray(0, 2880).toString("ascii");
  const cartoes = cab.match(/.{80}/g).map(c => c.trimEnd());
  const val = k => cartoes.find(c => c.startsWith(k.padEnd(8) + "="))?.slice(10).trim();
  ok("cabeçalho SIMPLE/BITPIX/NAXIS", val("SIMPLE") === "T" && val("BITPIX") === "32" && val("NAXIS") === "2");
  ok("binning 2: 32 x 24", val("NAXIS1") === "32" && val("NAXIS2") === "24", val("NAXIS1") + "x" + val("NAXIS2"));
  ok("FOCALLEN/XPIXSZ/YPIXSZ", val("FOCALLEN") === "530.0" && val("XPIXSZ") === "7.52" && val("YPIXSZ") === "7.52", [val("FOCALLEN"), val("XPIXSZ"), val("YPIXSZ")].join(" "));
  ok("cartão END presente", cartoes.includes("END"));
  const pixel = (x, y) => b.readInt32BE(2880 + (y * 32 + x) * 4); // linha por linha, x mais rápido
  ok("pixel (0,0) = 0", pixel(0, 0) === 0);
  ok("pixel (5,0) = 500 (x varia mais rápido)", pixel(5, 0) === 500, String(pixel(5, 0)));
  ok("pixel (0,7) = 7", pixel(0, 7) === 7, String(pixel(0, 7)));
  ok("pixel (31,23) = 3123", pixel(31, 23) === 3123, String(pixel(31, 23)));
  ok("tamanho dos dados = 32*24*4 arredondado", b.length === 2880 + Math.ceil(32 * 24 * 4 / 2880) * 2880, String(b.length));

  r = await chamar("salvar", { caminho: arq, focal: 0 }); const c2 = readFileSync(arq).subarray(0, 2880).toString("ascii");
  ok("sem focal, sem cartões extras", r.ok && !c2.includes("FOCALLEN"));

  // abortar: exposição longa nunca fica pronta depois de abortar
  await chamar("expor", { segundos: 30 }); await chamar("abortar");
  r = await chamar("pronto"); ok("abortar interrompe a exposição", r.ok && r.r.pronto === false, JSON.stringify(r));
  r = await chamar("comando-que-nao-existe"); ok("comando desconhecido dá erro e continua vivo", !r.ok);
  r = await chamar("pronto"); ok("ponte continua respondendo após erro", r.ok);
  await chamar("sair");
} finally {
  p.kill(); rmSync(arq, { force: true });
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
