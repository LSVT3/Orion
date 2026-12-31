# Changelog

Segue o [versionamento semântico](https://semver.org/lang/pt-BR/): `MAIOR.MENOR.CORREÇÃO`.
Enquanto estiver em `0.x`, o Orion só foi testado em simulação, ainda não com a placa OnStepX de verdade.

## [Não publicado]

- App do celular mais simples: sem a aba Eclipses (continua no PC).
- A busca da aba Céu também procura no catálogo do ASTAP, com Go-To e ficha por ali.
- Aviso no topo enquanto a placa está conectada e não sincronizada, no PC e no celular.
- Instalador para Windows, já com o Node.js junto. O `Abrir.bat` e o zip saíram.
- Tela de carregamento nova: o Cruzeiro do Sul surge de trás da montanha.
- Botão (i) com a ficha de cada objeto, no PC e no celular.
- Planetas como alvos, inclusive na aba Céu.
- Cartão Lua e clima não cobre mais o texto do Go-To nem a Altura, e o mapa de nuvens pode ser aumentado arrastando a alça.

## [0.1.0]

Primeira versão publicada.

- Orion para Windows: telescópio em 3D, Go-To por catálogo, coordenadas ou mapa do céu, setas de movimento, rastreio, Sync e Parar.
- Câmera (Canon, ASCOM), plate solve com o ASTAP, guiagem pelo PHD2, clima e eclipses.
- App Android (Capacitor) com o plugin Lx200, que fala com a placa por TCP no Wi-Fi. Sem câmera, plate solve, guiagem nem clima.
