// Placa OnStepX FALSA para testes: fala LX200 por TCP e guarda os comandos recebidos.
import net from "node:net";

const RESPOSTAS = {
  ":GVP#": "On-Step#", ":Gt#": "-23*30#", ":Fa#": "1", ":GA#": "+45*00#", ":GZ#": "180*00#",
  ":GU#": "nNpH#", ":Gm#": "N#", ":FG#": "0#", ":GS#": "04:00:00#", ":MS#": "0",
};
const IGNORA = [":ZZ#"];            // comando que a placa "não responde" (teste de tempo esgotado)
const SEM_RESPOSTA = /^:(R\d|M[nsew]|Q[nsew]?|FQ|F[+-]|F3|hC|CS|T[QLS])#$/;

export function iniciarPlaca() {
  const recebidos = [];
  const conexoes = new Set();
  const servidor = net.createServer(s => {
    conexoes.add(s); s.on("close", () => conexoes.delete(s)); s.on("error", () => {});
    let resto = "";
    s.on("data", d => {
      resto += d.toString("latin1");
      let i;
      while ((i = resto.indexOf("#")) >= 0) {
        const cmd = resto.slice(0, i + 1); resto = resto.slice(i + 1);
        recebidos.push({ cmd, t: Date.now() });
        if (IGNORA.includes(cmd) || SEM_RESPOSTA.test(cmd)) continue;
        s.write(RESPOSTAS[cmd] ?? "1");
      }
    });
  });
  return new Promise(ok => servidor.listen(0, "127.0.0.1", () => ok({
    porta: servidor.address().port,
    recebidos,
    conexoes: () => conexoes.size,
    fechar: () => { conexoes.forEach(c => c.destroy()); servidor.close(); },
  })));
}
