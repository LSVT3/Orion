const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
type Alvo=[string,number,number];
const ALVOS:Alvo[]=[["Plêiades",3.7833,24.117],["M42",5.588,-5.39],["M41",6.767,-20.75],["M33",1.564,30.66],["Sirius",6.7525,-16.716],["Canopus",6.399,-52.696],["Rigel",5.242,-8.202],["Achernar",1.6286,-57.237],["Carina",10.752,-59.87],["47 Tucanae",0.401,-72.08],["Ômega Centauri",13.4465,-47.48]];
let cancelado=false,camera=false,wifi=false,buf="",simulando=false,fila:Promise<unknown>=Promise.resolve(),temFoco=false,rastreando=false,lendo=false;
let solucao:{ra:number,dec:number}|null=null,port:SerialPort|null=null,reader:ReadableStreamDefaultReader<Uint8Array>|null=null,writer:WritableStreamDefaultWriter<Uint8Array>|null=null,alvo:Alvo|null=null;
const sim={ra:0,dec:0,alvo:null as [number,number]|null,casa:true,alt:23.5,az:180,est:"Parado",track:false,park:false,move:null as string|null,foco:0,fm:0};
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
  cancelado=true;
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
  if(k==="GU")return (sim.track?"":"n")+(sim.est==="Parado"?"N":"")+(sim.park?"P":"p")+(sim.casa?"H":"")+(sim.est==="Indo ao home"?"h":"");
  if(k==="Fa")return "1";
  if(k==="FG")return String(Math.round(sim.foco));
  if(k==="Gm")return sim.casa?"N":(((sim.az%360)+360)%360<180?"W":"E");
  if(k.startsWith("Sr"))sim.ra=k.slice(2).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  if(k.startsWith("Sd")){const g=k.slice(2).match(/([+-])(\d+)\D(\d+)/);sim.dec=(g![1]==="-"?-1:1)*(+g![2]+(g![3] as any)/60);}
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
    sim.alvo=[h/R,(z/R+360)%360];sim.casa=false;sim.est="Indo ao alvo";sim.track=true;return "0";}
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
  $("modo").textContent=(simulando?"Simulação: ":"Conectado: ")+nome;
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
setInterval(async()=>{
  if(lendo||!ligado())return; lendo=true;
  try{
    $("alt").textContent=graus(await cmd(":GA#"));
    $("az").textContent=graus(await cmd(":GZ#"));
    const u=await cmd(":GU#");
    cena.alt=angulo(await cmd(":GA#"));cena.az=angulo(await cmd(":GZ#"));
    cena.lado=await cmd(":Gm#");cena.altaz=u.includes("A");cena.casa=u.includes("H");
    rastreando=!u.includes("n");
    $("estado").textContent=u.includes("h")?"Indo ao home":u.includes("I")?"Estacionando":!u.includes("N")?"Indo ao alvo":u.includes("P")?"Estacionado":rastreando?"Rastreando":"Parado";
    $("track").classList.toggle("on",rastreando);
    if(temFoco)$("foco").textContent=(await cmd(":FG#"))+" µm";
  }catch(e){aviso(e.message);}
  lendo=false;
},1000);

