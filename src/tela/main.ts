// Ponto de entrada da tela: só liga os módulos.
import { iniciarLayout } from "./layout";
import { iniciarAlcaLateral } from "./alcalateral";
import { iniciarGuiagem } from "./guiagem";
import { aviso } from "./base";
import { alin, definirGuiagem } from "./estado";
import { confirmar, perguntarNome, iniciarModal } from "./modal";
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
iniciarAbas();
iniciarFotos();
iniciarCena();
iniciarEquipamento();
iniciarAlinhamento();
definirGuiagem(iniciarGuiagem({servidor,confirmar:(t,r,e)=>confirmar(t,r,e),aviso}));
iniciarAlcaLateral();
iniciarLayout({confirmar:(t,r)=>confirmar(t,r),perguntarNome,aviso});
desenhar();
