// Aba Alinhamento: fluxo de 3 pontos e ajuste contínuo (a matemática está em alinhamento.ts).
import { exigirSync } from "./sincronizar";
import * as Al from "./alinhamento";
import { $, aviso, espera, sexa, angulo, G, num1 } from "./base";
import { alin, cena, guiagem, camera, simulando, rastreando, setCancelado } from "./estado";
import { confirmar } from "./modal";
import { sim } from "./simulacao";
import { ligado, cmd, parar, lstHoras } from "./comunicacao";
import { definirDestino, acompanharGoto } from "./progresso";
import { tenta } from "./controles";
import { hoje, aJ2000, altura } from "./coordenadas";
import { garantirRastreio } from "./rastreio";
import { ERROS } from "./alvos";
import { conferirCancelado, previaSimulada, fotografarEResolver } from "./fotos";
import { V3 } from "./desenho2d";
import { campoT } from "./equipamento";

const mod24=(x:number)=>((x%24)+24)%24;
const dif12=(x:number)=>(((x+12)%24)+24)%24-12;
const passoAl=(t:string)=>{$("alstatus").textContent=t;aviso(t);};
/* AR da placa: "HH:MM:SS" ou "HH:MM.T" */
function lerRA(t:string){
  const m=t.match(/^(\d+):(\d+)(?:([:.])(\d+))?/);if(!m)throw new Error("Resposta inesperada da placa: "+t);
  return +m[1]+(+m[2]+(m[3]===":"?+m[4]/60:m[3]==="."?+m[4]/10:0))/60;
}
async function lerRADec():Promise<[number,number]>{return [lerRA(await cmd(":GR#")),angulo(await cmd(":GD#"))];}
/* na simulação a "foto" vem de uma montagem desalinhada (window.__simErro: giro da base em azimute e altura, em graus) */
async function fotoSimAlinhamento():Promise<{ra:number,dec:number}>{
  const lst=await lstHoras(),al=sim.alt*G,az=sim.az*G;
  const m:V3=[Math.cos(al)*Math.sin(az),Math.cos(al)*Math.cos(az),Math.sin(al)];
  const e=(window as any).__simErro||{az:0.5,alt:0.3};
  const d=Al.deEnu(Al.rodrigues(Al.rodrigues(m,[0,0,1],e.az*G),[1,0,0],e.alt*G),lst,cena.lat);
  const [ra,dec]=aJ2000(d.ra,d.dec);return {ra,dec};
}
/* uma foto resolvida: onde o telescópio estava apontando (ENU) e o ângulo horário que a placa informava */
async function capturarAlinhamento(){
  const lst1=await lstHoras(),[raM]=await lerRADec();
  const sol:{ra:number,dec:number}=simulando?(await espera(500),previaSimulada(),await fotoSimAlinhamento()):await fotografarEResolver();
  conferirCancelado();
  let lst2=await lstHoras();if(lst2-lst1>12)lst2-=24;if(lst1-lst2>12)lst2+=24; /* virada da hora sideral */
  const lst=mod24((lst1+lst2)/2),[rd,dd]=hoje(sol.ra,sol.dec);
  return {s:Al.enu(rd,dd,lst,cena.lat),ha:dif12(lst-raM)};
}
async function irRADec(ra:number,dec:number){
  await guiagem.pararGuiagemSeAtiva();
  const ok1=await cmd(":Sr"+sexa(mod24(ra))+"#","1"),g=sexa(dec).split(":");
  const ok2=await cmd(":Sd"+(dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2]+"#","1");
  if(ok1!=="1"||ok2!=="1")throw new Error("A placa não aceitou as coordenadas.");
  conferirCancelado();
  const r=await cmd(":MS#","1");
  if(r!=="0")throw new Error("Não foi: "+(ERROS[+r]||r)+".");
  definirDestino(mod24(ra),dec);acompanharGoto();
  const fim=Date.now()+240000;
  do{await espera(1000);conferirCancelado();if(Date.now()>fim){await parar();throw new Error("O movimento demorou demais.");}}
  while(!(await cmd(":GU#")).includes("N"));
  await espera(3000);conferirCancelado(); /* assentar */
  await garantirRastreio();
}
function mostrarErroAlinhamento(e:Al.ErroPolar,residuo:number){
  alin.erro=e;
  const l=-e.leste,c=-e.cima; /* quanto o eixo precisa andar */
  $("al-total").textContent=num1(e.total,2)+"° ("+num1(e.total*60,1)+"′)";
  $("al-az").textContent=Math.abs(l)<0.005?"certo":"mova o eixo "+num1(Math.abs(l),2)+"° para o "+(l>0?"LESTE":"OESTE");
  $("al-alt").textContent=Math.abs(c)<0.005?"certo":(c>0?"levante":"abaixe")+" o eixo "+num1(Math.abs(c),2)+"°";
  $("al-hora").textContent=new Date().toLocaleTimeString("pt-BR")+(residuo>0.1?" (foto inconsistente)":"");
  $("al-total").className=e.total<0.05?"al-ok":e.total<0.25?"al-medio":"al-ruim";
}
export function iniciarAlinhamento(){
  $("alconcluir").onclick=()=>{alin.ativo=false;};
  $("aliniciar").onclick=tenta(async()=>{
    if(alin.ativo)return;
    if(!ligado())return passoAl("Conecte a placa ou use a simulação.");
    if(!await exigirSync())return;
    if(!simulando&&!camera)return passoAl("Conecte a câmera (aba OnStep).");
    if(cena.altaz)return passoAl("O alinhamento polar só vale para montagem equatorial.");
    if(!rastreando){await garantirRastreio();await espera(1500);} /* o alinhamento precisa de rastreio: o app liga sozinho */
    if(!(await cmd(":GU#")).includes("N"))return passoAl("Espere o telescópio parar de se mover antes de começar.");
    const passoGraus=Math.min(45,Math.max(15,+campoT("alpasso").value||30)),lat=cena.lat;
    const lst0=await lstHoras(),[ra0,dec0]=await lerRADec(),ha0=dif12(lst0-ra0)*15;
    if(Math.abs(dec0)>70)return passoAl("Aponte longe do polo (declinação entre -70° e +70°) antes de começar.");
    let sentido=0; /* +1: para o oeste (AR diminui); -1: para o leste */
    if(ha0+2*passoGraus<=5)sentido=1;else if(ha0-2*passoGraus>=-90)sentido=-1;
    else return passoAl("Antes, mova o telescópio (setas ou um alvo) para perto do meridiano, do lado leste: precisa de "+2*passoGraus+"° livres em AR sem passar do meridiano.");
    const ras=[0,1,2].map(k=>mod24(ra0-sentido*k*passoGraus/15));
    for(const ra of ras)if(await altura(ra,dec0)<20)return passoAl("Um dos 3 pontos ficaria abaixo de 20° de altura. Escolha uma região mais alta do céu.");
    if(Math.abs(Al.enu(ras[2],dec0,lst0,lat)[1])<0.15)return passoAl("O último ponto ficaria perto do zênite (ou direto a leste/oeste), onde a foto não mostra o ajuste. Aponte mais para o norte/sul, mais perto do meridiano.");
    if(!await confirmar("O telescópio vai girar "+passoGraus+"° em AR para o "+(sentido>0?"oeste":"leste")+", duas vezes, parando para fotografar em 3 pontos. Depois o app continua fotografando sem mover. Confira cabos, tripé e contrapeso. O botão Parar interrompe tudo.","Iniciar","Estou ao lado do telescópio e o caminho está livre."))return;
    setCancelado(false);alin.ativo=true;alin.erro=null;alin.ref=null;
    $("al-erros").hidden=false;$<HTMLButtonElement>("aliniciar").disabled=true;$<HTMLButtonElement>("alconcluir").disabled=false;
    const pts:{s:V3,ha:number}[]=[];
    try{
      for(let k=0;k<3;k++){
        if(k>0){passoAl("Ponto "+(k+1)+" de 3: girando "+passoGraus+"° em AR...");await irRADec(ras[k],dec0);}
        passoAl("Ponto "+(k+1)+" de 3: fotografando e resolvendo...");
        pts.push(await capturarAlinhamento());
      }
      const e=Al.eixoPor3Pontos(pts[0].s,pts[1].s,pts[2].s,lat);
      if(!e)throw new Error("As 3 fotos resolveram na mesma posição. Confira o rastreio e se o telescópio realmente se moveu.");
      if(e.separacaoMin<8)throw new Error("Os pontos ficaram muito próximos ("+num1(e.separacaoMin,1)+"°). Aumente o passo ou aponte mais perto do equador celeste.");
      alin.ref={s:pts[2].s,ha:pts[2].ha,eixo:e.eixo};
      mostrarErroAlinhamento(Al.erroDoEixo(Al.eixoFisico(e.eixo,lat),lat),0);
      passoAl("Medido. Ajuste os parafusos de azimute e altura: o app fotografa sem parar e atualiza o erro. Clique em Concluir quando terminar.");
      while(alin.ativo){
        const c=await capturarAlinhamento();
        if(!alin.ativo)break;
        const r=Al.ajustarComUmaFoto(alin.ref,c.s,c.ha);
        if(!r){passoAl("Não deu para medir deste ponto do céu. Aponte mais para o norte/sul, longe do zênite.");break;}
        mostrarErroAlinhamento(Al.erroDoEixo(Al.eixoFisico(r.eixo,lat),lat),r.residuo);
      }
      const ultimo=alin.erro as Al.ErroPolar|null; /* mudou dentro do laço; o TypeScript não enxerga */
      if(ultimo)passoAl("Alinhamento encerrado. Último erro: "+num1(ultimo.total*60,1)+"′.");
    }catch(e){passoAl(e.message);}
    finally{alin.ativo=false;$<HTMLButtonElement>("aliniciar").disabled=false;$<HTMLButtonElement>("alconcluir").disabled=true;}
  });
}