/* ---------- botões ---------- */
const tenta=(f:()=>Promise<unknown>)=>async()=>{try{await f();}catch(e){aviso(e.message);}};
const conferir=(r:string,ok:string)=>aviso(r==="1"?ok:"A placa recusou o comando.");
$("parar").onclick=parar;
$("home").onclick=tenta(async()=>{if(confirm("Mover para o home?")){await cmd(":hC#","");aviso("Home solicitado.");}});
$("park").onclick=tenta(async()=>{if(confirm("Estacionar o telescópio?"))conferir(await cmd(":hP#","1"),"Estacionando.");});
$("unpark").onclick=tenta(async()=>conferir(await cmd(":hR#","1"),"Montagem liberada."));
$("track").onclick=tenta(async()=>conferir(await cmd(rastreando?":Td#":":Te#","1"),"Rastreio alterado."));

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
  segurar(b,async()=>{cmd(":R"+$<HTMLSelectElement>("vel").value+"#","");await cmd(":M"+d+"#","");},()=>cmd(":Q"+d+"#",""));});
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
async function altura(ra:number,dec:number){
  const lst=(await cmd(":GS#")).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  const t=(await cmd(":Gt#")).match(/([+-]?)(\d+)\D(\d+)/);
  const lat=(t![1]==="-"?-1:1)*(+t![2]+(t![3] as any)/60)*Math.PI/180, H=(lst-ra)*15*Math.PI/180, d=dec*Math.PI/180;
  return Math.asin(Math.sin(lat)*Math.sin(d)+Math.cos(lat)*Math.cos(d)*Math.cos(H))*180/Math.PI;
}
ALVOS.forEach(a=>{
  const b=document.createElement("button");b.textContent=a[0];
  b.onclick=tenta(async()=>{
    if($<HTMLButtonElement>("auto").disabled)return aviso("Espere a sequência terminar ou aperte Parar.");
    alvo=a;[...$("alvos").children].forEach(x=>x.classList.toggle("on",x===b));
    $("alvonome").textContent=a[0];
    if(!ligado()){$("alvoinfo").textContent="Conecte para ver a altura";return;}
    const h=await altura(...hoje(a[1],a[2]));
    $("alvoinfo").textContent=Math.round(h)+"° de altura"+(h<10?" (baixo demais agora)":"");
  });
  $("alvos").appendChild(b);
});
async function definirAlvo(){
  const [ra,dec]=hoje(alvo![1],alvo![2]);
  const ok1=await cmd(":Sr"+sexa(ra)+"#","1");
  const g=sexa(dec).split(":");
  const ok2=await cmd(":Sd"+(dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2]+"#","1");
  if(ok1!=="1"||ok2!=="1")throw new Error("A placa não aceitou as coordenadas.");
}
const ERROS=["","abaixo do horizonte","alto demais","placa em espera","montagem estacionada","já há um movimento","fora dos limites","falha de hardware","já em movimento","erro não especificado"];
$("ir").onclick=tenta(async()=>{
  if(!alvo)return aviso("Escolha um alvo.");
  if(!confirm("Apontar para "+alvo[0]+"? Confira se o caminho está livre."))return;
  await definirAlvo();
  const r=await cmd(":MS#","1");
  aviso(r==="0"?"Indo para "+alvo[0]+".":"Não foi: "+(ERROS[+r]||r)+".");
});
$("sync").onclick=tenta(async()=>{
  if(!alvo)return aviso("Escolha na lista o objeto que está centralizado.");
  if(!confirm(alvo[0]+" está no centro da imagem? O Sync corrige a posição da montagem."))return;
  await definirAlvo();await cmd(":CS#","");aviso("Sync enviado.");
});
$("hora").onclick=tenta(async()=>{
  if(!confirm("Enviar data, hora e fuso deste computador para a placa?"))return;
  const n=new Date(), min=n.getTimezoneOffset(), m=Math.abs(min);
  const r=[await cmd(":SG"+(min<0?"-":"+")+d2(Math.floor(m/60))+":"+d2(m%60)+"#","1"),
    await cmd(":SC"+d2(n.getMonth()+1)+"/"+d2(n.getDate())+"/"+d2(n.getFullYear()%100)+"#","1"),
    await cmd(":SL"+[n.getHours(),n.getMinutes(),n.getSeconds()].map(d2).join(":")+"#","1")];
  aviso(r.every(x=>x==="1")?"Data e hora enviadas. O local (latitude e longitude) não é alterado.":"A placa recusou a data ou a hora.");
});
$("resolver").onclick=tenta(async()=>{
  const f=$<HTMLInputElement>("foto").files![0];
  if(!f)return aviso("Escolha uma foto.");
  solucao=null;$<HTMLButtonElement>("syncfoto").disabled=true;$<HTMLButtonElement>("resolver").disabled=true;$("solve").textContent="Resolvendo...";
  try{
    const s=await servidor("/solve?ext="+encodeURIComponent(f.name.slice(f.name.lastIndexOf("."))),f);
    solucao=s;$<HTMLButtonElement>("syncfoto").disabled=false;
    $("solve").textContent="Centro da foto (J2000): AR "+sexa(s.ra)+", Dec "+(s.dec<0?"-":"+")+sexa(s.dec);
  }catch(e){$("solve").textContent=e.message;}
  finally{$<HTMLButtonElement>("resolver").disabled=false;}
});
$("syncfoto").onclick=tenta(async()=>{
  if(!ligado())return aviso("Conecte a placa primeiro.");
  if(!solucao||!confirm("Sincronizar? Só confirme se o telescópio não se moveu desde a foto."))return;
  const anterior=alvo;alvo=["foto",solucao.ra,solucao.dec];
  try{await definirAlvo();await cmd(":CS#","");aviso("Sync enviado.");}finally{alvo=anterior;}
});
/* ---------- abas ---------- */
function aba(nome:string){
  document.querySelectorAll<HTMLElement>("main > section").forEach(s=>{if(s.id!=="vista")s.style.display=s.classList.contains("aba-camera")===(nome==="camera")?"":"none";});
  document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.classList.toggle("on",b.dataset.aba===nome));
}
document.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach(b=>b.onclick=()=>aba(b.dataset.aba!));
aba("controle");

