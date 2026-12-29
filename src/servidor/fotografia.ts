// Aba Fotografia: escolhe a pasta no Windows e grava cada foto nela. As fotos do plate solve não passam por aqui.
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import * as camera from "./camera";
import * as previa from "./previa";

export const pastaPadrao = () => path.join(homedir(), "Pictures", "Orion");

/** abre a janela do Windows para escolher a pasta; devolve "" se a pessoa cancelar */
export function escolherPasta(atual: string): Promise<string> {
  const falsa = process.env.ORION_PASTA_FALSA; /* testes: sem janela */
  if (falsa) return Promise.resolve(falsa);
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$f=New-Object System.Windows.Forms.Form -Property @{TopMost=$true;ShowInTaskbar=$false;Opacity=0}; $f.Show(); $f.Activate()",
    "$d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Onde salvar as fotos'; $d.SelectedPath=$env:ORION_PASTA",
    "if($d.ShowDialog($f) -eq 'OK'){$d.SelectedPath}; $f.Close()",
  ].join("\n");
  return new Promise((ok, falha) => execFile("powershell.exe", ["-NoProfile", "-STA", "-Command", script],
    { windowsHide: true, encoding: "utf8", env: { ...process.env, ORION_PASTA: atual || pastaPadrao() } },
    (e, saida) => (e ? falha(new Error("Nao consegui abrir a janela de pastas")) : ok(saida.trim()))));
}

const dois = (n: number) => String(n).padStart(2, "0");

export async function fotografarESalvar(p: { segundos: number; iso?: unknown; pasta?: string; nome?: string; numero?: number; focal?: unknown }) {
  const pasta = String(p.pasta || "").trim() || pastaPadrao();
  if (!path.isAbsolute(pasta)) throw new Error("Escolha uma pasta completa, como C:\\Fotos");
  await mkdir(pasta, { recursive: true }).catch(() => { throw new Error("Nao consegui criar a pasta " + pasta); });
  const foto = await camera.fotografar(p.segundos, p.focal, p.iso);
  const d = new Date(), quando = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}-${dois(d.getMinutes())}-${dois(d.getSeconds())}`;
  const nome = String(p.nome || "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim().slice(0, 60) || "Foto";
  const base = `${nome}_${quando}_${String(Math.max(1, Number(p.numero) || 1)).padStart(3, "0")}`;
  let arquivo = path.join(pasta, base + foto.ext);
  for (let i = 2; ; i++) { /* nunca grava por cima de uma foto que já existe */
    try { await writeFile(arquivo, foto.dados, { flag: "wx" }); break; }
    catch (e: any) { if (e.code !== "EEXIST" || i > 99) throw new Error("Nao consegui salvar a foto em " + pasta); arquivo = path.join(pasta, `${base}_${i}${foto.ext}`); }
  }
  if (foto.previa) previa.guardarJpeg(foto.previa); else previa.guardar(foto.dados);
  return { arquivo, previa: previa.ler(0).previa };
}
