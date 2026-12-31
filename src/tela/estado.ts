// Estado compartilhado. Quem lê importa a variável; quem muda usa o set... correspondente (import não aceita atribuição).
import * as Al from "./alinhamento";
import type { Movel } from "./info";
import { iniciarGuiagem } from "./guiagem";

export type Alvo=[string,number,number,Movel?]; /* 4º item: alvo que se move (posição calculada na hora) */
export let cancelado=false,camera=false,wifi=false,simulando=false,temFoco=false,rastreando=false;
export let port:SerialPort|null=null,reader:ReadableStreamDefaultReader<Uint8Array>|null=null,writer:WritableStreamDefaultWriter<Uint8Array>|null=null,alvo:Alvo|null=null;
export let rastrearAoChegar=0; /* hora em que um Go-To foi aceito: ao chegar, o app liga o rastreio sozinho */
export let taxa:string|null=null; /* taxa de rastreio que a placa está usando: sideral, lunar ou solar */
/* vira verdadeiro quando o botão Sincronizar dá certo nesta conexão; sem isso o Go-To não sai */
export let sincronizado=false;
export const setSincronizado=(v:boolean)=>{sincronizado=v;};
export const setCancelado=(v:boolean)=>{cancelado=v;};
export const setCamera=(v:boolean)=>{camera=v;};
export const setWifi=(v:boolean)=>{wifi=v;};
export const setSimulando=(v:boolean)=>{simulando=v;};
export const setTemFoco=(v:boolean)=>{temFoco=v;};
export const setRastreando=(v:boolean)=>{rastreando=v;};
export const setPort=(v:SerialPort|null)=>{port=v;};
export const setReader=(v:ReadableStreamDefaultReader<Uint8Array>|null)=>{reader=v;};
export const setWriter=(v:WritableStreamDefaultWriter<Uint8Array>|null)=>{writer=v;};
export const setAlvo=(v:Alvo|null)=>{alvo=v;};
export const setTaxa=(v:string|null)=>{taxa=v;};
export const setRastrearAoChegar=(v:number)=>{rastrearAoChegar=v;};
export const placa={nome:""};
/* alinhamento polar: estado lido pelo telescópio 3D (a seta) e pelos testes */
export const alin:{ativo:boolean,erro:Al.ErroPolar|null,ref:Al.Referencia|null,faces:number}={ativo:false,erro:null,ref:null,faces:0};
export const cena={lat:-23.5,alt:23.5,az:180,lado:"N",altaz:false,casa:true,giro:0.9,incl:0.22,zoom:1,modelo:"" as ""|"dobson"|"hubble",a:null as number|null,b:null as number|null};
/* a aba Guiagem é criada no main.ts; os fluxos de Go-To a usam para parar a guiagem */
export let guiagem:ReturnType<typeof iniciarGuiagem>;
export const definirGuiagem=(g:ReturnType<typeof iniciarGuiagem>)=>{guiagem=g;};