/* ---------- apontar, fotografar, resolver, corrigir ---------- */
$("camconectar").onclick=tenta(async()=>{
  $("camnome").textContent="Escolha a câmera na janela do ASCOM (pode abrir atrás do navegador).";
  try{const r=await servidor("/camera/conectar","{}");camera=true;$("camnome").textContent="Conectada: "+r.nome;}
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
  await definirAlvo();conferirCancelado();
  const r=await cmd(":MS#","1");
  if(r!=="0")throw new Error("Não foi: "+(ERROS[+r]||r)+".");
  const fim=Date.now()+240000;
  do{await espera(1000);conferirCancelado();if(Date.now()>fim){await parar();throw new Error("O movimento demorou demais.");}}
  while(!(await cmd(":GU#")).includes("N"));
  await espera(3000);conferirCancelado(); /* assentar */
}
async function fotoResolvida(volta:number){
  if(simulando){await espera(1500);return volta===1?{ra:alvo![1]+0.04,dec:alvo![2]-0.3}:{ra:alvo![1],dec:alvo![2]};}
  return servidor("/camera/foto",JSON.stringify({segundos:$<HTMLInputElement>("expo").value,focal:$<HTMLInputElement>("focal").value}));
}
$("auto").onclick=tenta(async()=>{
  if(!ligado())return aviso("Conecte a placa ou use a simulação.");
  if(!alvo)return aviso("Escolha um alvo na aba Controle.");
  if(!simulando&&!camera)return aviso("Conecte a câmera.");
  if(!confirm("Apontar para "+alvo[0]+" e corrigir sozinho? Confira se o caminho está livre."))return;
  cancelado=false;$<HTMLButtonElement>("auto").disabled=true;
  const destino=alvo;
  try{
    for(let volta=1;volta<=4;volta++){
      alvo=destino;passo("Apontando ("+volta+")...");await irEEsperar();
      passo("Fotografando e resolvendo...");const s=await fotoResolvida(volta);conferirCancelado();
      const erro=distancia(s.ra,s.dec,destino[1],destino[2]);
      if(erro<0.05){passo(destino[0]+" centralizado (erro de "+(erro*60).toFixed(1)+"′)."+(simulando?" Foto simulada.":""));return;}
      if(erro>20)throw new Error("Erro de "+erro.toFixed(0)+"°, grande demais. Confira local, hora e posição inicial.");
      if(volta===4)throw new Error("Não centralizou. Último erro: "+(erro*60).toFixed(1)+"′.");
      passo("Erro de "+(erro*60).toFixed(1)+"′. Corrigindo...");
      alvo=["foto",s.ra,s.dec];await definirAlvo();await cmd(":CS#","");
    }
  }catch(e){passo(e.message);}
  finally{alvo=destino;$<HTMLButtonElement>("auto").disabled=false;}
});
$("noite").onclick=()=>document.body.classList.toggle("noite");
/* ---------- telescópio em 3D (x=leste, y=norte, z=cima) ---------- */
const cena={lat:-23.5,alt:23.5,az:180,lado:"N",altaz:false,casa:true,giro:0.9,incl:0.22,a:null as number|null,b:null as number|null};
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

type Face={v:V3[],normal:V3,cor:number[],z?:number};
let faces:Face[]=[];
function cilindro(p:V3,q:V3,r:number,cor:number[],n=14){
  const e=uni(soma(q,vz(p,-1))),u=uni(vet(e,Math.abs(e[2])<0.9?[0,0,1]:[1,0,0])),w=vet(e,u);
  const anel=(c:V3)=>[...Array(n)].map((_,i)=>soma(c,vz(u,r*Math.cos(i*2*Math.PI/n)),vz(w,r*Math.sin(i*2*Math.PI/n))));
  const A=anel(p),B=anel(q),len=Math.hypot(...soma(q,vz(p,-1))),partes=Math.ceil(len/0.3);
  const mistura=(a:V3,b:V3,t:number)=>soma(vz(a,1-t),vz(b,t));
  for(let i=0;i<n;i++){const j=(i+1)%n,a=(i+0.5)*2*Math.PI/n,normal=soma(vz(u,Math.cos(a)),vz(w,Math.sin(a)));
    for(let s=0;s<partes;s++)faces.push({v:[mistura(A[i],B[i],s/partes),mistura(A[j],B[j],s/partes),mistura(A[j],B[j],(s+1)/partes),mistura(A[i],B[i],(s+1)/partes)],normal,cor});}
  faces.push({v:A,normal:vz(e,-1),cor},{v:B,normal:e,cor});
}

function tubo(c:V3,T:V3,lado:V3){
  const u=uni(vet(T,lado)),w=vet(T,u),em=(d:number,x=0,y=0)=>soma(c,vz(T,d),vz(u,x),vz(w,y));
  cilindro(em(-0.55),em(-0.05),0.27,[52,58,66],20);          /* corpo traseiro */
  cilindro(em(-0.72),em(-0.55),0.09,[190,50,45]);            /* câmera */
  cilindro(em(-0.07),em(0.01),0.29,[150,158,165],20);
  for(let i=0;i<8;i++){const a=i*Math.PI/4,b=a+(i%2?-1:1)*Math.PI/4;
    cilindro(em(0,0.27*Math.cos(a),0.27*Math.sin(a)),em(0.65,0.27*Math.cos(b),0.27*Math.sin(b)),0.012,[175,182,190],6);}
  for(let i=0;i<20;i++){const a=i*Math.PI/10,b=a+Math.PI/10;
    cilindro(em(0.65,0.27*Math.cos(a),0.27*Math.sin(a)),em(0.65,0.27*Math.cos(b),0.27*Math.sin(b)),0.03,[60,66,74],6);}
  cilindro(em(0.58),em(0.68),0.07,[40,44,50]);               /* secundário */
  cilindro(em(-0.45,0,0.36),em(0.05,0,0.36),0.065,[40,44,50]); /* luneta guia */
  cilindro(em(-0.52,0,0.36),em(-0.45,0,0.36),0.045,[190,50,45]);
}

function montar(a:number,b:number){
  faces=[];
  cilindro([0,0,-1.45],[0,0,-1.38],0.38,[70,76,84],20);
  cilindro([0,0,-1.38],[0,0,-0.38],0.11,[60,66,74]);
  cilindro([0,0,-0.38],[0,0,-0.28],0.22,[150,158,165],18);
  if(cena.altaz){
    const z=a*G,h=b*G,T:V3=[Math.cos(h)*Math.sin(z),Math.cos(h)*Math.cos(z),Math.sin(h)],d:V3=[Math.cos(z),-Math.sin(z),0];
    cilindro([0,0,-0.28],[0,0,-0.12],0.3,[60,66,74]);
    cilindro([0,0,-0.12],vz(d,0.4),0.07,[60,66,74]);
    cilindro(vz(d,0.4),soma(vz(d,0.4),[0,0,0.4]),0.07,[60,66,74]);
    cilindro(soma(vz(d,0.42),[0,0,0.4]),soma(vz(d,0.2),[0,0,0.4]),0.09,[150,158,165]);
    tubo([0,0,0.4],T,d);
    return;
  }
  const f=cena.lat*G,h=f<0?-1:1,N:V3=[0,Math.cos(f),Math.sin(f)],M:V3=[0,-Math.sin(f),Math.cos(f)],O:V3=[-1,0,0];
  const equ=(t:number)=>soma(vz(M,Math.cos(t*G)),vz(O,Math.sin(t*G)));
  const P=vz(N,h),d=equ(a),T=soma(vz(P,Math.cos(b*G)),vz(equ(a+90),Math.sin(b*G)));
  const centro=vz(P,0.2);
  cilindro([0,0,-0.28],[0,0,-0.02],0.1,[60,66,74]);
  cilindro(vz(P,-0.22),vz(P,0.14),0.14,[60,66,74]);           /* eixo de AR */
  cilindro(vz(P,0.14),vz(P,0.2),0.17,[150,158,165],18);
  cilindro(soma(centro,vz(d,-0.14)),soma(centro,vz(d,0.22)),0.12,[75,82,90]); /* eixo de DEC */
  cilindro(soma(centro,vz(d,-0.14)),soma(centro,vz(d,-0.75)),0.025,[200,205,210],8);
  cilindro(soma(centro,vz(d,-0.56)),soma(centro,vz(d,-0.68)),0.14,[45,50,58],18); /* contrapeso */
  tubo(soma(centro,vz(d,0.54)),T,d);
}

const tela=$<HTMLCanvasElement>("cena"),ctx=tela.getContext("2d")!;
function desenhar(){
  const [a,b]=eixos();
  if(cena.a===null){cena.a=a;cena.b=b;}
  let da=a-cena.a; if(cena.altaz)da=((da%360)+540)%360-180;
  cena.a+=da*0.08; cena.b!+=(b-cena.b!)*0.08;
  montar(cena.a,cena.b!);
  const L=tela.clientWidth,A=tela.clientHeight,dpr=devicePixelRatio||1;
  if(tela.width!==Math.round(L*dpr)||tela.height!==Math.round(A*dpr)){tela.width=L*dpr;tela.height=A*dpr;}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,L,A);
  const g=cena.giro,i=cena.incl;
  /* câmera: dir = direita, cima, frente (do objeto para o observador) */
  const frente:V3=[Math.cos(i)*Math.sin(g),Math.cos(i)*Math.cos(g),Math.sin(i)],dir:V3=[-Math.cos(g),Math.sin(g),0],cima=vet(frente,dir);
  const escala=Math.min(L/2.6,A/2.95),noite=document.body.classList.contains("noite"),luz=uni(soma(frente,[0,0,1.2],vz(dir,-0.6)));
  const ponto=(p:V3):[number,number]=>[L/2+esc(p,dir)*escala,A/2-(esc(p,cima)+0.2)*escala];
  faces.forEach(f=>f.z=f.v.reduce((s,p)=>s+esc(p,frente),0)/f.v.length);
  faces.sort((x,y)=>x.z!-y.z!).forEach(f=>{
    const k=0.45+0.75*Math.max(0,esc(f.normal,luz));
    let c=f.cor.map(v=>Math.min(255,v*k)|0); if(noite)c=[(c[0]+c[1]+c[2])/3|0,0,0];
    ctx.fillStyle=ctx.strokeStyle="rgb("+c+")";ctx.lineWidth=0.6;
    ctx.beginPath();f.v.forEach((p,n)=>ctx[n?"lineTo":"moveTo"](...ponto(p)));ctx.closePath();ctx.fill();ctx.stroke();
  });
  ctx.fillStyle=noite?"#b0453a":"#a9cbc5";ctx.font="bold 14px Segoe UI,sans-serif";ctx.textAlign="center";
  ([["N",[0,1,0]],["S",[0,-1,0]],["L",[1,0,0]],["O",[-1,0,0]]] as [string,V3][]).forEach(([t,v])=>ctx.fillText(t,...ponto(soma(vz(v,0.85),[0,0,-1.45]))));
  requestAnimationFrame(desenhar);
}
let arr:[number,number]|null=null;
tela.addEventListener("pointerdown",e=>{arr=[e.clientX,e.clientY];tela.setPointerCapture(e.pointerId);});
tela.addEventListener("pointermove",e=>{if(!arr)return;cena.giro+=(e.clientX-arr[0])*0.008;cena.incl=Math.max(-0.1,Math.min(1.3,cena.incl+(e.clientY-arr[1])*0.006));arr=[e.clientX,e.clientY];});
["pointerup","pointercancel"].forEach(n=>tela.addEventListener(n,()=>arr=null));
desenhar();
