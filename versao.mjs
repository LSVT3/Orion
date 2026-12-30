// Muda a versão do Orion (PC e celular juntos) ou imprime as notas de uma versão.
//   node versao.mjs 0.2.0           atualiza package.json e celular/package.json
//   node versao.mjs --notas 0.2.0   imprime a seção dessa versão do CHANGELOG.md
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const semver = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;
const notas = process.argv[2] === "--notas";
const versao = process.argv[notas ? 3 : 2];
if (!versao || !semver.test(versao)) {
  console.error("Uso: node versao.mjs 0.2.0   |   node versao.mjs --notas 0.2.0");
  process.exit(1);
}

if (notas) {
  const texto = readFileSync("CHANGELOG.md", "utf8").replace(/\r\n/g, "\n");
  const inicio = texto.search(new RegExp("^## \\[" + versao.replace(/\./g, "\\.") + "\\]", "m"));
  if (inicio < 0) { console.error("CHANGELOG.md não tem a versão " + versao); process.exit(1); }
  const resto = texto.slice(inicio).split("\n").slice(1).join("\n");
  const fim = resto.search(/^## \[/m);
  console.log((fim < 0 ? resto : resto.slice(0, fim)).trim());
} else {
  for (const pasta of [".", "celular"]) {
    execFileSync("npm", ["version", versao, "--no-git-tag-version", "--allow-same-version"], { cwd: pasta, stdio: "inherit", shell: true });
  }
  console.log("\nVersão " + versao + ". Falta: escrever a seção no CHANGELOG.md, commitar e criar a tag:");
  console.log("  git tag v" + versao + " && git push origin main v" + versao);
}
