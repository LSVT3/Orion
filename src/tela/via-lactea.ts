// Via Láctea a partir de uma imagem real do céu: "Deep Star Maps 2020", camada só da Via Láctea, NASA/Goddard Space Flight
// Center Scientific Visualization Studio (dados Gaia DR2: ESA/Gaia/DPAC). Mapa em AR e Dec J2000, AR 0h no centro e
// crescendo para a esquerda. A projeção é feita pela placa de vídeo (WebGL), por isso quase não pesa.
import imagem from "./via-lactea.jpg";

type V = [number, number, number];
const VERTICE = "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }";
const PONTO = `
precision highp float;
uniform sampler2D mapa;
uniform vec2 tela, centro, saida;
uniform float escala, forca, rente;
uniform vec3 f, r, u, ex, ey, ez;
void main() {
  vec2 pos = vec2(gl_FragCoord.x / saida.x * tela.x, (1.0 - gl_FragCoord.y / saida.y) * tela.y);
  float X = (pos.x - centro.x) / escala, Y = (centro.y - pos.y) / escala, q = X * X + Y * Y, d = (1.0 - q) / (1.0 + q);
  vec3 v = d * f + X * (1.0 + d) * r + Y * (1.0 + d) * u;
  /* junto ao horizonte o ar apaga a faixa aos poucos */
  float ar = mix(1.0, clamp(v.z / 0.3, 0.0, 1.0), rente);
  float ra = atan(dot(v, ey), dot(v, ex)), dec = asin(clamp(dot(v, ez), -1.0, 1.0));
  vec3 cor = texture2D(mapa, vec2(0.5 - ra / 6.2831853, 0.5 - dec / 3.1415927)).rgb;
  /* tira o fundo da imagem e realça a faixa em relação ao brilho espalhado em volta */
  cor = pow(max(cor - 0.07, 0.0) / 0.93, vec3(1.2)) * vec3(0.94, 1.0, 1.12);
  gl_FragColor = vec4(cor * ar * forca, 1.0);
}`;

let tela: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, pronta = false;
const onde: Record<string, WebGLUniformLocation | null> = {};

/** no mapa retangular, perto dos polos os pontos se espremem de lado e o grão da imagem vira riscos em leque:
    cada linha é misturada de lado só o tanto que está comprimida, e o grão fica igual ao do resto do céu */
function ajeitarPolos(img: HTMLImageElement) {
  const c = document.createElement("canvas"), L = img.width, A = img.height; c.width = L; c.height = A;
  const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(img, 0, 0);
  const dados = x.getImageData(0, 0, L, A), d = dados.data, linha = new Float32Array(L);
  for (let j = 0; j < A; j++) {
    const dec = (90 - (j + 0.5) * 180 / A) * Math.PI / 180;
    const largura = Math.min(L - 1, 1 / Math.cos(dec)), raio = Math.ceil((largura - 1) / 2), ponta = (largura - 1) / 2 - (raio - 1); /* as pontas entram em parte */
    if (largura < 1.02) continue;
    for (let k = 0; k < 3; k++) { /* média móvel dando a volta na linha */
      for (let i = 0; i < L; i++) linha[i] = d[(j * L + i) * 4 + k];
      let meio = 0; for (let i = -(raio - 1); i <= raio - 1; i++) meio += linha[(i + L) % L];
      for (let i = 0; i < L; i++) {
        d[(j * L + i) * 4 + k] = (meio + ponta * (linha[(i - raio + L) % L] + linha[(i + raio) % L])) / largura;
        meio += linha[(i + raio) % L] - linha[(i - raio + 1 + L) % L];
      }
    }
  }
  x.putImageData(dados, 0, 0);
  return c;
}

export function carregarViaLactea(avisar: () => void) {
  tela = document.createElement("canvas");
  gl = tela.getContext("webgl", { antialias: false });
  if (!gl) return; /* sem placa de vídeo disponível, o céu fica sem a faixa */
  const programa = gl.createProgram()!;
  for (const [tipo, codigo] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, PONTO]] as const) {
    const s = gl.createShader(tipo)!; gl.shaderSource(s, codigo); gl.compileShader(s); gl.attachShader(programa, s);
  }
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) { gl = null; return; }
  gl.useProgram(programa);
  for (const n of ["tela", "centro", "saida", "escala", "forca", "rente", "f", "r", "u", "ex", "ey", "ez"]) onde[n] = gl.getUniformLocation(programa, n);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); /* um triângulo que cobre tudo */
  const p = gl.getAttribLocation(programa, "p"); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const img = new Image();
  img.onload = () => {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, ajeitarPolos(img));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); /* sem mipmap: não marca a emenda */
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    pronta = true; avisar();
  };
  img.src = imagem;
}

/** f, r, u: frente, direita e alto da vista; ex, ey, ez: os eixos J2000 no horizonte do observador;
    rente: apaga aos poucos junto ao horizonte, como o ar faz */
export function desenharViaLactea(ctx: CanvasRenderingContext2D, W: number, H: number, cx: number, cy: number, S: number, f: V, r: V, u: V, ex: V, ey: V, ez: V, forca: number, rente: boolean) {
  if (!gl || !tela || !pronta || forca <= 0.01) return;
  const w = Math.max(2, Math.ceil(W)), h = Math.max(2, Math.ceil(H));
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  gl.viewport(0, 0, w, h);
  gl.uniform2f(onde.tela, W, H); gl.uniform2f(onde.centro, cx, cy); gl.uniform2f(onde.saida, w, h);
  gl.uniform1f(onde.escala, S); gl.uniform1f(onde.forca, Math.min(1, forca)); gl.uniform1f(onde.rente, rente ? 1 : 0);
  gl.uniform3fv(onde.f, f); gl.uniform3fv(onde.r, r); gl.uniform3fv(onde.u, u);
  gl.uniform3fv(onde.ex, ex); gl.uniform3fv(onde.ey, ey); gl.uniform3fv(onde.ez, ez);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.drawImage(tela, 0, 0, W, H); ctx.restore();
}
