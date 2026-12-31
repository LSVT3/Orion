// Dados fixos das fichas dos objetos (botão "i"). Valores aproximados, de referências usuais de astronomia;
// as distâncias de céu profundo variam de uma fonte para outra.

/** chave|tipo|constelação|distância em anos-luz|magnitude|curiosidade */
export const CEU_PROFUNDO = `
M1|Remanescente de supernova|Touro|6500|8,4|Restos da supernova observada por astrônomos chineses em 1054. No centro há um pulsar que gira 30 vezes por segundo.
M2|Aglomerado globular|Aquário|37500|6,5|Um dos globulares mais ricos e compactos, com cerca de 150 mil estrelas.
M3|Aglomerado globular|Cães de Caça|33900|6,2|Cerca de meio milhão de estrelas, com muitas variáveis usadas para medir distâncias.
M4|Aglomerado globular|Escorpião|7200|5,6|Um dos globulares mais próximos da Terra, ao lado de Antares.
M5|Aglomerado globular|Serpente|24500|5,6|Um dos globulares mais antigos da Via Láctea, com cerca de 12 bilhões de anos.
M6|Aglomerado aberto|Escorpião|1600|4,2|Aglomerado da Borboleta: o desenho das estrelas lembra asas abertas.
M7|Aglomerado aberto|Escorpião|980|3,3|Visível a olho nu; Ptolomeu já o registrou no século II.
M8|Nebulosa de emissão|Sagitário|4100|6,0|Nebulosa da Lagoa, um berçário de estrelas cortado por uma faixa escura de poeira.
M9|Aglomerado globular|Ofiúco|25800|7,7|Fica perto do centro da galáxia, parcialmente escondido por poeira.
M10|Aglomerado globular|Ofiúco|14300|6,6|Globular brilhante, bom para telescópios pequenos.
M11|Aglomerado aberto|Escudo|6200|5,8|Aglomerado do Pato Selvagem, um dos abertos mais densos que se conhece.
M12|Aglomerado globular|Ofiúco|15700|6,7|Perdeu boa parte das estrelas menores para a gravidade da Via Láctea.
M13|Aglomerado globular|Hércules|22200|5,8|O grande aglomerado de Hércules. Em 1974 foi o destino da mensagem de rádio de Arecibo.
M14|Aglomerado globular|Ofiúco|30300|7,6|Globular com várias centenas de milhares de estrelas.
M15|Aglomerado globular|Pégaso|33600|6,2|Tem um dos núcleos mais densos entre os globulares.
M16|Nebulosa de emissão|Serpente|5700|6,0|Nebulosa da Águia, onde ficam os "Pilares da Criação" fotografados pelo Hubble.
M17|Nebulosa de emissão|Sagitário|5500|6,0|Nebulosa Ômega (ou do Cisne), uma das regiões de formação de estrelas mais brilhantes.
M18|Aglomerado aberto|Sagitário|4200|7,5|Aglomerado jovem, com poucas dezenas de estrelas.
M19|Aglomerado globular|Ofiúco|28700|6,8|Um dos globulares mais achatados conhecidos.
M20|Nebulosa de emissão e reflexão|Sagitário|4100|6,3|Nebulosa Trífida: três faixas de poeira dividem a parte vermelha, com uma parte azul ao lado.
M21|Aglomerado aberto|Sagitário|4250|6,5|Aglomerado jovem, vizinho da Trífida.
M22|Aglomerado globular|Sagitário|10400|5,1|Um dos globulares mais brilhantes do céu, visível a olho nu em céu escuro.
M23|Aglomerado aberto|Sagitário|2150|6,9|Cerca de 150 estrelas espalhadas numa área do tamanho da Lua cheia.
M24|Nuvem estelar|Sagitário|10000|4,6|Não é um aglomerado: é uma janela na poeira que mostra um braço distante da galáxia.
M25|Aglomerado aberto|Sagitário|2000|4,6|Contém uma estrela variável cefeida, útil para medir distâncias.
M26|Aglomerado aberto|Escudo|5000|8,0|Aglomerado pequeno, com uma região central pouco povoada.
M27|Nebulosa planetária|Raposinha|1360|7,5|Nebulosa do Haltere: camadas de gás lançadas por uma estrela no fim da vida. Foi a primeira planetária descoberta.
M28|Aglomerado globular|Sagitário|18300|6,8|Abriga um pulsar de milissegundo.
M29|Aglomerado aberto|Cisne|4000|7,1|Poucas estrelas jovens, em formato de pequeno quadrado.
M30|Aglomerado globular|Capricórnio|26100|7,2|Passou por um colapso de núcleo: o centro é extremamente denso.
M31|Galáxia espiral|Andrômeda|2500000|3,4|A grande galáxia mais próxima, com cerca de um trilhão de estrelas. Está se aproximando da Via Láctea.
M32|Galáxia elíptica anã|Andrômeda|2500000|8,1|Companheira compacta de Andrômeda.
M33|Galáxia espiral|Triângulo|2700000|5,7|Terceira maior galáxia do Grupo Local. Pede céu escuro, pois o brilho é muito espalhado.
M34|Aglomerado aberto|Perseu|1500|5,5|Cerca de 100 estrelas, bonito em pouco aumento.
M35|Aglomerado aberto|Gêmeos|2800|5,3|Centenas de estrelas; ao lado fica o aglomerado NGC 2158, muito mais distante.
M36|Aglomerado aberto|Cocheiro|4100|6,3|Aglomerado jovem, sem gigantes vermelhas.
M37|Aglomerado aberto|Cocheiro|4500|6,2|O mais rico dos três aglomerados Messier do Cocheiro.
M38|Aglomerado aberto|Cocheiro|4200|7,4|As estrelas mais brilhantes formam uma cruz.
M39|Aglomerado aberto|Cisne|1000|5,5|Grande e solto, bom para binóculos.
M40|Estrela dupla|Ursa Maior|510|9,7|Uma curiosidade do catálogo: apenas duas estrelas.
M41|Aglomerado aberto|Cão Maior|2300|4,5|Logo abaixo de Sirius, visível a olho nu em céu escuro.
M42|Nebulosa de emissão|Órion|1340|4,0|Nebulosa de Órion, o berçário de estrelas brilhante mais próximo. O Trapézio no centro a ilumina.
M43|Nebulosa de emissão|Órion|1340|9,0|Parte da nebulosa de Órion, separada dela por uma faixa escura.
M44|Aglomerado aberto|Câncer|577|3,7|Presépio: conhecido desde a Antiguidade como uma mancha a olho nu.
M45|Aglomerado aberto|Touro|444|1,6|Plêiades, as "Sete Irmãs". As estrelas jovens e azuis iluminam uma nuvem de poeira.
M46|Aglomerado aberto|Popa|5000|6,1|Na frente dele aparece uma nebulosa planetária que não faz parte do aglomerado.
M47|Aglomerado aberto|Popa|1600|4,2|Estrelas brilhantes e espalhadas, vizinho de M46.
M48|Aglomerado aberto|Hidra|2500|5,5|Cerca de 80 estrelas, bom para binóculos.
M49|Galáxia elíptica|Virgem|56000000|8,4|A galáxia mais brilhante do aglomerado de Virgem.
M50|Aglomerado aberto|Unicórnio|3200|5,9|Aglomerado em forma de coração.
M51|Galáxia espiral|Cães de Caça|23000000|8,4|Redemoinho: foi a primeira galáxia em que se viu a estrutura espiral, em 1845.
M52|Aglomerado aberto|Cassiopeia|5000|7,3|Aglomerado rico na direção de Cassiopeia.
M53|Aglomerado globular|Cabeleira de Berenice|58000|7,6|Um dos globulares mais afastados do centro da galáxia.
M54|Aglomerado globular|Sagitário|87000|7,6|Pertence à galáxia anã de Sagitário, que a Via Láctea está engolindo.
M55|Aglomerado globular|Sagitário|17600|6,3|Globular pouco concentrado, fácil de resolver em estrelas.
M56|Aglomerado globular|Lira|32900|8,3|Globular discreto entre Lira e Cisne.
M57|Nebulosa planetária|Lira|2300|8,8|Nebulosa do Anel: gás expulso por uma estrela parecida com o Sol no fim da vida.
M58|Galáxia espiral barrada|Virgem|62000000|9,7|Uma das galáxias mais brilhantes do aglomerado de Virgem.
M59|Galáxia elíptica|Virgem|60000000|9,6|Abriga um buraco negro de centenas de milhões de massas solares.
M60|Galáxia elíptica|Virgem|55000000|8,8|Gigante com um buraco negro de bilhões de massas solares.
M61|Galáxia espiral|Virgem|52000000|9,7|Galáxia de frente, onde já se viram várias supernovas.
M62|Aglomerado globular|Ofiúco|22500|6,5|Deformado pela proximidade do centro da galáxia.
M63|Galáxia espiral|Cães de Caça|29000000|8,6|Galáxia do Girassol, com braços em muitos fragmentos.
M64|Galáxia espiral|Cabeleira de Berenice|17000000|8,5|Galáxia do Olho Negro, por causa de uma faixa de poeira junto ao núcleo.
M65|Galáxia espiral|Leão|35000000|9,3|Forma o Trio do Leão com M66 e NGC 3628.
M66|Galáxia espiral|Leão|35000000|8,9|A mais brilhante do Trio do Leão, com braços distorcidos pelas vizinhas.
M67|Aglomerado aberto|Câncer|2700|6,1|Um dos aglomerados abertos mais antigos, com cerca de 4 bilhões de anos.
M68|Aglomerado globular|Hidra|33600|7,8|Globular no halo da galáxia.
M69|Aglomerado globular|Sagitário|29700|7,6|Rico em elementos pesados para um globular.
M70|Aglomerado globular|Sagitário|29400|7,9|Perto dele foi descoberto o cometa Hale-Bopp, em 1995.
M71|Aglomerado globular|Flecha|13000|8,2|Tão pouco concentrado que já foi considerado um aglomerado aberto.
M72|Aglomerado globular|Aquário|55000|9,3|Globular distante e fraco.
M73|Asterismo|Aquário|2500|9,0|Só quatro estrelas que parecem próximas, sem relação entre si.
M74|Galáxia espiral|Peixes|32000000|9,4|Espiral de frente, de brilho muito fraco: um dos objetos Messier mais difíceis.
M75|Aglomerado globular|Sagitário|67500|8,5|Um dos globulares mais compactos.
M76|Nebulosa planetária|Perseu|2500|10,1|Pequeno Haltere, um dos objetos Messier mais fracos.
M77|Galáxia espiral|Baleia|47000000|8,9|Tem um núcleo ativo, alimentado por um buraco negro.
M78|Nebulosa de reflexão|Órion|1350|8,3|A nebulosa de reflexão mais brilhante do céu.
M79|Aglomerado globular|Lebre|42000|7,7|Raro globular visível na direção oposta ao centro da galáxia.
M80|Aglomerado globular|Escorpião|32600|7,3|Globular muito denso entre Antares e Acrab.
M81|Galáxia espiral|Ursa Maior|12000000|6,9|Galáxia de Bode, uma das mais brilhantes do céu do norte.
M82|Galáxia irregular|Ursa Maior|12000000|8,4|Galáxia do Charuto, em intensa formação de estrelas.
M83|Galáxia espiral barrada|Hidra|15000000|7,6|Cata-vento do Sul, uma das espirais mais bonitas do hemisfério sul.
M84|Galáxia lenticular|Virgem|54000000|9,1|No centro do aglomerado de Virgem, com um grande buraco negro.
M85|Galáxia lenticular|Cabeleira de Berenice|60000000|9,1|O membro mais ao norte do aglomerado de Virgem.
M86|Galáxia lenticular|Virgem|52000000|8,9|Aproxima-se de nós enquanto atravessa o aglomerado de Virgem.
M87|Galáxia elíptica|Virgem|53000000|8,6|Seu buraco negro foi o primeiro já fotografado, em 2019.
M88|Galáxia espiral|Cabeleira de Berenice|60000000|9,6|Espiral inclinada, com braços bem regulares.
M89|Galáxia elíptica|Virgem|50000000|9,8|Quase perfeitamente redonda vista daqui.
M90|Galáxia espiral|Virgem|59000000|9,5|Uma das poucas galáxias que se aproximam de nós no aglomerado de Virgem.
M91|Galáxia espiral barrada|Cabeleira de Berenice|63000000|10,2|Um dos objetos Messier mais fracos.
M92|Aglomerado globular|Hércules|26700|6,4|Um dos globulares mais antigos, muitas vezes esquecido por causa de M13.
M93|Aglomerado aberto|Popa|3600|6,0|Aglomerado em forma de ponta de flecha.
M94|Galáxia espiral|Cães de Caça|16000000|8,2|Tem um anel brilhante de formação de estrelas.
M95|Galáxia espiral barrada|Leão|33000000|9,7|Espiral barrada com um anel ao redor do núcleo.
M96|Galáxia espiral|Leão|31000000|9,2|A mais brilhante do grupo de M95 e M105.
M97|Nebulosa planetária|Ursa Maior|2000|9,9|Nebulosa da Coruja, por causa das duas manchas escuras.
M98|Galáxia espiral|Cabeleira de Berenice|44000000|10,1|Vista quase de perfil, aproxima-se de nós.
M99|Galáxia espiral|Cabeleira de Berenice|50000000|9,9|Espiral de frente, um pouco assimétrica.
M100|Galáxia espiral|Cabeleira de Berenice|55000000|9,3|Uma das maiores espirais do aglomerado de Virgem.
M101|Galáxia espiral|Ursa Maior|21000000|7,9|Cata-vento, com quase o dobro do diâmetro da Via Láctea.
M102|Galáxia lenticular|Dragão|50000000|9,9|Galáxia do Fuso, vista de perfil. A identificação de M102 é debatida.
M103|Aglomerado aberto|Cassiopeia|8500|7,4|Um dos aglomerados abertos mais distantes do catálogo Messier.
M104|Galáxia espiral|Virgem|31000000|8,0|Sombrero: um grande bojo central e uma faixa de poeira vista quase de lado.
M105|Galáxia elíptica|Leão|32000000|9,3|Elíptica com um buraco negro central.
M106|Galáxia espiral|Cães de Caça|24000000|8,4|Seu buraco negro serviu para medir a distância até ela com grande precisão.
M107|Aglomerado globular|Ofiúco|20900|7,9|Globular solto, com nuvens de poeira na frente.
M108|Galáxia espiral barrada|Ursa Maior|46000000|10,0|Vista quase de perfil, perto da Nebulosa da Coruja.
M109|Galáxia espiral barrada|Ursa Maior|84000000|9,8|Barra central bem marcada.
M110|Galáxia elíptica anã|Andrômeda|2700000|8,5|Companheira de Andrômeda.
47 Tuc|Aglomerado globular|Tucano|14500|4,1|O segundo globular mais brilhante do céu, um tesouro do hemisfério sul.
ω Cen|Aglomerado globular|Centauro|17000|3,9|O maior globular da Via Láctea, com milhões de estrelas. Pode ser o núcleo de uma galáxia anã engolida.
NGC 3372|Nebulosa de emissão|Quilha|7500|1,0|Nebulosa Carina, maior que a de Órion. Abriga Eta Carinae, estrela que pode explodir como supernova.
NGC 4755|Aglomerado aberto|Cruzeiro do Sul|6400|4,2|Caixa de Joias: estrelas azuis e uma supergigante vermelha juntas.
GNM|Galáxia irregular|Dourado|163000|0,9|Grande Nuvem de Magalhães, galáxia satélite da Via Láctea, visível a olho nu.
PNM|Galáxia anã irregular|Tucano|200000|2,7|Pequena Nuvem de Magalhães, outra galáxia satélite da Via Láctea.
NGC 2070|Nebulosa de emissão|Dourado|160000|8,0|Tarântula: fica na Grande Nuvem de Magalhães. Se estivesse na distância de Órion, faria sombra à noite.
NGC 253|Galáxia espiral|Escultor|11400000|7,2|Galáxia do Escultor, rica em poeira e em formação de estrelas.
NGC 5128|Galáxia peculiar|Centauro|12000000|6,8|Centaurus A: uma fusão de galáxias, com forte emissão de rádio.
`;

