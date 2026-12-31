// Gera o ícone e a tela de abertura do app do celular a partir da logo (lancador/orion-512.png).
// Uso: node lancador/gerar-android.mjs
import puppeteer from "puppeteer-core";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";

const RES = "celular/android/app/src/main/res", FUNDO = "#174a50";
const logo = "data:image/png;base64," + readFileSync("lancador/orion-512.png").toString("base64");
const nav = await puppeteer.launch({ executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", headless: true });
const pag = await nav.newPage();

async function gerar(arquivo, w, h, tipo) {
  const url = await pag.evaluate(async (w, h, tipo, logo, FUNDO) => {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
    const img = new Image(); img.src = logo; await img.decode();
    g.imageSmoothingQuality = "high";
    /* a arte redesenhada (coordenadas da logo de 512), para sangrar até a borda do ícone adaptável */
    const arte = () => {
      g.fillStyle = FUNDO; g.fillRect(-512, -512, 1536, 1536);
      g.fillStyle = "#061b21"; g.beginPath();
      [[-512, 600], [-256, 340], [0, 409], [123, 348], [231, 400], [358, 328], [512, 389], [768, 320], [1024, 600], [1024, 1024], [-512, 1024]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.fill();
      g.strokeStyle = "#66d0a9"; g.lineWidth = 6; g.beginPath(); g.moveTo(256, 83); g.lineTo(248.5, 322.5); g.moveTo(167.5, 197.5); g.lineTo(340.5, 164); g.stroke();
      g.fillStyle = "#effff9";
      for (const [x, y, r] of [[256, 83, 20], [340.5, 164, 16.5], [167.5, 197.5, 21], [296.5, 241.5, 9], [248.5, 322.5, 24.5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    };
    if (tipo === "frente") { const s = (w * 72) / 108 / 512; g.translate((w - 512 * s) / 2, (h - 512 * s) / 2); g.scale(s, s); arte(); }
    else if (tipo === "redondo") { g.beginPath(); g.arc(w / 2, h / 2, w / 2 - w / 48, 0, 7); g.clip(); g.scale(w / 512, h / 512); arte(); }
    else if (tipo === "quadrado") g.drawImage(img, w / 24, h / 24, w - w / 12, h - h / 12);
    else { g.fillStyle = "#1b1c1f"; g.fillRect(0, 0, w, h); const n = Math.min(w, h) * 0.36; g.drawImage(img, (w - n) / 2, (h - n) / 2, n, n); }
    return c.toDataURL("image/png");
  }, w, h, tipo, logo, FUNDO);
  writeFileSync(arquivo, Buffer.from(url.split(",")[1], "base64"));
}

for (const [dens, k] of [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]]) {
  await gerar(`${RES}/mipmap-${dens}/ic_launcher.png`, 48 * k, 48 * k, "quadrado");
  await gerar(`${RES}/mipmap-${dens}/ic_launcher_round.png`, 48 * k, 48 * k, "redondo");
  await gerar(`${RES}/mipmap-${dens}/ic_launcher_foreground.png`, 108 * k, 108 * k, "frente");
}
for (const pasta of readdirSync(RES).filter(p => p.startsWith("drawable"))) {
  const f = `${RES}/${pasta}/splash.png`;
  if (!existsSync(f)) continue;
  const b = readFileSync(f);
  await gerar(f, b.readUInt32BE(16), b.readUInt32BE(20), "abertura");
}
writeFileSync(`${RES}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${FUNDO}</color>\n</resources>\n`);
await nav.close();
console.log("ícone e abertura do Android gerados");
