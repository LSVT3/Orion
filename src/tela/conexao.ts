// Botões de conexão (USB, Wi-Fi, Simulação) e leitura periódica da placa.
import { $, aviso, espera, angulo } from "./base";
import { placa, cena, wifi, simulando, temFoco, rastreando, port, rastrearAoChegar, setWifi, setSimulando, setTemFoco, setRastreando, setPort, setReader, setWriter, setTaxa, setRastrearAoChegar } from "./estado";
import { ligado, servidor, bomba, cmd } from "./comunicacao";
import { mostrarTaxa } from "./rastreio";
import { lerRelogio } from "./sincronizar";
import { aba } from "./abas";
import { atualizarPlaca } from "./equipamento";

export async function iniciar(){
  const nome=await cmd(":GVP#");
  cena.lat=angulo(await cmd(":Gt#"));
  setTemFoco((await cmd(":Fa#","1"))==="1");
  document.querySelectorAll<HTMLButtonElement>("[data-foco]").forEach(b=>b.disabled=!temFoco);
  placa.nome=nome;setTaxa(null);
  $("modo").textContent=(simulando?"Simulação: ":"Conectado: ")+nome;
  aba("controle"); /* conectou: sai da aba Conexão */
  atualizarPlaca();lerRelogio();
  aviso(simulando?"Nada é enviado ao telescópio.":"Conectado. Teste as setas em 1× primeiro.");
}
const graus=(s:string)=>s.split(/[*:']/)[0].replace("+","")+"°";
let lendo=false,lendoRapido=false,movendoAte=0,ultimaPosicao="";
/* enquanto a montagem se mexe, a posição é lida várias vezes por segundo (o desenho fica contínuo) */
export const marcarMovimento=()=>{movendoAte=Date.now()+2000;};
async function lerPosicao(){
  const alt=await cmd(":GA#"),az=await cmd(":GZ#"),lado=await cmd(":Gm#");
  $("alt").textContent=graus(alt);$("az").textContent=graus(az);
  cena.alt=angulo(alt);cena.az=angulo(az);cena.lado=lado; /* tudo junto, para o desenho nunca ver uma posição pela metade */
  if(alt+az+lado!==ultimaPosicao){if(ultimaPosicao)marcarMovimento();ultimaPosicao=alt+az+lado;}
}
export function iniciarConexao(){
  $("usb").onclick=async()=>{
    if(!navigator.serial)return aviso("Abra este arquivo no Chrome ou no Edge do computador.");
    if(port||wifi)return aviso("Já está conectado. Recarregue a página para trocar.");
    try{
      const p=await navigator.serial.requestPort();
      await p.open({baudRate:+$<HTMLSelectElement>("baud").value});
      setSimulando(false); setPort(p); setReader(p.readable!.getReader()); setWriter(p.writable!.getWriter()); bomba();
      aviso("Conectando..."); await espera(2500); /* algumas placas reiniciam ao abrir a porta */
      await iniciar();
    }catch(e){aviso("Não conectou: "+e.message+". Confira a porta, a velocidade e feche outros programas.");}
  };
  $("sim").onclick=()=>{
    if(port||wifi)return aviso("Recarregue a página antes de simular.");
    setSimulando(true); iniciar();
  };

  $("wifi").onclick=async()=>{
    if(port||wifi)return aviso("Já está conectado. Recarregue a página para trocar.");
    try{
      aviso("Conectando...");
      await servidor("/wifi",JSON.stringify({ip:$<HTMLInputElement>("ip").value,porta:$<HTMLInputElement>("porta").value}));
      setSimulando(false);setWifi(true);await iniciar();
    }catch(e){setWifi(false);aviso(e.message);}
  };

  /* ---------- leitura periódica ---------- */
  let contaTaxa=0;
  setInterval(async()=>{
    if(lendo||!ligado())return; lendo=true;
    try{
      await lerPosicao();
      const u=await cmd(":GU#");
      if(!u.includes("N"))marcarMovimento();
      cena.altaz=u.includes("A");cena.casa=u.includes("H");
      setRastreando(!u.includes("n"));atualizarPlaca();
      if(++contaTaxa%5===1)mostrarTaxa(u,rastreando?await cmd(":GT#"):"0"); /* a cada 5 s lê a taxa de rastreio real e confere */
      /* Go-To pedido e a montagem já parou: liga o rastreio (a placa pode ou não ligar sozinha) */
      if(rastrearAoChegar&&Date.now()-rastrearAoChegar>1500&&u.includes("N")){
        setRastrearAoChegar(0);
        if(u.includes("n")&&(await cmd(":Te#","1"))==="1"){setRastreando(true);aviso("Chegou ao alvo. Rastreio ligado.");}
      }
      $("unpark").hidden=!u.includes("P"); /* Liberar só aparece quando a placa diz que está estacionada */
      $("estado").textContent=u.includes("h")?"Indo ao home":u.includes("I")?"Estacionando":!u.includes("N")?"Indo ao alvo":u.includes("P")?"Estacionado":rastreando?"Rastreando":"Parado";
      if(temFoco)$("foco").textContent=(await cmd(":FG#"))+" µm";
    }catch(e){aviso(e.message);}
    lendo=false;
  },1000);
  setInterval(async()=>{
    if(lendoRapido||!ligado()||Date.now()>movendoAte)return; lendoRapido=true;
    try{await lerPosicao();}catch(e){} /* a leitura de 1 s avisa se houver erro */
    lendoRapido=false;
  },250);
}