/** nome|distância em anos-luz|constelação|classe espectral|curiosidade */
export const ESTRELAS_INFO = `
Sirius|8,6|Cão Maior|A1|A estrela mais brilhante do céu noturno. Tem uma companheira anã branca, Sirius B.
Canopus|310|Quilha|A9|Segunda mais brilhante. Sondas espaciais a usam para se orientar.
Arcturus|37|Boieiro|K1|Gigante laranja, a mais brilhante do hemisfério celeste norte.
Rigil Kentaurus|4,37|Centauro|G2|Alfa Centauri A, parte do sistema estelar mais próximo do Sol.
Vega|25|Lira|A0|Foi a primeira estrela fotografada depois do Sol, em 1850.
Capella|43|Cocheiro|G3|Na verdade são duas gigantes amarelas muito próximas.
Rigel|860|Órion|B8|Supergigante azul, dezenas de milhares de vezes mais luminosa que o Sol.
Procyon|11,5|Cão Menor|F5|Também tem uma anã branca como companheira.
Achernar|139|Erídano|B6|Gira tão rápido que é bem achatada nos polos.
Betelgeuse|550|Órion|M2|Supergigante vermelha que deve explodir como supernova nos próximos 100 mil anos.
Hadar|390|Centauro|B1|Beta Centauri, um sistema de três estrelas.
Altair|16,7|Águia|A7|Gira uma vez a cada 9 horas, aproximadamente.
Acrux|320|Cruzeiro do Sul|B0|A estrela mais ao sul do Cruzeiro; no telescópio aparece dupla.
Aldebaran|65|Touro|K5|O olho do Touro, uma gigante laranja.
Spica|250|Virgem|B1|Duas estrelas quentes que giram uma em torno da outra em 4 dias.
Antares|550|Escorpião|M1|Supergigante vermelha; o nome quer dizer "rival de Marte".
Pollux|34|Gêmeos|K0|Tem um planeta gigante confirmado.
Fomalhaut|25|Peixe Austral|A3|Cercada por um grande disco de poeira.
Mimosa|280|Cruzeiro do Sul|B0|Beta Crucis, gigante azul.
Deneb|2600|Cisne|A2|Uma das estrelas mais distantes visíveis com tanto brilho.
Toliman|4,37|Centauro|K1|Alfa Centauri B, companheira de Rigil Kentaurus.
Regulus|79|Leão|B8|Gira tão rápido que tem forma oval.
Adhara|430|Cão Maior|B2|Uma das fontes de ultravioleta mais intensas do céu.
Castor|51|Gêmeos|A1|São seis estrelas ligadas entre si.
Gacrux|89|Cruzeiro do Sul|M3|O topo vermelho do Cruzeiro do Sul.
Shaula|570|Escorpião|B2|Marca o ferrão do Escorpião.
Bellatrix|250|Órion|B2|Um dos ombros de Órion.
Elnath|134|Touro|B7|Marca a ponta de um chifre do Touro.
Miaplacidus|113|Quilha|A1|Segunda mais brilhante da Quilha.
Alnilam|2000|Órion|B0|A estrela do meio das Três Marias.
Alnair|101|Grou|B6|A mais brilhante do Grou.
Alnitak|1260|Órion|O9|Uma das Três Marias, junto da nebulosa Cabeça de Cavalo.
Regor|1100|Vela|WC8|Contém a estrela Wolf-Rayet mais brilhante do céu.
Alioth|83|Ursa Maior|A1|A mais brilhante da Ursa Maior.
Mirfak|510|Perseu|F5|Fica no meio de um aglomerado solto de estrelas.
Kaus Australis|143|Sagitário|B9|A base do "bule" de Sagitário.
`;
