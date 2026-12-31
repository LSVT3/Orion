// Câmera: fotografar, resolver com o ASTAP e centralizar o alvo.
import { caiu, voltou } from "./queda";
import { som } from "./som";
import { $, aviso, espera } from "./base";
import { guiagem, cancelado, camera, simulando, alvo, setCancelado, setCamera, setAlvo } from "./estado";
import { confirmar } from "./modal";
import { ligado, servidor, cmd, parar } from "./comunicacao";
import { acompanharGoto } from "./progresso";
import { tenta } from "./controles";
import { j2000, distancia, coord } from "./coordenadas";
import { garantirRastreio, ajustarTaxa } from "./rastreio";
import { definirAlvo, ERROS } from "./alvos";
import { focalMm, definirCamera } from "./equipamento";

export const passo=(t:string)=>{$("passos").textContent=t;aviso(t);};
export function conferirCancelado(){if(cancelado)throw new Error("Sequência interrompida.");}
async function irEEsperar(){
  await guiagem.pararGuiagemSeAtiva();await definirAlvo();conferirCancelado();
  const r=await cmd(":MS#","1");
  if(r!=="0")throw new Error("Não foi: "+(ERROS[+r]||r)+".");
  await ajustarTaxa(alvo!);acompanharGoto();
  const fim=Date.now()+240000;
  do{await espera(1000);conferirCancelado();if(Date.now()>fim){await parar();throw new Error("O movimento demorou demais.");}}
  while(!(await cmd(":GU#")).includes("N"));
  await espera(3000);conferirCancelado(); /* assentar */
  await garantirRastreio();
}
/* última foto: miniatura que aparece sozinha; clique amplia, × fecha */
function mostrarPrevia(url:string,texto:string){
  $<HTMLImageElement>("previa-img").src=url;$("previa-txt").textContent=texto;$("previa").hidden=false;
}
export function previaSimulada(){ /* na simulação não há câmera: desenha um campo de estrelas de mentira */
  const c=document.createElement("canvas");c.width=640;c.height=480;const x=c.getContext("2d")!;
  x.fillStyle="#05080c";x.fillRect(0,0,640,480);
  for(let i=0;i<260;i++){const r=Math.random()**4*2.4+0.4;x.fillStyle="rgba(255,255,255,"+(0.3+Math.random()*0.7)+")";x.beginPath();x.arc(Math.random()*640,Math.random()*480,r,0,7);x.fill();}
  mostrarPrevia(c.toDataURL("image/png"),"Foto simulada · "+new Date().toLocaleTimeString("pt-BR"));
}
/* tira a foto no servidor; enquanto o ASTAP resolve, a imagem já aparece na tela */
export async function fotografarEResolver():Promise<{ra:number,dec:number}>{
  let ultima=(await servidor("/camera/previa",JSON.stringify({desde:1e9}))).seq as number;
  const buscar=async()=>{try{const r=await servidor("/camera/previa",JSON.stringify({desde:ultima}));if(r.previa){ultima=r.seq;mostrarPrevia(r.previa,"Última foto · "+new Date().toLocaleTimeString("pt-BR"));}}catch(e){}};
  const t=setInterval(buscar,1000);
  try{return await servidor("/camera/foto",JSON.stringify({segundos:$<HTMLInputElement>("expo").value,focal:focalMm()||"",iso:$<HTMLSelectElement>("iso").value}));}
  finally{clearInterval(t);await buscar();}
}
async function fotoResolvida(volta:number){
  if(simulando){await espera(1500);previaSimulada();const [ra0,dec0]=await j2000(alvo!);return volta===1?{ra:ra0+0.04,dec:dec0-0.3}:{ra:ra0,dec:dec0};}
  return fotografarEResolver();
}
const tolerancia=()=>Math.max(0.5,+$<HTMLInputElement>("tol").value||3)/60; /* graus */
const tentativas=()=>Math.min(8,Math.max(1,Math.round(+$<HTMLInputElement>("tent").value||4)));
const botoesSolve=(desligar:boolean)=>["ir","solveagora"].forEach(id=>$<HTMLButtonElement>(id).disabled=desligar);
/* vai até o alvo, fotografa, resolve com o ASTAP e corrige até ficar dentro da tolerância (é o que o Go-To faz com a câmera pronta) */
export async function centralizarPorFoto(destino:NonNullable<typeof alvo>){
  setCancelado(false);botoesSolve(true);
  const max=tentativas(),tol=tolerancia();
  try{
    for(let volta=1;volta<=max;volta++){
      setAlvo(destino);passo("Apontando ("+volta+")...");await irEEsperar();
      passo("Fotografando e resolvendo...");const s=await fotoResolvida(volta);conferirCancelado();
      const erro=distancia(s.ra,s.dec,...await j2000(destino));
      if(erro<tol){passo(destino[0]+" centralizado (erro de "+(erro*60).toFixed(1)+"′)."+(simulando?" Foto simulada.":""));return;}
      if(erro>20)throw new Error("Erro de "+erro.toFixed(0)+"°, grande demais. Confira local, hora e posição inicial.");
      if(volta===max)throw new Error("Não centralizou. Último erro: "+(erro*60).toFixed(1)+"′.");
      passo("Erro de "+(erro*60).toFixed(1)+"′. Corrigindo...");
      setAlvo(["foto",s.ra,s.dec]);await definirAlvo();await cmd(":CS#","");
    }
  }catch(e){passo(e.message);}
  finally{setAlvo(destino);botoesSolve(false);}
}
function estadoCamera(ligada:boolean){const b=$("camconectar");b.classList.toggle("ligado",ligada);b.title=ligada?"Câmera conectada":"Conectar a câmera";b.setAttribute("aria-label",b.title);}
export function iniciarFotos(){
  /* a cada 5 s confere se a câmera continua ligada */
  let conferindo=false;
  setInterval(async()=>{
    if(!camera||conferindo)return; conferindo=true;
    try{
      const r=await servidor("/camera/estado","{}");
      if(!r.ligada&&camera){setCamera(false);estadoCamera(false);$("camnome").textContent="Câmera desconectada";som("caiu");caiu("câmera");}
    }catch(e){} /* o programa fechou: os outros avisos cuidam disso */
    conferindo=false;
  },5000);
  $("camconectar").onclick=tenta(async()=>{
    const driver=$<HTMLSelectElement>("camdriver").value;
    $("camnome").textContent=driver==="ascom"?"Escolha a câmera na janela do ASCOM (pode abrir atrás do navegador).":"Procurando a câmera...";
    try{const r=await servidor("/camera/conectar",JSON.stringify({driver}));setCamera(true);estadoCamera(true);voltou("câmera");$("camnome").textContent="Conectada: "+r.nome;definirCamera(r.nome,r.info||{});}
    catch(e){setCamera(false);estadoCamera(false);$("camnome").textContent=e.message;}
  });
  $("previa-img").onclick=()=>$("previa").classList.toggle("grande");
  $("previa-x").onclick=()=>{$("previa").hidden=true;$("previa").classList.remove("grande");};
  /* só fotografar, resolver e sincronizar (não move o telescópio) */
  $("solveagora").onclick=tenta(async()=>{
    if(!ligado())return aviso("Conecte a placa ou use a simulação.");
    if(!simulando&&!camera)return aviso("Conecte a câmera.");
    if(simulando&&!alvo)return aviso("Na simulação a foto é fingida: escolha um alvo na aba Início.");
    if(!await confirmar("Fotografar e sincronizar a montagem com a posição da foto? Só confirme se o telescópio está parado.","Sincronizar"))return;
    setCancelado(false);botoesSolve(true);
    const anterior=alvo;
    try{
      passo("Fotografando e resolvendo...");const s=await fotoResolvida(2);conferirCancelado();
      passo("Posição da foto (J2000): "+coord(s.ra,s.dec)+". Sincronizando...");
      setAlvo(["foto",s.ra,s.dec]);await definirAlvo();await cmd(":CS#","");
      passo("Montagem sincronizada com a foto ("+coord(s.ra,s.dec)+")."+(simulando?" Foto simulada.":""));
    }catch(e){passo(e.message);}
    finally{setAlvo(anterior);botoesSolve(false);}
  });
}
