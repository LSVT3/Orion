// Ponto de entrada da tela: só liga os módulos.
import { iniciarQueda } from "./queda";
import { iniciarSom } from "./som";
import { iniciarAlcaLateral } from "./alcalateral";
import { iniciarMapaLocal } from "./mapa-local";
import { iniciarGuiagem } from "./guiagem";
import { aviso } from "./base";
import { alin, definirGuiagem } from "./estado";
import { confirmar, iniciarModal } from "./modal";
import { iniciarSimulacao } from "./simulacao";
import { servidor, cmd } from "./comunicacao";
import { iniciarConexao } from "./conexao";
import { iniciarControles } from "./controles";
import { iniciarRastreio } from "./rastreio";
import { iniciarAlvos } from "./alvos";
import { iniciarSincronizar } from "./sincronizar";
import { iniciarAbas } from "./abas";
import { iniciarFotos } from "./fotos";
import { desenhar, iniciarCena } from "./cena";
import { iniciarEquipamento } from "./equipamento";
import { iniciarAlinhamento } from "./alinhamento-polar";

import { iniciarProgresso } from "./progresso";

import { iniciarCeu } from "./ceu";
import { iniciarConfig } from "./config";
import { iniciarCartaoPlaca } from "./placa";
import { iniciarFotografia } from "./fotografia";

/* ganchos usados pelos testes */
(window as any).__alin=alin;
(window as any).__cmd=(c:string,t="#")=>cmd(c,t); /* só para os testes */

/* a ordem importa: é a mesma em que a tela sempre foi montada */
iniciarModal();
iniciarProgresso();
iniciarSimulacao();
iniciarConexao();
iniciarControles();
iniciarAlvos();
iniciarRastreio();
iniciarSincronizar();
iniciarCeu();
iniciarConfig();
iniciarCartaoPlaca();
iniciarFotografia();
iniciarAbas();
iniciarFotos();
iniciarCena();
iniciarEquipamento();
iniciarAlinhamento();
definirGuiagem(iniciarGuiagem({servidor,confirmar:(t,r,e)=>confirmar(t,r,e),aviso}));
iniciarAlcaLateral();
iniciarMapaLocal(); iniciarSom(); iniciarQueda();
desenhar();
