// Catálogo de objetos do próprio ASTAP (deep_sky.csv, cerca de 31 mil objetos: Messier, NGC, IC, Sharpless, Barnard,
// estrelas com nome...). É lido do ASTAP instalado; nada é copiado nem baixado. Coordenadas em J2000.
//   linha: RA[0..864000 = 24 h, 1 unidade = 0,1 s de tempo], DEC[-324000..324000 = ±90°, 1 unidade = 1″], nomes separados por "/",
//          comprimento e largura em 0,1′, orientação em graus.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { acharAstap } from "./astap";

export type ObjetoCeu = { nomes: string[]; ra: number; dec: number; maior: number; menor: number }; /* ra em horas, dec em graus, tamanhos em minutos de arco */
let cache: { arquivo: string; objs: ObjetoCeu[]; chaves: string[][] } | null = null;

export function caminhoCatalogo(): string | null {
  if (process.env.ASTAP_CATALOGO !== undefined && process.env.ASTAP_CATALOGO !== "") return existsSync(process.env.ASTAP_CATALOGO) ? process.env.ASTAP_CATALOGO : null; /* usado nos testes */
  const astap = acharAstap();
  if (!astap) return null;
  const f = path.join(path.dirname(astap), "deep_sky.csv");
  return existsSync(f) ? f : null;
}

/** minúsculas, sem acento, só letras e números: "NGC 7000" e "ngc7000" viram a mesma coisa */
export const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\u03b1-\u03c9]/g, "");

async function carregar() {
  const arquivo = caminhoCatalogo();
  if (!arquivo) throw new Error("Catálogo do ASTAP (deep_sky.csv) não encontrado. Instale o ASTAP em C:\\Program Files\\astap.");
  if (cache && cache.arquivo === arquivo) return cache;
  const texto = (await readFile(arquivo, "utf8")).replace(/^\uFEFF/, "");
  const objs: ObjetoCeu[] = [], chaves: string[][] = [];
  for (const linha of texto.split(/\r?\n/)) {
    if (!/^-?\d/.test(linha)) continue; /* pula o título e o cabeçalho */
    const p = linha.split(",");
    const ra = Number(p[0]) / 36000, dec = Number(p[1]) / 3600;
    if (!Number.isFinite(ra) || !Number.isFinite(dec) || !p[2] || /^(NP|SP)_\d/.test(p[2])) continue; /* NP_/SP_ são marcas dos polos */
    const nomes = p[2].split("/").map(n => n.replace(/_/g, " ").trim()).filter(Boolean);
    objs.push({ nomes, ra, dec, maior: (Number(p[3]) || 0) / 10, menor: (Number(p[4]) || 0) / 10 });
    chaves.push(nomes.map(normalizar));
  }
  cache = { arquivo, objs, chaves };
  return cache;
}

/** procura por nome (qualquer apelido). Primeiro os que batem exatamente, depois os que começam com o texto, depois os que contêm. */
export async function buscar(q: string, limite = 30): Promise<{ resultados: ObjetoCeu[]; total: number; base: number }> {
  const { objs, chaves } = await carregar();
  const nq = normalizar(q.slice(0, 60));
  if (!nq) return { resultados: [], total: 0, base: objs.length };
  const achados: { i: number; nota: number }[] = [];
  for (let i = 0; i < objs.length; i++) {
    let nota = 9;
    for (const k of chaves[i]) { if (k === nq) { nota = 0; break; } if (k.startsWith(nq)) nota = Math.min(nota, 1); else if (k.includes(nq)) nota = Math.min(nota, 2); }
    if (nota < 9) achados.push({ i, nota });
  }
  achados.sort((a, b) => a.nota - b.nota || objs[b.i].maior - objs[a.i].maior || objs[a.i].nomes[0].length - objs[b.i].nomes[0].length);
  return { resultados: achados.slice(0, Math.max(1, Math.min(50, limite))).map(a => objs[a.i]), total: achados.length, base: objs.length };
}
