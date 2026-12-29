// Compila o Orion.exe com o compilador C# que já vem no Windows (.NET Framework 4). Sem instalar nada.
// Antes, se o logo mudar: node lancador/extrair-logo.mjs <Orion.png>  e  node lancador/gerar-ico.mjs
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const csc = path.join(process.env.windir ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
if (!existsSync(csc)) throw new Error("csc.exe não encontrado: " + csc);
const fonte = path.join("lancador", "Orion.cs"), icone = path.join("lancador", "Orion.ico"), logo = path.join("lancador", "orion-512.png"); // o csc quer barra invertida
const args = ["/nologo", "/target:winexe", "/optimize+", "/codepage:65001", "/out:Orion.exe", "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll"];
if (existsSync(icone)) args.push("/win32icon:" + icone);
if (existsSync(logo)) args.push("/resource:" + logo + ",logo.png"); // imagem da telinha de abertura
args.push(fonte);
execFileSync(csc, args, { stdio: "inherit" });
console.log("Orion.exe gerado (" + statSync("Orion.exe").size + " bytes)");
