// Laço de desenho da cena (WebGL ou 2D) e controle da câmera com o mouse.
import { criarCena3D, webglDisponivel, type Cena3D } from "./modelo3d";
import { $ } from "./base";
import { alin, cena } from "./estado";
import { montar, eixos, faces, V3, soma, vz, esc, vet, uni } from "./desenho2d";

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
/* some com o logo de carregamento (depois de pelo menos 0,8 s, para não piscar) */
let carregandoVisivel=true;
function fimCarregamento(){
  if(!carregandoVisivel)return;carregandoVisivel=false;
  setTimeout(()=>{const c=$("carregando");c.classList.add("saindo");setTimeout(()=>c.remove(),450);},Math.max(0,800-performance.now()));
}
(window as any).__3d={modo:"carregando",quadros:0,pixels:()=>r3d?r3d.pixelsDesenhados():-1};
let ultimoQuadro=0;
/* Movimento contínuo: a cada posição nova, o desenho vai até ela em velocidade constante, no tempo que costuma levar até a próxima
   leitura. Assim a velocidade na tela é a que a placa informa (a do motor), com um atraso de uma leitura. */
const trecho={de:[0,0],para:[0,0],inicio:0,dura:1,mudou:0};
function seguir(a:number,b:number){
  const t=performance.now();
  if(cena.a===null){cena.a=a;cena.b=b;trecho.de=[a,b];trecho.para=[a,b];trecho.mudou=t;return;}
  if(Math.abs(a-trecho.para[0])>1e-6||Math.abs(b-trecho.para[1])>1e-6){
    trecho.de=[cena.a!,cena.b!];trecho.para=[a,b];trecho.inicio=t;
    trecho.dura=Math.max(100,Math.min(1200,t-trecho.mudou))*1.15;trecho.mudou=t;
  }
  const f=Math.min(1,(t-trecho.inicio)/trecho.dura);
  let da=trecho.para[0]-trecho.de[0]; if(cena.altaz)da=((da%360)+540)%360-180; /* azimute: pelo caminho curto */
  cena.a=trecho.de[0]+da*f;cena.b=trecho.de[1]+(trecho.para[1]-trecho.de[1])*f;
}
export function desenhar(){
  if(carregando3d){requestAnimationFrame(desenhar);return;}
  if(sem3d){fimCarregamento();requestAnimationFrame(desenhar);return;}
  if(r3d){const t=performance.now();if(t-ultimoQuadro<12){requestAnimationFrame(desenhar);return;}ultimoQuadro=t;} /* perto de 60 quadros por segundo, mesmo em monitor de 144 Hz, para não gastar a placa de vídeo à toa */
  seguir(...eixos() as [number,number]);
  if(r3d){
    const e=alin.ativo?alin.erro:null;
    r3d.render({lat:cena.lat,a:cena.a!,b:cena.b!,altaz:cena.altaz,modelo:cena.modelo,giro:cena.giro,incl:cena.incl,zoom:cena.zoom,noite:document.body.classList.contains("noite"),
      seta:e&&Math.hypot(...e.mover)>0?{mover:e.mover,total:e.total}:null});
    alin.faces=r3d.facesSeta();(window as any).__3d.quadros++;fimCarregamento();
    requestAnimationFrame(desenhar);return;
  }
  montar(cena.a!,cena.b!);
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
export function iniciarCena(){
  requestAnimationFrame(iniciar3D);
  let arr:[number,number]|null=null;
  tela.addEventListener("pointerdown",e=>{arr=[e.clientX,e.clientY];tela.setPointerCapture(e.pointerId);});
  tela.addEventListener("pointermove",e=>{if(!arr)return;cena.giro+=(e.clientX-arr[0])*0.008;cena.incl=Math.max(-0.1,Math.min(1.3,cena.incl+(e.clientY-arr[1])*0.006));arr=[e.clientX,e.clientY];});
  ["pointerup","pointercancel"].forEach(n=>tela.addEventListener(n,()=>arr=null));
  tela.addEventListener("wheel",e=>{e.preventDefault();cena.zoom=Math.max(0.6,Math.min(3.2,cena.zoom*(e.deltaY<0?1.1:1/1.1)));},{passive:false}); /* roda do mouse: aproxima e afasta */
}
