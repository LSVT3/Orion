// Escolha do alvo, Go-To e Sync.
import { exigirSync } from "./sincronizar";
import * as Efem from "./efemerides";
import { ficha, mostrarFicha, iniciarFicha, type Objeto } from "./info";
import { iniciarCatalogo } from "./catalogo";
import { $, aviso, sexa } from "./base";
import { Alvo, guiagem, camera, simulando, alvo, setAlvo, setRastrearAoChegar } from "./estado";
import { confirmar } from "./modal";
import { ligado, servidor, cmd } from "./comunicacao";
import { definirDestino, acompanharGoto } from "./progresso";
import { tenta } from "./controles";
import { agora, coordsData, aJ2000, altura, lstEsperada } from "./coordenadas";
import { ajustarTaxa } from "./rastreio";
import { centralizarPorFoto } from "./fotos";
import { campoT } from "./equipamento";

const ALVOS:Alvo[]=[["Plêiades",3.7833,24.117],["M42",5.588,-5.39],["M41",6.767,-20.75],["M33",1.564,30.66],["Sirius",6.7525,-16.716],["Canopus",6.399,-52.696],["Rigel",5.242,-8.202],["Achernar",1.6286,-57.237],["Carina",10.752,-59.87],["47 Tucanae",0.401,-72.08],["Ômega Centauri",13.4465,-47.48],["Lua",0,0,"lua"],["Sol",0,0,"sol"],...Efem.PLANETAS.map((p):Alvo=>[Efem.NOME_PLANETA[p],0,0,p])];
let extraAlvo="";
const numOuNull=(id:string)=>{const t=campoT(id).value.trim(),v=+t;return t===""||!isFinite(v)?null:v;};
/* abre a ficha do objeto (botão "i") com os dados do momento */
export function abrirFicha(a:Alvo,extra=""){
  const o:Objeto={nome:a[0],ra:a[1],dec:a[2],movel:a[3],extra};
  mostrarFicha(ficha(o,agora(),{lat:numOuNull("tlat"),lon:numOuNull("tlon")}));
}
/* escolhe o alvo (de um botão, do catálogo do ASTAP ou de coordenadas digitadas) e mostra altura e detalhes */
export async function escolherAlvo(a:Alvo,chip:Element|null,extra=""){
  if($<HTMLButtonElement>("solveagora").disabled)return aviso("Espere a sequência terminar ou aperte Parar.");
  setAlvo(a);[...$("alvos").children].forEach(x=>x.classList.toggle("on",x===chip));
  $("alvonome").textContent=a[0];extraAlvo=extra;$("alvo-ficha").hidden=false;$("avisosol").hidden=a[3]!=="sol";
  const mais=extra?" · "+extra:"";
  if(!ligado()){$("alvoinfo").textContent="Conecte para ver a altura"+mais;return;}
  const h=await altura(...await coordsData(a));
  let info=Math.round(h)+"° de altura"+(h<10?" (baixo demais agora)":"");
  if(a[3]==="lua"){const f=Efem.fase(agora());info=Math.round(f.iluminada*100)+"% iluminada, "+(f.crescente?"crescente":"minguante")+" · "+info;}
  if(a[3]==="sol")info+=" · use filtro solar";
  $("alvoinfo").textContent=info+mais;
}
export async function definirAlvo(){
  const [ra,dec]=await coordsData(alvo!);
  const ok1=await cmd(":Sr"+sexa(ra)+"#","1");
  const g=sexa(dec).split(":");
  const ok2=await cmd(":Sd"+(dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2]+"#","1");
  if(ok1!=="1"||ok2!=="1")throw new Error("A placa não aceitou as coordenadas.");
  definirDestino(ra,dec);
}
export const ERROS=["","abaixo do horizonte","alto demais","placa em espera","montagem estacionada","já há um movimento","fora dos limites","falha de hardware","já em movimento","erro não especificado"];
/* o Go-To centraliza com plate solve quando a câmera está pronta (ou na simulação), exceto no Sol */
const CHAVE_SOLVE="orion-goto-solve";
const vaiCorrigir=(a:NonNullable<typeof alvo>)=>$<HTMLInputElement>("gotosolve").checked&&a[3]!=="sol"&&(simulando||camera);
/* explica por que o Sol ou a Lua parecem abaixo do horizonte (na simulação a hora é fixa; na placa real, pode ser hora ou local errados) */
async function msgHorizonte(a:Alvo,ra:number,dec:number,h:number){
  const nome=a[3]==="sol"?"O Sol":a[3]==="lua"?"A Lua":a[0],base=nome+" está abaixo do horizonte agora.";
  if(simulando)return base+" Na simulação a hora sideral é fixa (04:00), por isso isso é esperado; com a placa real a conta usa a hora de verdade.";
  const lat=+campoT("tlat").value,lon=+campoT("tlon").value;
  if(campoT("tlat").value.trim()===""||campoT("tlon").value.trim()===""||!isFinite(lat)||!isFinite(lon))
    return base+" Se não estiver certo, preencha o local nas Configurações e clique em Sincronizar (no topo).";
  const H=(lstEsperada(agora(),lon)-ra)*15*Math.PI/180,d=dec*Math.PI/180,l=lat*Math.PI/180;
  const hPC=Math.asin(Math.sin(l)*Math.sin(d)+Math.cos(l)*Math.cos(d)*Math.cos(H))*180/Math.PI;
  if(hPC>=0&&Math.abs(hPC-h)>5)return "A placa acha que "+(a[3]==="sol"||a[3]==="lua"?nome.toLowerCase():nome)+" está a "+h.toFixed(0)+"° (abaixo do horizonte), mas pelo relógio do computador e pelo local que você digitou ele está a "+hPC.toFixed(0)+"°. A placa está com hora ou local diferente: clique em Sincronizar (no topo) e tente de novo.";
  return base;
}
export function iniciarAlvos(){
  iniciarFicha();
  $("alvo-ficha").onclick=()=>{if(alvo)abrirFicha(alvo,extraAlvo);};
  ALVOS.forEach(a=>{
    const b=document.createElement("button");b.textContent=a[3]==="sol"?"☀ Sol":a[0];if(a[3]==="sol")b.classList.add("sol");
    b.onclick=tenta(()=>escolherAlvo(a,b));
    $("alvos").appendChild(b);
  });
  iniciarCatalogo({servidor,escolher:(nome,ra,dec,info)=>{tenta(()=>escolherAlvo([nome,ra,dec],null,info))();},paraJ2000:aJ2000});
  try{if(localStorage.getItem(CHAVE_SOLVE)==="0")$<HTMLInputElement>("gotosolve").checked=false;}catch(e){}
  $("gotosolve").onchange=()=>{try{localStorage.setItem(CHAVE_SOLVE,$<HTMLInputElement>("gotosolve").checked?"1":"0");}catch(e){}};
  $("ir").onclick=tenta(async()=>{
    if(!alvo)return aviso("Escolha um alvo.");
    if(!await exigirSync())return;
    const a=alvo,sol=a[3]==="sol",corrige=vaiCorrigir(a);
    if(a[3]){const [ra,dec]=await coordsData(a),h=await altura(ra,dec);if(h<0)return aviso(await msgHorizonte(a,ra,dec,h));}
    const texto=sol?"Apontar para o SOL? A luz do Sol sem filtro causa cegueira e queima a câmera. Só continue com filtro solar certificado no telescópio, na luneta guia e no buscador.":"Apontar para "+a[0]+(corrige?" e corrigir sozinho com plate solve (fotografa, resolve e ajusta)":"")+"? Confira se o caminho está livre.";
    const exige=sol?"Confirmo que o telescópio, a luneta guia e o buscador têm filtro solar certificado, bem fixo, e que estou ao lado do telescópio.":"";
    if(!await confirmar(texto,sol?"Apontar ao Sol":"Apontar",exige))return;
    if(corrige)return centralizarPorFoto(a);
    setAlvo(a);await guiagem.pararGuiagemSeAtiva();await definirAlvo();
    const r=await cmd(":MS#","1");
    if(r==="0"){await ajustarTaxa(a);setRastrearAoChegar(Date.now());acompanharGoto();}
    aviso(r==="0"?"Indo para "+a[0]+".":"Não foi: "+(ERROS[+r]||r)+".");
  });
  $("sync").onclick=tenta(async()=>{
    if(!alvo)return aviso("Escolha na lista o objeto que está centralizado.");
    if(alvo[3])return aviso("Para sincronizar, use uma estrela ou objeto fixo da lista (não "+(alvo[3]==="lua"||alvo[3]==="sol"?"a Lua nem o Sol":"um planeta")+").");
    if(!await confirmar(alvo[0]+" está no centro da imagem? O Sync corrige a posição da montagem.","Sincronizar"))return;
    await definirAlvo();await cmd(":CS#","");aviso("Sync enviado.");
  });
}
