// Fases da Lua e eclipses (src/tela/eclipses.ts) contra eventos reais de 2026 e 2027. Offline, sem equipamento.
import { build } from "esbuild";

const r = await build({ entryPoints: ["src/tela/eclipses.ts"], bundle: true, write: false, format: "esm", target: "es2020" });
const E = await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));

const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };
const U = s => new Date(s), min = (a, b) => Math.abs(a - b) / 60000;
const dia = d => d.toISOString().slice(0, 10);

// fases da Lua (horários conhecidos, com folga de 12 minutos)
const um = (d0, tipo) => E.fasesDaLua(U(d0 + "T00:00:00Z"), U(d0 + "T23:59:59Z")).find(f => f.tipo === tipo);
let f = um("2026-02-17", 0); ok("Lua nova de 17/02/2026 às 12:01 UTC", f && min(f.t, U("2026-02-17T12:01:00Z")) < 12, f?.t.toISOString());
f = um("2026-03-03", 2); ok("Lua cheia de 03/03/2026 às 11:38 UTC", f && min(f.t, U("2026-03-03T11:38:00Z")) < 12, f?.t.toISOString());
f = um("2027-02-06", 0); ok("Lua nova de 06/02/2027 às 15:56 UTC", f && min(f.t, U("2027-02-06T15:56:00Z")) < 12, f?.t.toISOString());
const todas = E.fasesDaLua(U("2026-01-01T00:00:00Z"), U("2026-12-31T23:59:59Z"));
ok("12 ou 13 luas novas e cheias em 2026, na ordem certa", todas.filter(x => x.tipo === 0).length >= 12 && todas.filter(x => x.tipo === 2).length >= 12 && todas.every((x, i) => i === 0 || x.t > todas[i - 1].t));

// eclipses de 2026 e 2027 vistos de Santa Catarina (aprox.)
const ev = E.proximosEventos(U("2026-01-01T00:00:00Z"), -28.47, -49.0, 24);
const solares = ev.filter(e => e.tipo === "solar"), lunares = ev.filter(e => e.tipo === "lunar");
ok("eclipses solares: 17/02/2026, 12/08/2026, 06/02/2027 e 02/08/2027", ["2026-02-17", "2026-08-12", "2027-02-06", "2027-08-02"].every(d => solares.some(e => dia(e.t) === d)) && solares.length === 4, solares.map(e => dia(e.t)).join(","));
const lun = d => lunares.find(e => dia(e.t) === d)?.lunar;
ok("eclipse lunar de 03/03/2026: total, magnitude cerca de 1,15", lun("2026-03-03")?.tipo === "total" && Math.abs(lun("2026-03-03").magUmbra - 1.15) < 0.1, JSON.stringify(lun("2026-03-03")?.magUmbra));
ok("eclipse lunar de 28/08/2026: parcial, magnitude cerca de 0,93", lun("2026-08-28")?.tipo === "parcial" && Math.abs(lun("2026-08-28").magUmbra - 0.93) < 0.1, JSON.stringify(lun("2026-08-28")?.magUmbra));
ok("eclipses lunares penumbrais de 20/02/2027 e 17/08/2027", lun("2027-02-20")?.tipo === "penumbral" && lun("2027-08-17")?.tipo === "penumbral");
ok("nenhum eclipse lunar a mais (só os de 2026-03, 2026-08, 2027-02 e 2027-08, mais no máximo o de 18/07/2027 no limite)", lunares.length >= 4 && lunares.length <= 5, lunares.map(e => dia(e.t)).join(","));

// o de 06/02/2027 daqui (a Lua passa quase pelo centro do Sol)
const e27 = solares.find(e => dia(e.t) === "2027-02-06").solar;
ok("06/02/2027 em Santa Catarina: visível, perto de anular, cobertura entre 78% e 92%", e27.visivel && e27.perto && e27.cobertura > 0.78 && e27.cobertura < 0.92, JSON.stringify([e27.visivel, e27.perto, e27.cobertura]));
const hora = e27.max.getUTCHours() + e27.max.getUTCMinutes() / 60;
ok("máximo entre 15h30 e 16h30 UTC (12h30 a 13h30 em Brasília), Sol alto", hora > 15.5 && hora < 16.5 && e27.altura > 60, `${hora} ${e27.altura}`);
ok("começa antes do máximo e termina depois (parcial visível por cerca de 2 a 3 horas)", e27.ini < e27.max && e27.fim > e27.max && (e27.fim - e27.ini) / 3600000 > 2 && (e27.fim - e27.ini) / 3600000 < 3.6, `${(e27.fim - e27.ini) / 3600000} h`);
ok("a Lua aparece a leste ou a oeste do Sol, a no máximo 1,5′ do centro", Math.hypot(e27.dx, e27.dy) * 60 < 1.5, `${Math.hypot(e27.dx, e27.dy) * 60}′`);
ok("os discos têm o tamanho certo (Sol 16′, Lua 14–16′)", Math.abs(e27.rs * 60 - 16.2) < 0.4 && e27.rl * 60 > 14 && e27.rl * 60 < 16.6, `${e27.rs * 60} ${e27.rl * 60}`);
// de Montevidéu o eclipse é anular
const mv = E.eclipseSolar(U("2027-02-06T15:56:00Z"), -34.9, -56.2);
ok("Montevidéu: eclipse anular, cobertura cerca de 84%", mv !== "global" && mv && mv.tipo === "anular" && mv.cobertura > 0.8 && mv.cobertura < 0.9, JSON.stringify(mv && mv.tipo));
// eclipses que não aparecem daqui
const ag = solares.find(e => dia(e.t) === "2026-08-12").solar;
ok("12/08/2026 (total na Europa): não aparece em Santa Catarina", ag === "global" || ag.visivel === false);
ok("sem local, o eclipse solar vem como 'global' (a visibilidade depende do local)", E.proximosEventos(U("2027-01-01T00:00:00Z"), null, null, 2).some(e => e.tipo === "solar" && e.solar === "global"));
ok("eclipse lunar de 03/03/2026: no horário da Lua, em Santa Catarina ela ainda não nasceu (não visível)", lun("2026-03-03")?.visivel === false, JSON.stringify(lun("2026-03-03")?.altura));

// cobertura: casos de geometria
ok("cobertura: Lua longe = 0; Lua maior dentro do Sol = 100%; anular = (rl/rs)²", E.cobertura(1, 0.27, 0.26) === 0 && E.cobertura(0, 0.26, 0.27) === 1 && Math.abs(E.cobertura(0, 0.27, 0.25) - (0.25 / 0.27) ** 2) < 1e-9);
ok("cobertura: metade do disco quando o limite da Lua passa pelo centro do Sol (discos iguais)", Math.abs(E.cobertura(0.27, 0.27, 0.27) - 0.391) < 0.01, String(E.cobertura(0.27, 0.27, 0.27)));

const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
