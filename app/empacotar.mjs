// Monta a pasta do aplicativo para o instalador: instalador/arquivos (Orion.exe com o Electron e os arquivos do Orion).
// Uso: npm run empacotar  (antes: npm run build)
import { packager } from "@electron/packager";
import { cp, mkdir, rm, rename, readFile, writeFile } from "node:fs/promises";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const montagem = "instalador/montagem", saida = "instalador/arquivos";
for (const p of [montagem, saida, "instalador/pronto"]) await rm(p, { recursive: true, force: true });
await mkdir(montagem, { recursive: true });
for (const f of ["app/principal.cjs", "app/abertura.html", "servidor.cjs", "tela.html", "camera.ps1", "canon.ps1", "lancador/Orion.ico"])
  await cp(f, montagem + "/" + f.split("/").pop());
const pacote = JSON.parse(await readFile("app/package.json", "utf8"));
await writeFile(montagem + "/package.json", JSON.stringify({ ...pacote, version }, null, 2));

const [pasta] = await packager({
  dir: montagem, out: "instalador/pronto", name: "Orion", platform: "win32", arch: "x64", overwrite: true, prune: false,
  asar: false, /* o PowerShell da câmera e o servidor precisam dos arquivos soltos */
  icon: "lancador/Orion.ico", appVersion: version, win32metadata: { CompanyName: "Orion", FileDescription: "Orion", ProductName: "Orion" },
});
await rename(pasta, saida);
for (const f of ["LEIA-ME.txt", "LICENCAS.txt"]) await cp(f, saida + "/" + f);
await cp("LICENSE", saida + "/LICENSE-ORION.txt"); /* o Electron já traz um arquivo LICENSE, o dele */
for (const p of [montagem, "instalador/pronto"]) await rm(p, { recursive: true, force: true });
console.log("aplicativo montado em " + saida);
