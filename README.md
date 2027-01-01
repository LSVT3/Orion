<p align="center">
  <img src="docs/imagens/logo.png" alt="Logo do Orion" width="140">
</p>

<h1 align="center">Orion</h1>

<p align="center">
  Controle de telescópio para placas <b>OnStepX</b>.
</p>

<p align="center">
  <img src="docs/imagens/inicio.png" alt="Tela inicial do Orion: telescópio em 3D no centro, fase da Lua e clima à esquerda, escolha do alvo e controles de movimento à direita" width="900">
</p>
<p align="center"><sub>Capturas em modo de simulação (placa, câmera, clima e PHD2 de teste).</sub></p>

---

## O que ele faz

### Apontar

- **Go-To** por catálogo (cerca de 30 mil objetos, o catálogo do ASTAP), por coordenadas AR/Dec ou clicando no mapa do céu.
- **Planetas**, Lua e Sol como alvos, com a posição calculada na hora.
- O botão **(i)** abre a ficha do objeto: dados como distância e magnitude, e altura, nascer e ocaso no seu local.
- **Velocidade do Go-To** de 50% a 200% da velocidade-base da placa (comando `:SX93`).
- **Rastreio** sideral, lunar, solar ou King, ou automático pelo alvo. O Orion lê a taxa real da placa (`:GT#`) e confere em Hz com o valor esperado.
- **Setas** com quatro velocidades (1×, 8×, 20× e 48×) e o botão **Sync** para dizer à placa que o telescópio está no alvo.
- **Sol**: o Go-To só segue depois de marcar a caixa de que há filtro solar no telescópio, na luneta guia e no buscador.

### Céu

<img src="docs/imagens/ceu.png" alt="Céu noturno com a Via Láctea, estrelas e objetos sobre o horizonte" width="560" align="right">

- Via Láctea de imagem real e estrelas até a magnitude 6,5.
- Cor do céu de dia, crepúsculo, noite e luar; atmosfera e chão ligam e desligam.
- Linha do tempo: avançar, voltar ou escolher data e hora.
- Eclipses desenhados no Sol e na Lua.
- Busca, inclusive no catálogo do ASTAP, com Go-To e ficha.
- **Seguir** um astro: ele fica num cartão no Início.
- Quadro do campo da câmera sobre o céu e distância até o alvo.

<br clear="right">

### Local

<img src="docs/imagens/mapa.png" alt="Mapa de satélite para escolher o local do telescópio" width="560" align="right">

- Latitude e longitude escolhidas no mapa: satélite (Esri) ou ruas (OpenStreetMap).

<br clear="right">

### Eclipses

<img src="docs/imagens/eventos.png" alt="Lista dos próximos eclipses" width="560" align="right">

- Próximos eclipses solares e lunares para o seu local, na aba Céu, no botão **Eclipses**.

<br clear="right">

### Plate solve

<img src="docs/imagens/platesolve.png" alt="Go-To em andamento, com barra de progresso, estado Rastreando e a miniatura da foto tirada" width="560" align="right">

- Com a câmera conectada, o Go-To chega ao alvo, fotografa, resolve com o **ASTAP** e corrige até ficar dentro da tolerância (padrão: 3′ e 4 tentativas, ajustáveis na aba Equipamento).

<br clear="right">

### Fotografia

<img src="docs/imagens/foto.png" alt="Aba Fotografia: a última foto grande no centro, faixa de miniaturas embaixo e os ajustes à direita" width="560" align="right">

- **Canon EOS direto** pelo SDK da Canon (exposição com bulb), ou qualquer câmera **ASCOM**. A opção "Dummy" gera fotos de teste.
- Pasta de destino, nome, quantidade, exposição, ISO, temporizador e intervalo.

<br clear="right">

### Alinhamento polar (TPPA)

<img src="docs/imagens/polar.png" alt="Cartão do alinhamento polar com o botão de sugerir ponto de partida e as estrelas sugeridas" width="560" align="right">

