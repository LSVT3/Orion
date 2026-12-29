// Utilitários pequenos usados pela tela inteira (DOM, avisos, formatação).

export const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
export const aviso=(t:string)=>$("aviso").textContent=t;
export const espera=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export const d2=(n:number)=>String(n).padStart(2,"0");
export function sexa(v:number){let s=Math.round(Math.abs(v)*3600);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(d2).join(":");}
export function angulo(t:string){const p=t.split(/[^0-9]+/).filter(Boolean).map(Number);return (t.trim()[0]==="-"?-1:1)*(p[0]+(p[1]||0)/60+(p[2]||0)/3600);}
export const G=Math.PI/180;
export const num1=(v:number,c=1)=>v.toFixed(c).replace(".",",");
