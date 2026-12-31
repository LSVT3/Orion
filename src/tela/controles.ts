// Controle manual: setas, foco, home, liberar, Parar, modo noite e fechar o programa.
import { som } from "./som";
import { $, aviso } from "./base";
import { temFoco, writer } from "./estado";
import { confirmar } from "./modal";
import { servidor, cmd, parar } from "./comunicacao";
import { marcarMovimento } from "./conexao";

export const tenta=(f:()=>Promise<unknown>)=>async()=>{try{await f();}catch(e){aviso(e.message);}};
export const conferir=(r:string,ok:string)=>aviso(r==="1"?ok:"A placa recusou o comando.");
const VEL=["2","5","6","7"],VELROT=["1×","8×","20×","48×"];
/* segurar para mover: soltou, parou */
function segurar(b:HTMLElement,ini:()=>Promise<unknown>,fim:()=>unknown){
  let ativo=false;
  addEventListener("blur",()=>solta());document.addEventListener("visibilitychange",()=>{if(document.hidden)solta();});
  b.addEventListener("pointerdown",async e=>{if(e.button!==0)return;ativo=true;b.setPointerCapture(e.pointerId);try{await ini();}catch(x){aviso(x.message);}});
  var solta=async()=>{if(!ativo)return;ativo=false;try{await fim();}catch(x){aviso(x.message);}};
  ["pointerup","pointercancel","lostpointercapture"].forEach(ev=>b.addEventListener(ev,solta));
  b.addEventListener("contextmenu",e=>e.preventDefault());
}
export function iniciarControles(){
  /* controle deslizante de velocidade: 1×, 8×, 20×, 48× (comandos :R2#, :R5#, :R6#, :R7#) */
  const botoesVel=[...document.querySelectorAll<HTMLButtonElement>("[data-vel]")];
  const aplicarVel=()=>{const v=+$<HTMLInputElement>("vel").value;$("velrot").textContent=VELROT[v];botoesVel.forEach(b=>{const on=b.dataset.vel===String(v);b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));});};
  $("vel").oninput=aplicarVel;
  botoesVel.forEach(b=>b.onclick=()=>{$<HTMLInputElement>("vel").value=b.dataset.vel!;aplicarVel();});
  $("parar").onclick=()=>{parar();som("parar");};
  $("home").onclick=tenta(async()=>{if(await confirmar("Mover para o home?","Mover")){await cmd(":hC#","");aviso("Home solicitado.");}});
  $("unpark").onclick=tenta(async()=>conferir(await cmd(":hR#","1"),"Montagem liberada."));
  document.querySelectorAll<HTMLButtonElement>("[data-dir]").forEach(b=>{const d=b.dataset.dir;
    segurar(b,async()=>{cmd(":R"+VEL[+$<HTMLInputElement>("vel").value]+"#","");await cmd(":M"+d+"#","");marcarMovimento();},()=>cmd(":Q"+d+"#",""));});
  document.querySelectorAll<HTMLButtonElement>("[data-foco]").forEach(b=>segurar(b,async()=>{cmd(":F3#","");await cmd(":F"+b.dataset.foco+"#","");},()=>cmd(":FQ#","")));
  /* ao fechar a janela com a placa no USB: tenta mandar parar (no Wi-Fi o servidor já faz isso) */
  addEventListener("pagehide",()=>{if(writer)writer.write(new TextEncoder().encode(":Q#"+(temFoco?":FQ#":""))).catch(()=>{});});
  $("noite").onclick=()=>document.body.classList.toggle("noite");
}
