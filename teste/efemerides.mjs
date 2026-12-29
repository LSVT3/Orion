// Confere as efemérides do Sol e da Lua (src/tela/efemerides.ts) contra valores publicados e eventos conhecidos.
import { build } from "esbuild";

const r = await build({ entryPoints: ["src/tela/efemerides.ts"], bundle: true, write: false, format: "esm", target: "es2020" });
const E = await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));

const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const U = s => new Date(s);
const f = (v, c = 4) => Number(v).toFixed(c);

// Sol: exemplo 25.a do livro de Jean Meeus (1992-10-13): AR 198,38083°, Dec -7,78507°
let s = E.sol(U("1992-10-13T00:00:00Z"));
ok("Sol 1992-10-13 (Meeus): AR", Math.abs(s.ra * 15 - 198.38083) < 0.06, f(s.ra * 15));
ok("Sol 1992-10-13 (Meeus): Dec", Math.abs(s.dec + 7.78507) < 0.06, f(s.dec));
ok("Sol 1992-10-13 (Meeus): distância 0,99766 UA", Math.abs(s.dist - 0.99766) < 0.001, f(s.dist, 5));

// equinócio de março e solstício de junho de 2026
s = E.sol(U("2026-03-20T14:46:00Z"));
ok("equinócio 2026-03-20: Dec perto de 0°", Math.abs(s.dec) < 0.06, f(s.dec));
ok("equinócio 2026-03-20: AR perto de 0h", Math.min(s.ra, 24 - s.ra) * 15 < 0.15, f(s.ra * 15));
s = E.sol(U("2026-06-21T08:24:00Z"));
ok("solstício 2026-06-21: Dec +23,44°", Math.abs(s.dec - 23.44) < 0.04, f(s.dec));
s = E.sol(U("2026-12-21T15:50:00Z"));
ok("solstício 2026-12-21: Dec -23,44°", Math.abs(s.dec + 23.44) < 0.04, f(s.dec));

// Lua: exemplo 47.a do Meeus (1992-04-12): AR 134,68847°, Dec +13,76837°, distância 368409,7 km (57,76 raios da Terra)
let l = E.lua(U("1992-04-12T00:00:00Z"));
ok("Lua 1992-04-12 (Meeus): AR", Math.abs(l.ra * 15 - 134.68847) < 0.15, f(l.ra * 15));
ok("Lua 1992-04-12 (Meeus): Dec", Math.abs(l.dec - 13.76837) < 0.15, f(l.dec));
ok("Lua 1992-04-12 (Meeus): distância", Math.abs(l.dist - 368409.7 / 6378.14) < 0.5, f(l.dist, 2));

// Lua nova (eclipse solar anular de 2026-02-17) e eclipse lunar total (2026-03-03)
let sol = E.sol(U("2026-02-17T12:12:00Z")); l = E.lua(U("2026-02-17T12:12:00Z"));
let sep = E.separacao(sol.ra, sol.dec, l.ra, l.dec);
ok("Lua nova 2026-02-17: Sol e Lua a menos de 1,2° um do outro", sep < 1.2, f(sep, 2) + "°");
sol = E.sol(U("2026-03-03T11:33:00Z")); l = E.lua(U("2026-03-03T11:33:00Z"));
sep = E.separacao(sol.ra, sol.dec, l.ra, l.dec);
ok("Lua cheia 2026-03-03 (eclipse): opostos a menos de 2,5° de 180°", sep > 177.5, f(sep, 2) + "°");

// fase
let ph = E.fase(U("2026-02-17T12:12:00Z"));
ok("fase na Lua nova: menos de 2% iluminada", ph.iluminada < 0.02, f(ph.iluminada));
ph = E.fase(U("2026-03-03T11:33:00Z"));
ok("fase na Lua cheia: mais de 98% iluminada", ph.iluminada > 0.98, f(ph.iluminada));
ph = E.fase(U("2026-02-21T12:00:00Z"));
ok("4 dias depois da Lua nova: crescente e entre 10% e 40%", ph.crescente && ph.iluminada > 0.1 && ph.iluminada < 0.4, JSON.stringify(ph));
ph = E.fase(U("2026-03-08T12:00:00Z"));
ok("5 dias depois da cheia: minguante", !ph.crescente, JSON.stringify(ph));

// paralaxe: Lua no horizonte desloca cerca de 1°; no zênite não desloca
const p = { ra: 0, dec: 0, dist: 60, lon: 0, lat: 0 };
let t = E.topocentrica(p, 0, 18); // hora sideral 18h: ângulo horário -6h (nascendo)
let desloc = Math.abs(((t.ra + 12) % 24) - 12) * 15;
ok("paralaxe no horizonte: cerca de 0,95°", desloc > 0.9 && desloc < 1.0, f(desloc, 3) + "°");
t = E.topocentrica(p, 0, 0); // no zênite
ok("paralaxe no zênite: praticamente zero", E.separacao(0, 0, t.ra, t.dec) < 0.01, f(E.separacao(0, 0, t.ra, t.dec), 4));
t = E.topocentrica({ ra: 5, dec: -20, dist: 60, lon: 0, lat: 0 }, -23.5, 3);
ok("paralaxe em latitude sul qualquer: resultado válido", Number.isFinite(t.ra) && Number.isFinite(t.dec) && t.ra >= 0 && t.ra < 24);

const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