- O telescópio gira só em AR (passo de 15° a 45°), fotografa em 3 posições e mostra o erro do eixo em azimute e em altura, com uma seta no 3D.
- **Sugerir ponto de partida** lista até 3 estrelas de onde o alinhamento cabe inteiro agora (altura acima de 20°, longe do polo e do zênite). Clicar numa delas faz um Go-To até ela, com confirmação.
- Os 3 pontos aparecem no mapa do céu para você conferir se há obstáculo.

<br clear="right">

### Guiagem

<img src="docs/imagens/guiagem.png" alt="Aba Guiagem com o gráfico do erro em AR e Dec, os pulsos de correção e os valores de RMS, SNR e HFD" width="560" align="right">

- Conecta ao servidor do **PHD2** (no PHD2: *Tools › Enable Server*; porta 4400).
- Gráfico do erro em AR e Dec, pulsos de correção, RMS, SNR e HFD. Botões para buscar estrela, loop, iniciar, parar, pausar e dither.

<br clear="right">

### Clima e Lua

<img src="docs/imagens/clima.png" alt="Tela de clima com ponto de orvalho, vento, nuvens e previsão de 24 horas" width="560" align="right">

- Fase da Lua, nuvens, temperatura, umidade e vento do local ([Open-Meteo](https://open-meteo.com)).
- Aviso de orvalho e previsão de 24 horas.
- Mapa de satélite do [Windy](https://www.windy.com).

<br clear="right">

### Também

- Telescópio 3D que acompanha a placa.
- Sons de aviso, com opção para desligar.
- Aviso quando a placa não está sincronizada ou a placa ou a câmera desconectam.
- Modo noturno vermelho.

---

## Celular (Android)

<p align="center">
  <img src="docs/imagens/celular-inicio.png" alt="Tela inicial no celular: telescópio, alvo e controles de movimento" width="260">
  <img src="docs/imagens/celular-ceu.png" alt="Mapa do céu no celular com a Via Láctea e as constelações" width="260">
  <img src="docs/imagens/celular-ajustes.png" alt="Ajustes no celular: conexão com a placa e local do observador" width="260">
</p>

- Controle da montagem pelo Wi-Fi da placa: Go-To, setas, rastreio, Home e Parar.
- Mapa do céu com toque para escolher o alvo, e lista com busca.
- Local preenchido pela localização do aparelho.
- Modo noturno.

---

## Baixar e instalar

Os arquivos ficam na página **[Releases](https://github.com/LSVT3/Orion/releases)**: abra a versão mais nova e, em **Assets**, clique no arquivo.

| Aparelho | Arquivo |
|---|---|
| Windows | `Orion-<versão>-instalador.exe` |
| Android | `Orion-v<versão>-android.apk` |

**Windows**

1. Baixe o instalador e execute.
2. Se o Windows avisar que protegeu o computador, clique em *Mais informações* e em *Executar assim mesmo*.
3. Abra o Orion pelo atalho.

**Android**

1. Baixe o APK no próprio celular e toque nele.
2. Quando o Android pedir, permita instalar apps dessa origem.
3. Se ele recusar a instalação por cima de uma versão anterior, desinstale a antiga primeiro.

Para remover, use *Configurações do Windows › Aplicativos*. Em caso de erro, veja `resources\app\logs\servidor.log` em `%LOCALAPPDATA%\Programs\Orion`.

**Opcionais**

| Para quê | O que instalar |
|---|---|
| Plate solve | [ASTAP](https://www.hnsky.org/astap.htm) em `C:\Program Files\astap`, com um catálogo de estrelas |
| Câmera Canon | A `EDSDK.dll` da Canon (64 bits). O Orion usa a do Lightroom Classic, se existir; senão copie a `EDSDK.dll` (e a `EdsImage.dll`, se vier junto) para a pasta `resources\app\canon` do Orion |
| Outras câmeras | A plataforma [ASCOM](https://ascom-standards.org) e o driver da sua câmera. Feche o NINA e o programa da câmera antes |
| Guiagem | O [PHD2](https://openphdguiding.org), com o servidor ligado |

## Primeiro uso

1. **Aba OnStep › Placa OnStep**: escolha *Wi-Fi* (ligue o PC na rede da placa; os valores 192.168.0.1 e 9999 são o padrão do OnStepX), *USB* (escolha a velocidade da porta) ou *Dummy (teste)* para ver o programa sem a placa.
2. Na aba **Equipamento**, preencha a abertura, a distância focal e a **latitude e a longitude** do local (sul e oeste são negativos).
3. Clique em **Sincronizar** (as setas circulares, no topo). Ele manda data, hora, fuso e local para a placa e confere a hora sideral. O Go-To só funciona depois disso.
4. Se tiver câmera, conecte-a na mesma aba (*Câmera*: Automático, Canon, ASCOM ou Dummy).
5. Escolha um alvo no Início ou no Céu e clique em **Go-To**.

Teste primeiro com o telescópio parado ou em simulação, e de dia com a tampa e o caminho livres.

## Como o servidor se protege

- Escuta só em `127.0.0.1`, e só aceita requisições com `Host` local e um cabeçalho próprio da tela. Outras páginas abertas no navegador não conseguem comandar o telescópio.
- Cada requisição leva um único comando LX200/OnStepX; o servidor recusa texto com mais de um comando.
- Ao encerrar, se estiver conectado por Wi-Fi, envia `:Q#` e `:FQ#` (parar movimento e foco).
- Os comandos do PHD2 passam por uma lista fixa, com os parâmetros conferidos.

## Para quem quer mexer no código

```
npm install        instala as ferramentas (TypeScript, esbuild, three.js, testes)
npm run build      gera tela.html e servidor.cjs a partir de src/
npm run app        abre o aplicativo a partir do código (depois do npm run build)
npm run empacotar  monta a pasta do aplicativo para o instalador
npm run lancador   gera o Orion.exe da versão que abre no navegador (usa o compilador C# que já vem no Windows)
npm run tipos      confere os tipos (tela e servidor)
npm test           testes em simulação (placa, câmera, ASTAP, clima e PHD2 falsos)
```

| Pasta | Conteúdo |
|---|---|
| `src/tela` | a interface (TypeScript) |
| `src/servidor` | o servidor Node (placa por Wi-Fi, ASTAP, câmeras, PHD2, clima) |
| `camera.ps1`, `canon.ps1` | pontes para as câmeras ASCOM e Canon |
| `app` | o aplicativo (Electron): janela, abertura, porta USB e empacotamento |
| `lancador` | o `Orion.exe`, o ícone e a arte do logo |
| `teste` | os testes; usam portas próprias, nunca a 8765 do programa |
| `docs/imagens` | as capturas deste README |

`tela.html` e `servidor.cjs` são gerados por `npm run build`; edite sempre os arquivos de `src/`.

## Estado

- Testado em equipamento real: placa OnStepX (FYSETC E4) e câmera Canon T3i.
- Os testes automáticos (cerca de 600 verificações) rodam todos em simulação.
- O alinhamento polar ignora a refração da atmosfera (cerca de 2′ de erro na latitude do autor).

## Créditos

A Via Láctea é a imagem [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851), do NASA/Goddard Scientific Visualization Studio (dados Gaia DR2: ESA/Gaia/DPAC). As imagens de satélite do mapa são da Esri. O mapa do céu usa dados do [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD de 3 cláusulas), e o telescópio 3D usa o [three.js](https://threejs.org). Plate solve com o [ASTAP](https://www.hnsky.org/astap.htm), guiagem com o [PHD2](https://openphdguiding.org), clima da [Open-Meteo](https://open-meteo.com) e satélite do [Windy](https://www.windy.com). As licenças estão em [`LICENCAS.txt`](LICENCAS.txt).
