// Placa OnStepX FALSA para testes: fala LX200 por TCP e guarda os comandos recebidos.
// Tem relógio e local de verdade: depois de receber :SG/:SC/:SL e :Sg, :GS# devolve a hora sideral calculada.
// Antes de receber um local (:Sg), :GS# devolve sempre 04:00:00, como nos testes mais antigos.
// opcoes.longitudeOeste: true = longitude positiva a OESTE (padrão LX200), false = positiva a LESTE.
import net from "node:net";

const RESPOSTAS = {
  ":GVP#": "On-Step#", ":Fa#": "1", ":GA#": "+45*00#", ":GZ#": "180*00#",
  ":Gm#": "N#", ":FG#": "0#", ":GVN#": "10.24#", ":GX9F#": "41#", ":Ft#": "17.5#", ":GX9A#": "nan#", ":GX9C#": "nan#", ":GX9E#": "nan#", ":MS#": "0",
};
const IGNORA = [":ZZ#"];            // comando que a placa "não responde" (teste de tempo esgotado)
const SEM_RESPOSTA = /^:(R\d|M[nsew]|Q[nsew]?|FQ|F[+-]|F3|hC|CS|T[QLSK]|SX93,[1-5])#$/;
const d2 = n => String(n).padStart(2, "0");

/** hora sideral de Greenwich em horas, para uma data em UT */
const gmst = t => (((18.697374558 + 24.06570982441908 * (t.getTime() / 86400000 + 2440587.5 - 2451545.0)) % 24) + 24) % 24;

export function iniciarPlaca(opcoes = {}) {
  const oeste = opcoes.longitudeOeste ?? true;
  const recebidos = [];
  const conexoes = new Set();
  // estado do relógio e do local
  const placa = { rastreando: false, estacionada: false, offsetH: 0, data: null, hora: null, lat: "-23*30", lonTexto: null, lonLeste: null, ajustadoEm: 0, base: null };
  const agoraUTC = () => (placa.base === null ? new Date() : new Date(placa.base + (Date.now() - placa.ajustadoEm)));
  const recalcularBase = () => {
    if (!placa.data || !placa.hora) return;
    const [mm, dd, aa] = placa.data.split("/").map(Number), [h, m, s] = placa.hora.split(":").map(Number);
    placa.base = Date.UTC(2000 + aa, mm - 1, dd, h, m, s) + placa.offsetH * 3600000; // local + offset = UT
    placa.ajustadoEm = Date.now();
  };
  const local = () => new Date(agoraUTC().getTime() - placa.offsetH * 3600000);
  const dms = (v, g) => { const s = v < 0 ? "-" : "+"; const t = Math.round(Math.abs(v) * 60); return s + String(Math.floor(t / 60)).padStart(g, "0") + "*" + d2(t % 60); };

  function responder(cmd) {
    let m;
    if ((m = cmd.match(/^:SG([+-]\d\d):(\d\d)#$/))) { placa.offsetH = Number(m[1]) + Math.sign(Number(m[1]) || 1) * Number(m[2]) / 60; recalcularBase(); return "1"; }
    if ((m = cmd.match(/^:SC(\d\d\/\d\d\/\d\d)#$/))) { placa.data = m[1]; recalcularBase(); return "1"; }
    if ((m = cmd.match(/^:SL(\d\d:\d\d:\d\d)#$/))) { placa.hora = m[1]; recalcularBase(); return "1"; }
    if ((m = cmd.match(/^:St([+-]\d\d\*\d\d)#$/))) { placa.lat = m[1]; return "1"; }
    if ((m = cmd.match(/^:Sg([+-]\d\d\d)\*(\d\d)#$/))) {
      const v = (Number(m[1]) < 0 || m[1].startsWith("-") ? -1 : 1) * (Math.abs(Number(m[1])) + Number(m[2]) / 60);
      placa.lonTexto = m[1] + "*" + m[2]; placa.lonLeste = oeste ? -v : v; return "1";
    }
    if (cmd === ":GU#") return (placa.rastreando ? "" : "n") + "N" + (placa.estacionada ? "P" : "p") + "H" + ({ lunar: "(", solar: "O", king: "k" }[placa.taxa] ?? "") + "#";
    if ((m = cmd.match(/^:T([QLSK])#$/))) { placa.taxa = { Q: "sideral", L: "lunar", S: "solar", K: "king" }[m[1]]; return ""; }
    if ((m = cmd.match(/^:SX93,([1-5])#$/))) { placa.vp = Number(m[1]); return ""; }
    if (cmd === ":GX92#") return String(1000 / [0, 2, 1.5, 1, 0.667, 0.5][placa.vp ?? 3]) + "#";
    if (cmd === ":GT#") return placa.rastreando ? ({ sideral: 60.16427, lunar: 57.9, solar: 60.0, king: 60.136 }[placa.taxa ?? "sideral"]).toFixed(5) + "#" : "0#";
    if (cmd === ":Te#") { placa.rastreando = true; return "1"; }
    if (cmd === ":Td#") { placa.rastreando = false; return "1"; }
    if (cmd === ":hP#") { placa.estacionada = true; return "1"; }
    if (cmd === ":hR#") { placa.estacionada = false; return "1"; }
    if (cmd === ":GL#") { const t = local(); return `${d2(t.getUTCHours())}:${d2(t.getUTCMinutes())}:${d2(t.getUTCSeconds())}#`; }
    if (cmd === ":GC#") { const t = local(); return `${d2(t.getUTCMonth() + 1)}/${d2(t.getUTCDate())}/${d2(t.getUTCFullYear() % 100)}#`; }
    if (cmd === ":Gt#") return placa.lat + "#";
    if (cmd === ":Gg#") return (placa.lonTexto ?? "+000*00") + "#";
    if (cmd === ":GS#") {
      if (placa.lonLeste === null) return "04:00:00#";
      const h = (((gmst(agoraUTC()) + placa.lonLeste / 15) % 24) + 24) % 24;
      return `${d2(Math.floor(h))}:${d2(Math.floor(h * 60) % 60)}:${d2(Math.floor(h * 3600) % 60)}#`;
    }
    return RESPOSTAS[cmd] ?? "1";
  }

  const servidor = net.createServer(s => {
    conexoes.add(s); s.on("close", () => conexoes.delete(s)); s.on("error", () => {});
    let resto = "";
    s.on("data", d => {
      resto += d.toString("latin1");
      let i;
      while ((i = resto.indexOf("#")) >= 0) {
        const cmd = resto.slice(0, i + 1); resto = resto.slice(i + 1);
        recebidos.push({ cmd, t: Date.now() });
        if (IGNORA.includes(cmd)) continue;
        if (SEM_RESPOSTA.test(cmd)) { responder(cmd); continue; } // muda o estado da placa, mas não responde
        s.write(responder(cmd));
      }
    });
  });
  return new Promise(ok => servidor.listen(0, "127.0.0.1", () => ok({
    porta: servidor.address().port,
    recebidos,
    placa,
    conexoes: () => conexoes.size,
    fechar: () => { conexoes.forEach(c => c.destroy()); servidor.close(); },
  })));
}
