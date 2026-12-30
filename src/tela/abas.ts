// Troca de abas do painel da direita e ícones do clima.
import { iniciarClima, icone } from "./clima";
import { mostrarCeu } from "./ceu";
import { $ } from "./base";
import { servidor } from "./comunicacao";

/* ---------- abas ---------- */
export function aba(nome:string){
  ["controle","ceu","camera","fotografia","telescopio","alinhamento","guiagem","clima","conexao","config"].forEach(n=>$("painel-"+n).style.display=n===nome?"":"none");
  mostrarCeu(nome==="ceu");
  document.querySelector(".dir")!.classList.toggle("larga",nome==="guiagem"||nome==="clima");
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.classList.toggle("on",b.dataset.aba===nome));
}
export function iniciarAbas(){
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.onclick=()=>aba(b.dataset.aba!));
  aba("conexao");
  /* ícones do clima (os mesmos desenhos nos widgets e na aba) */
  Object.entries({"ic-nuvem":"nuvem","ic-temp":"termometro","ic-gota":"gota","ic-vento":"vento","ic-orv":"orvalho","ic-pres":"pressao","ic-vento2":"vento","ic-nuvem2":"nuvem","ic-atualizar":"atualizar"}).forEach(([id,n])=>{$(id).innerHTML=icone(n).replace(/^<svg[^>]*>|<\/svg>$/g,"");});
  iniciarClima({servidor,aba});
}
