/* Prévia da foto: lê o FITS da câmera, reduz, estica o brilho (para as estrelas aparecerem) e entrega um PNG em tons de cinza. */
import { deflateSync } from "node:zlib";

const MAX_LADO = 1000;

const TABELA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function bloco(tipo: string, dados: Buffer) {
  const t = Buffer.from(tipo, "ascii"), tam = Buffer.alloc(4), crc = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}
export function pngCinza(larg: number, alt: number, pixels: Uint8Array): Buffer {
  const cab = Buffer.alloc(13); cab.writeUInt32BE(larg, 0); cab.writeUInt32BE(alt, 4); cab[8] = 8; cab[9] = 0; /* 8 bits, tons de cinza */
  const cru = Buffer.alloc((larg + 1) * alt);
  for (let y = 0; y < alt; y++) { cru[y * (larg + 1)] = 0; Buffer.from(pixels.buffer, pixels.byteOffset + y * larg, larg).copy(cru, y * (larg + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", cab), bloco("IDAT", deflateSync(cru, { level: 6 })), bloco("IEND", Buffer.alloc(0))]);
}

function cabecalho(fits: Buffer) {
  const c: Record<string, number> = {};
  for (let i = 0; i + 80 <= fits.length; i += 80) {
    const l = fits.toString("ascii", i, i + 80);
    if (l.startsWith("END")) return { c, inicio: Math.ceil((i + 80) / 2880) * 2880 };
    if (l[8] === "=") c[l.slice(0, 8).trim()] = parseFloat(l.slice(10, 40));
  }
  throw new Error("FITS sem fim de cabecalho");
}

/* devolve o PNG (ou lança erro se o formato não for entendido) */
export function previaDoFits(fits: Buffer): Buffer {
  const { c, inicio } = cabecalho(fits);
  const bits = c.BITPIX, w = c.NAXIS1, h = c.NAXIS2, bz = Number.isFinite(c.BZERO) ? c.BZERO : 0, bs = Number.isFinite(c.BSCALE) ? c.BSCALE : 1;
  if (!(w > 0 && h > 0) || ![8, 16, 32, -32, -64].includes(bits)) throw new Error("formato de FITS nao suportado");
  const bytes = Math.abs(bits) / 8;
  if (fits.length < inicio + w * h * bytes) throw new Error("FITS incompleto");
  const valor = (i: number): number => {
    const o = inicio + i * bytes;
    const v = bits === 8 ? fits[o] : bits === 16 ? fits.readInt16BE(o) : bits === 32 ? fits.readInt32BE(o) : bits === -32 ? fits.readFloatBE(o) : fits.readDoubleBE(o);
    return v * bs + bz;
  };
  const f = Math.max(1, Math.ceil(Math.max(w, h) / MAX_LADO)), ow = Math.floor(w / f), oh = Math.floor(h / f);
  const media = new Float32Array(ow * oh);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += valor((y * f + j) * w + x * f + i);
    media[y * ow + x] = s / (f * f);
  }
  /* estica entre o fundo do céu e as estrelas mais brilhantes */
  const passo = Math.max(1, Math.floor(media.length / 100000)), amostra: number[] = [];
  for (let i = 0; i < media.length; i += passo) amostra.push(media[i]);
  amostra.sort((a, b) => a - b);
  const pct = (p: number) => amostra[Math.min(amostra.length - 1, Math.floor(p * amostra.length))];
  const preto = pct(0.01), branco = Math.max(pct(0.9995), preto + 1);
  const px = new Uint8Array(ow * oh);
  for (let i = 0; i < px.length; i++) { const t = Math.min(1, Math.max(0, (media[i] - preto) / (branco - preto))); px[i] = Math.round(255 * Math.sqrt(t)); }
  return pngCinza(ow, oh, px);
}

/* última prévia (a tela pergunta por ela enquanto o ASTAP ainda está resolvendo) */
let seq = 0, ultima = "";
export function guardar(fits: Buffer) {
  try { ultima = "data:image/png;base64," + previaDoFits(fits).toString("base64"); seq++; } catch (e) { /* sem prévia não atrapalha o plate solve */ }
}
/** a Canon já entrega um JPEG reduzido pronto */
export function guardarJpeg(jpg: Buffer) { ultima = "data:image/jpeg;base64," + jpg.toString("base64"); seq++; }
export const ler = (desde: number) => (seq > desde ? { seq, previa: ultima } : { seq });
