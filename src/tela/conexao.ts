// Conexão da placa (USB, Wi-Fi ou simulação) e leitura periódica da placa.
import { caiu, voltou } from "./queda";
import { som } from "./som";
import { $, aviso, espera, angulo } from "./base";
import { placa, cena, wifi, simulando, temFoco, rastreando, port, rastrearAoChegar, setWifi, setSimulando, setTemFoco, setRastreando, setPort, setReader, setWriter, setTaxa, setRastrearAoChegar, setSincronizado } from "./estado";
import { ligado, servidor, bomba, cmd, parar } from "./comunicacao";
import { confirmar } from "./modal";
import { mostrarTaxa } from "./rastreio";
import { lerRelogio } from "./sincronizar";
import { atualizarPlaca } from "./equipamento";

export async function iniciar(){
  setSincronizado(false); /* conexão nova: pede o Sincronizar de novo */
  const nome=await cmd(":GVP#");
  cena.lat=angulo(await cmd(":Gt#"));
  setTemFoco((await cmd(":Fa#","1"))==="1");
  $("bloco-foco").hidden=!temFoco||simulando;
  placa.nome=nome;setTaxa(null);
  $("modo").textContent=(simulando?"Simulação: ":"Conectado: ")+nome;
  atualizarPlaca();lerRelogio();
  estadoPlaca(true);
  aviso(simulando?"":"Conectado. Teste as setas em 1× primeiro."); som("conectou"); voltou("placa");
}
const graus=(s:string)=>s.split(/[*:']/)[0].replace("+","")+"°";
let lendo=false,lendoRapido=false,movendoAte=0,ultimaPosicao="";
/* enquanto a montagem se mexe, a posição é lida várias vezes por segundo (o desenho fica contínuo) */
export const marcarMovimento=()=>{movendoAte=Date.now()+2000;};
export const emMovimento=()=>Date.now()<movendoAte;
async function lerPosicao(){
  const alt=await cmd(":GA#"),az=await cmd(":GZ#"),lado=await cmd(":Gm#");
  $("alt").textContent=graus(alt);$("az").textContent=graus(az);
  cena.alt=angulo(alt);cena.az=angulo(az);cena.lado=lado; /* tudo junto, para o desenho nunca ver uma posição pela metade */
  if(alt+az+lado!==ultimaPosicao){if(ultimaPosicao)marcarMovimento();ultimaPosicao=alt+az+lado;}
}
const CHAVE_TIPO="onstepbr:placa-tipo";
function estadoPlaca(ligada:boolean){const b=$("placa-ligar");b.classList.toggle("ligado",ligada);b.title=ligada?"Placa conectada (clique para desconectar)":"Conectar a placa";b.setAttribute("aria-label",b.title);}
async function usb(){
  if(!navigator.serial)return aviso("Abra este arquivo no Chrome ou no Edge do computador.");
  try{
    const p=await navigator.serial.requestPort();
    await p.open({baudRate:+$<HTMLSelectElement>("baud").value});
    setSimulando(false); setPort(p); setReader(p.readable!.getReader()); setWriter(p.writable!.getWriter()); bomba();
    aviso("Conectando..."); await espera(2500); /* algumas placas reiniciam ao abrir a porta */
    await iniciar();
  }catch(e){aviso("Não conectou: "+e.message+". Confira a porta, a velocidade e feche outros programas.");}
}
async function porWifi(){
  try{
    aviso("Conectando...");
    await servidor("/wifi",JSON.stringify({ip:$<HTMLInputElement>("ip").value,porta:$<HTMLInputElement>("porta").value}));
    setSimulando(false);setWifi(true);await iniciar();
  }catch(e){setWifi(false);aviso(e.message);}
}
export function iniciarConexao(){
  const tipo=$<HTMLSelectElement>("placa-tipo");
  try{const t=localStorage.getItem(CHAVE_TIPO);if(t==="usb"||t==="wifi")tipo.value=t;}catch(e){}
  tipo.onchange=()=>{try{localStorage.setItem(CHAVE_TIPO,tipo.value);}catch(e){}};
  $("placa-ligar").onclick=async()=>{
    if(port||wifi||simulando){ /* já ligada: desligar é recarregar a tela */
      if(await confirmar("Desconectar a placa? O telescópio para e a tela recarrega.","Desconectar")){await parar().catch(()=>{});som("desconectou");await espera(450);location.reload();}
      return;
    }
    if(tipo.value==="usb")await usb();else if(tipo.value==="wifi")await porWifi();else{setSimulando(true);await iniciar();}
  };
  document.querySelectorAll<HTMLButtonElement>("[data-abre]").forEach(b=>b.onclick=()=>{const alvo=$(b.dataset.abre!);alvo.hidden=!alvo.hidden;b.setAttribute("aria-expanded",String(!alvo.hidden));});
  /* ---------- leitura periódica ---------- */
  let contaTaxa=0, falhas=0;
  setInterval(async()=>{
    if(lendo||!ligado())return; lendo=true;
    try{
      await lerPosicao(); if(falhas>=3)voltou("placa"); falhas=0;
      const u=await cmd(":GU#");
      if(!u.includes("N"))marcarMovimento();
      cena.altaz=u.includes("A");cena.casa=u.includes("H");
      setRastreando(!u.includes("n"));atualizarPlaca();
      if(++contaTaxa%5===1)mostrarTaxa(u,rastreando?await cmd(":GT#"):"0"); /* a cada 5 s lê a taxa de rastreio real e confere */
      /* Go-To pedido e a montagem já parou: liga o rastreio (a placa pode ou não ligar sozinha) */
      if(rastrearAoChegar&&Date.now()-rastrearAoChegar>1500&&u.includes("N")){
        setRastrearAoChegar(0); som("chegou");
        if(u.includes("n")&&(await cmd(":Te#","1"))==="1"){setRastreando(true);aviso("Chegou ao alvo. Rastreio ligado.");}
      }
      $("unpark").hidden=!u.includes("P"); /* Liberar só aparece quando a placa diz que está estacionada */
      $("estado").textContent=u.includes("h")?"Indo ao home":u.includes("I")?"Estacionando":!u.includes("N")?"Indo ao alvo":u.includes("P")?"Estacionado":rastreando?"Rastreando":"Parado";
      if(temFoco)$("foco").textContent=(await cmd(":FG#"))+" µm";
    }catch(e){aviso(e.message);if(++falhas===3&&!simulando){som("caiu");caiu("placa");}}
    lendo=false;
  },1000);
  setInterval(async()=>{
    if(lendoRapido||!ligado()||Date.now()>movendoAte)return; lendoRapido=true;
    try{await lerPosicao();}catch(e){} /* a leitura de 1 s avisa se houver erro */
    lendoRapido=false;
  },250);
}
