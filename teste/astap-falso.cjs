// ASTAP FALSO para testes. Uso igual ao real: astap -f foto -r 180 -o saida
const fs = require("fs");
const a = process.argv;
const foto = a[a.indexOf("-f") + 1], saida = a[a.indexOf("-o") + 1];
const conteudo = fs.readFileSync(foto).toString("latin1");
if (/FOCALLEN=\s+999\.0/.test(conteudo)) // "distância focal 999" = foto que o ASTAP não resolve
  fs.writeFileSync(saida + ".ini", "PLTSOLVD=F\nERROR=Sem estrelas suficientes\n");
else
  fs.writeFileSync(saida + ".ini", "PLTSOLVD=T\nCRVAL1=83.820\nCRVAL2=-5.390\n");
