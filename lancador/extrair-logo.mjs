// Recorta o ícone do Orion.png (arte do usuário, com fundo sólido) e gera PNGs com os cantos TRANSPARENTES:
//   lancador/orion-512.png (telinhas), orion-256.png, orion-48.png, orion-32.png, orion-16.png
// Uso: node lancador/extrair-logo.mjs "C:\\caminho\\Orion.png"
import puppeteer from "puppeteer-core";
import { readFileSync, writeFileSync } from "node:fs";

const origem = process.argv[2];
const dados = "data:image/png;base64," + readFileSync(origem).toString("base64");
const nav = await puppeteer.launch({ executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", headless: true });
try {
  const p = await nav.newPage();
  await p.setContent("<canvas id=c></canvas>");
  const r = await p.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, W, H).data, px = (i, j) => { const k = (j * W + i) * 4; return [d[k], d[k + 1], d[k + 2]]; };
    const bg = px(5, 5), dist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
    // caixa do ícone grande: tudo que difere do fundo, só na metade de cima (embaixo fica a versão pequena com o nome)
    let x0 = W, y0 = H, x1 = 0, y1 = 0; const limiteY = Math.floor(H * 0.67);
    for (let j = 0; j < limiteY; j++) for (let i = 0; i < W; i++) if (dist(px(i, j), bg) > 8) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    // recorte e máscara: o "lado de fora" é o que tem a cor do fundo e liga com a borda do recorte
    const rec = x.getImageData(x0, y0, w, h), a = rec.data, fora = new Uint8Array(w * h), fila = [];
    const cor = (i, j) => [a[(j * w + i) * 4], a[(j * w + i) * 4 + 1], a[(j * w + i) * 4 + 2]];
    const entra = (i, j) => { const k = j * w + i; if (!fora[k] && dist(cor(i, j), bg) <= 5) { fora[k] = 1; fila.push(k); } };
    for (let i = 0; i < w; i++) { entra(i, 0); entra(i, h - 1); } for (let j = 0; j < h; j++) { entra(0, j); entra(w - 1, j); }
    while (fila.length) { const k = fila.pop(), i = k % w, j = (k - i) / w; if (i > 0) entra(i - 1, j); if (i < w - 1) entra(i + 1, j); if (j > 0) entra(i, j - 1); if (j < h - 1) entra(i, j + 1); }
    for (let k = 0; k < w * h; k++) a[k * 4 + 3] = fora[k] ? 0 : 255;
    // quadrado centralizado, com a borda suavizada
    const lado = Math.max(w, h), q = document.createElement("canvas"); q.width = lado; q.height = lado; const qx = q.getContext("2d");
    const t = document.createElement("canvas"); t.width = w; t.height = h; t.getContext("2d").putImageData(rec, 0, 0);
    qx.filter = "blur(0.6px)"; qx.drawImage(t, (lado - w) / 2, (lado - h) / 2); qx.filter = "none";
    qx.globalCompositeOperation = "source-over";
    const saida = {};
    for (const n of [512, 256, 48, 32, 16]) {
      let origemC = q;
      // reduz em etapas (qualidade melhor para ícones pequenos)
      let atual = lado; let cv = q;
      while (atual / 2 > n) { const m = document.createElement("canvas"); atual = Math.round(atual / 2); m.width = m.height = atual; const mx = m.getContext("2d"); mx.imageSmoothingQuality = "high"; mx.drawImage(cv, 0, 0, atual, atual); cv = m; }
      const f = document.createElement("canvas"); f.width = f.height = n; const fx = f.getContext("2d"); fx.imageSmoothingQuality = "high"; fx.drawImage(cv, 0, 0, n, n);
      saida[n] = f.toDataURL("image/png").split(",")[1]; void origemC;
    }
    return { caixa: [x0, y0, w, h], bg, saida };
  }, dados);
  console.log("ícone encontrado em", r.caixa.join(" "), "| cor de fundo", r.bg.join(","));
  for (const [n, b64] of Object.entries(r.saida)) writeFileSync(`lancador/orion-${n}.png`, Buffer.from(b64, "base64"));
} finally { await nav.close(); }
