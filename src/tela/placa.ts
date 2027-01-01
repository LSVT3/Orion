// Cartão "Placa" do Início: como ela está ligada, o firmware e as temperaturas que ela informa.
import { $, num1 } from "./base";
import { temFoco, wifi, port, simulando, placa } from "./estado";
import { ligado, cmd } from "./comunicacao";
import { emMovimento } from "./conexao";

/* [id na tela, comando, unidade] — o que não vier como número some da lista (sem sensor, a placa responde outra coisa) */
const LEITURAS:[string,string,string][]=[
  ["pl-mcu",":GX9F#"," °C"],["pl-foco",":Ft#"," °C"],["pl-amb",":GX9A#"," °C"],["pl-umid",":GX9C#"," %"],["pl-orv",":GX9E#"," °C"],
];
/* o que não respondeu uma vez não é perguntado de novo (desconectar recarrega a tela) */
const mudos=new Set<string>();
let versao="";

const linha=(id:string,texto:string)=>{$(id).textContent=texto;$(id).hidden=$(id+"-r").hidden=!texto;};
async function perguntar(c:string){
  if(mudos.has(c))return "";
  try{return await cmd(c);}catch(e){mudos.add(c);return "";}
}
function conexao(){
  if(simulando)return "Dummy (teste)";
  if(wifi)return "Wi-Fi · "+$<HTMLInputElement>("ip").value+":"+$<HTMLInputElement>("porta").value;
  return port?"USB · "+$<HTMLSelectElement>("baud").value:"";
}
async function ler(){
  if(!versao){const v=await perguntar(":GVN#");versao=/^\d+\.\w+/.test(v)?v:"";}
  linha("pl-fw",[placa.nome,versao].filter(Boolean).join(" "));
  let temAmbiente=false;
  for(const [id,c,unidade] of LEITURAS){
    if(emMovimento())return; /* com a montagem andando, os comandos de movimento não esperam por leitura */
    const usar=(c!==":Ft#"||temFoco)&&(c!==":GX9C#"||temAmbiente); /* sem temperatura ambiente, a umidade não vale */
    const r=usar?await perguntar(c):"",ok=/^[+-]?\d+(\.\d+)?$/.test(r);
    if(c===":GX9A#")temAmbiente=ok;
    linha(id,ok?num1(Number(r))+unidade:"");
  }
}
export function iniciarCartaoPlaca(){
  const cartao=document.querySelector<HTMLElement>('[data-card="placa-info"]')!;
  let lendo=false;
  const volta=async()=>{
    cartao.hidden=!ligado();
    if(cartao.hidden||$("painel-controle").style.display==="none")return;
    linha("pl-con",conexao());
    if(lendo)return;
    lendo=true;try{await ler();}finally{lendo=false;}
  };
  setInterval(volta,3000);
  document.querySelector('[data-aba="controle"]')!.addEventListener("click",()=>setTimeout(volta,0));
}
