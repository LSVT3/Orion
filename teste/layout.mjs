// Teste do modo Layout (arrastar cartões, redimensionar, reordenar abas, salvar, redefinir). Sem placa, câmera ou equipamento.
import puppeteer from "puppeteer-core";
import { spawn } from "node:child_process";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe", PORTA = 8796;
const espera = ms => new Promise(r => setTimeout(r, ms));
const checks = {};
const ok = (nome, cond, extra = "") => { checks[nome] = !!cond; console.log((cond ? "OK   " : "FALHOU ") + nome + (cond ? "" : "  " + extra)); };

const srv = spawn("node", ["servidor.cjs"], { stdio: "ignore", env: { ...process.env, TELESCOPIO_PORTA: String(PORTA), TELESCOPIO_SEM_NAVEGADOR: "1" } });
const nav = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const URL = `http://127.0.0.1:${PORTA}/`;
try {
  await espera(1200);
  const pag = await nav.newPage(); await pag.setViewport({ width: 1400, height: 900 });
  await pag.evaluateOnNewDocument(() => { window.__sem3d = true; });
  const erros = []; pag.on("pageerror", e => erros.push(e.message));
  await pag.goto(URL); await pag.evaluate(() => localStorage.clear()); await pag.reload();
  const irControle = () => pag.click('.abas [data-aba="controle"]');
  ok("a página abre na aba Conexão", await pag.$eval("#painel-conexao", e => e.getBoundingClientRect().height > 0));
  await irControle();

  const rect = sel => pag.$eval(sel, e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const visivel = sel => pag.$eval(sel, e => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== "none");
  const ordemAbas = () => pag.$$eval(".abas [data-aba]", bs => bs.map(b => b.dataset.aba).join(","));
  const arrastar = async (de, dx, dy) => {
    const b = await de.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await pag.mouse.move(x, y); await pag.mouse.down(); await pag.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 }); await pag.mouse.move(x + dx, y + dy, { steps: 6 }); await pag.mouse.up(); await espera(150);
  };
  const salvo = () => pag.evaluate(() => JSON.parse(localStorage.getItem("onstepbr:layout-ativo") || "{}"));
  const padrao = await rect('[data-card="alvos"]'), padraoSetas = await rect('[data-card="setas"]'), abasPadrao = await ordemAbas();

  // fora do modo de edição: sem alças, sem barra
  ok("começa sem modo de edição: barra e alças escondidas", !(await visivel("#barra-layout")) && !(await visivel('[data-card="alvos"] .alca')));
  ok("existe o botão Layout no topo", await visivel("#layout"));
  await pag.click("#layout"); await espera(200);
  ok("botão Layout liga o modo de edição (barra e alças aparecem)", await visivel("#barra-layout") && await visivel('[data-card="alvos"] .alca') && await visivel('[data-card="alvos"] .canto'));

  // arrastar um cartão para o lado
  const alca = await pag.$('[data-card="alvos"] .alca');
  await arrastar(alca, -520, 140);
  let r = await rect('[data-card="alvos"]');
  ok("arrastar pela alça move o cartão (x e y)", Math.abs(r.x - (padrao.x - 520)) < 3 && Math.abs(r.y - (padrao.y + 140)) < 3, `${r.x - padrao.x} ${r.y - padrao.y}`);
  ok("o cartão manteve a largura ao sair do fluxo", Math.abs(r.w - padrao.w) < 2, `${r.w} vs ${padrao.w}`);
  ok("o outro cartão da aba subiu para ocupar o lugar", (await rect('[data-card="setas"]')).y < padraoSetas.y - 20);
  let sv = await salvo();
  ok("posição fica guardada (em frações da janela)", sv.cartoes?.alvos && Math.abs(sv.cartoes.alvos.x * 1400 - r.x) < 2 && Math.abs(sv.cartoes.alvos.y * 900 - r.y) < 2, JSON.stringify(sv));

  // redimensionar
  const canto = await pag.$('[data-card="alvos"] .canto');
  await arrastar(canto, 90, 0);
  const r2 = await rect('[data-card="alvos"]');
  ok("arrastar o canto muda a largura", Math.abs(r2.w - (padrao.w + 90)) < 3, `${r2.w} vs ${padrao.w + 90}`);

  // reordenar abas
  const antes = await ordemAbas();
  const bTel = await pag.$('.abas [data-aba="telescopio"]'), bCam = await pag.$('.abas [data-aba="camera"]');
  const posCam = await bCam.boundingBox(); const posTel = await bTel.boundingBox();
  await arrastar(bTel, (posCam.x + 10) - (posTel.x + posTel.width / 2), 0); // solta no começo do botão Câmera (antes do meio dele)
  ok("arrastar a aba Telescópio para antes de Câmera reordena", (await ordemAbas()) === "controle,telescopio,camera,alinhamento,guiagem,conexao", `${antes} -> ${await ordemAbas()}`);
  ok("arrastar a aba não troca de aba por engano", await visivel("#painel-controle") && !(await visivel("#painel-telescopio")));
  await pag.click('.abas [data-aba="telescopio"]'); await espera(200);
  ok("clique normal na aba ainda troca de aba", await visivel("#painel-telescopio"));
  await pag.click('.abas [data-aba="controle"]');
  sv = await salvo();
  ok("ordem das abas fica guardada", sv.abas?.join() === "controle,telescopio,camera,alinhamento,guiagem,conexao", JSON.stringify(sv.abas));

  // salvar com nome
  await pag.click("#layout-novo"); await espera(250);
  ok("Salvar como novo pede o nome numa janela da tela (sem alerta do navegador)", await visivel("#modal") && await visivel("#modal-entrada") && (await pag.$eval("#modal-entrada", e => e.value)) === "Layout 1");
  await pag.$eval("#modal-entrada", e => { e.value = ""; }); await pag.type("#modal-entrada", "Noite"); await pag.click("#modal-ok"); await espera(250);
  ok("o layout 'Noite' aparece na lista e fica selecionado", (await pag.$eval("#layout-sel", e => [...e.options].map(o => o.value).join("|") + "=>" + e.value)) === "|Noite=>Noite");
  ok("indica que está salvo", (await pag.$eval("#layout-estado", e => e.textContent)) === "salvo");

  // mexer depois de salvar
  await arrastar(await pag.$('[data-card="setas"] .alca'), 0, 60);
  ok("mexer depois de salvar mostra 'alterado desde que foi salvo'", /alterado/.test(await pag.$eval("#layout-estado", e => e.textContent)));
  await pag.click("#layout-salvar"); await espera(250);
  ok("Salvar sobrescreve o layout selecionado", (await pag.$eval("#layout-estado", e => e.textContent)) === "salvo");
  const posNoite = await rect('[data-card="setas"]');

  // reabrir a página: tudo continua no lugar, sem precisar do modo de edição
  await pag.reload(); await espera(400); await irControle(); await espera(100);
  r = await rect('[data-card="alvos"]');
  ok("depois de reabrir o cartão continua onde foi deixado", Math.abs(r.x - (padrao.x - 520)) < 3 && Math.abs(r.y - (padrao.y + 140)) < 3, `${r.x} ${r.y}`);
  ok("depois de reabrir a ordem das abas continua", (await ordemAbas()) === "controle,telescopio,camera,alinhamento,guiagem,conexao");
  ok("e o modo de edição começa desligado", !(await visivel("#barra-layout")));

  // redefinir
  await pag.click("#layout"); await pag.click("#layout-redefinir"); await espera(250);
  ok("Redefinir pede confirmação", await visivel("#modal") && /original/.test(await pag.$eval("#modal-texto", e => e.textContent)));
  await pag.click("#modal-ok"); await espera(300);
  r = await rect('[data-card="alvos"]');
  ok("Redefinir devolve o cartão ao lugar original", Math.abs(r.x - padrao.x) < 1.5 && Math.abs(r.y - padrao.y) < 1.5 && Math.abs(r.w - padrao.w) < 1.5, `${r.x - padrao.x} ${r.y - padrao.y}`);
  ok("Redefinir devolve as abas à ordem original", (await ordemAbas()) === abasPadrao, await ordemAbas());
  ok("o layout salvo continua na lista", (await pag.$eval("#layout-sel", e => [...e.options].map(o => o.value).join("|"))) === "|Noite");

  // carregar o layout salvo pela lista
  await pag.select("#layout-sel", "Noite"); await espera(300);
  r = await rect('[data-card="alvos"]');
  ok("escolher 'Noite' na lista restaura posição e largura", Math.abs(r.x - (padrao.x - 520)) < 3 && Math.abs(r.w - (padrao.w + 90)) < 3, `${r.x} ${r.w}`);
  ok("escolher 'Noite' restaura a ordem das abas", (await ordemAbas()) === "controle,telescopio,camera,alinhamento,guiagem,conexao");
  ok("o cartão 'setas' voltou ao lugar do layout salvo", Math.abs((await rect('[data-card="setas"]')).y - posNoite.y) < 3);

  // a barra de baixo (Parar) nunca fica coberta
  await pag.evaluate(() => localStorage.setItem("onstepbr:layout-ativo", JSON.stringify({ cartoes: { alvos: { x: 0.005, y: 0.80, w: 0.4 }, setas: { x: 0.2, y: 0.82, w: 0.3 } }, abas: [] })));
  await pag.reload(); await espera(400);
  const cobertos = await pag.evaluate(() => ["home", "parar"].filter(id => { const b = document.getElementById(id).getBoundingClientRect(); return !document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest("#" + id); }));
  ok("com um cartão em cima da barra de baixo, os botões (inclusive Parar) continuam clicáveis", cobertos.length === 0, cobertos.join());
  await pag.evaluate(() => localStorage.removeItem("onstepbr:layout-ativo")); await pag.reload(); await espera(300);

  // excluir
  await pag.click("#layout"); await pag.select("#layout-sel", "Noite"); await pag.click("#layout-excluir"); await espera(250);
  await pag.click("#modal-ok"); await espera(300);
  ok("Excluir tira o layout da lista", (await pag.$eval("#layout-sel", e => [...e.options].map(o => o.value).join("|"))) === "");
  await pag.keyboard.press("Escape"); await espera(150);
  ok("Esc sai do modo de edição", !(await visivel("#barra-layout")));

  // tela estreita: sem posições livres
  await pag.evaluate(() => localStorage.setItem("onstepbr:layout-ativo", JSON.stringify({ cartoes: { alvos: { x: 0.1, y: 0.3, w: 0.3 } }, abas: [] })));
  await pag.setViewport({ width: 800, height: 900 }); await pag.reload(); await espera(400);
  ok("em tela estreita o cartão volta ao fluxo normal e o botão Layout some", (await pag.$eval('[data-card="alvos"]', e => getComputedStyle(e).position)) === "relative" && !(await visivel("#layout")));
  ok("sem erros na página", erros.length === 0, erros.join("|"));
} finally {
  await nav.close(); srv.kill();
}
const falhas = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
console.log(falhas.length ? "\nFALHAS: " + falhas.join(" | ") : "\nTudo certo (" + Object.keys(checks).length + " verificações).");
process.exit(falhas.length ? 1 : 0);
