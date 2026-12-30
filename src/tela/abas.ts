// Troca de abas do painel da direita e ícones do clima.
import { iniciarClima, icone } from "./clima";
import { iniciarEventos } from "./eventos";
import { iniciarHud, mostrarHud } from "./hud";
import { mostrarCeu } from "./ceu";
import { mostrarFotos } from "./fotografia";
import { $ } from "./base";
import { servidor } from "./comunicacao";

/* ---------- abas ---------- */
export function aba(nome:string){
  ["controle","ceu","fotografia","guiagem","clima","conexao","config"].forEach(n=>$("painel-"+n).style.display=n===nome?"":"none");
  mostrarCeu(nome==="ceu");
  mostrarFotos(nome==="fotografia");
  mostrarHud(nome==="controle");
  document.querySelector(".dir")!.classList.toggle("larga",nome==="guiagem"||nome==="clima");
  document.querySelector(".dir")!.classList.remove("fechado"); /* escolher uma aba sempre abre o painel */
  window.dispatchEvent(new Event("orion:abrir-painel")); /* inclusive se ele estiver recolhido pela alça */
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.classList.toggle("on",b.dataset.aba===nome));
}
/* cada cartão do Início pode ser minimizado, ficando só o título; a escolha fica guardada */
function iniciarDobras(){
  const CHAVE="onstepbr:minimizados";
  let min:string[]=[];try{min=JSON.parse(localStorage.getItem(CHAVE)||"[]");}catch(e){}
  document.querySelectorAll<HTMLElement>("#painel-controle > .card, #painel-ceu > [data-card=ceu-ver]").forEach(card=>{
    const id=card.dataset.card!,b=document.createElement("button");
    b.className="dobra";b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
    const por=(v:boolean)=>{card.classList.toggle("min",v);b.title=v?"Abrir":"Minimizar";b.setAttribute("aria-label",b.title);b.setAttribute("aria-expanded",String(!v));};
    b.onclick=()=>{const v=!card.classList.contains("min");por(v);min=min.filter(x=>x!==id);if(v)min.push(id);try{localStorage.setItem(CHAVE,JSON.stringify(min));}catch(e){}};
    card.classList.add("dobravel");card.append(b);por(min.includes(id));
  });
}
export function iniciarAbas(){
  iniciarDobras();
  /* clicar de novo na aba que já está aberta fecha o painel da direita (sobra só o menu e o telescópio); clicar outra vez reabre */
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.onclick=e=>{
    const dir=document.querySelector(".dir")!;
    if(b.classList.contains("on")){
      if(e.detail>1)return; /* o segundo clique de um clique duplo não fecha: senão a aba abriria e fecharia na hora */
      dir.classList.add("fechado");document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(x=>x.classList.remove("on"));return;} /* fechado: nenhuma aba fica marcada */
    aba(b.dataset.aba!);
  });
  aba("conexao");
  /* ícones do clima (os mesmos desenhos nos widgets e na aba) */
  Object.entries({"ic-nuvem":"nuvem","ic-temp":"termometro","ic-gota":"gota","ic-vento":"vento","ic-orv":"orvalho","ic-pres":"pressao","ic-vento2":"vento","ic-nuvem2":"nuvem","ic-atualizar":"atualizar"}).forEach(([id,n])=>{$(id).innerHTML=icone(n).replace(/^<svg[^>]*>|<\/svg>$/g,"");});
  iniciarClima({servidor,aba});
  iniciarEventos();
  iniciarHud();
}
