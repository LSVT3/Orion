// Taxa de rastreio (sideral, lunar, solar, King) e velocidade do Go-To.
import { $, aviso } from "./base";
import { Alvo, alvo, taxa, setTaxa } from "./estado";
import { REF_HZ } from "./simulacao";
import { ligado, cmd } from "./comunicacao";
import { tenta } from "./controles";

/* liga o rastreio se estiver desligado (usado depois de apontar nos fluxos automáticos) */
export async function garantirRastreio(){if((await cmd(":GU#")).includes("n"))await cmd(":Te#","1");}
const TAXAS:Record<string,string>={sideral:":TQ#",lunar:":TL#",solar:":TS#",king:":TK#"};
const NOME_TAXA:Record<string,string>={sideral:"Sideral",lunar:"Lunar",solar:"Solar",king:"King"};
const CHAVE_TAXA="orion-taxa";
const modoTaxa=()=>$<HTMLSelectElement>("taxasel").value;
/* taxa que vale para um alvo: a escolhida na tela ou, em "Automático", a do alvo (Lua, Sol ou sideral) */
const taxaDoAlvo=(a:Alvo|null)=>modoTaxa()!=="auto"?modoTaxa():a&&a[3]==="lua"?"lunar":a&&a[3]==="sol"?"solar":"sideral";
/* depois que a placa aceita o GoTo: rastreio na taxa certa */
export async function ajustarTaxa(a:Alvo){
  const q=taxaDoAlvo(a);
  if(taxa===q)return;
  await cmd(TAXAS[q],"");setTaxa(q);
}
const hz=(v:number)=>v.toFixed(3).replace(".",",");
export function mostrarTaxa(u:string,gt:string){
  setTaxa(u.includes("(")?"lunar":u.includes("O")?"solar":u.includes("k")?"king":"sideral"); /* a placa é quem manda: corrige o que o app achava */
  const v=parseFloat(gt),rastr=!u.includes("n");
  $("taxainfo").textContent=NOME_TAXA[taxa!]+(rastr&&v>0?" · "+hz(v)+" Hz":rastr?"":" · rastreio desligado");
  if(!rastr||!(v>0)){$("taxaconf").textContent="";return;}
  const esp=REF_HZ[taxa!],seg=v/REF_HZ.sideral*15.04107;
  $("taxaconf").textContent=Math.abs(v-esp)<=0.3?"✓ "+hz(v)+" Hz = "+seg.toFixed(3).replace(".",",")+"″/s por segundo sideral: confere com o esperado para "+NOME_TAXA[taxa!].toLowerCase()+" (≈"+hz(esp)+" Hz).":"⚠ A placa informa "+hz(v)+" Hz, mas para "+NOME_TAXA[taxa!].toLowerCase()+" o esperado é ≈"+hz(esp)+" Hz.";
}
const PRESETS_VEL:Record<string,[string,number]>={"5":["bem lenta (50%)",0.5],"4":["lenta (67%)",0.667],"3":["normal (100%)",1],"2":["rápida (150%)",1.5],"1":["muito rápida (200%)",2]};
export function iniciarRastreio(){
  try{const t=localStorage.getItem(CHAVE_TAXA);if(t&&[...$<HTMLSelectElement>("taxasel").options].some(o=>o.value===t))$<HTMLSelectElement>("taxasel").value=t;}catch(e){}
  $("taxasel").onchange=tenta(async()=>{
    try{localStorage.setItem(CHAVE_TAXA,modoTaxa());}catch(e){}
    if(!ligado())return aviso("Rastreio: "+(modoTaxa()==="auto"?"automático (pelo alvo)":NOME_TAXA[modoTaxa()])+". Vale quando conectar e usar o Go-To.");
    const q=taxaDoAlvo(alvo);
    if(modoTaxa()==="auto"&&!alvo)return aviso("Rastreio automático: segue o alvo que você escolher.");
    await cmd(TAXAS[q],"");setTaxa(q);aviso("Rastreio "+NOME_TAXA[q].toLowerCase()+" pedido à placa.");
  });
  /* velocidade do Go-To (só muda a velocidade das viagens; não move nada) */
  $("gotovel").onchange=tenta(async()=>{
    const v=$<HTMLSelectElement>("gotovel").value;
    if(!v){$("gotovelrot").textContent="como está na placa";return aviso("Velocidade do Go-To: nada foi mudado na placa.");}
    if(!ligado()){$<HTMLSelectElement>("gotovel").value="";return aviso("Conecte a placa ou use a simulação.");}
    const antes=parseFloat(await cmd(":GX92#"));
    await cmd(":SX93,"+v+"#","");
    const depois=parseFloat(await cmd(":GX92#")),[nome,fator]=PRESETS_VEL[v];
    $("gotovelrot").textContent=nome.replace(/ \(.*/,"");
    const conf=antes>0&&depois>0&&Math.abs(antes-depois)>1e-6;
    aviso("Go-To "+nome+"."+(conf?" A placa confirmou: "+antes.toFixed(0)+" → "+depois.toFixed(0)+" µs por passo (menos tempo por passo = mais rápido; esperado ≈"+(100/(fator*100)).toFixed(2).replace(".",",")+" do período-base).":" Pedido enviado; a placa não informou mudança no período."));
  });
}
