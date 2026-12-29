// Compila o OnStepBR.exe com o compilador C# que já vem no Windows (.NET Framework 4). Sem instalar nada.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

const csc = path.join(process.env.windir ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
if (!existsSync(csc)) throw new Error("csc.exe não encontrado: " + csc);
const fonte = path.join("lancador", "OnStepBR.cs"), icone = path.join("lancador", "OnStepBR.ico"); // o csc quer barra invertida
const args = ["/nologo", "/target:winexe", "/optimize+", "/codepage:65001", "/out:OnStepBR.exe", "/reference:System.Windows.Forms.dll"];
if (existsSync(icone)) args.push("/win32icon:" + icone);
args.push(fonte);
execFileSync(csc, args, { stdio: "inherit" });
console.log("OnStepBR.exe gerado (" + statSync("OnStepBR.exe").size + " bytes)");
