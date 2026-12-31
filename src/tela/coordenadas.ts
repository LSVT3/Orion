// Contas de posição no céu (precessão, Sol, Lua, altura, hora sideral).
import * as Efem from "./efemerides";
import { sexa, G } from "./base";
import { Alvo, cena } from "./estado";
import { cmd, lstHoras } from "./comunicacao";

/* J2000 -> data de hoje (precessão aproximada) */
export function hoje(ra:number,dec:number):[number,number]{
  const anos=(Date.now()-Date.UTC(2000,0,1,12))/31557600000, r=ra*15*Math.PI/180, d=dec*Math.PI/180;
  const ra2=ra+(3.075+1.336*Math.sin(r)*Math.tan(d))*anos/3600;
  return [(ra2+24)%24, dec+20.04*Math.cos(r)*anos/3600];
}
/* data de hoje (o teste pode fixar window.__agora para o resultado não depender do horário) */
export const agora=()=>{const h=(window as any).__agora;return h?new Date(h):new Date();};
/* posição do alvo "de hoje" (a que a placa espera); Sol e Lua são calculados na hora, a Lua com paralaxe */
export async function coordsData(a:Alvo):Promise<[number,number]>{
  if(a[3]==="sol"){const p=Efem.sol(agora());return [p.ra,p.dec];}
  if(a[3]==="lua"){const t=Efem.topocentrica(Efem.lua(agora()),cena.lat,await lstHoras());return [t.ra,t.dec];}
  if(a[3]){const p=Efem.planeta(a[3],agora());return [p.ra,p.dec];}
  return hoje(a[1],a[2]);
}
/* de "hoje" de volta para J2000 (primeira ordem), para comparar com o plate solve */
export function aJ2000(ra:number,dec:number):[number,number]{
  const [r2,d2h]=hoje(ra,dec);let dr=r2-ra;if(dr>12)dr-=24;if(dr<-12)dr+=24;
  return [(ra-dr+24)%24,dec-(d2h-dec)];
}
export async function j2000(a:Alvo):Promise<[number,number]>{return a[3]?aJ2000(...await coordsData(a)):[a[1],a[2]];}
export async function altura(ra:number,dec:number){
  const lst=(await cmd(":GS#")).split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);
  const t=(await cmd(":Gt#")).match(/([+-]?)(\d+)\D(\d+)/);
  const lat=(t![1]==="-"?-1:1)*(+t![2]+(t![3] as any)/60)*Math.PI/180, H=(lst-ra)*15*Math.PI/180, d=dec*Math.PI/180;
  return Math.asin(Math.sin(lat)*Math.sin(d)+Math.cos(lat)*Math.cos(d)*Math.cos(H))*180/Math.PI;
}
/* distância em graus entre duas posições J2000 */
export function distancia(ra1:number,d1:number,ra2:number,d2_:number){
  const c=Math.sin(d1*G)*Math.sin(d2_*G)+Math.cos(d1*G)*Math.cos(d2_*G)*Math.cos((ra1-ra2)*15*G);
  return Math.acos(Math.max(-1,Math.min(1,c)))/G;
}
export const coord=(ra:number,dec:number)=>"AR "+sexa(ra)+", Dec "+(dec<0?"-":"+")+sexa(dec);
export function hmsParaHoras(t:string){return t.split(":").reduce((a:number,v:string,i:number)=>a+Number(v)/60**i,0);}
/* hora sideral local esperada (horas), com a longitude positiva a leste */
export function lstEsperada(t:Date,lonLeste:number){
  const D=t.getTime()/86400000+2440587.5-2451545.0;
  return ((((18.697374558+24.06570982441908*D)+lonLeste/15)%24)+24)%24;
}
