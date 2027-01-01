# Changelog

Segue o [versionamento semântico](https://semver.org/lang/pt-BR/): `MAIOR.MENOR.CORREÇÃO`.
Enquanto estiver em `0.x`, o Orion só foi testado em simulação, ainda não com a placa OnStepX de verdade.

## [Não publicado]

- Início: cartão **Placa** com a conexão atual, o firmware e as temperaturas.
- Os eclipses passaram para a aba Céu, no botão **Eclipses**; a aba Eventos saiu.
- A aba OnStep virou **Equipamento**, com a conexão, o telescópio, a câmera, o local e os dados lidos da placa.

## [0.3.0] - 2026-12-31

- O mapa de nuvens do Início abre numa janela solta: dá para arrastar para qualquer lugar e mudar o tamanho.

- A versão do Orion aparece no fim das Configurações (PC) e dos Ajustes (celular).

- Celular: mapa do céu na aba Céu, com toque para escolher o alvo.
- Celular: local preenchido pela localização do aparelho, e botão ± na latitude e longitude.

## [0.2.0] - 2026-12-31

- App do celular com o ícone e a tela de abertura do Orion.
- Aviso no topo quando a placa ou a câmera perdem a conexão, com o botão Reconectar.
- Sons de aviso (Go-To, placa, Parar, fotos, TPPA e guiagem), e dá para desligar nas Configurações.
- Aviso de placa não sincronizada novo: vermelho, no centro, com o botão Sincronizar.
- Saiu o campo Tipo de montagem das Configurações: vale o que a placa informa.
- Mapa de escolha do local com vista de satélite (e a de ruas num botão); arrastar não puxa mais uma "foto" do mapa junto.
- Céu mais realista: Via Láctea de uma imagem real (NASA), estrelas até a magnitude 6,5, fundo azul-marinho e mais brilho nas estrelas fortes.
- Os próximos eclipses saíram do Início e ganharam a aba Eventos.
- App do celular mais simples: sem a aba Eclipses (continua no PC).
- A busca da aba Céu também procura no catálogo do ASTAP, com Go-To e ficha por ali.
- Aviso no topo enquanto a placa está conectada e não sincronizada, no PC e no celular.
- Instalador para Windows, já com o Node.js junto. O `Abrir.bat` e o zip saíram.
- A escolha de cores saiu das Configurações: fica o tema Instrumento.
- Aba Céu redesenhada: busca no alto, ícones embaixo e o cartão do objeto só quando há um escolhido.
- Céu do mapa com a cor do dia, do crepúsculo, da noite e do luar.
- Linha do tempo no mapa do céu: avançar, voltar, acelerar ou escolher data e hora.
- Escolha do local num mapa, nas Configurações.
- Eclipses no mapa do céu: a Lua passa na frente do Sol (com coroa no total) e entra na sombra da Terra no lunar; a lista deles fica na aba Eventos.
- Botão Seguir no astro escolhido: a vista o acompanha e ele fica num cartão no Início, abaixo do clima.
- Seguindo o Sol ou a Lua, o cartão do Início mostra o próprio astro, como na aba Céu, na data e hora escolhidas lá.
- Com a placa de teste, o mapa do céu continua no seu local e na hora do computador.
- A placa de teste usa a hora real, então o céu não anoitece mais ao meio-dia na simulação.
- O desenho do telescópio não dá mais uma volta inteira ao chegar no home.
- O Orion instalado agora é um aplicativo próprio (Electron): janela e ícone dele, sem precisar de Chrome ou Edge. As configurações precisam ser preenchidas de novo.
- A janela do programa abre maximizada.
- Abertura nova: o Cruzeiro do Sul surge de trás da montanha, uma vez só.
- Botão (i) com a ficha de cada objeto, no PC e no celular.
- Planetas como alvos, inclusive na aba Céu.
- Cartão Lua e clima não cobre mais o texto do Go-To nem a Altura, e o mapa de nuvens pode ser aumentado arrastando a alça.

## [0.1.0]

Primeira versão publicada.

- Orion para Windows: telescópio em 3D, Go-To por catálogo, coordenadas ou mapa do céu, setas de movimento, rastreio, Sync e Parar.
- Câmera (Canon, ASCOM), plate solve com o ASTAP, guiagem pelo PHD2, clima e eclipses.
- App Android (Capacitor) com o plugin Lx200, que fala com a placa por TCP no Wi-Fi. Sem câmera, plate solve, guiagem nem clima.
