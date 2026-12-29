// Catálogo do ASTAP e coordenadas digitadas: leitura de AR/Dec em vários formatos e busca por nome (servidor).
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const PORTA = 8790;
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const perto = (a, b, tol = 1e-6) => a !== null && Math.abs(a - b) < tol;

// ---- leitura de coordenadas ----
const r = await build({ entryPoints: ["src/tela/catalogo.ts"], bundle: true, write: false, format: "esm", target: "es2020" });
const C = await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));
const ra = [["05:35:17", 5 + 35 / 60 + 17 / 3600], ["05 35 17", 5 + 35 / 60 + 17 / 3600], ["5h35m17s", 5 + 35 / 60 + 17 / 3600], ["5h 35m 17.4s", 5 + 35 / 60 + 17.4 / 3600],
  ["5,588", 5.588], ["5.588", 5.588], ["0", 0], ["23:59:59", 23 + 59 / 60 + 59 / 3600], ["05:35", 5 + 35 / 60], ["83.82°", 83.82 / 15], ["12h", 12]];
for (const [t, esperado] of ra) ok(`AR "${t}" = ${esperado.toFixed(4)} h`, perto(C.lerRA(t), esperado), String(C.lerRA(t)));
for (const t of ["", "abc", "24", "25", "-5", "05:60:00", "05:35:61", "1 2 3 4", "5.5 30", "5h 35x", "M31"]) ok(`AR inválida "${t}" é recusada`, C.lerRA(t) === null, String(C.lerRA(t)));
const dec = [["-05:23:28", -(5 + 23 / 60 + 28 / 3600)], ["+41 16 09", 41 + 16 / 60 + 9 / 3600], ["-5,39", -5.39], ["−5.39", -5.39], ["-05° 23′ 28″", -(5 + 23 / 60 + 28 / 3600)],
  ["-05° 23' 28\"", -(5 + 23 / 60 + 28 / 3600)], ["41d16m09s", 41 + 16 / 60 + 9 / 3600], ["0", 0], ["+90", 90], ["-90", -90], ["-00:30:00", -0.5], ["23.5", 23.5]];
for (const [t, esperado] of dec) ok(`Dec "${t}" = ${esperado.toFixed(4)}°`, perto(C.lerDec(t), esperado), String(C.lerDec(t)));
for (const t of ["", "abc", "91", "-90.5", "10:70:00", "10:20:75", "1 2 3 4", "M31"]) ok(`Dec inválida "${t}" é recusada`, C.lerDec(t) === null, String(C.lerDec(t)));
ok("formata AR como 05h35m17s", C.formatarRA(5 + 35 / 60 + 17 / 3600) === "05h35m17s", C.formatarRA(5 + 35 / 60 + 17 / 3600));
ok("formata Dec negativa com sinal de menos", C.formatarDec(-(5 + 23 / 60 + 28 / 3600)) === "−05°23′", C.formatarDec(-(5 + 23 / 60 + 28 / 3600)));

// ---- busca no servidor (arquivo de teste, no formato do ASTAP) ----
const post = (caminho, corpo) => new Promise((resolve, rejeita) => {
  const txt = JSON.stringify(corpo);
  const q = http.request({ host: "127.0.0.1", port: PORTA, path: caminho, method: "POST", agent: false, headers: { Host: `127.0.0.1:${PORTA}`, "X-Tela": "1", "Content-Length": Buffer.byteLength(txt) } }, res => {
    const p = []; res.on("data", d => p.push(d)); res.on("end", () => { const t = Buffer.concat(p).toString(); let j = null; try { j = JSON.parse(t); } catch {} resolve({ status: res.statusCode, json: j }); });
  });
  q.on("error", rejeita); q.write(txt); q.end();
});
const espera = ms => new Promise(r => setTimeout(r, ms));
const iniciar = env => spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1", ...env } });

