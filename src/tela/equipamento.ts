// Aba Telescópio: equipamento, dados da câmera e da placa.
import { $, num1 } from "./base";
import { placa, cena } from "./estado";
import { ligado } from "./comunicacao";

type InfoCamera={resX?:number,resY?:number,pixX?:number,pixY?:number,maxBin?:number,tipo?:number,descricao?:string};
let camInfo:InfoCamera|null=null,camNome="";
const CHAVE="onstepbr:equipamento";
const TIPOS_SENSOR=["Monocromática","Colorida","Colorida (RGGB)","Colorida (CMYG)","Colorida (CMYG2)","Colorida (LRGB)"];
export const campoT=(id:string)=>$<HTMLInputElement>(id);
export function focalMm(){return +campoT("tfocal").value||0;}
function montagemEscolhida(){if(!ligado())cena.altaz=$<HTMLSelectElement>("tmontagem").value==="altaz";} /* só vale sem a placa: com ela, vale o que a placa informa */
function salvarTelescopio(){
  try{localStorage.setItem(CHAVE,JSON.stringify({nome:campoT("tnome").value,abertura:campoT("tabertura").value,focal:campoT("tfocal").value,montagem:$<HTMLSelectElement>("tmontagem").value,lat:campoT("tlat").value,lon:campoT("tlon").value}));}catch(e){}
}
function carregarTelescopio(){
  try{
    const j=JSON.parse(localStorage.getItem(CHAVE)||"{}");
    campoT("tnome").value=j.nome??"";campoT("tabertura").value=j.abertura??"";campoT("tfocal").value=j.focal??"";campoT("tlat").value=j.lat??"";campoT("tlon").value=j.lon??"";
    $<HTMLSelectElement>("tmontagem").value=j.montagem??"";
  }catch(e){}
}
function atualizarTelescopio(){
  const f=focalMm(),ab=+campoT("tabertura").value||0,c=camInfo,pix=c?.pixX||0;
  $("focalcam").textContent=f?f+" mm":"não informada";
  $("t-fnum").textContent=f&&ab?"f/"+num1(f/ab):"—";
  $("c-nome").textContent=camNome||"—";
  $("c-aviso").textContent=c?"Lido da câmera "+camNome+(c.descricao?" ("+c.descricao+")":"")+".":"Conecte a câmera na aba Câmera: os dados são lidos sozinhos.";
  $("c-res").textContent=c?.resX&&c.resY?c.resX+" × "+c.resY+" px ("+num1(c.resX*c.resY/1e6)+" MP)":"—";
  $("c-pixel").textContent=pix?num1(pix,2)+" µm":"—";
  $("c-sensor").textContent=pix&&c?.resX&&c.resY?num1(c.resX*pix/1000)+" × "+num1(c.resY*(c.pixY||pix)/1000)+" mm":"—";
  $("c-tipo").textContent=c&&c.tipo!==undefined?(TIPOS_SENSOR[c.tipo]??"—"):"—";
  $("c-bin").textContent=c?.maxBin?c.maxBin+"×":"—";
  const ok=!!(f&&pix);
  $("g-aviso").textContent=ok?"Calculado com a distância focal de "+f+" mm e o pixel da câmera.":(!f?"Preencha a distância focal acima.":"Conecte a câmera na aba Câmera.");
  $("g-escala1").textContent=ok?num1(206.265*pix/f,2)+" ″/px":"—";
  $("g-escala2").textContent=ok&&(c?.maxBin||1)>=2?num1(206.265*pix*2/f,2)+" ″/px":"—";
  $("g-campo").textContent=ok&&c?.resX&&c.resY?num1(c.resX*pix/1000/f*180/Math.PI)+"° × "+num1(c.resY*(c.pixY||pix)/1000/f*180/Math.PI)+"°":"—";
}
export function atualizarPlaca(){
  const on=!!ligado();
  $("p-fw").textContent=on&&placa.nome?placa.nome:"—";
  $("p-lat").textContent=on?num1(cena.lat,2)+"°":"—";
  $("p-montagem").textContent=on?(cena.altaz?"Altazimutal":"Equatorial"):"—";
  if(!on)$("unpark").hidden=true;
  if(!on){$("p-hora").textContent="—";$("p-relogio").textContent="—";$("sincronizar").classList.remove("atencao");}
}
export function definirCamera(nome:string,info:InfoCamera){camNome=nome;camInfo=info;atualizarTelescopio();}
export function iniciarEquipamento(){
  ["tnome","tabertura","tfocal","tlat","tlon"].forEach(id=>campoT(id).addEventListener("input",()=>{salvarTelescopio();atualizarTelescopio();}));
  $("tmontagem").addEventListener("change",()=>{salvarTelescopio();montagemEscolhida();});
  carregarTelescopio();atualizarTelescopio();atualizarPlaca();montagemEscolhida();
}
