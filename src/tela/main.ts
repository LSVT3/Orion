import * as Efem from "./efemerides";
import * as Al from "./alinhamento";
import { iniciarLayout } from "./layout";
import { iniciarGuiagem } from "./guiagem";
import { iniciarCatalogo } from "./catalogo";
import { iniciarAlcaLateral } from "./alcalateral";
import { iniciarClima, icone } from "./clima";
import { criarCena3D, webglDisponivel, type Cena3D } from "./modelo3d";
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
type Alvo=[string,number,number,("lua"|"sol")?]; /* 4º item: alvo que se move (posição calculada na hora) */
const ALVOS:Alvo[]=[["Plêiades",3.7833,24.117],["M42",5.588,-5.39],["M41",6.767,-20.75],["M33",1.564,30.66],["Sirius",6.7525,-16.716],["Canopus",6.399,-52.696],["Rigel",5.242,-8.202],["Achernar",1.6286,-57.237],["Carina",10.752,-59.87],["47 Tucanae",0.401,-72.08],["Ômega Centauri",13.4465,-47.48],["Lua",0,0,"lua"],["Sol",0,0,"sol"]];
let cancelado=false,camera=false,wifi=false,buf="",simulando=false,fila:Promise<unknown>=Promise.resolve(),temFoco=false,rastreando=false,lendo=false;
let port:SerialPort|null=null,reader:ReadableStreamDefaultReader<Uint8Array>|null=null,writer:WritableStreamDefaultWriter<Uint8Array>|null=null,alvo:Alvo|null=null;
const sim={taxa:"sideral",vp:3,ra:0,dec:0,alvo:null as [number,number]|null,casa:true,alt:23.5,az:180,est:"Parado",track:false,park:false,move:null as string|null,foco:0,fm:0};
/* confirmação dentro da tela (no lugar do confirm do navegador) */
let modalAtual:((v:boolean)=>void)|null=null;
function confirmar(texto:string,rotulo="Confirmar",exigir="",entrada:string|null=null):Promise<boolean>{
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
$("modal-entrada").addEventListener("keydown",e=>{if(e.key==="Enter")$("modal-ok").click();});
/* pergunta um nome (usado ao salvar layouts) */
async function perguntarNome(texto:string,inicial:string):Promise<string|null>{
  if(!await confirmar(texto,"Salvar","",inicial))return null;
  return $<HTMLInputElement>("modal-entrada").value.trim()||null;
}
$("modal-ok").onclick=()=>modalAtual?.(true);
$("modal-cancelar").onclick=()=>modalAtual?.(false);
$("modal").addEventListener("click",e=>{if(e.target===$("modal"))modalAtual?.(false);});
addEventListener("keydown",e=>{if(e.key==="Escape")modalAtual?.(false);});
const placa={nome:""};
/* alinhamento polar: estado lido pelo telescópio 3D (a seta) e pelos testes */
const alin:{ativo:boolean,erro:Al.ErroPolar|null,ref:Al.Referencia|null,faces:number}={ativo:false,erro:null,ref:null,faces:0};
(window as any).__alin=alin;
(window as any).__cmd=(c:string,t="#")=>cmd(c,t); /* só para os testes */
let rastrearAoChegar=0; /* hora em que um Go-To foi aceito: ao chegar, o app liga o rastreio sozinho */
let taxa:string|null=null; /* taxa de rastreio que a placa está usando: sideral, lunar ou solar */
const aviso=(t:string)=>$("aviso").textContent=t;
const ligado=()=>port||wifi||simulando;
async function servidor(rota:string,corpo:BodyInit):Promise<any>{
  const r=await fetch(rota,{method:"POST",headers:{"X-Tela":"1"},body:corpo}).catch(()=>{throw new Error("O programa fechou. Abra o Abrir.bat de novo.");});
  const j=await r.json(); if(!r.ok)throw new Error(j.erro); return j;
}

/* ---------- comunicação ---------- */
async function bomba(){
  const dec=new TextDecoder();
  try{ for(;;){const {value,done}=await reader!.read(); if(done)break; buf+=dec.decode(value);} }
  catch(e){}
  if(port){port=null; $("modo").textContent="Desconectado"; aviso("Conexão USB perdida. Se o telescópio estiver se movendo, desligue a energia.");}
}
const espera=(ms:number)=>new Promise(r=>setTimeout(r,ms));
/* tipo: "" sem resposta, "1" um caractere, "#" texto até # */
function cmd(c:string,tipo="#"):Promise<string>{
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
async function parar(){
  cancelado=true;modalAtual?.(false);alin.ativo=false;rastrearAoChegar=0;
  if(!wifi&&location.protocol.startsWith("http"))servidor("/parar","{}").catch(()=>{}); /* cancela a foto */
  sim.move=null; sim.fm=0; sim.alvo=null;
  if(simulando){sim.est="Parado";return aviso("Parado (simulação).");}
  if(wifi){try{await servidor("/parar","{}");aviso("Comando de parar enviado.");}catch(e){aviso("Falha ao parar. Desligue a energia.");}return;}
  if(!port)return;
  try{await writer!.write(new TextEncoder().encode(":Q#"+(temFoco?":FQ#":"")));aviso("Comando de parar enviado.");}
  catch(e){aviso("Falha ao parar. Desligue a energia.");}
}

/* ---------- simulação ---------- */
function simCmd(c:string):string{
  const k=c.slice(1,-1);
  if(k==="GVP")return "On-Step (simulado)";
  if(k==="GA")return Math.round(sim.alt)+"*00";
  if(k==="GZ")return Math.round((sim.az+360)%360)+"*00";
  if(k==="GU")return (sim.track?"":"n")+(sim.est==="Parado"?"N":"")+(sim.park?"P":"p")+(sim.casa?"H":"")+(sim.est==="Indo ao home"?"h":"")+(sim.taxa==="lunar"?"(":sim.taxa==="solar"?"O":sim.taxa==="king"?"k":"");
  if(k==="GT")return sim.track?REF_HZ[sim.taxa].toFixed(5):"0";
  if(k==="GX92")return String(1000/[0,2,1.5,1,0.667,0.5][sim.vp]);
  if(/^SX93,[1-5]$/.test(k)){sim.vp=+k.slice(5);return "";}
  if(k==="TQ"||k==="TL"||k==="TS"||k==="TK"){sim.taxa=({TQ:"sideral",TL:"lunar",TS:"solar",TK:"king"} as Record<string,string>)[k];return "";}
  if(k==="Fa")return "1";
  if(k==="FG")return String(Math.round(sim.foco));
  if(k==="Gm")return sim.casa?"N":(((sim.az%360)+360)%360<180?"W":"E");
  if(k.startsWith("Sr"))sim.ra=k.slice(2).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  if(k.startsWith("Sd")){const g=k.slice(2).match(/([+-])(\d+)\D(\d+)/);sim.dec=(g![1]==="-"?-1:1)*(+g![2]+(g![3] as any)/60);}
  if(k==="GL"){const t=new Date();return [t.getHours(),t.getMinutes(),t.getSeconds()].map(d2).join(":");}
  if(k==="GC"){const t=new Date();return d2(t.getMonth()+1)+"/"+d2(t.getDate())+"/"+d2(t.getFullYear()%100);}
  if(k==="GR"||k==="GD"){ /* posição que a montagem "acha" que tem: sai da altura e azimute simulados */
    const al=sim.alt*Math.PI/180,az=sim.az*Math.PI/180;
    const e=Al.deEnu([Math.cos(al)*Math.sin(az),Math.cos(al)*Math.cos(az),Math.sin(al)],4,-23.5);
    if(k==="GR")return sexa(e.ra);
    const g=sexa(e.dec).split(":");return (e.dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2];
  }
  if(k==="GS")return "04:00:00";
  if(k==="Gt")return "-23*30";
  if(/^M[nsew]$/.test(k)){sim.casa=false;sim.alvo=null;sim.move=k[1];return "";}
  if(k[0]==="Q"){sim.alvo=null;sim.move=null;sim.est="Parado";return "";}
  if(k==="F+"){sim.fm=1;return "";}
  if(k==="F-"){sim.fm=-1;return "";}
  if(k==="FQ"){sim.fm=0;return "";}
  if(k==="Te"){sim.track=true;return "1";}
  if(k==="Td"){sim.track=false;return "1";}
  if(k==="hP"){sim.park=true;sim.track=false;return "1";}
  if(k==="hR"){sim.park=false;return "1";}
  if(k==="hC"){sim.est="Indo ao home";sim.track=false;sim.alvo=[23.5,180];return "";}
  if(k==="MS"){if(sim.park)return "4";const R=Math.PI/180,f=-23.5*R,d=sim.dec*R,H=(4-sim.ra)*15*R;
    const h=Math.asin(Math.sin(f)*Math.sin(d)+Math.cos(f)*Math.cos(d)*Math.cos(H));
    const z=Math.atan2(-Math.cos(d)*Math.sin(H),Math.sin(d)*Math.cos(f)-Math.cos(d)*Math.cos(H)*Math.sin(f));
    sim.alvo=[h/R,(z/R+360)%360];sim.casa=false;sim.est="Indo ao alvo";return "0";}
  return "1";
}
setInterval(()=>{
  if(sim.move){const v=0.3;if(sim.move==="n")sim.alt=Math.min(90,sim.alt+v);if(sim.move==="s")sim.alt=Math.max(0,sim.alt-v);if(sim.move==="e")sim.az-=v;if(sim.move==="w")sim.az+=v;}
  sim.foco+=sim.fm*5;
  if(sim.alvo){const da=sim.alvo[0]-sim.alt,dz=((sim.alvo[1]-sim.az)%360+540)%360-180,m=Math.max(Math.abs(da),Math.abs(dz));
    if(m<2){sim.alt=sim.alvo[0];sim.az=sim.alvo[1];sim.alvo=null;sim.casa=sim.est==="Indo ao home";sim.est="Parado";}
    else{sim.alt+=da*2/m;sim.az+=dz*2/m;}}
},100);

/* ---------- conexão ---------- */
async function iniciar(){
  const nome=await cmd(":GVP#");
  cena.lat=angulo(await cmd(":Gt#"));
  temFoco=(await cmd(":Fa#","1"))==="1";
  document.querySelectorAll<HTMLButtonElement>("[data-foco]").forEach(b=>b.disabled=!temFoco);
  placa.nome=nome;taxa=null;
  $("modo").textContent=(simulando?"Simulação: ":"Conectado: ")+nome;
  aba("controle"); /* conectou: sai da aba Conexão */
  atualizarPlaca();lerRelogio();
  aviso(simulando?"Nada é enviado ao telescópio.":"Conectado. Teste as setas em 1× primeiro.");
}
$("usb").onclick=async()=>{
  if(!navigator.serial)return aviso("Abra este arquivo no Chrome ou no Edge do computador.");
  if(port||wifi)return aviso("Já está conectado. Recarregue a página para trocar.");
  try{
    const p=await navigator.serial.requestPort();
    await p.open({baudRate:+$<HTMLSelectElement>("baud").value});
    simulando=false; port=p; reader=p.readable!.getReader(); writer=p.writable!.getWriter(); bomba();
    aviso("Conectando..."); await espera(2500); /* algumas placas reiniciam ao abrir a porta */
    await iniciar();
  }catch(e){aviso("Não conectou: "+e.message+". Confira a porta, a velocidade e feche outros programas.");}
};
$("sim").onclick=()=>{
  if(port||wifi)return aviso("Recarregue a página antes de simular.");
  simulando=true; iniciar();
};

$("wifi").onclick=async()=>{
  if(port||wifi)return aviso("Já está conectado. Recarregue a página para trocar.");
  try{
    aviso("Conectando...");
    await servidor("/wifi",JSON.stringify({ip:$<HTMLInputElement>("ip").value,porta:$<HTMLInputElement>("porta").value}));
    simulando=false;wifi=true;await iniciar();
  }catch(e){wifi=false;aviso(e.message);}
};

/* ---------- leitura periódica ---------- */
const graus=(s:string)=>s.split(/[*:']/)[0].replace("+","")+"°";
let contaTaxa=0;
setInterval(async()=>{
  if(lendo||!ligado())return; lendo=true;
  try{
    $("alt").textContent=graus(await cmd(":GA#"));
    $("az").textContent=graus(await cmd(":GZ#"));
    const u=await cmd(":GU#");
    cena.alt=angulo(await cmd(":GA#"));cena.az=angulo(await cmd(":GZ#"));
    cena.lado=await cmd(":Gm#");cena.altaz=u.includes("A");cena.casa=u.includes("H");
    rastreando=!u.includes("n");atualizarPlaca();
    if(++contaTaxa%5===1)mostrarTaxa(u,rastreando?await cmd(":GT#"):"0"); /* a cada 5 s lê a taxa de rastreio real e confere */
    /* Go-To pedido e a montagem já parou: liga o rastreio (a placa pode ou não ligar sozinha) */
    if(rastrearAoChegar&&Date.now()-rastrearAoChegar>1500&&u.includes("N")){
      rastrearAoChegar=0;
      if(u.includes("n")&&(await cmd(":Te#","1"))==="1"){rastreando=true;aviso("Chegou ao alvo. Rastreio ligado.");}
    }
    $("unpark").hidden=!u.includes("P"); /* Liberar só aparece quando a placa diz que está estacionada */
    $("estado").textContent=u.includes("h")?"Indo ao home":u.includes("I")?"Estacionando":!u.includes("N")?"Indo ao alvo":u.includes("P")?"Estacionado":rastreando?"Rastreando":"Parado";
    if(temFoco)$("foco").textContent=(await cmd(":FG#"))+" µm";
  }catch(e){aviso(e.message);}
  lendo=false;
},1000);

/* ---------- botões ---------- */
/* controle deslizante de velocidade: 1×, 8×, 20×, 48× (comandos :R2#, :R5#, :R6#, :R7#) */
const VEL=["2","5","6","7"],VELROT=["1×","8×","20×","48×"];
$("vel").oninput=()=>{$("velrot").textContent=VELROT[+$<HTMLInputElement>("vel").value];};
const tenta=(f:()=>Promise<unknown>)=>async()=>{try{await f();}catch(e){aviso(e.message);}};
const conferir=(r:string,ok:string)=>aviso(r==="1"?ok:"A placa recusou o comando.");
$("parar").onclick=parar;
$("home").onclick=tenta(async()=>{if(await confirmar("Mover para o home?","Mover")){await cmd(":hC#","");aviso("Home solicitado.");}});
$("unpark").onclick=tenta(async()=>conferir(await cmd(":hR#","1"),"Montagem liberada."));

/* segurar para mover: soltou, parou */
function segurar(b:HTMLElement,ini:()=>Promise<unknown>,fim:()=>unknown){
  let ativo=false;
  addEventListener("blur",()=>solta());document.addEventListener("visibilitychange",()=>{if(document.hidden)solta();});
  b.addEventListener("pointerdown",async e=>{if(e.button!==0)return;ativo=true;b.setPointerCapture(e.pointerId);try{await ini();}catch(x){aviso(x.message);}});
  var solta=async()=>{if(!ativo)return;ativo=false;try{await fim();}catch(x){aviso(x.message);}};
  ["pointerup","pointercancel","lostpointercapture"].forEach(ev=>b.addEventListener(ev,solta));
  b.addEventListener("contextmenu",e=>e.preventDefault());
}
document.querySelectorAll<HTMLButtonElement>("[data-dir]").forEach(b=>{const d=b.dataset.dir;
  segurar(b,async()=>{cmd(":R"+VEL[+$<HTMLInputElement>("vel").value]+"#","");await cmd(":M"+d+"#","");},()=>cmd(":Q"+d+"#",""));});
document.querySelectorAll<HTMLButtonElement>("[data-foco]").forEach(b=>segurar(b,async()=>{cmd(":F3#","");await cmd(":F"+b.dataset.foco+"#","");},()=>cmd(":FQ#","")));

/* ---------- alvos ---------- */
/* J2000 -> data de hoje (precessão aproximada) */
function hoje(ra:number,dec:number):[number,number]{
  const anos=(Date.now()-Date.UTC(2000,0,1,12))/31557600000, r=ra*15*Math.PI/180, d=dec*Math.PI/180;
  const ra2=ra+(3.075+1.336*Math.sin(r)*Math.tan(d))*anos/3600;
  return [(ra2+24)%24, dec+20.04*Math.cos(r)*anos/3600];
}
const d2=(n:number)=>String(n).padStart(2,"0");
function sexa(v:number){let s=Math.round(Math.abs(v)*3600);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(d2).join(":");}
/* data de hoje (o teste pode fixar window.__agora para o resultado não depender do horário) */
const agora=()=>{const h=(window as any).__agora;return h?new Date(h):new Date();};
async function lstHoras(){return (await cmd(":GS#")).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);}
/* posição do alvo "de hoje" (a que a placa espera); Sol e Lua são calculados na hora, a Lua com paralaxe */
async function coordsData(a:Alvo):Promise<[number,number]>{
  if(a[3]==="sol"){const p=Efem.sol(agora());return [p.ra,p.dec];}
  if(a[3]==="lua"){const t=Efem.topocentrica(Efem.lua(agora()),cena.lat,await lstHoras());return [t.ra,t.dec];}
  return hoje(a[1],a[2]);
}
/* de "hoje" de volta para J2000 (primeira ordem), para comparar com o plate solve */
function aJ2000(ra:number,dec:number):[number,number]{
  const [r2,d2h]=hoje(ra,dec);let dr=r2-ra;if(dr>12)dr-=24;if(dr<-12)dr+=24;
  return [(ra-dr+24)%24,dec-(d2h-dec)];
}
async function j2000(a:Alvo):Promise<[number,number]>{return a[3]?aJ2000(...await coordsData(a)):[a[1],a[2]];}
/* liga o rastreio se estiver desligado (usado depois de apontar nos fluxos automáticos) */
async function garantirRastreio(){if((await cmd(":GU#")).includes("n"))await cmd(":Te#","1");}
const TAXAS:Record<string,string>={sideral:":TQ#",lunar:":TL#",solar:":TS#",king:":TK#"};
const NOME_TAXA:Record<string,string>={sideral:"Sideral",lunar:"Lunar",solar:"Solar",king:"King"};
const CHAVE_TAXA="orion-taxa";
const modoTaxa=()=>$<HTMLSelectElement>("taxasel").value;
/* taxa que vale para um alvo: a escolhida na tela ou, em "Automático", a do alvo (Lua, Sol ou sideral) */
const taxaDoAlvo=(a:Alvo|null)=>modoTaxa()!=="auto"?modoTaxa():a&&a[3]==="lua"?"lunar":a&&a[3]==="sol"?"solar":"sideral";
/* depois que a placa aceita o GoTo: rastreio na taxa certa */
async function ajustarTaxa(a:Alvo){
  const q=taxaDoAlvo(a);
  if(taxa===q)return;
  await cmd(TAXAS[q],"");taxa=q;
}
try{const t=localStorage.getItem(CHAVE_TAXA);if(t&&[...$<HTMLSelectElement>("taxasel").options].some(o=>o.value===t))$<HTMLSelectElement>("taxasel").value=t;}catch(e){}
$("taxasel").onchange=tenta(async()=>{
  try{localStorage.setItem(CHAVE_TAXA,modoTaxa());}catch(e){}
  if(!ligado())return aviso("Rastreio: "+(modoTaxa()==="auto"?"automático (pelo alvo)":NOME_TAXA[modoTaxa()])+". Vale quando conectar e usar o Go-To.");
  const q=taxaDoAlvo(alvo);
  if(modoTaxa()==="auto"&&!alvo)return aviso("Rastreio automático: segue o alvo que você escolher.");
  await cmd(TAXAS[q],"");taxa=q;aviso("Rastreio "+NOME_TAXA[q].toLowerCase()+" pedido à placa.");
});
/* taxas esperadas em Hz (sideral 15,041″/s = 60,164 Hz; solar 15,000″/s = 60,000 Hz; lunar e King são as da placa) */
const REF_HZ:Record<string,number>={sideral:60.16427,solar:60.0,lunar:57.9,king:60.136};
const hz=(v:number)=>v.toFixed(3).replace(".",",");
function mostrarTaxa(u:string,gt:string){
  taxa=u.includes("(")?"lunar":u.includes("O")?"solar":u.includes("k")?"king":"sideral"; /* a placa é quem manda: corrige o que o app achava */
  const v=parseFloat(gt),rastr=!u.includes("n");
  $("taxainfo").textContent=NOME_TAXA[taxa]+(rastr&&v>0?" · "+hz(v)+" Hz":rastr?"":" · rastreio desligado");
  if(!rastr||!(v>0)){$("taxaconf").textContent="";return;}
  const esp=REF_HZ[taxa],seg=v/REF_HZ.sideral*15.04107;
  $("taxaconf").textContent=Math.abs(v-esp)<=0.3?"✓ "+hz(v)+" Hz = "+seg.toFixed(3).replace(".",",")+"″/s por segundo sideral: confere com o esperado para "+NOME_TAXA[taxa].toLowerCase()+" (≈"+hz(esp)+" Hz).":"⚠ A placa informa "+hz(v)+" Hz, mas para "+NOME_TAXA[taxa].toLowerCase()+" o esperado é ≈"+hz(esp)+" Hz.";
}
/* velocidade do Go-To (só muda a velocidade das viagens; não move nada) */
const PRESETS_VEL:Record<string,[string,number]>={"5":["bem lenta (50%)",0.5],"4":["lenta (67%)",0.667],"3":["normal (100%)",1],"2":["rápida (150%)",1.5],"1":["muito rápida (200%)",2]};
$("gotovel").onchange=tenta(async()=>{
  const v=$<HTMLSelectElement>("gotovel").value;
  if(!v){$("gotovelrot").textContent="como está na placa";return aviso("Velocidade do Go-To: nada foi mudado na placa.");}
  if(!ligado()){$<HTMLSelectElement>("gotovel").value="";return aviso("Conecte a placa ou use a simulação.");}
  const antes=parseFloat(await cmd(":GX92#"));
  await cmd(":SX93,"+v+"#","");
  const depois=parseFloat(await cmd(":GX92#")),[nome,fator]=PRESETS_VEL[v];
  $("gotovelrot").textContent=nome.replace(/ \(.*/,"");
  const conf=antes>0&&depois>0&&Math.abs(antes-depois)>1e-6;
  aviso("Go-To "+nome+"."+(conf?" A placa confirmou: "+antes.toFixed(0)+" → "+depois.toFixed(0)+" µs por passo (menos tempo por passo = mais rápido; esperado ≈"+(100/(fator*100)).toFixed(2).replace(".",",")+" do período-base).":" Pedido enviado; a placa não informou mudança no período."));
});
async function altura(ra:number,dec:number){
  const lst=(await cmd(":GS#")).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  const t=(await cmd(":Gt#")).match(/([+-]?)(\d+)\D(\d+)/);
  const lat=(t![1]==="-"?-1:1)*(+t![2]+(t![3] as any)/60)*Math.PI/180, H=(lst-ra)*15*Math.PI/180, d=dec*Math.PI/180;
  return Math.asin(Math.sin(lat)*Math.sin(d)+Math.cos(lat)*Math.cos(d)*Math.cos(H))*180/Math.PI;
}
/* escolhe o alvo (de um botão, do catálogo do ASTAP ou de coordenadas digitadas) e mostra altura e detalhes */
async function escolherAlvo(a:Alvo,chip:Element|null,extra=""){
  if($<HTMLButtonElement>("solveagora").disabled)return aviso("Espere a sequência terminar ou aperte Parar.");
  alvo=a;[...$("alvos").children].forEach(x=>x.classList.toggle("on",x===chip));
  $("alvonome").textContent=a[0];$("avisosol").hidden=a[3]!=="sol";
  const mais=extra?" · "+extra:"";
  if(!ligado()){$("alvoinfo").textContent="Conecte para ver a altura"+mais;return;}
  const h=await altura(...await coordsData(a));
  let info=Math.round(h)+"° de altura"+(h<10?" (baixo demais agora)":"");
  if(a[3]==="lua"){const f=Efem.fase(agora());info=Math.round(f.iluminada*100)+"% iluminada, "+(f.crescente?"crescente":"minguante")+" · "+info;}
  if(a[3]==="sol")info+=" · use filtro solar";
  $("alvoinfo").textContent=info+mais;
}
ALVOS.forEach(a=>{
  const b=document.createElement("button");b.textContent=a[3]==="sol"?"☀ Sol":a[0];if(a[3]==="sol")b.classList.add("sol");
  b.onclick=tenta(()=>escolherAlvo(a,b));
  $("alvos").appendChild(b);
});
iniciarCatalogo({servidor,escolher:(nome,ra,dec,info)=>{tenta(()=>escolherAlvo([nome,ra,dec],null,info))();},paraJ2000:aJ2000});
async function definirAlvo(){
  const [ra,dec]=await coordsData(alvo!);
  const ok1=await cmd(":Sr"+sexa(ra)+"#","1");
  const g=sexa(dec).split(":");
  const ok2=await cmd(":Sd"+(dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2]+"#","1");
  if(ok1!=="1"||ok2!=="1")throw new Error("A placa não aceitou as coordenadas.");
}
const ERROS=["","abaixo do horizonte","alto demais","placa em espera","montagem estacionada","já há um movimento","fora dos limites","falha de hardware","já em movimento","erro não especificado"];
/* o Go-To centraliza com plate solve quando a câmera está pronta (ou na simulação), exceto no Sol */
const CHAVE_SOLVE="orion-goto-solve";
try{if(localStorage.getItem(CHAVE_SOLVE)==="0")$<HTMLInputElement>("gotosolve").checked=false;}catch(e){}
$("gotosolve").onchange=()=>{try{localStorage.setItem(CHAVE_SOLVE,$<HTMLInputElement>("gotosolve").checked?"1":"0");}catch(e){}};
const vaiCorrigir=(a:NonNullable<typeof alvo>)=>$<HTMLInputElement>("gotosolve").checked&&a[3]!=="sol"&&(simulando||camera);
/* explica por que o Sol ou a Lua parecem abaixo do horizonte (na simulação a hora é fixa; na placa real, pode ser hora ou local errados) */
async function msgHorizonte(a:Alvo,ra:number,dec:number,h:number){
  const nome=a[3]==="sol"?"O Sol":"A Lua",base=nome+" está abaixo do horizonte agora.";
  if(simulando)return base+" Na simulação a hora sideral é fixa (04:00), por isso isso é esperado; com a placa real a conta usa a hora de verdade.";
  const lat=+campoT("tlat").value,lon=+campoT("tlon").value;
  if(campoT("tlat").value.trim()===""||campoT("tlon").value.trim()===""||!isFinite(lat)||!isFinite(lon))
    return base+" Se não estiver certo, preencha o local na aba Telescópio e clique em Sincronizar (no topo).";
  const H=(lstEsperada(agora(),lon)-ra)*15*Math.PI/180,d=dec*Math.PI/180,l=lat*Math.PI/180;
  const hPC=Math.asin(Math.sin(l)*Math.sin(d)+Math.cos(l)*Math.cos(d)*Math.cos(H))*180/Math.PI;
  if(hPC>=0&&Math.abs(hPC-h)>5)return "A placa acha que "+nome.toLowerCase()+" está a "+h.toFixed(0)+"° (abaixo do horizonte), mas pelo relógio do computador e pelo local que você digitou ele está a "+hPC.toFixed(0)+"°. A placa está com hora ou local diferente: clique em Sincronizar (no topo) e tente de novo.";
  return base;
}
$("ir").onclick=tenta(async()=>{
  if(!alvo)return aviso("Escolha um alvo.");
  const a=alvo,sol=a[3]==="sol",corrige=vaiCorrigir(a);
  if(a[3]){const [ra,dec]=await coordsData(a),h=await altura(ra,dec);if(h<0)return aviso(await msgHorizonte(a,ra,dec,h));}
  const texto=sol?"Apontar para o SOL? A luz do Sol sem filtro causa cegueira e queima a câmera. Só continue com filtro solar certificado no telescópio, na luneta guia e no buscador.":"Apontar para "+a[0]+(corrige?" e corrigir sozinho com plate solve (fotografa, resolve e ajusta)":"")+"? Confira se o caminho está livre.";
  const exige=sol?"Confirmo que o telescópio, a luneta guia e o buscador têm filtro solar certificado, bem fixo, e que estou ao lado do telescópio.":"";
  if(!await confirmar(texto,sol?"Apontar ao Sol":"Apontar",exige))return;
  if(corrige)return centralizarPorFoto(a);
  alvo=a;await guiagem.pararGuiagemSeAtiva();await definirAlvo();
  const r=await cmd(":MS#","1");
  if(r==="0"){await ajustarTaxa(a);rastrearAoChegar=Date.now();}
  aviso(r==="0"?"Indo para "+a[0]+".":"Não foi: "+(ERROS[+r]||r)+".");
});
$("sync").onclick=tenta(async()=>{
  if(!alvo)return aviso("Escolha na lista o objeto que está centralizado.");
  if(alvo[3])return aviso("Para sincronizar, use uma estrela ou objeto fixo da lista (não a Lua nem o Sol).");
  if(!await confirmar(alvo[0]+" está no centro da imagem? O Sync corrige a posição da montagem.","Sincronizar"))return;
  await definirAlvo();await cmd(":CS#","");aviso("Sync enviado.");
});
/* ---------- sincronizar data, hora e local ---------- */
const CHAVE_OESTE="onstepbr:longitude-oeste"; /* "1": a placa espera longitude positiva a oeste (padrão LX200); "0": positiva a leste */
function dms(v:number,casas:number){const t=Math.round(Math.abs(v)*60);return (v<0?"-":"+")+String(Math.floor(t/60)).padStart(casas,"0")+"*"+d2(t%60);}
function hmsParaHoras(t:string){return t.split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);}
/* hora sideral local esperada (horas), com a longitude positiva a leste */
function lstEsperada(t:Date,lonLeste:number){
  const D=t.getTime()/86400000+2440587.5-2451545.0;
  return ((((18.697374558+24.06570982441908*D)+lonLeste/15)%24)+24)%24;
}
function dataHoraDaPlaca(lc:string,lh:string){
  const [mm,dd,aa]=lc.split("/").map(Number),[h,m,s]=lh.split(":").map(Number);
  return new Date(2000+aa,mm-1,dd,h,m,s);
}
const duracao=(s:number)=>s<120?Math.round(s)+" s":s<7200?Math.round(s/60)+" min":Math.round(s/3600)+" h";
/* lê data e hora da placa e compara com o computador (só leitura) */
async function lerRelogio(){
  try{
    const lc=await cmd(":GC#"),lh=await cmd(":GL#"),dif=Math.abs(dataHoraDaPlaca(lc,lh).getTime()-Date.now())/1000;
    const [mm,dd,aa]=lc.split("/");
    $("p-hora").textContent=dd+"/"+mm+"/20"+aa+" "+lh;
    $("p-relogio").textContent=dif<5?"confere com o computador":"difere "+duracao(dif);
    $("sincronizar").classList.toggle("atencao",dif>=5);
  }catch(e){}
}
$("sincronizar").onclick=tenta(async()=>{
  if(!ligado())return aviso("Conecte a placa ou use a simulação.");
  const sLat=campoT("tlat").value.trim(),sLon=campoT("tlon").value.trim(),lat=+sLat,lon=+sLon;
  if(sLat===""||sLon===""||!(Math.abs(lat)<=90)||!(Math.abs(lon)<=180)){
    aba("telescopio");
    return aviso("Preencha a latitude e a longitude do local na aba Telescópio (em graus; sul e oeste são negativos).");
  }
  const previa=new Date(),mp=Math.abs(previa.getTimezoneOffset());
  const fuso="UTC"+(previa.getTimezoneOffset()>0?"−":"+")+d2(Math.floor(mp/60))+(mp%60?":"+d2(mp%60):"");
  if(!await confirmar("Enviar para a placa a data e hora deste computador ("+fuso+") e o local "+num1(lat,4)+"° / "+num1(lon,4)+"°?","Sincronizar"))return;
  aviso("Enviando data, hora e local...");
  const t=new Date(),min=t.getTimezoneOffset(),m=Math.abs(min); /* hora tirada depois da confirmação */
  const r=[await cmd(":SG"+(min<0?"-":"+")+d2(Math.floor(m/60))+":"+d2(m%60)+"#","1"),
    await cmd(":SC"+d2(t.getMonth()+1)+"/"+d2(t.getDate())+"/"+d2(t.getFullYear()%100)+"#","1")];
  await espera(250); /* algumas placas ainda respondem um texto depois do :SC# */
  r.push(await cmd(":SL"+[t.getHours(),t.getMinutes(),t.getSeconds()].map(d2).join(":")+"#","1"));
  if(!r.every(x=>x==="1"))throw new Error("A placa recusou a data, a hora ou o fuso.");
  if((await cmd(":St"+dms(lat,2)+"#","1"))!=="1")throw new Error("A placa recusou a latitude.");
  await espera(250);
  const dif=Math.abs(dataHoraDaPlaca(await cmd(":GC#"),await cmd(":GL#")).getTime()-Date.now())/1000;
  if(dif>10)throw new Error("A placa não guardou a hora certa (diferença de "+duracao(dif)+").");
  let nota="";
  if(simulando){
    await cmd(":Sg"+dms(-lon,3)+"#","1");
  }else{
    /* o sinal da longitude varia entre firmwares: envia, confere a hora sideral e, se não bater, tenta o sinal contrário */
    let oeste=true;try{oeste=localStorage.getItem(CHAVE_OESTE)!=="0";}catch(e){}
    const tentar=async(o:boolean)=>{
      if((await cmd(":Sg"+dms(o?-lon:lon,3)+"#","1"))!=="1")throw new Error("A placa recusou a longitude.");
      await espera(400);
      const l=hmsParaHoras(await cmd(":GS#")),e=lstEsperada(new Date(),lon);let d=Math.abs(l-e);d=Math.min(d,24-d);
      return d*60<1.5; /* diferença em minutos de tempo */
    };
    if(!await tentar(oeste)){
      if(!await tentar(!oeste))throw new Error("A hora sideral da placa não bate com a longitude informada. Confira a longitude, a data e o fuso.");
      oeste=!oeste;nota=" O sinal da longitude foi ajustado sozinho para o que a placa espera.";
    }
    try{localStorage.setItem(CHAVE_OESTE,oeste?"1":"0");}catch(e){}
    const latPlaca=angulo(await cmd(":Gt#"));
    if(Math.abs(latPlaca-lat)>0.03)nota+=" Atenção: a placa guardou latitude "+num1(latPlaca,3)+"°.";
    cena.lat=latPlaca;
  }
  await lerRelogio();atualizarPlaca();
  aviso("Placa sincronizada: "+t.toLocaleString("pt-BR")+", local "+num1(lat,4)+"° / "+num1(lon,4)+"°."+(simulando?" (Simulação: nada foi enviado ao telescópio.)":" Hora sideral confere.")+nota);
});
/* ---------- abas ---------- */
function aba(nome:string){
  ["controle","camera","telescopio","alinhamento","guiagem","clima","conexao"].forEach(n=>$("painel-"+n).style.display=n===nome?"":"none");
  document.querySelector(".dir")!.classList.toggle("larga",nome==="guiagem"||nome==="clima");
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.classList.toggle("on",b.dataset.aba===nome));
}
document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.onclick=()=>aba(b.dataset.aba!));
aba("conexao");
/* ícones do clima (os mesmos desenhos nos widgets e na aba) */
Object.entries({"ic-nuvem":"nuvem","ic-temp":"termometro","ic-gota":"gota","ic-vento":"vento","ic-orv":"orvalho","ic-pres":"pressao","ic-vento2":"vento","ic-nuvem2":"nuvem","ic-atualizar":"atualizar"}).forEach(([id,n])=>{$(id).innerHTML=icone(n).replace(/^<svg[^>]*>|<\/svg>$/g,"");});
iniciarClima({servidor,aba});

/* ---------- apontar, fotografar, resolver, corrigir ---------- */
$("camconectar").onclick=tenta(async()=>{
  $("camnome").textContent="Escolha a câmera na janela do ASCOM (pode abrir atrás do navegador).";
  try{const r=await servidor("/camera/conectar","{}");camera=true;$("camnome").textContent="Conectada: "+r.nome;camNome=r.nome;camInfo=r.info||{};atualizarTelescopio();}
  catch(e){$("camnome").textContent=e.message;}
});
/* distância em graus entre duas posições J2000 */
function distancia(ra1:number,d1:number,ra2:number,d2_:number){
  const c=Math.sin(d1*G)*Math.sin(d2_*G)+Math.cos(d1*G)*Math.cos(d2_*G)*Math.cos((ra1-ra2)*15*G);
  return Math.acos(Math.max(-1,Math.min(1,c)))/G;
}
const passo=(t:string)=>{$("passos").textContent=t;aviso(t);};
function conferirCancelado(){if(cancelado)throw new Error("Sequência interrompida.");}
async function irEEsperar(){
  await guiagem.pararGuiagemSeAtiva();await definirAlvo();conferirCancelado();
  const r=await cmd(":MS#","1");
  if(r!=="0")throw new Error("Não foi: "+(ERROS[+r]||r)+".");
  await ajustarTaxa(alvo!);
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
$("previa-img").onclick=()=>$("previa").classList.toggle("grande");
$("previa-x").onclick=()=>{$("previa").hidden=true;$("previa").classList.remove("grande");};
function previaSimulada(){ /* na simulação não há câmera: desenha um campo de estrelas de mentira */
  const c=document.createElement("canvas");c.width=640;c.height=480;const x=c.getContext("2d")!;
  x.fillStyle="#05080c";x.fillRect(0,0,640,480);
  for(let i=0;i<260;i++){const r=Math.random()**4*2.4+0.4;x.fillStyle="rgba(255,255,255,"+(0.3+Math.random()*0.7)+")";x.beginPath();x.arc(Math.random()*640,Math.random()*480,r,0,7);x.fill();}
  mostrarPrevia(c.toDataURL("image/png"),"Foto simulada · "+new Date().toLocaleTimeString("pt-BR"));
}
/* tira a foto no servidor; enquanto o ASTAP resolve, a imagem já aparece na tela */
async function fotografarEResolver():Promise<{ra:number,dec:number}>{
  let ultima=(await servidor("/camera/previa",JSON.stringify({desde:1e9}))).seq as number;
  const buscar=async()=>{try{const r=await servidor("/camera/previa",JSON.stringify({desde:ultima}));if(r.previa){ultima=r.seq;mostrarPrevia(r.previa,"Última foto · "+new Date().toLocaleTimeString("pt-BR"));}}catch(e){}};
  const t=setInterval(buscar,1000);
  try{return await servidor("/camera/foto",JSON.stringify({segundos:$<HTMLInputElement>("expo").value,focal:focalMm()||""}));}
  finally{clearInterval(t);await buscar();}
}
async function fotoResolvida(volta:number){
  if(simulando){await espera(1500);previaSimulada();const [ra0,dec0]=await j2000(alvo!);return volta===1?{ra:ra0+0.04,dec:dec0-0.3}:{ra:ra0,dec:dec0};}
  return fotografarEResolver();
}
const tolerancia=()=>Math.max(0.5,+$<HTMLInputElement>("tol").value||3)/60; /* graus */
const tentativas=()=>Math.min(8,Math.max(1,Math.round(+$<HTMLInputElement>("tent").value||4)));
const botoesSolve=(desligar:boolean)=>["ir","solveagora"].forEach(id=>$<HTMLButtonElement>(id).disabled=desligar);
const coord=(ra:number,dec:number)=>"AR "+sexa(ra)+", Dec "+(dec<0?"-":"+")+sexa(dec);
/* vai até o alvo, fotografa, resolve com o ASTAP e corrige até ficar dentro da tolerância (é o que o Go-To faz com a câmera pronta) */
async function centralizarPorFoto(destino:NonNullable<typeof alvo>){
  cancelado=false;botoesSolve(true);
  const max=tentativas(),tol=tolerancia();
  try{
    for(let volta=1;volta<=max;volta++){
      alvo=destino;passo("Apontando ("+volta+")...");await irEEsperar();
      passo("Fotografando e resolvendo...");const s=await fotoResolvida(volta);conferirCancelado();
      const erro=distancia(s.ra,s.dec,...await j2000(destino));
      if(erro<tol){passo(destino[0]+" centralizado (erro de "+(erro*60).toFixed(1)+"′)."+(simulando?" Foto simulada.":""));return;}
      if(erro>20)throw new Error("Erro de "+erro.toFixed(0)+"°, grande demais. Confira local, hora e posição inicial.");
      if(volta===max)throw new Error("Não centralizou. Último erro: "+(erro*60).toFixed(1)+"′.");
      passo("Erro de "+(erro*60).toFixed(1)+"′. Corrigindo...");
      alvo=["foto",s.ra,s.dec];await definirAlvo();await cmd(":CS#","");
    }
  }catch(e){passo(e.message);}
  finally{alvo=destino;botoesSolve(false);}
}
/* só fotografar, resolver e sincronizar (não move o telescópio) */
$("solveagora").onclick=tenta(async()=>{
  if(!ligado())return aviso("Conecte a placa ou use a simulação.");
  if(!simulando&&!camera)return aviso("Conecte a câmera.");
  if(simulando&&!alvo)return aviso("Na simulação a foto é fingida: escolha um alvo na aba Início.");
  if(!await confirmar("Fotografar e sincronizar a montagem com a posição da foto? Só confirme se o telescópio está parado.","Sincronizar"))return;
  cancelado=false;botoesSolve(true);
  const anterior=alvo;
  try{
    passo("Fotografando e resolvendo...");const s=await fotoResolvida(2);conferirCancelado();
    passo("Posição da foto (J2000): "+coord(s.ra,s.dec)+". Sincronizando...");
    alvo=["foto",s.ra,s.dec];await definirAlvo();await cmd(":CS#","");
    passo("Montagem sincronizada com a foto ("+coord(s.ra,s.dec)+")."+(simulando?" Foto simulada.":""));
  }catch(e){passo(e.message);}
  finally{alvo=anterior;botoesSolve(false);}
});
$("sair").onclick=tenta(async()=>{
  if(!await confirmar("Fechar o Orion? Será enviado um comando de parar antes de fechar.","Fechar"))return;
  await parar();
  try{await servidor("/sair","{}");}catch(e){}
  document.body.innerHTML='<p style="padding:40px;font:20px Segoe UI,sans-serif">Orion encerrado. Pode fechar esta janela.</p>';
  window.close();
});
/* ao fechar a janela com a placa no USB: tenta mandar parar (no Wi-Fi o servidor já faz isso) */
addEventListener("pagehide",()=>{if(writer)writer.write(new TextEncoder().encode(":Q#"+(temFoco?":FQ#":""))).catch(()=>{});});
$("noite").onclick=()=>document.body.classList.toggle("noite");
/* ---------- telescópio em 3D (x=leste, y=norte, z=cima) ---------- */
const cena={lat:-23.5,alt:23.5,az:180,lado:"N",altaz:false,casa:true,giro:0.9,incl:0.22,zoom:1,a:null as number|null,b:null as number|null};
function angulo(t:string){const p=t.split(/[^0-9]+/).filter(Boolean).map(Number);return (t.trim()[0]==="-"?-1:1)*(p[0]+(p[1]||0)/60+(p[2]||0)/3600);}
const G=Math.PI/180;
type V3=[number,number,number];
const soma=(...v:V3[]):V3=>v.reduce((a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]);
const vz=(v:V3,k:number):V3=>[v[0]*k,v[1]*k,v[2]*k];
const esc=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vet=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const uni=(v:V3)=>vz(v,1/(Math.hypot(...v)||1));

/* ângulos dos dois eixos a partir do que a placa informa */
function eixos(){
  const f=cena.lat*G,al=cena.alt*G,z=cena.az*G;
  if(cena.altaz)return [cena.az,cena.alt];
  if(cena.casa)return [0,0];
  const v:V3=[Math.cos(al)*Math.sin(z),Math.cos(al)*Math.cos(z),Math.sin(al)];
  const N:V3=[0,Math.cos(f),Math.sin(f)],M:V3=[0,-Math.sin(f),Math.cos(f)],O:V3=[-1,0,0];
  const dec=Math.asin(Math.max(-1,Math.min(1,esc(v,N))))/G,H=Math.atan2(esc(v,O),esc(v,M))/G;
  const k=cena.lado==="E"?1:cena.lado==="W"?-1:(H>=0?1:-1);
  let t=H-90*k; t=((t+180)%360+360)%360-180;
  return [t,k*(90-(f<0?-1:1)*dec)];
}

type Face={v:V3[],normal:V3,cor:number[],b:number,z?:number,topo?:boolean};
let faces:Face[]=[];
const PRETO=[30,32,37],GRAFITE=[58,62,69],PRATA=[198,203,208],VERM=[206,46,40];
type Opc={n?:number,b?:number,tampa?:boolean};

/* cilindro (b = brilho metálico de 0 a 1) */
function cilindro(p:V3,q:V3,r:number,cor:number[],{n=28,b=0.4,tampa=true}:Opc={}){
  const e=uni(soma(q,vz(p,-1))),u=uni(vet(e,Math.abs(e[2])<0.9?[0,0,1]:[1,0,0])),w=vet(e,u);
  const anel=(c:V3)=>[...Array(n)].map((_,i)=>soma(c,vz(u,r*Math.cos(i*2*Math.PI/n)),vz(w,r*Math.sin(i*2*Math.PI/n))));
  const A=anel(p),B=anel(q),len=Math.hypot(...soma(q,vz(p,-1))),partes=Math.max(1,Math.ceil(len/0.25));
  const mistura=(a:V3,b2:V3,t:number)=>soma(vz(a,1-t),vz(b2,t));
  for(let i=0;i<n;i++){const j=(i+1)%n,a=(i+0.5)*2*Math.PI/n,normal=soma(vz(u,Math.cos(a)),vz(w,Math.sin(a)));
    for(let s=0;s<partes;s++)faces.push({v:[mistura(A[i],B[i],s/partes),mistura(A[j],B[j],s/partes),mistura(A[j],B[j],(s+1)/partes),mistura(A[i],B[i],(s+1)/partes)],normal,cor,b});}
  if(tampa)faces.push({v:A,normal:vz(e,-1),cor,b},{v:B,normal:e,cor,b});
}

/* cone (ponta da seta) */
function cone(base:V3,ponta:V3,r:number,cor:number[],n=16){
  const e=uni(soma(ponta,vz(base,-1))),u=uni(vet(e,Math.abs(e[2])<0.9?[0,0,1]:[1,0,0])),w=vet(e,u);
  const anel=[...Array(n)].map((_,i)=>soma(base,vz(u,r*Math.cos(i*2*Math.PI/n)),vz(w,r*Math.sin(i*2*Math.PI/n))));
  for(let i=0;i<n;i++){const j=(i+1)%n,a=(i+0.5)*2*Math.PI/n,normal=uni(soma(soma(vz(u,Math.cos(a)),vz(w,Math.sin(a))),vz(e,0.5)));
    faces.push({v:[anel[i],anel[j],ponta],normal,cor,b:0.4});}
  faces.push({v:anel,normal:vz(e,-1),cor,b:0.4});
}
/* seta que mostra para onde o eixo precisa ir; desenhada por cima de tudo */
function seta(o:V3,d:V3,L:number,cor:number[]){
  const n0=faces.length,c=soma(o,vz(d,L*0.68));
  cilindro(o,c,0.03,cor,{n:12,b:0.3});cone(c,soma(o,vz(d,L)),0.085,cor);
  for(let i=n0;i<faces.length;i++)faces[i].topo=true;
  alin.faces=faces.length-n0;
}

/* caixa com eixos ex, ey, ez (perpendiculares) e tamanhos tx, ty, tz */
function caixa(c:V3,ex:V3,ey:V3,ez:V3,tx:number,ty:number,tz:number,cor:number[],b=0.4){
  const k=(sx:number,sy:number,sz:number)=>soma(c,vz(ex,sx*tx/2),vz(ey,sy*ty/2),vz(ez,sz*tz/2));
  const F=(normal:V3,v:V3[])=>faces.push({v,normal,cor,b});
  F(ex,[k(1,-1,-1),k(1,1,-1),k(1,1,1),k(1,-1,1)]);
  F(vz(ex,-1),[k(-1,-1,-1),k(-1,-1,1),k(-1,1,1),k(-1,1,-1)]);
  F(ey,[k(-1,1,-1),k(-1,1,1),k(1,1,1),k(1,1,-1)]);
  F(vz(ey,-1),[k(-1,-1,-1),k(1,-1,-1),k(1,-1,1),k(-1,-1,1)]);
  F(ez,[k(-1,-1,1),k(1,-1,1),k(1,1,1),k(-1,1,1)]);
  F(vz(ez,-1),[k(-1,-1,-1),k(-1,1,-1),k(1,1,-1),k(1,-1,-1)]);
}

/* tubo óptico tipo Ritchey-Chrétien de treliça (T = direção da frente, lado = eixo DEC).
   s = +1: o suporte fica no lado +y do tubo (equatorial); -1: no lado oposto (altazimutal). */
function tubo(c:V3,T:V3,lado:V3,s:number){
  const u=uni(vet(T,lado)),w=vet(T,u),em=(d:number,x=0,y=0)=>soma(c,vz(T,d),vz(u,x),vz(w,y));
  const R=0.28,cs=Math.cos,sn=Math.sin;
  cilindro(em(-0.50),em(0.02),0.265,PRETO,{n:36,b:0.35});            /* corpo */
  cilindro(em(-0.54),em(-0.50),0.285,GRAFITE,{n:36});                /* fundo da célula */
  cilindro(em(0.02),em(0.07),0.29,GRAFITE,{n:36});                   /* flange da treliça */
  [-0.40,-0.16].forEach(d=>cilindro(em(d-0.025),em(d+0.025),0.275,PRATA,{n:36,b:0.9})); /* anéis */
  cilindro(em(-0.64),em(-0.54),0.115,GRAFITE,{n:24});                /* focalizador */
  cilindro(em(-0.67),em(-0.64),0.10,PRATA,{n:24,b:0.9});
  cilindro(em(-0.80),em(-0.67),0.085,VERM,{n:24,b:0.7});             /* câmera */
  for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+Math.PI/4;           /* treliça cruzada */
    cilindro(em(0.07,R*cs(a),R*sn(a)),em(0.78,R*cs(b),R*sn(b)),0.011,GRAFITE,{n:6,b:0.5,tampa:false});
    cilindro(em(0.07,R*cs(b),R*sn(b)),em(0.78,R*cs(a),R*sn(a)),0.011,GRAFITE,{n:6,b:0.5,tampa:false});}
  for(let i=0;i<24;i++){const a=i*Math.PI/12,b=a+Math.PI/12;         /* anel superior */
    cilindro(em(0.78,R*cs(a),R*sn(a)),em(0.78,R*cs(b),R*sn(b)),0.017,PRETO,{n:6,tampa:false});}
  cilindro(em(0.66),em(0.80),0.10,PRETO,{n:28});                     /* espelho secundário */
  cilindro(em(0.80),em(0.815),0.10,GRAFITE,{n:28});
  [90,210,330].forEach(g=>{const a=g*G;
    cilindro(em(0.78,R*cs(a),R*sn(a)),em(0.73,0.10*cs(a),0.10*sn(a)),0.007,GRAFITE,{n:4,tampa:false});});
  const fy=-s*0.37;                                                  /* luneta guia */
  cilindro(em(-0.40,0,fy),em(0.03,0,fy),0.05,PRETO,{n:20,b:0.6});
  cilindro(em(0.0,0,fy),em(0.06,0,fy),0.06,PRATA,{n:20,b:0.9});
  cilindro(em(-0.50,0,fy),em(-0.40,0,fy),0.03,VERM,{n:16,b:0.6});
  [-0.30,-0.10].forEach(d=>{
    cilindro(em(d-0.015,0,fy),em(d+0.015,0,fy),0.062,GRAFITE,{n:20});
    cilindro(em(d,0,-s*0.265),em(d,0,fy),0.018,GRAFITE,{n:8});});
  caixa(em(-0.17,0,s*0.29),T,u,w,0.95,0.10,0.03,PRATA,0.8);          /* barra de encaixe */
}

function montar(a:number,b:number){
  faces=[];
  cilindro([0,0,-1.45],[0,0,-1.41],0.42,GRAFITE,{n:40});             /* coluna */
  cilindro([0,0,-1.41],[0,0,-1.33],0.20,PRETO,{n:36});
  cilindro([0,0,-1.33],[0,0,-0.40],0.115,PRETO,{n:32,b:0.5});
  cilindro([0,0,-0.40],[0,0,-0.30],0.23,GRAFITE,{n:36,b:0.6});
  if(cena.altaz){
    const z=a*G,h=b*G,T:V3=[Math.cos(h)*Math.sin(z),Math.cos(h)*Math.cos(z),Math.sin(h)],d:V3=[Math.cos(z),-Math.sin(z),0];
    cilindro([0,0,-0.30],[0,0,-0.12],0.3,GRAFITE,{n:36});
    cilindro([0,0,-0.12],vz(d,0.4),0.07,PRETO);
    cilindro(vz(d,0.4),soma(vz(d,0.4),[0,0,0.4]),0.07,PRETO);
    cilindro(soma(vz(d,0.42),[0,0,0.4]),soma(vz(d,0.2),[0,0,0.4]),0.09,PRATA,{b:0.9});
    tubo([0,0,0.4],T,d,-1);
    return;
  }
  const f=cena.lat*G,h=f<0?-1:1,N:V3=[0,Math.cos(f),Math.sin(f)],M:V3=[0,-Math.sin(f),Math.cos(f)],O:V3=[-1,0,0];
  const equ=(t:number)=>soma(vz(M,Math.cos(t*G)),vz(O,Math.sin(t*G)));
  const P=vz(N,h),d=equ(a),T=soma(vz(P,Math.cos(b*G)),vz(equ(a+90),Math.sin(b*G)));
  const centro=vz(P,0.2),e2=vet(P,d),ao=(k:number,extra:V3=[0,0,0])=>soma(centro,vz(d,k),extra);
  cilindro([0,0,-0.30],[0,0,-0.02],0.1,PRETO);
  cilindro(vz(P,-0.22),vz(P,0.14),0.14,PRETO,{n:32,b:0.45});         /* eixo de AR */
  cilindro(vz(P,0.14),vz(P,0.17),0.19,PRATA,{n:40,b:0.9});
  cilindro(vz(P,0.17),vz(P,0.22),0.16,GRAFITE,{n:32});
  caixa(soma(vz(P,-0.04),vz(O,-0.23)),O,M,P,0.16,0.20,0.24,GRAFITE); /* motor de AR */
  cilindro(ao(-0.14),ao(0.22),0.12,PRETO,{n:32,b:0.45});             /* eixo de DEC */
  cilindro(ao(0.22),ao(0.25),0.15,PRATA,{n:40,b:0.9});
  caixa(ao(-0.04,vz(e2,0.17)),d,e2,P,0.22,0.12,0.18,GRAFITE);        /* motor de DEC */
  cilindro(ao(-0.14),ao(-0.80),0.025,PRATA,{n:10,b:0.9});            /* contrapeso */
  [[-0.46,-0.58],[-0.60,-0.72]].forEach(([ini,fim])=>cilindro(ao(ini),ao(fim),0.14,PRETO,{n:32,b:0.5}));
  cilindro(ao(-0.80),ao(-0.83),0.045,PRATA,{n:12});
  tubo(ao(0.54),T,d,1);
  alin.faces=0;
  if(alin.ativo&&alin.erro&&Math.hypot(...alin.erro.mover)>0){ /* alinhamento polar: seta na ponta do eixo de AR */
    const e=alin.erro;
    seta(vz(P,0.26),e.mover,0.5+Math.min(0.5,e.total*0.35),e.total<0.05?[80,220,140]:e.total<0.25?[255,190,60]:[255,90,70]);
  }
}

const tela=$<HTMLCanvasElement>("cena");
/* WebGL (telescópio realista); sem WebGL, cai para o desenho simples em 2D */
const sem3d=!!(window as any).__sem3d; /* interruptor dos testes que não tratam do 3D: não desenha nada (nem 3D, nem 2D) */
let r3d:Cena3D|null=null,carregando3d=true,ctx:CanvasRenderingContext2D=document.createElement("canvas").getContext("2d")!;
/* o 3D é montado depois que o logo de carregamento já apareceu (montar o telescópio leva um instante) */
function iniciar3D(){
  setTimeout(()=>{
    if(!sem3d&&webglDisponivel()){try{r3d=criarCena3D(tela);}catch(e){r3d=null;}}
    if(!r3d)ctx=tela.getContext("2d")!;
    (window as any).__3d.modo=r3d?"webgl":"simples";
    carregando3d=false;
  },30);
}
requestAnimationFrame(iniciar3D);
/* some com o logo de carregamento (depois de pelo menos 0,8 s, para não piscar) */
let carregandoVisivel=true;
function fimCarregamento(){
  if(!carregandoVisivel)return;carregandoVisivel=false;
  setTimeout(()=>{const c=$("carregando");c.classList.add("saindo");setTimeout(()=>c.remove(),450);},Math.max(0,800-performance.now()));
}
(window as any).__3d={modo:"carregando",quadros:0,pixels:()=>r3d?r3d.pixelsDesenhados():-1};
let ultimoQuadro=0;
function desenhar(){
  if(carregando3d){requestAnimationFrame(desenhar);return;}
  if(sem3d){fimCarregamento();requestAnimationFrame(desenhar);return;}
  if(r3d){const t=performance.now();if(t-ultimoQuadro<33){requestAnimationFrame(desenhar);return;}ultimoQuadro=t;} /* o 3D realista não precisa de 60 quadros por segundo: 30 já é fluido e poupa a placa de vídeo */
  const [a,b]=eixos();
  if(cena.a===null){cena.a=a;cena.b=b;}
  let da=a-cena.a; if(cena.altaz)da=((da%360)+540)%360-180;
  cena.a+=da*0.08; cena.b!+=(b-cena.b!)*0.08;
  if(r3d){
    const e=alin.ativo?alin.erro:null;
    r3d.render({lat:cena.lat,a:cena.a,b:cena.b!,altaz:cena.altaz,giro:cena.giro,incl:cena.incl,zoom:cena.zoom,noite:document.body.classList.contains("noite"),
      seta:e&&Math.hypot(...e.mover)>0?{mover:e.mover,total:e.total}:null});
    alin.faces=r3d.facesSeta();(window as any).__3d.quadros++;fimCarregamento();
    requestAnimationFrame(desenhar);return;
  }
  montar(cena.a,cena.b!);
  const L=tela.clientWidth,A=tela.clientHeight,dpr=devicePixelRatio||1;
  if(tela.width!==Math.round(L*dpr)||tela.height!==Math.round(A*dpr)){tela.width=L*dpr;tela.height=A*dpr;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,L,A);
  const g=cena.giro,i=cena.incl;
  /* câmera: dir = direita, cima, frente (do objeto para o observador) */
  const frente:V3=[Math.cos(i)*Math.sin(g),Math.cos(i)*Math.cos(g),Math.sin(i)],dir:V3=[-Math.cos(g),Math.sin(g),0],cima=vet(frente,dir);
  const escala=Math.min(L/2.7,A/3.1),noite=document.body.classList.contains("noite");
  const luz=uni(soma(frente,[0,0,1.2],vz(dir,-0.6))),meio=uni(soma(luz,frente)),luz2=uni(soma(vz(frente,-0.6),[0,0,-0.8],vz(dir,0.7)));
  const cx=L>980?L*0.47:L/2;
  const ponto=(p:V3):[number,number]=>[cx+esc(p,dir)*escala,A*0.47-(esc(p,cima)+0.05)*escala];
  for(let k=0;k<14;k++){                                              /* sombra no chão */
    ctx.fillStyle="rgba(0,0,0,0.035)";ctx.beginPath();
    for(let j=0;j<40;j++){const t=j*Math.PI/20,r=1.1-k*0.06,q=ponto([r*Math.cos(t),r*Math.sin(t),-1.455]);ctx[j?"lineTo":"moveTo"](q[0],q[1]);}
    ctx.fill();}
  faces.forEach(f=>f.z=f.v.reduce((s,p)=>s+esc(p,frente),0)/f.v.length);
  faces.sort((x,y)=>(+!!x.topo)-(+!!y.topo)||x.z!-y.z!).forEach(f=>{
    const dif=Math.max(0,esc(f.normal,luz)),fill=Math.max(0,esc(f.normal,luz2)),esp=f.b*Math.pow(Math.max(0,esc(f.normal,meio)),28);
    const k=0.28+0.8*dif+0.18*fill;
    let c=f.cor.map(v=>Math.min(255,v*k+255*esp)|0); if(noite)c=[(c[0]+c[1]+c[2])/3|0,0,0];
    ctx.fillStyle=ctx.strokeStyle="rgb("+c+")";ctx.lineWidth=0.7;
    ctx.beginPath();f.v.forEach((p,n)=>ctx[n?"lineTo":"moveTo"](...ponto(p)));ctx.closePath();ctx.fill();ctx.stroke();
  });
  ctx.fillStyle=noite?"#b0453a":"#9cc3bd";ctx.font="bold 14px Segoe UI,sans-serif";ctx.textAlign="center";
  ([["N",[0,1,0]],["S",[0,-1,0]],["L",[1,0,0]],["O",[-1,0,0]]] as [string,V3][]).forEach(([t,v])=>ctx.fillText(t,...ponto(soma(vz(v,0.85),[0,0,-1.45]))));
  fimCarregamento();requestAnimationFrame(desenhar);
}
let arr:[number,number]|null=null;
tela.addEventListener("pointerdown",e=>{arr=[e.clientX,e.clientY];tela.setPointerCapture(e.pointerId);});
tela.addEventListener("pointermove",e=>{if(!arr)return;cena.giro+=(e.clientX-arr[0])*0.008;cena.incl=Math.max(-0.1,Math.min(1.3,cena.incl+(e.clientY-arr[1])*0.006));arr=[e.clientX,e.clientY];});
["pointerup","pointercancel"].forEach(n=>tela.addEventListener(n,()=>arr=null));
tela.addEventListener("wheel",e=>{e.preventDefault();cena.zoom=Math.max(0.6,Math.min(3.2,cena.zoom*(e.deltaY<0?1.1:1/1.1)));},{passive:false}); /* roda do mouse: aproxima e afasta */

/* ---------- aba Telescópio ---------- */
type InfoCamera={resX?:number,resY?:number,pixX?:number,pixY?:number,maxBin?:number,tipo?:number,descricao?:string};
let camInfo:InfoCamera|null=null,camNome="";
const CHAVE="onstepbr:equipamento";
const TIPOS_SENSOR=["Monocromática","Colorida","Colorida (RGGB)","Colorida (CMYG)","Colorida (CMYG2)","Colorida (LRGB)"];
const campoT=(id:string)=>$<HTMLInputElement>(id);
function focalMm(){return +campoT("tfocal").value||0;}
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
const num1=(v:number,c=1)=>v.toFixed(c).replace(".",",");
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
function atualizarPlaca(){
  const on=!!ligado();
  $("p-fw").textContent=on&&placa.nome?placa.nome:"—";
  $("p-lat").textContent=on?num1(cena.lat,2)+"°":"—";
  $("p-montagem").textContent=on?(cena.altaz?"Altazimutal":"Equatorial"):"—";
  if(!on)$("unpark").hidden=true;
  if(!on){$("p-hora").textContent="—";$("p-relogio").textContent="—";$("sincronizar").classList.remove("atencao");}
}
["tnome","tabertura","tfocal","tlat","tlon"].forEach(id=>campoT(id).addEventListener("input",()=>{salvarTelescopio();atualizarTelescopio();}));
$("tmontagem").addEventListener("change",()=>{salvarTelescopio();montagemEscolhida();});
carregarTelescopio();atualizarTelescopio();atualizarPlaca();montagemEscolhida();
/* ---------- alinhamento polar de 3 pontos ---------- */
const mod24=(x:number)=>((x%24)+24)%24;
const dif12=(x:number)=>(((x+12)%24)+24)%24-12;
const passoAl=(t:string)=>{$("alstatus").textContent=t;aviso(t);};
/* AR da placa: "HH:MM:SS" ou "HH:MM.T" */
function lerRA(t:string){
  const m=t.match(/^(\d+):(\d+)(?:([:.])(\d+))?/);if(!m)throw new Error("Resposta inesperada da placa: "+t);
  return +m[1]+(+m[2]+(m[3]===":"?+m[4]/60:m[3]==="."?+m[4]/10:0))/60;
}
async function lerRADec():Promise<[number,number]>{return [lerRA(await cmd(":GR#")),angulo(await cmd(":GD#"))];}
/* na simulação a "foto" vem de uma montagem desalinhada (window.__simErro: giro da base em azimute e altura, em graus) */
async function fotoSimAlinhamento():Promise<{ra:number,dec:number}>{
  const lst=await lstHoras(),al=sim.alt*G,az=sim.az*G;
  const m:V3=[Math.cos(al)*Math.sin(az),Math.cos(al)*Math.cos(az),Math.sin(al)];
  const e=(window as any).__simErro||{az:0.5,alt:0.3};
  const d=Al.deEnu(Al.rodrigues(Al.rodrigues(m,[0,0,1],e.az*G),[1,0,0],e.alt*G),lst,cena.lat);
  const [ra,dec]=aJ2000(d.ra,d.dec);return {ra,dec};
}
/* uma foto resolvida: onde o telescópio estava apontando (ENU) e o ângulo horário que a placa informava */
async function capturarAlinhamento(){
  const lst1=await lstHoras(),[raM]=await lerRADec();
  const sol:{ra:number,dec:number}=simulando?(await espera(500),previaSimulada(),await fotoSimAlinhamento()):await fotografarEResolver();
  conferirCancelado();
  let lst2=await lstHoras();if(lst2-lst1>12)lst2-=24;if(lst1-lst2>12)lst2+=24; /* virada da hora sideral */
  const lst=mod24((lst1+lst2)/2),[rd,dd]=hoje(sol.ra,sol.dec);
  return {s:Al.enu(rd,dd,lst,cena.lat),ha:dif12(lst-raM)};
}
async function irRADec(ra:number,dec:number){
  await guiagem.pararGuiagemSeAtiva();
  const ok1=await cmd(":Sr"+sexa(mod24(ra))+"#","1"),g=sexa(dec).split(":");
  const ok2=await cmd(":Sd"+(dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2]+"#","1");
  if(ok1!=="1"||ok2!=="1")throw new Error("A placa não aceitou as coordenadas.");
  conferirCancelado();
  const r=await cmd(":MS#","1");
  if(r!=="0")throw new Error("Não foi: "+(ERROS[+r]||r)+".");
  const fim=Date.now()+240000;
  do{await espera(1000);conferirCancelado();if(Date.now()>fim){await parar();throw new Error("O movimento demorou demais.");}}
  while(!(await cmd(":GU#")).includes("N"));
  await espera(3000);conferirCancelado(); /* assentar */
  await garantirRastreio();
}
function mostrarErroAlinhamento(e:Al.ErroPolar,residuo:number){
  alin.erro=e;
  const l=-e.leste,c=-e.cima; /* quanto o eixo precisa andar */
  $("al-total").textContent=num1(e.total,2)+"° ("+num1(e.total*60,1)+"′)";
  $("al-az").textContent=Math.abs(l)<0.005?"certo":"mova o eixo "+num1(Math.abs(l),2)+"° para o "+(l>0?"LESTE":"OESTE");
  $("al-alt").textContent=Math.abs(c)<0.005?"certo":(c>0?"levante":"abaixe")+" o eixo "+num1(Math.abs(c),2)+"°";
  $("al-hora").textContent=new Date().toLocaleTimeString("pt-BR")+(residuo>0.1?" (foto inconsistente)":"");
  $("al-total").className=e.total<0.05?"al-ok":e.total<0.25?"al-medio":"al-ruim";
}
$("alconcluir").onclick=()=>{alin.ativo=false;};
$("aliniciar").onclick=tenta(async()=>{
  if(alin.ativo)return;
  if(!ligado())return passoAl("Conecte a placa ou use a simulação.");
  if(!simulando&&!camera)return passoAl("Conecte a câmera (aba Câmera).");
  if(cena.altaz)return passoAl("O alinhamento polar só vale para montagem equatorial.");
  if(!rastreando){await garantirRastreio();await espera(1500);} /* o alinhamento precisa de rastreio: o app liga sozinho */
  if(!(await cmd(":GU#")).includes("N"))return passoAl("Espere o telescópio parar de se mover antes de começar.");
  const passoGraus=Math.min(45,Math.max(15,+campoT("alpasso").value||30)),lat=cena.lat;
  const lst0=await lstHoras(),[ra0,dec0]=await lerRADec(),ha0=dif12(lst0-ra0)*15;
  if(Math.abs(dec0)>70)return passoAl("Aponte longe do polo (declinação entre -70° e +70°) antes de começar.");
  let sentido=0; /* +1: para o oeste (AR diminui); -1: para o leste */
  if(ha0+2*passoGraus<=5)sentido=1;else if(ha0-2*passoGraus>=-90)sentido=-1;
  else return passoAl("Antes, mova o telescópio (setas ou um alvo) para perto do meridiano, do lado leste: precisa de "+2*passoGraus+"° livres em AR sem passar do meridiano.");
  const ras=[0,1,2].map(k=>mod24(ra0-sentido*k*passoGraus/15));
  for(const ra of ras)if(await altura(ra,dec0)<20)return passoAl("Um dos 3 pontos ficaria abaixo de 20° de altura. Escolha uma região mais alta do céu.");
  if(Math.abs(Al.enu(ras[2],dec0,lst0,lat)[1])<0.15)return passoAl("O último ponto ficaria perto do zênite (ou direto a leste/oeste), onde a foto não mostra o ajuste. Aponte mais para o norte/sul, mais perto do meridiano.");
  if(!await confirmar("O telescópio vai girar "+passoGraus+"° em AR para o "+(sentido>0?"oeste":"leste")+", duas vezes, parando para fotografar em 3 pontos. Depois o app continua fotografando sem mover. Confira cabos, tripé e contrapeso. O botão Parar interrompe tudo.","Iniciar","Estou ao lado do telescópio e o caminho está livre."))return;
  cancelado=false;alin.ativo=true;alin.erro=null;alin.ref=null;
  $<HTMLButtonElement>("aliniciar").disabled=true;$<HTMLButtonElement>("alconcluir").disabled=false;
  const pts:{s:V3,ha:number}[]=[];
  try{
    for(let k=0;k<3;k++){
      if(k>0){passoAl("Ponto "+(k+1)+" de 3: girando "+passoGraus+"° em AR...");await irRADec(ras[k],dec0);}
      passoAl("Ponto "+(k+1)+" de 3: fotografando e resolvendo...");
      pts.push(await capturarAlinhamento());
    }
    const e=Al.eixoPor3Pontos(pts[0].s,pts[1].s,pts[2].s,lat);
    if(!e)throw new Error("As 3 fotos resolveram na mesma posição. Confira o rastreio e se o telescópio realmente se moveu.");
    if(e.separacaoMin<8)throw new Error("Os pontos ficaram muito próximos ("+num1(e.separacaoMin,1)+"°). Aumente o passo ou aponte mais perto do equador celeste.");
    alin.ref={s:pts[2].s,ha:pts[2].ha,eixo:e.eixo};
    mostrarErroAlinhamento(Al.erroDoEixo(Al.eixoFisico(e.eixo,lat),lat),0);
    passoAl("Medido. Ajuste os parafusos de azimute e altura: o app fotografa sem parar e atualiza o erro. Clique em Concluir quando terminar.");
    while(alin.ativo){
      const c=await capturarAlinhamento();
      if(!alin.ativo)break;
      const r=Al.ajustarComUmaFoto(alin.ref,c.s,c.ha);
      if(!r){passoAl("Não deu para medir deste ponto do céu. Aponte mais para o norte/sul, longe do zênite.");break;}
      mostrarErroAlinhamento(Al.erroDoEixo(Al.eixoFisico(r.eixo,lat),lat),r.residuo);
    }
    const ultimo=alin.erro as Al.ErroPolar|null; /* mudou dentro do laço; o TypeScript não enxerga */
    if(ultimo)passoAl("Alinhamento encerrado. Último erro: "+num1(ultimo.total*60,1)+"′.");
  }catch(e){passoAl(e.message);}
  finally{alin.ativo=false;$<HTMLButtonElement>("aliniciar").disabled=false;$<HTMLButtonElement>("alconcluir").disabled=true;}
});
const guiagem=iniciarGuiagem({servidor,confirmar:(t,r,e)=>confirmar(t,r,e),aviso});
iniciarAlcaLateral();
iniciarLayout({confirmar:(t,r)=>confirmar(t,r),perguntarNome,aviso});
desenhar();
