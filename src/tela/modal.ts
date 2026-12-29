// Janela de confirmação dentro da tela.
import { $ } from "./base";

/* confirmação dentro da tela (no lugar do confirm do navegador) */
let modalAtual:((v:boolean)=>void)|null=null;
export function confirmar(texto:string,rotulo="Confirmar",exigir="",entrada:string|null=null):Promise<boolean>{
  modalAtual?.(false);
  return new Promise(res=>{
    const check=$<HTMLInputElement>("modal-check"),ok=$<HTMLButtonElement>("modal-ok");
    $("modal-texto").textContent=texto;ok.textContent=rotulo;
    $("modal-exige").hidden=!exigir;$("modal-exige-texto").textContent=exigir;
    check.checked=false;ok.disabled=!!exigir;check.onchange=()=>{ok.disabled=!check.checked;}; /* com exigência, só confirma depois de marcar */
    const campo=$<HTMLInputElement>("modal-entrada");campo.hidden=entrada===null;if(entrada!==null)campo.value=entrada;
    $("modal").hidden=false;
    modalAtual=v=>{$("modal").hidden=true;modalAtual=null;res(v);};
    if(entrada!==null){campo.focus();campo.select();}else $("modal-cancelar").focus(); /* Enter sem querer cancela, não confirma */
  });
}
/* pergunta um nome (usado ao salvar layouts) */
export async function perguntarNome(texto:string,inicial:string):Promise<string|null>{
  if(!await confirmar(texto,"Salvar","",inicial))return null;
  return $<HTMLInputElement>("modal-entrada").value.trim()||null;
}
export function cancelarModal(){modalAtual?.(false);}
export function iniciarModal(){
  $("modal-entrada").addEventListener("keydown",e=>{if(e.key==="Enter")$("modal-ok").click();});
  $("modal-ok").onclick=()=>modalAtual?.(true);
  $("modal-cancelar").onclick=()=>modalAtual?.(false);
  $("modal").addEventListener("click",e=>{if(e.target===$("modal"))modalAtual?.(false);});
  addEventListener("keydown",e=>{if(e.key==="Escape")modalAtual?.(false);});
}
