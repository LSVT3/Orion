// Gera tela.html a partir de src/modelo.html + src/main.ts (tudo num arquivo só).
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const r = await build({
  entryPoints: ["src/main.ts"], bundle: true, write: false, format: "iife",
  target: "es2020", charset: "utf8", legalComments: "none",
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\/script");
const html = readFileSync("src/modelo.html", "utf8").replace("/*SCRIPT*/", () => js.trimEnd());
writeFileSync("tela.html", html);
console.log("tela.html gerado (" + html.length + " caracteres)");
