// Compara, byte a byte, o FITS do PowerShell (novo) com o do camera.py (antigo) para a mesma imagem.
// Só serve enquanto o camera.py existir; é a prova de que a migração não mudou o arquivo.
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const novo = path.join(tmpdir(), "paridade-novo.fits"), antigo = path.join(tmpdir(), "paridade-antigo.fits");
const py = `
import camera
img=[[x*100+y for y in range(24)] for x in range(32)]
open(r"${antigo}","wb").write(camera.fits(img,{"FOCALLEN":530.0,"XPIXSZ":7.52,"YPIXSZ":7.52}))
`;
execFileSync("python", ["-c", py]);

const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", "camera.ps1", "-Falsa"], { windowsHide: true });
let resto = "", id = 0; const esperando = new Map(); p.stdout.setEncoding("utf8");
p.stdout.on("data", d => { resto += d; let i; while ((i = resto.indexOf("\n")) >= 0) { const l = resto.slice(0, i).trim(); resto = resto.slice(i + 1); try { const m = JSON.parse(l); esperando.get(m.id)?.(m); } catch {} } });
const chamar = (cmd, dados = {}) => new Promise(r => { const n = ++id; esperando.set(n, r); p.stdin.write(JSON.stringify({ id: n, cmd, ...dados }) + "\n"); });
await chamar("conectar"); await chamar("expor", { segundos: 0.1 });
await new Promise(r => setTimeout(r, 300));
await chamar("salvar", { caminho: novo, focal: 530 }); p.kill();

const a = readFileSync(antigo), b = readFileSync(novo);
const igual = Buffer.compare(a, b) === 0;
console.log(igual ? "OK   FITS novo é idêntico ao antigo (" + a.length + " bytes)" : "FALHOU FITS diferente: antigo " + a.length + " bytes, novo " + b.length);
if (!igual) { const i = a.findIndex((v, k) => v !== b[k]); console.log("primeira diferença no byte", i, a.subarray(i, i + 40).toString("latin1"), "|", b.subarray(i, i + 40).toString("latin1")); }
rmSync(antigo, { force: true }); rmSync(novo, { force: true });
process.exit(igual ? 0 : 1);
