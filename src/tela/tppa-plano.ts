// Plano do TPPA: onde o telescópio vai parar para as 3 fotos, e de onde vale a pena começar.
import * as Al from "./alinhamento";
import { ESTRELAS } from "./ceu-dados";
import { G } from "./base";
import { Alvo } from "./estado";
import { hoje } from "./coordenadas";

export const mod24=(x:number)=>((x%24)+24)%24;
export const dif12=(x:number)=>(((x+12)%24)+24)%24-12;
export type Parada={ra:number,dec:number,alt:number,az:number}; /* AR (horas) e Dec de hoje */
export type Plano={erro:string}|{erro?:undefined,sentido:number,paradas:Parada[]};

/** os 3 pontos partindo de (ra0, dec0), ou o motivo de não dar */
export function planejar(ra0:number,dec0:number,lst:number,passo:number,lat:number):Plano{
  const ha0=dif12(lst-ra0)*15;
  if(Math.abs(dec0)>70)return{erro:"Aponte longe do polo (declinação entre -70° e +70°) antes de começar."};
  let sentido=0; /* +1: para o oeste (AR diminui); -1: para o leste */
  if(ha0+2*passo<=5)sentido=1;else if(ha0-2*passo>=-90)sentido=-1;
  else return{erro:"Antes, mova o telescópio (setas ou um alvo) para perto do meridiano, do lado leste: precisa de "+2*passo+"° livres em AR sem passar do meridiano."};
  const paradas=[0,1,2].map(k=>{const ra=mod24(ra0-sentido*k*passo/15),v=Al.enu(ra,dec0,lst,lat);
    return{ra,dec:dec0,alt:Math.asin(Math.max(-1,Math.min(1,v[2])))/G,az:(Math.atan2(v[0],v[1])/G+360)%360};});
  if(paradas.some(p=>p.alt<20))return{erro:"Um dos 3 pontos ficaria abaixo de 20° de altura. Escolha uma região mais alta do céu."};
  if(Math.abs(Al.enu(paradas[2].ra,dec0,lst,lat)[1])<0.15)return{erro:"O último ponto ficaria perto do zênite (ou direto a leste/oeste), onde a foto não mostra o ajuste. Aponte mais para o norte/sul, mais perto do meridiano."};
  return{sentido,paradas};
}

export type Sugestao={alvo:Alvo,passo:number,paradas:Parada[]};
/** até 3 estrelas com nome de onde o TPPA roda até o fim agora: passo maior primeiro, depois a que fica mais alta */
export function sugerir(lst:number,lat:number):Sugestao[]{
  const achados:(Sugestao&{nota:number})[]=[];
  for(const e of ESTRELAS){
    const nome=e[4] as string|undefined;if(!nome||(e[2] as number)>2.6)continue;
    const [ra,dec]=hoje((e[0] as number)/15,e[1] as number);
    for(const passo of [30,20,15]){
      const p=planejar(ra,dec,lst,passo,lat);if(p.erro!==undefined)continue;
      achados.push({alvo:[nome,(e[0] as number)/15,e[1] as number],passo,paradas:p.paradas,nota:passo*10+Math.min(...p.paradas.map(x=>x.alt))});
      break;
    }
  }
  return achados.sort((a,b)=>b.nota-a.nota).slice(0,3);
}

const DIRECOES=["norte","nordeste","leste","sudeste","sul","sudoeste","oeste","noroeste"];
export const onde=(p:Parada)=>DIRECOES[Math.round(p.az/45)%8]+", "+Math.round(p.alt)+"° de altura";
