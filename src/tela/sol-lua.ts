// Desenho do Sol e da Lua no mapa do céu, com os eclipses: a Lua passa na frente do Sol (parcial, anular ou total, com a
// coroa) e, no lunar, entra na sombra da Terra e fica avermelhada. Os dois discos usam a mesma escala, para a geometria valer.
type Ctx = CanvasRenderingContext2D;
const circulo = (ctx: Ctx, x: number, y: number, r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); };
function halo(ctx: Ctx, x: number, y: number, de: number, ate: number, paradas: [number, string][]) {
  const g = ctx.createRadialGradient(x, y, de, x, y, ate);
  for (const [k, cor] of paradas) g.addColorStop(k, cor);
  ctx.fillStyle = g; circulo(ctx, x, y, ate); ctx.fill();
}

/** coroa: clarão suave e raios sempre nos mesmos lugares. forca: 0 a 1 */
function coroa(ctx: Ctx, x: number, y: number, R: number, forca: number) {
  ctx.save(); ctx.globalAlpha = forca; ctx.globalCompositeOperation = "lighter";
  halo(ctx, x, y, R * 0.9, R * 4.2, [[0, "rgba(255,250,240,.75)"], [0.08, "rgba(226,235,255,.42)"], [0.35, "rgba(180,205,255,.13)"], [1, "rgba(150,180,255,0)"]]);
  for (let i = 0; i < 46; i++) {
    const s = (n: number) => { const v = Math.sin(i * 91.7 + n * 47.3) * 43758.5453; return v - Math.floor(v); };
    const a = (i + 0.7 * s(1)) * Math.PI * 2 / 46, comp = R * (1.35 + 2.4 * s(2) ** 2 * (0.5 + Math.abs(Math.cos(a)))), larg = 0.035 + 0.09 * s(3);
    const g = ctx.createRadialGradient(x, y, R, x, y, comp);
    g.addColorStop(0, "rgba(235,242,255," + (0.16 + 0.2 * s(4)) + ")"); g.addColorStop(1, "rgba(200,220,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x + R * Math.cos(a - larg), y + R * Math.sin(a - larg));
    ctx.quadraticCurveTo(x + comp * 0.75 * Math.cos(a - larg), y + comp * 0.75 * Math.sin(a - larg), x + comp * Math.cos(a + 0.05), y + comp * Math.sin(a + 0.05));
    ctx.quadraticCurveTo(x + comp * 0.75 * Math.cos(a + larg), y + comp * 0.75 * Math.sin(a + larg), x + R * Math.cos(a + larg), y + R * Math.sin(a + larg));
    ctx.fill();
  }
  halo(ctx, x, y, R * 0.98, R * 1.12, [[0, "rgba(255,120,100,.75)"], [1, "rgba(255,120,100,0)"]]); /* cromosfera */
  ctx.restore();
}

/** brilho de lâmpada: o centro estourado de luz e um clarão macio que vaza por cima da Lua. A luz nasce só da parte
    descoberta do Sol, por isso acompanha o formato do crescente. t em segundos (uma leve respiração) */
function brilho(ctx: Ctx, x: number, y: number, R: number, lx: number, ly: number, Rl: number, coberto: number, t: number) {
  /* pontos do disco que estão à mostra */
  const pontos: [number, number][] = [];
  for (let anel = 0; anel < 3; anel++)
    for (let i = 0; i < 18; i++) {
      const a = (i + anel / 3) * Math.PI * 2 / 18, r = R * [0.93, 0.66, 0.3][anel], px = x + r * Math.cos(a), py = y + r * Math.sin(a);
      if (coberto <= 0 || Math.hypot(px - lx, py - ly) > Rl) pontos.push([px, py]);
    }
  if (!pontos.length) return;
  const mx = pontos.reduce((s, p) => s + p[0], 0) / pontos.length, my = pontos.reduce((s, p) => s + p[1], 0) / pontos.length;
  /* mesmo um fiapo de Sol ainda brilha muito */
  const forca = Math.pow(Math.max(0.02, 1 - coberto), 0.3) * (0.97 + 0.03 * Math.sin(t * 1.7));
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  /* clarão: cai depressa perto da fonte e some bem longe, como a luz no ar */
  const cair = (raio: number, cor: string, a: number) => halo(ctx, mx, my, 0, raio, [0, 0.08, 0.16, 0.28, 0.45, 0.68, 1].map(k => [k, "rgba(" + cor + "," + (a * forca * Math.pow(1 - k, 2.6)).toFixed(3) + ")"] as [number, string]));
  cair(R * 11, "255,196,120", 0.32);
  cair(R * 5, "255,218,150", 0.55);
  cair(R * 2.4, "255,238,200", 0.75);
  for (const [px, py] of pontos) halo(ctx, px, py, 0, R * 0.75, [[0, "rgba(255,246,220," + (1.5 * forca / pontos.length + 0.035).toFixed(3) + ")"], [0.45, "rgba(255,230,170," + (0.5 * forca / pontos.length).toFixed(3) + ")"], [1, "rgba(255,210,130,0)"]]);
  ctx.restore();
}

/** Sol com a Lua na frente. (lx, ly, Rl): a Lua na mesma escala; coberto: fração do disco escondida; total: cobre tudo */
export function desenharSol(ctx: Ctx, x: number, y: number, R: number, lx: number, ly: number, Rl: number, coberto: number, total: boolean, t: number) {
  const resta = 1 - coberto;
  if (total) coroa(ctx, x, y, R, 1);
  else {
    /* clarão: diminui com a fração coberta */
    ctx.save(); ctx.globalAlpha = Math.min(1, 0.25 + resta);
    halo(ctx, x, y, R * 0.8, R * (2.2 + 2.6 * resta), [[0, "rgba(255,238,190,.85)"], [0.18, "rgba(255,214,130,.34)"], [1, "rgba(255,190,90,0)"]]);
    ctx.restore();
    halo(ctx, x, y, 0, R, [[0, "#ffffff"], [0.72, "#fffbea"], [0.92, "#ffeeb0"], [1, "#ffd470"]]); /* de tão forte, quase branco */ /* bordo escurecido */
  }
  if (coberto > 0) {
    if (total) { ctx.fillStyle = "#07080c"; circulo(ctx, lx, ly, Rl); ctx.fill(); }
    if (!total) brilho(ctx, x, y, R, lx, ly, Rl, coberto, t); /* por último: a luz passa por cima de tudo */
    if (!total) { ctx.fillStyle = "#0a0c12"; circulo(ctx, lx, ly, Rl); ctx.fill(); } /* por cima da luz: disco liso, sem aro na beirada */
    if (!total && coberto > 0.97) coroa(ctx, x, y, R, (coberto - 0.97) * 12);
  } else brilho(ctx, x, y, R, lx, ly, Rl, 0, t);
}

/** sombra da Terra sobre a Lua: distância e raios em "raios da Lua", direção (ux, uy) da Lua para o centro da sombra */
export type Sombra = { d: number; umbra: number; penumbra: number; ux: number; uy: number };

/* A face da Lua: nomes e posições em coordenadas da própria Lua (longitude, latitude, raios em graus) */
const MARES: [number, number, number, number, number][] = [ /* lon, lat, raio leste-oeste, raio norte-sul, escuridão */
  [-57, 30, 15, 17, 0.5], [-62, 12, 17, 18, 0.55], [-52, -3, 16, 13, 0.5], [-40, 16, 14, 12, 0.42], /* Oceanus Procellarum */
  [-18, 35, 20, 17, 0.62], [-33, 45, 8, 6, 0.4], /* Imbrium e Sinus Iridum */
  [18, 28, 12.5, 12, 0.64], [31, 9, 14, 12, 0.7], [23, 3, 8, 7, 0.55], [59, 17, 9, 7.5, 0.68], /* Serenidade, Tranquilidade, Crises */
  [52, -7, 10, 14, 0.56], [35, -15, 7, 7, 0.52], [-17, -21, 13, 10, 0.46], [-39, -24, 8, 8, 0.6], [-23, -10, 9, 8, 0.45], /* Fecundidade, Néctar, Nuvens, Humores, Cognitum */
  [4, 13, 5, 5, 0.45], [-31, 7, 10, 8, 0.4], [1, 2, 6, 4.5, 0.36], [-8, 12, 7, 5, 0.3], /* Vapores, Ilhas, Sinus Medii */
  [-38, 56, 13, 5, 0.34], [-12, 57, 17, 4.5, 0.4], [14, 56, 15, 4.5, 0.38], [36, 54, 10, 4, 0.3], /* Frio */
  [-68, -5, 4.5, 5.5, 0.72], [-9, 51.5, 3.2, 2.4, 0.66], [87, 2, 6, 8, 0.4], [86, 13, 4, 7, 0.34], /* Grimaldi, Platão, Smyth, Marginis */
];
const CRATERAS: [number, number, number, number][] = [ /* lon, lat, raio, brilho */
  [-11.2, -43.3, 2.6, 0.95], [-20.1, 9.6, 2.9, 0.85], [-38, 8.1, 1.6, 0.8], [-47.4, 23.7, 1.7, 1], [61, -8.9, 2.2, 0.6], [56, -32, 1.5, 0.55], [-9.3, -5, 2.4, 0.3], [-14.4, -58.4, 4, 0.3], [-4, -9, 2.6, 0.28], [26, -11, 1.8, 0.35],
];
let face: HTMLCanvasElement | null = null;
const acaso = (i: number, n: number) => { const v = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
/** pinta a face inteira uma vez só, com o norte para cima, como se vê da Terra */
function pintarFace() {
  const T = 512, M = T / 2, G = Math.PI / 180, c = document.createElement("canvas"); c.width = c.height = T;
  const x = c.getContext("2d")!;
  const ponto = (lon: number, lat: number): [number, number] => [M + M * Math.cos(lat * G) * Math.sin(lon * G), M - M * Math.sin(lat * G)];
  circulo(x, M, M, M); x.clip();
  x.fillStyle = "#d8d5cb"; x.fillRect(0, 0, T, T);
  const mancha = (px: number, py: number, r: number, cor: string, a: number) => halo(x, px, py, 0, r, [[0, "rgba(" + cor + "," + a + ")"], [0.6, "rgba(" + cor + "," + a * 0.6 + ")"], [1, "rgba(" + cor + ",0)"]]);
  for (let i = 0; i < 700; i++) mancha(acaso(i, 1) * T, acaso(i, 2) * T, 4 + 22 * acaso(i, 3) ** 2, acaso(i, 4) < 0.5 ? "150,147,140" : "246,244,236", 0.22); /* terras altas */
  /* mares: contorno irregular, achatado perto da borda como numa esfera */
  MARES.forEach(([lon, lat, rl, rb, escuro], m) => {
    const contorno = () => {
      x.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = i / 48 * Math.PI * 2, k = i % 48, ondula = 1 + 0.16 * Math.sin(3 * a + m) + 0.1 * Math.sin(5 * a + 2 * m) + 0.14 * (acaso(m * 50 + k, 5) - 0.5);
        const q = ponto(lon + rl * ondula * Math.cos(a) / Math.max(0.35, Math.cos(lat * G)), Math.max(-88, Math.min(88, lat + rb * ondula * Math.sin(a))));
        i ? x.lineTo(...q) : x.moveTo(...q);
      }
      x.closePath();
    };
    for (const [desfoque, alfa] of [[16, 0.6], [5, 0.55]]) {
      x.save(); x.shadowColor = "rgba(98,101,110," + escuro + ")"; x.shadowBlur = desfoque; x.shadowOffsetX = T * 2; x.translate(-T * 2, 0);
      x.globalAlpha = alfa + 0.25; contorno(); x.fillStyle = "#000"; x.fill(); x.restore(); /* só a sombra (borda macia) cai dentro da tela */
    }
  });
  for (let i = 0; i < 240; i++) { /* crateras pequenas */
    const px = acaso(i, 7) * T, py = acaso(i, 8) * T, r = 1.2 + 6 * acaso(i, 9) ** 4;
    x.fillStyle = "rgba(250,248,240,.35)"; circulo(x, px, py, r); x.fill(); x.fillStyle = "rgba(80,82,90,.28)"; circulo(x, px + r * 0.28, py + r * 0.28, r * 0.62); x.fill();
  }
  const [tx, ty] = ponto(-11.2, -43.3); /* os raios de Tycho */
  x.lineCap = "round";
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2 + acaso(i, 10) * 0.3, comp = M * (0.35 + 0.95 * acaso(i, 11) ** 2);
    const g = x.createLinearGradient(tx, ty, tx + comp * Math.cos(a), ty + comp * Math.sin(a));
    g.addColorStop(0, "rgba(255,253,245,.55)"); g.addColorStop(1, "rgba(255,253,245,0)");
    x.strokeStyle = g; x.lineWidth = 1.5 + 3 * acaso(i, 12); x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx + comp * Math.cos(a), ty + comp * Math.sin(a)); x.stroke();
  }
  for (const [lon, lat, r, brilho] of CRATERAS) {
    const [px, py] = ponto(lon, lat), rr = M * r * G;
    mancha(px, py, rr * 3.2, "255,253,244", 0.55 * brilho);
    x.fillStyle = "rgba(255,254,248," + brilho + ")"; circulo(x, px, py, rr); x.fill();
    x.fillStyle = "rgba(110,110,116,.35)"; circulo(x, px + rr * 0.15, py + rr * 0.15, rr * 0.55); x.fill();
  }
  halo(x, M, M, M * 0.6, M, [[0, "rgba(60,58,64,0)"], [1, "rgba(60,58,64,.34)"]]); /* a borda é um pouco mais escura */
  return c;
}

