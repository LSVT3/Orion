Orion
(o repositório no GitHub se chama OnStepBR)

1. Instale o Node.js (nodejs.org, versao LTS).
2. Extraia o zip inteiro e de dois cliques em Orion.exe.
   (Dica: botao direito > Enviar para > Area de trabalho, para criar o atalho.)
3. A tela abre numa janela de aplicativo (usa o Edge ou o Chrome, sem barra de
   endereco) e nao aparece janela preta. Fechar a janela encerra o programa.
   Tambem da para fechar pelo botao "Fechar o Orion" no menu Conexao.

Se algo der errado: veja o arquivo logs\servidor.log.
Alternativa: Abrir.bat abre o mesmo programa mostrando a janela preta (util para ver erros).

USB:   feche outros programas que usem a porta e clique em "Conectar USB" (menu Conexao).
Wi-Fi: ligue o PC na rede da placa, confira IP e porta, clique em "Conectar Wi-Fi".
       Os valores preenchidos (192.168.0.1 e 9999) sao um palpite do padrao.
Teste: clique em "Simulacao" para ver a tela sem a placa.

CEU (aba Ceu): mapa do ceu do seu local, sem internet. Arraste, use a roda para aproximar, clique num astro
e use o Go-To. Em "Mostrar no mapa" da para esconder constelacoes, nomes, grade, chao etc.

FOTOGRAFIA (aba Fotografia): escolha a pasta, a quantidade, a exposicao, o ISO, o temporizador e o intervalo
e clique em "Iniciar fotos". Cada foto aparece na previa. As fotos do plate solve nao sao salvas.

CAMERA (aba Camera)
Canon EOS (direto, sem ASCOM): precisa da EDSDK.dll da Canon (64 bits). O Orion usa a do Lightroom Classic,
se estiver instalado; senao, copie a EDSDK.dll (e a EdsImage.dll, se vier junto) para a pasta canon do Orion.
Ligue a camera no USB, com o seletor em M, sem desligamento automatico, e clique em "Conectar camera".

Outras cameras (ASCOM):
1. Instale a plataforma ASCOM (ascom-standards.org) e o driver ASCOM da sua camera.
2. Nao precisa instalar mais nada (o PowerShell ja vem no Windows).
3. Abra o programa, clique em "Conectar camera" e escolha a sua.
Feche o NINA e o programa da camera antes. Teste primeiro com o telescopio parado,
em simulacao, e depois de dia com a tampa e o caminho livre.
Se o driver da sua camera for antigo (so 32 bits) e nao aparecer, avise.

PLATE SOLVE: usa o ASTAP, instalado em C:\Program Files\astap.


  npm install      instala as ferramentas (TypeScript, esbuild, testes)
  npm run build    gera tela.html e servidor.cjs a partir de src/
  npm run lancador gera o Orion.exe (usa o compilador que ja vem no Windows)
  npm run tipos    confere os tipos (tela e servidor)
  npm test         testes em simulacao, com placa, camera e ASTAP falsos
O codigo fica em src/tela (interface) e src/servidor (servidor Node).
tela.html e servidor.cjs sao gerados:
