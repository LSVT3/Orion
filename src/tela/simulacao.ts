// Placa simulada: responde aos comandos LX200 sem telescópio.
import * as Al from "./alinhamento";
import { d2, sexa } from "./base";

export const sim={taxa:"sideral",vp:3,mult:1,ra:0,dec:0,alvo:null as [number,number]|null,casa:true,alt:24,az:180,est:"Parado",track:false,park:false,move:null as string|null,foco:0,fm:0,
  /* posição dos eixos (graus) enquanto se move pelas setas: t = AR, b = Dec, k = lado do tubo. null = vale alt/az */
  eixo:null as {t:number,b:number,k:number}|null,
  /* hora sideral da placa de mentira: a de verdade no momento em que se conecta (depois fica parada, para os alvos não andarem) */
  lst:4};
const RAD=Math.PI/180,LAT=-23.5*RAD; /* a simulação fica sempre nesta latitude */
/* de onde os eixos partem: do home (os dois em zero) ou da posição atual */
function eixoDaPosicao(){
  if(sim.casa)return {t:0,b:0.5,k:1}; /* no home a placa informa Dec -89,5° */
  const al=sim.alt*RAD,az=sim.az*RAD,v=[Math.cos(al)*Math.sin(az),Math.cos(al)*Math.cos(az),Math.sin(al)];
  const dec=Math.asin(Math.max(-1,Math.min(1,v[1]*Math.cos(LAT)+v[2]*Math.sin(LAT))))/RAD;
  const H=Math.atan2(-v[0],v[2]*Math.cos(LAT)-v[1]*Math.sin(LAT))/RAD;
  const k=((sim.az%360)+360)%360<180?-1:1;
  return {t:((H-90*k+540)%360)-180,b:k*(90+dec),k};
}
/* cada seta gira um eixo só, como na montagem de verdade: N/S a Dec, L/O a AR */
function girarEixos(dir:string,graus:number){
  const e=sim.eixo??(sim.eixo=eixoDaPosicao());
  if(dir==="n")e.b=Math.max(-180,Math.min(180,e.b+e.k*graus));
  if(dir==="s")e.b=Math.max(-180,Math.min(180,e.b-e.k*graus));
  if(dir==="e")e.t-=graus;
  if(dir==="w")e.t+=graus;
  const H=(e.t+90*e.k)*RAD,dec=(-90+e.k*e.b)*RAD;
  const m=Math.cos(dec)*Math.cos(H),o=Math.cos(dec)*Math.sin(H),n=Math.sin(dec);
  const x=-o,y=-Math.sin(LAT)*m+Math.cos(LAT)*n,z=Math.cos(LAT)*m+Math.sin(LAT)*n;
  sim.alt=Math.asin(Math.max(-1,Math.min(1,z)))/RAD;sim.az=(Math.atan2(x,y)/RAD+360)%360;
}
/* hora sideral de agora no local das Configurações (no celular não há esse campo: vale o de exemplo) */
function horaSideral(){
  const lon=(document.getElementById("tlon") as HTMLInputElement|null)?.value.trim(),h=(window as any).__agora,t=h?new Date(h).getTime():Date.now();
  const D=t/86400000+2440587.5-2451545.0;
  return (((18.697374558+24.06570982441908*D+(lon?+lon:-46.6)/15)%24)+24)%24;
}
/* taxas esperadas em Hz (sideral 15,041″/s = 60,164 Hz; solar 15,000″/s = 60,000 Hz; lunar e King são as da placa) */
export const REF_HZ:Record<string,number>={sideral:60.16427,solar:60.0,lunar:57.9,king:60.136};
const SIDERAL=15.041/3600; /* graus por segundo */
const MULT:Record<string,number>={R2:1,R5:8,R6:20,R7:48};
/* Go-To a 3°/s na velocidade "normal" (na placa real, depende do firmware e da mecânica) */
const GOTO_GRAUS_S=3,FATOR=[0,2,1.5,1,0.667,0.5];
/* resposta no formato da placa: graus*minutos */
function grausMin(v:number){const t=Math.round(Math.abs(v)*60);return (v<0&&t?"-":"")+Math.floor(t/60)+"*"+d2(t%60);}

/* ---------- simulação ---------- */
export function simCmd(c:string):string{
  const k=c.slice(1,-1);
  if(k==="GVP"){sim.lst=(window as any).__lstSim??horaSideral();return "On-Step (simulado)";}
  if(k==="GA")return grausMin(sim.alt);
  if(k==="GZ")return grausMin(Math.round((((sim.az%360)+360)%360)*60)%21600/60);
  if(k==="GU")return (sim.track?"":"n")+(sim.est==="Parado"?"N":"")+(sim.park?"P":"p")+(sim.casa?"H":"")+(sim.est==="Indo ao home"?"h":"")+(sim.taxa==="lunar"?"(":sim.taxa==="solar"?"O":sim.taxa==="king"?"k":"");
  if(k==="GT")return sim.track?REF_HZ[sim.taxa].toFixed(5):"0";
  if(k==="GX92")return String(1000/FATOR[sim.vp]);
  if(/^SX93,[1-5]$/.test(k)){sim.vp=+k.slice(5);return "";}
  if(k==="TQ"||k==="TL"||k==="TS"||k==="TK"){sim.taxa=({TQ:"sideral",TL:"lunar",TS:"solar",TK:"king"} as Record<string,string>)[k];return "";}
  if(k in MULT){sim.mult=MULT[k];return "";}
  if(k==="GVN")return "10.24";
  if(k==="GX9F")return "42";
  if(k==="Ft")return "18.5";
  if(/^GX9[ACE]$/.test(k))return "nan"; /* o simulador não tem sensor de ambiente */
  if(k==="Fa")return "1";
  if(k==="FG")return String(Math.round(sim.foco));
  if(k==="Gm")return sim.casa?"N":sim.eixo?(sim.eixo.k>0?"E":"W"):(((sim.az%360)+360)%360<180?"W":"E");
  if(k.startsWith("Sr"))sim.ra=k.slice(2).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  if(k.startsWith("Sd")){const g=k.slice(2).match(/([+-])(\d+)\D(\d+)/);sim.dec=(g![1]==="-"?-1:1)*(+g![2]+(g![3] as any)/60);}
  if(k==="GL"){const t=new Date();return [t.getHours(),t.getMinutes(),t.getSeconds()].map(d2).join(":");}
  if(k==="GC"){const t=new Date();return d2(t.getMonth()+1)+"/"+d2(t.getDate())+"/"+d2(t.getFullYear()%100);}
  if(k==="GR"||k==="GD"){ /* posição que a montagem "acha" que tem: sai da altura e azimute simulados */
    const al=sim.alt*Math.PI/180,az=sim.az*Math.PI/180;
    const e=Al.deEnu([Math.cos(al)*Math.sin(az),Math.cos(al)*Math.cos(az),Math.sin(al)],sim.lst,-23.5);
    if(k==="GR")return sexa(e.ra);
    const g=sexa(e.dec).split(":");return (e.dec<0?"-":"+")+g[0]+"*"+g[1]+":"+g[2];
  }
  if(k==="GS")return sexa(sim.lst);
  if(k==="Gt")return "-23*30";
  if(/^M[nsew]$/.test(k)){sim.eixo=sim.eixo??eixoDaPosicao();sim.casa=false;sim.alvo=null;sim.move=k[1];return "";}
  if(k[0]==="Q"){sim.alvo=null;sim.move=null;sim.est="Parado";return "";}
  if(k==="F+"){sim.fm=1;return "";}
  if(k==="F-"){sim.fm=-1;return "";}
  if(k==="FQ"){sim.fm=0;return "";}
  if(k==="Te"){sim.track=true;return "1";}
  if(k==="Td"){sim.track=false;return "1";}
  if(k==="hP"){sim.park=true;sim.track=false;return "1";}
  if(k==="hR"){sim.park=false;return "1";}
  if(k==="hC"){sim.eixo=null;sim.est="Indo ao home";sim.track=false;sim.alvo=[24,180];return "";}
  if(k==="MS"){if(sim.park)return "4";const R=Math.PI/180,f=-23.5*R,d=sim.dec*R,H=(sim.lst-sim.ra)*15*R;
    const h=Math.asin(Math.sin(f)*Math.sin(d)+Math.cos(f)*Math.cos(d)*Math.cos(H));
    const z=Math.atan2(-Math.cos(d)*Math.sin(H),Math.sin(d)*Math.cos(f)-Math.cos(d)*Math.cos(H)*Math.sin(f));
    sim.eixo=null;sim.alvo=[h/R,(z/R+360)%360];sim.casa=false;sim.est="Indo ao alvo";return "0";}
  return "1";
}
export function iniciarSimulacao(){
  let antes=performance.now();
  setInterval(()=>{
    const agora=performance.now(),dt=Math.min(1,(agora-antes)/1000);antes=agora; /* segundos reais desde a última volta */
    if(sim.move)girarEixos(sim.move,SIDERAL*sim.mult*dt);
    sim.foco+=sim.fm*5;
    if(sim.alvo){const da=sim.alvo[0]-sim.alt,dz=((sim.alvo[1]-sim.az)%360+540)%360-180,m=Math.max(Math.abs(da),Math.abs(dz));
      const passo=GOTO_GRAUS_S*FATOR[sim.vp]*dt;
      if(m<=passo){sim.alt=sim.alvo[0];sim.az=sim.alvo[1];sim.alvo=null;sim.casa=sim.est==="Indo ao home";sim.est="Parado";}
      else{sim.alt+=da*passo/m;sim.az+=dz*passo/m;}}
  },100);
}
