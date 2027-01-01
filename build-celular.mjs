// Gera celular/www/index.html: a tela do celular com o JavaScript dentro (o app Android carrega essa pasta).
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const r = await build({
  entryPoints: ["src/celular/main.ts"], bundle: true, write: false, format: "iife",
  target: "es2020", charset: "utf8", legalComments: "eof", loader: { ".jpg": "dataurl" }, minify: true, /* eof: mantém o aviso de licença do d3-celestial */
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("src/celular/modelo.html", "utf8").replace("{{VERSAO}}", JSON.parse(readFileSync("package.json", "utf8")).version).replace("/*SCRIPT*/", () => js.trimEnd());
mkdirSync("celular/www", { recursive: true });
writeFileSync("celular/www/index.html", html);
console.log("celular/www/index.html gerado (" + html.length + " caracteres)");
