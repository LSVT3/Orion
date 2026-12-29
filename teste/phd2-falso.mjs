// PHD2 FALSO para testes: imita o servidor de eventos (TCP, JSON por linha) do PHD2.
// Ao conectar manda Version e AppState; responde ao JSON-RPC; emite eventos quando o teste manda.
import net from "node:net";

export function iniciarPhd2Falso(porta = 0) {
  const recebidos = [];                 // tudo que o app pediu ({method, params, id})
  const clientes = new Set();
  const config = { versao: "2.6.13", estado: "Stopped", escala: 1.5, mudos: new Set() }; // mudos: métodos que "não respondem"
  const enviar = (s, obj) => { try { s.write(JSON.stringify(obj) + "\r\n"); } catch {} };
  const servidor = net.createServer(s => {
    clientes.add(s); s.on("close", () => clientes.delete(s)); s.on("error", () => {});
    enviar(s, { Event: "Version", PHDVersion: config.versao, PHDSubver: "", OverlapSupport: true });
    enviar(s, { Event: "AppState", State: config.estado });
    let resto = "";
    s.on("data", d => {
      resto += d.toString("utf8"); let i;
      while ((i = resto.indexOf("\n")) >= 0) {
        const linha = resto.slice(0, i).trim(); resto = resto.slice(i + 1);
        if (!linha) continue;
        let m; try { m = JSON.parse(linha); } catch { continue; }
        recebidos.push(m);
        if (config.mudos.has(m.method)) continue;
        const r = { jsonrpc: "2.0", id: m.id };
        if (m.method === "get_app_state") r.result = config.estado;
        else if (m.method === "get_pixel_scale") r.result = config.escala;
        else if (m.method === "find_star") r.result = [512.3, 384.2];
        else if (["loop", "stop_capture", "guide", "dither", "set_paused", "set_exposure", "clear_calibration", "flip_calibration", "get_exposure"].includes(m.method)) r.result = 0;
        else r.error = { code: -32601, message: "method not found" };
        enviar(s, r);
      }
    });
  });
  return new Promise(ok => servidor.listen(porta, "127.0.0.1", () => ok({
    porta: servidor.address().port, recebidos, config,
    emitir: obj => clientes.forEach(c => enviar(c, obj)),
    /** um GuideStep no formato real do PHD2 */
    passo: (n, t, raPx, decPx, raMs = 0, raDir = "East", decMs = 0, decDir = "North", extra = {}) => clientes.forEach(c => enviar(c, {
      Event: "GuideStep", Timestamp: Date.now() / 1000, Host: "falso", Inst: 1, Frame: n, Time: t, Mount: "On-Camera",
      dx: raPx, dy: decPx, RADistanceRaw: raPx, DECDistanceRaw: decPx, RADistanceGuide: raPx, DECDistanceGuide: decPx,
      RADuration: raMs, RADirection: raDir, DECDuration: decMs, DECDirection: decDir, StarMass: 12000, SNR: 25.5, HFD: 2.8, AvgDist: Math.hypot(raPx, decPx), ...extra })),
    derrubarClientes: () => clientes.forEach(c => c.destroy()),
    conectados: () => clientes.size,
    fechar: () => { clientes.forEach(c => c.destroy()); servidor.close(); },
  })));
}