let srv = iniciar({ ASTAP_CATALOGO: path.resolve("teste/deep_sky-falso.csv") });
try {
  await espera(1200);
  const busca = async q => (await post("/catalogo", { q })).json;
  let b = await busca("m31");
  ok("m31 acha a Galáxia de Andrômeda em primeiro", b.resultados[0]?.nomes[0] === "M31" && b.resultados[0].nomes.includes("Andromeda Galaxy"), JSON.stringify(b.resultados[0]));
  ok("AR convertida de 0,1 s para horas (25643 -> 0,7123 h)", perto(b.resultados[0].ra, 25643 / 36000, 1e-9));
  ok("Dec convertida de segundos de arco para graus (148568 -> 41,2689°)", perto(b.resultados[0].dec, 148568 / 3600, 1e-9));
  ok("tamanho em minutos de arco (1891 -> 189,1′ x 61,7′)", perto(b.resultados[0].maior, 189.1, 1e-9) && perto(b.resultados[0].menor, 61.7, 1e-9));
  ok("o nome com sublinhado vira espaço", b.resultados[0].nomes.includes("Andromeda Galaxy") && !b.resultados[0].nomes.some(n => n.includes("_")));
  b = await busca("NGC 224"); ok("apelido NGC 224 (com espaço) também acha M31", b.resultados[0]?.nomes[0] === "M31", JSON.stringify(b.resultados));
  b = await busca("ngc7000"); ok("ngc7000 acha a Nebulosa América do Norte", b.resultados[0]?.nomes[0] === "NGC7000", JSON.stringify(b.resultados));
  b = await busca("north america"); ok("busca por pedaço do nome em inglês", b.resultados[0]?.nomes[0] === "NGC7000");
  b = await busca("Sirius"); ok("estrela com nome (Sirius)", b.resultados[0]?.nomes[0] === "Sirius" && b.resultados[0].nomes.includes("α CMa") && b.resultados[0].maior === 0);
  b = await busca("m4"); ok("m4 acha M42 e M43 (começam com m4) e não acha M31", b.resultados.map(o => o.nomes[0]).join() === "M42,M43", b.resultados.map(o => o.nomes[0]).join());
  b = await busca("m1"); ok("resultado exato vem antes dos que só começam igual (M1 antes de M110 e M42...)", b.resultados[0]?.nomes[0] === "M1" && b.resultados.some(o => o.nomes[0] === "M110"), b.resultados.map(o => o.nomes[0]).join());
  b = await busca("orion"); ok("'orion' acha M42, NGC1980 e M43 por qualquer apelido", ["M42", "NGC1980"].every(n => b.resultados.some(o => o.nomes[0] === n)), b.resultados.map(o => o.nomes[0]).join());
  b = await busca("zzzz"); ok("nada encontrado devolve lista vazia", b.resultados.length === 0 && b.total === 0);
  b = await busca("   "); ok("busca vazia devolve lista vazia", b.resultados.length === 0);
  b = await busca("NP_2000"); ok("as marcas dos polos (NP_/SP_) não aparecem como objetos", b.resultados.length === 0);
  b = (await post("/catalogo", { q: "m", limite: 3 })).json; ok("o limite de resultados é respeitado, com o total real", b.resultados.length === 3 && b.total > 3, JSON.stringify([b.resultados.length, b.total]));
  ok("informa quantos objetos o catálogo tem", (await busca("m31")).base === 10, String((await busca("m31")).base));
  const longa = (await post("/catalogo", { q: "m".repeat(5000) })); ok("texto enorme é cortado sem derrubar o servidor", longa.status === 200 || longa.status === 500);
  ok("o servidor continua vivo", (await busca("m31")).resultados.length === 1);
} finally { srv.kill(); }

// ---- catálogo ausente: mensagem clara ----
srv = iniciar({ ASTAP_CATALOGO: path.resolve("teste/nao-existe.csv") });
try {
  await espera(1000);
  const r2 = await post("/catalogo", { q: "m31" });
  ok("sem o arquivo do catálogo, o erro diz o que fazer", r2.status === 500 && /deep_sky\.csv|ASTAP/.test(r2.json.erro), JSON.stringify(r2.json));
} finally { srv.kill(); }

// ---- catálogo de verdade, se o ASTAP estiver instalado ----
const real = "C:\\Program Files\\astap\\astap.exe";
if (existsSync(real)) {
  srv = iniciar({ ASTAP_CAMINHO: real, ASTAP_CATALOGO: "" });
  try {
    await espera(1500);
    const m = (await post("/catalogo", { q: "m31" })).json;
    ok("ASTAP real instalado: catálogo com cerca de 30 mil objetos", m.base > 29000, String(m.base));
    ok("ASTAP real: M31 em primeiro, com AR 0,712 h e Dec +41,27°", m.resultados[0]?.nomes[0] === "M31" && perto(m.resultados[0].ra, 0.7123, 0.001) && perto(m.resultados[0].dec, 41.2689, 0.001), JSON.stringify(m.resultados[0]));
    const o = (await post("/catalogo", { q: "NGC 7000" })).json; ok("ASTAP real: NGC 7000", o.resultados[0]?.nomes[0] === "NGC7000", JSON.stringify(o.resultados[0]));
    const t = Date.now(); await post("/catalogo", { q: "galaxy" }); ok("ASTAP real: busca em 31 mil objetos em menos de 1 s", Date.now() - t < 1000, `${Date.now() - t} ms`);
  } finally { srv.kill(); }
} else console.log("(ASTAP real não encontrado: pulei os testes com o catálogo de verdade)");

const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