/** sol e norte: para que lado da tela (radianos) ficam o Sol e o polo norte do céu, vistos da Lua */
export function desenharLua(ctx: Ctx, x: number, y: number, R: number, iluminada: number, sol: number, norte: number, sombra: Sombra | null) {
  const k = 1 - 2 * iluminada;
  face ??= pintarFace();
  if (iluminada > 0.3) halo(ctx, x, y, R, R * 3.2, [[0, "rgba(220,228,255," + 0.22 * iluminada * (sombra ? Math.min(1, Math.max(0.1, sombra.d - sombra.umbra + 1)) : 1) + ")"], [1, "rgba(220,228,255,0)"]]);
  const pintar = () => { ctx.save(); ctx.translate(x, y); ctx.rotate(norte + Math.PI / 2); ctx.drawImage(face!, -R, -R, 2 * R, 2 * R); ctx.restore(); };
  ctx.fillStyle = "#222c3b"; circulo(ctx, x, y, R); ctx.fill();
  ctx.save(); ctx.globalAlpha = 0.13; pintar(); ctx.restore(); /* a parte escura, com a luz que vem da Terra */
  ctx.save(); ctx.translate(x, y); ctx.rotate(sol); ctx.beginPath(); ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(0, 0, R * Math.abs(k), R, 0, Math.PI / 2, -Math.PI / 2, k >= 0); ctx.rotate(-sol); ctx.translate(-x, -y); ctx.clip();
  pintar(); ctx.restore();
  if (!sombra) return;
  ctx.save(); circulo(ctx, x, y, R); ctx.clip();
  const sx = x + sombra.ux * sombra.d * R, sy = y + sombra.uy * sombra.d * R, ru = sombra.umbra * R;
  halo(ctx, sx, sy, ru, sombra.penumbra * R, [[0, "rgba(10,8,14,.55)"], [1, "rgba(10,8,14,0)"]]);
  ctx.globalCompositeOperation = "multiply"; /* a luz que sobra na umbra passou pela atmosfera da Terra: vermelha */
  halo(ctx, sx, sy, 0, ru * 1.04, [[0, "rgb(140,48,30)"], [0.6, "rgb(205,78,44)"], [0.93, "rgb(230,130,78)"], [0.97, "rgb(190,150,130)"], [1, "rgb(255,255,255)"]]);
  ctx.restore();
}
