// Conversa com a placa (USB, Wi-Fi ou simulação), com o servidor, e o botão Parar.
import { caiu } from "./queda";
import { som } from "./som";
import { $, aviso, espera } from "./base";
import { alin, wifi, simulando, temFoco, port, reader, writer, setCancelado, setPort, setRastrearAoChegar } from "./estado";
import { cancelarModal } from "./modal";
import { sim, simCmd } from "./simulacao";

export const ligado=()=>port||wifi||simulando;
export async function servidor(rota:string,corpo:BodyInit):Promise<any>{
  const r=await fetch(rota,{method:"POST",headers:{"X-Tela":"1"},body:corpo}).catch(()=>{throw new Error("O programa fechou. Abra o Orion de novo.");});
  const j=await r.json(); if(!r.ok)throw new Error(j.erro); return j;
}
let buf="",fila:Promise<unknown>=Promise.resolve();

/* ---------- comunicação ---------- */
export async function bomba(){
  const dec=new TextDecoder();
  try{ for(;;){const {value,done}=await reader!.read(); if(done)break; buf+=dec.decode(value);} }
  catch(e){}
  if(port){setPort(null); som("caiu"); caiu("placa"); $("modo").textContent="Desconectado"; aviso("Conexão USB perdida. Se o telescópio estiver se movendo, desligue a energia.");}
}
/* tipo: "" sem resposta, "1" um caractere, "#" texto até # */
export function cmd(c:string,tipo="#"):Promise<string>{
  const tarefa=async()=>{
    if(simulando)return simCmd(c);
    if(wifi)return (await servidor("/cmd",JSON.stringify({c,t:tipo}))).r;
    if(!port)throw new Error("Não conectado");
    buf="";
    await writer!.write(new TextEncoder().encode(c));
    if(!tipo)return "";
    const fim=Date.now()+1200;
    while(Date.now()<fim){
      if(tipo==="1"&&buf.length)return buf[0];
      if(tipo==="#"&&buf.includes("#"))return buf.split("#")[0];
      await espera(10);
    }
    throw new Error("A placa não respondeu a "+c);
  };
  const p=fila.then(tarefa); fila=p.catch(()=>{}); return p;
}
/* Parar fura a fila */
export async function parar(){
  setCancelado(true);cancelarModal();alin.ativo=false;setRastrearAoChegar(0);
  if(!wifi&&location.protocol.startsWith("http"))servidor("/parar","{}").catch(()=>{}); /* cancela a foto */
  sim.move=null; sim.fm=0; sim.alvo=null;
  if(simulando){sim.est="Parado";return aviso("Parado (simulação).");}
  if(wifi){try{await servidor("/parar","{}");aviso("Comando de parar enviado.");}catch(e){aviso("Falha ao parar. Desligue a energia.");}return;}
  if(!port)return;
  try{await writer!.write(new TextEncoder().encode(":Q#"+(temFoco?":FQ#":"")));aviso("Comando de parar enviado.");}
  catch(e){aviso("Falha ao parar. Desligue a energia.");}
}
export async function lstHoras(){return (await cmd(":GS#")).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);}
