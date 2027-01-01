// Gera tela.html (tela + JavaScript num arquivo só) e servidor.cjs (servidor Node sem dependências).
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const r = await build({
  entryPoints: ["src/tela/main.ts"], bundle: true, write: false, format: "iife",
  target: "es2020", charset: "utf8", legalComments: "none", minify: true,
  loader: { ".jpg": "dataurl" },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("src/tela/modelo.html", "utf8").replace("{{VERSAO}}", JSON.parse(readFileSync("package.json", "utf8")).version).replace("/*SCRIPT*/", () => js.trimEnd());
writeFileSync("tela.html", html);
console.log("tela.html gerado (" + html.length + " caracteres)");

await build({
  entryPoints: ["src/servidor/main.ts"], bundle: true, outfile: "servidor.cjs", platform: "node",
  format: "cjs", target: "node18", charset: "utf8", legalComments: "none",
});
console.log("servidor.cjs gerado");
