// Plate solve com o ASTAP (programa separado, já instalado no Windows).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const EXT = [".fits", ".fit", ".tif", ".tiff", ".png", ".jpg", ".jpeg"];
const NOMES = ["astap_cli.exe", "astap.exe"];

export function acharAstap(): string | null {
  if (process.env.ASTAP_CAMINHO) return process.env.ASTAP_CAMINHO; /* usado nos testes */
  for (const pasta of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], "C:\\Program Files"])
    for (const nome of NOMES)
      if (pasta && existsSync(path.join(pasta, "astap", nome))) return path.join(pasta, "astap", nome);
  for (const pasta of (process.env.PATH ?? "").split(path.delimiter))
    for (const nome of NOMES)
      if (pasta && existsSync(path.join(pasta, nome))) return path.join(pasta, nome);
  return null;
}

export async function resolver(dados: Buffer, ext: string, campo?: number): Promise<{ ra: number; dec: number }> {
  const astap = acharAstap();
  if (!astap) throw new Error("ASTAP nao encontrado em C:\\Program Files\\astap");
  if (!EXT.includes(ext)) throw new Error("Use uma foto FITS, TIFF, PNG ou JPG");
  const pasta = await mkdtemp(path.join(tmpdir(), "telescopio-"));
  try {
    const foto = path.join(pasta, "foto" + ext), saida = path.join(pasta, "resultado");
    await writeFile(foto, dados);
    const args = ["-f", foto, "-r", "180", "-o", saida, ...(campo ? ["-fov", campo.toFixed(3)] : [])];
    /* nos testes, o ASTAP falso é um script .cjs */
    const [prog, todos] = /\.c?js$/.test(astap) ? [process.execPath, [astap, ...args]] : [astap, args];
    await new Promise<void>(ok => execFile(prog, todos, { timeout: 180000 }, () => ok()));
    const r: Record<string, string> = {};
    if (existsSync(saida + ".ini"))
      for (const linha of (await readFile(saida + ".ini", "utf8")).split(/\r?\n/)) {
        const i = linha.indexOf("=");
        if (i > 0) r[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
      }
    if ((r.PLTSOLVD ?? "") !== "T") throw new Error("O ASTAP nao resolveu a foto. " + (r.ERROR ?? r.WARNING ?? ""));
    return { ra: parseFloat(r.CRVAL1) / 15, dec: parseFloat(r.CRVAL2) }; /* horas, graus (J2000) */
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}
