// Cor do céu do mapa: azul de dia, alaranjado no crepúsculo, escuro à noite e mais claro com a Lua.
// Calculada numa imagem bem pequena e ampliada: o degradê é suave, então quase não pesa.
type V = [number, number, number];
const E = 1 / 16;
let tela: HTMLCanvasElement | null = null, imagem: ImageData | null = null;
const limitar = (v: number) => Math.max(0, Math.min(1, v));

/** quanto é "dia" (0 a 1, pela altura do Sol) e quanto a Lua clareia a noite (0 a 1) */
export function claridade(sol: V, lua: V, iluminada: number) {
  const hs = Math.asin(limitar((sol[2] + 1) / 2) * 2 - 1) * 180 / Math.PI;
  const t = limitar((hs + 9) / 15), dia = t * t * (3 - 2 * t);
  return { hs, dia, luar: Math.pow(iluminada, 1.5) * limitar(Math.asin(Math.max(0, lua[2])) * 180 / Math.PI / 20) * (1 - dia) };
}

/** f, r e u: frente, direita e alto da vista (no horizonte do observador); cx, cy e S: os da projeção do mapa */
export function desenharAtmosfera(ctx: CanvasRenderingContext2D, W: number, H: number, cx: number, cy: number, S: number, f: V, r: V, u: V, sol: V, lua: V, iluminada: number, encoberto = 0, abertura = 100) {
  const perto = Math.min(1, (abertura / 90) ** 2); /* de perto, o clarão tomaria a tela inteira */
  const c = claridade(sol, lua, iluminada), hs = c.hs, luar = c.luar, dia = c.dia * (1 - encoberto); /* encoberto: o quanto um eclipse escurece */
  tela ??= document.createElement("canvas");
  const w = Math.max(2, Math.ceil(W * E)), h = Math.max(2, Math.ceil(H * E));
  if (!imagem || tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; imagem = tela.getContext("2d")!.createImageData(w, h); }
  const saida = imagem.data, crepusculo = Math.exp(-(((hs + 2) / 6) ** 2)), solPlano = Math.hypot(sol[0], sol[1]) || 1;
  const mistura = (a: number, b: number, k: number) => a + (b - a) * k;
  let o = 0;
  for (let j = 0; j < h; j++) {
    const Y = (cy - (j + 0.5) * H / h) / S;
    for (let i = 0; i < w; i++, o += 4) {
      const X = ((i + 0.5) * W / w - cx) / S, q = X * X + Y * Y, d = (1 - q) / (1 + q), a = X * (1 + d), b = Y * (1 + d);
      const x = d * f[0] + a * r[0] + b * u[0], y = d * f[1] + a * r[1] + b * u[1], z = d * f[2] + a * r[2] + b * u[2];
      const baixo = 1 - limitar(z), horizonte = baixo * baixo * baixo;
      const paraSol = Math.max(0, x * sol[0] + y * sol[1] + z * sol[2]), paraLua = Math.max(0, x * lua[0] + y * lua[1] + z * lua[2]);
      /* noite e dia: mais claro perto do horizonte */
      let R = mistura(mistura(15, 58, horizonte), mistura(38, 172, horizonte), dia);
      let G = mistura(mistura(20, 68, horizonte), mistura(98, 208, horizonte), dia);
      let B = mistura(mistura(36, 96, horizonte), mistura(190, 242, horizonte), dia);
      /* clarão em volta do Sol */
      const s2 = paraSol * paraSol, s8 = s2 * s2 * s2 * s2, clarao = dia * limitar(0.22 * s8 + 0.9 * Math.pow(paraSol, 300)) * (0.12 + 0.88 * perto);
      R = mistura(R, 255, clarao); G = mistura(G, 246, clarao); B = mistura(B, 222, clarao);
      /* pôr e nascer do Sol: faixa quente no horizonte, mais forte para o lado do Sol */
      const lado = Math.max(0, (x * sol[0] + y * sol[1]) / ((Math.hypot(x, y) || 1) * solPlano));
      const quente = crepusculo * baixo * baixo * baixo * baixo * (0.2 + 0.8 * lado * lado);
      R = mistura(R, 250, quente); G = mistura(G, 128, quente); B = mistura(B, 58, quente);
      /* luar */
      if (luar > 0) {
        const halo = (110 * Math.pow(paraLua, 200) + 24 * Math.pow(paraLua, 12)) * perto;
        R += luar * (26 + 10 * horizonte + halo); G += luar * (38 + 12 * horizonte + halo); B += luar * (62 + 14 * horizonte + halo);
      }
      saida[o] = R; saida[o + 1] = G; saida[o + 2] = B; saida[o + 3] = 255;
    }
  }
  tela.getContext("2d")!.putImageData(imagem, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(tela, 0, 0, W, H);
}
