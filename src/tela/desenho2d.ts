// Modelo simples do telescópio (faces 3D), usado quando não há WebGL. x=leste, y=norte, z=cima.
import { G } from "./base";
import { alin, cena, simulando } from "./estado";
import { sim } from "./simulacao";

export type V3=[number,number,number];
export const soma=(...v:V3[]):V3=>v.reduce((a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]);
export const vz=(v:V3,k:number):V3=>[v[0]*k,v[1]*k,v[2]*k];
export const esc=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const vet=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const uni=(v:V3)=>vz(v,1/(Math.hypot(...v)||1));

/* último ângulo de AR que deu para saber: perto do polo (onde fica o home) alt/az não dizem onde esse eixo está */
let arConhecido=0;
/* ângulos dos dois eixos a partir do que a placa informa */
export function eixos(){
  const f=cena.lat*G,al=cena.alt*G,z=cena.az*G;
  if(cena.altaz)return [cena.az,cena.alt];
  if(simulando&&sim.eixo)return [sim.eixo.t,sim.eixo.b]; /* perto do polo, alt/az arredondados não dizem onde os eixos estão */
  if(cena.casa){arConhecido=0;return [0,0];}
  const v:V3=[Math.cos(al)*Math.sin(z),Math.cos(al)*Math.cos(z),Math.sin(al)];
  const N:V3=[0,Math.cos(f),Math.sin(f)],M:V3=[0,-Math.sin(f),Math.cos(f)],O:V3=[-1,0,0];
  const dec=Math.asin(Math.max(-1,Math.min(1,esc(v,N))))/G,H=Math.atan2(esc(v,O),esc(v,M))/G;
  const k=cena.lado==="E"?1:cena.lado==="W"?-1:(H>=0?1:-1);
  let t=H-90*k; t=((t+180)%360+360)%360-180;
  const b=k*(90-(f<0?-1:1)*dec);
  if(Math.abs(dec)>88.5)return [arConhecido,b]; /* sem isto o desenho dá uma volta inteira ao chegar no home */
  arConhecido=t;
  return [t,b];
}

type Face={v:V3[],normal:V3,cor:number[],b:number,z?:number,topo?:boolean};
export let faces:Face[]=[];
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

export function montar(a:number,b:number){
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
