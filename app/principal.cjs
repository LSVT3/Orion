// Orion como aplicativo (Electron): janela própria, sem navegador. O servidor (servidor.cjs) roda num processo à parte,
// com o Node que já vem dentro do aplicativo. Fechar a janela encerra o servidor, que antes manda o telescópio parar.
const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

/* instalado: tudo está ao lado deste arquivo; rodando do código (npm run app): um nível acima */
const BASE = existsSync(path.join(__dirname, "servidor.cjs")) ? __dirname : path.join(__dirname, "..");
const PORTA = Number(process.env.TELESCOPIO_PORTA ?? 8765);
const ENDERECO = `http://127.0.0.1:${PORTA}`;
if (process.env.ORION_PERFIL) app.setPath("userData", process.env.ORION_PERFIL); /* usado nos testes */

let janela = null, abertura = null, servidor = null, saindo = false;

const noAr = async () => { try { return (await (await fetch(ENDERECO + "/")).text()).includes("<title>Orion</title>"); } catch { return false; } };
const espera = ms => new Promise(r => setTimeout(r, ms));

function ligarServidor() {
  servidor = spawn(process.execPath, [path.join(BASE, "servidor.cjs")], { cwd: BASE, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", ORION_APP: "1" }, stdio: "ignore" });
}

/** pede para o servidor encerrar (ele manda parar o telescópio antes) e espera um pouco */
async function desligarServidor() {
  if (!servidor || servidor.exitCode !== null) return;
  const saiu = new Promise(r => servidor.once("exit", r));
  try { await fetch(ENDERECO + "/sair", { method: "POST", headers: { "X-Tela": "1" }, body: "{}" }); } catch { /* já caiu */ }
  await Promise.race([saiu, espera(4000)]);
  if (servidor.exitCode === null) servidor.kill();
}

/** a placa no USB: o programa pergunta qual porta usar, como o navegador fazia */
function liberarUsb(sessao) {
  const nossa = origem => String(origem).startsWith(ENDERECO);
  sessao.setPermissionCheckHandler((_w, permissao, origem) => permissao === "serial" ? nossa(origem) : true);
  sessao.setDevicePermissionHandler(d => d.deviceType === "serial" && nossa(d.origin));
  sessao.on("select-serial-port", async (evento, portas, _conteudo, escolher) => {
    evento.preventDefault();
    if (!portas.length) {
      await dialog.showMessageBox(janela, { type: "info", title: "Orion", message: "Nenhuma porta USB encontrada.", detail: "Ligue o cabo da placa e tente de novo. Se continuar, pode faltar o driver USB dela." });
      return escolher("");
    }
    const nomes = portas.map(p => [p.portName, p.displayName].filter(Boolean).join(" · ") || p.portId);
    const { response } = await dialog.showMessageBox(janela, { type: "question", title: "Orion", message: "Em qual porta está a placa?", buttons: [...nomes, "Cancelar"], cancelId: nomes.length, noLink: true });
    escolher(response < portas.length ? portas[response].portId : "");
  });
}

function abrirJanela() {
  janela = new BrowserWindow({
    title: "Orion", width: 1440, height: 900, minWidth: 900, minHeight: 600, show: false, backgroundColor: "#15171a",
    icon: path.join(BASE, existsSync(path.join(BASE, "Orion.ico")) ? "Orion.ico" : "lancador/Orion.ico"),
    webPreferences: { backgroundThrottling: false },
  });
  liberarUsb(janela.webContents.session);
  /* links para fora abrem no navegador da pessoa */
  janela.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  janela.once("ready-to-show", () => {
    const mostrar = () => { janela.maximize(); janela.show(); if (abertura && !abertura.isDestroyed()) abertura.close(); abertura = null; };
    setTimeout(mostrar, Math.max(0, fimAbertura - Date.now())); /* deixa a animação terminar */
  });
  janela.on("closed", () => { janela = null; });
  janela.loadURL(ENDERECO + "/");
}

let fimAbertura = 0;
function mostrarAbertura() {
  abertura = new BrowserWindow({ width: 260, height: 260, frame: false, transparent: true, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false });
  abertura.once("ready-to-show", () => abertura && abertura.show());
  abertura.loadFile(path.join(__dirname, "abertura.html"));
  fimAbertura = Date.now() + 1900;
}

if (!app.requestSingleInstanceLock()) app.quit(); /* já aberto: a primeira instância traz a janela para a frente */
else {
  app.on("second-instance", () => { if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    mostrarAbertura();
    if (!(await noAr())) ligarServidor();
    for (let i = 0; i < 100 && !(await noAr()); i++) await espera(100);
    if (!(await noAr())) {
      dialog.showErrorBox("Orion", `O programa não conseguiu iniciar. A porta ${PORTA} pode estar ocupada por outro programa. O registro fica em resources\\app\\logs\\servidor.log.`);
      return app.quit();
    }
    abrirJanela();
    if (servidor) servidor.once("exit", () => { if (!saindo) app.quit(); });
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", e => {
    if (saindo) return;
    e.preventDefault(); saindo = true;
    desligarServidor().finally(() => app.quit());
  });
}
