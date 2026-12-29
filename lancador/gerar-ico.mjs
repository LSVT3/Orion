// Monta lancador/Orion.ico (PNGs de 16, 32, 48 e 256 px) a partir dos recortes feitos por extrair-logo.mjs.
import { readFileSync, writeFileSync } from "node:fs";

const tamanhos = [16, 32, 48, 256], pngs = tamanhos.map(n => readFileSync(`lancador/orion-${n}.png`));
const cab = Buffer.alloc(6 + 16 * tamanhos.length);
cab.writeUInt16LE(0, 0); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(tamanhos.length, 4);
let desloc = cab.length;
tamanhos.forEach((n, i) => {
  const o = 6 + 16 * i;
  cab[o] = n % 256; cab[o + 1] = n % 256;          // largura e altura (0 = 256)
  cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6);
  cab.writeUInt32LE(pngs[i].length, o + 8); cab.writeUInt32LE(desloc, o + 12);
  desloc += pngs[i].length;
});
writeFileSync("lancador/Orion.ico", Buffer.concat([cab, ...pngs]));
console.log("lancador/Orion.ico gerado (" + (desloc / 1024).toFixed(1) + " KB)");
