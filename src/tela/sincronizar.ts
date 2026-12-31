// Envia data, hora e local do computador para a placa e confere a hora sideral.
import { $, aviso, espera, d2, angulo, num1 } from "./base";
import { cena, simulando, sincronizado, setSincronizado } from "./estado";
import { confirmar } from "./modal";
import { ligado, cmd } from "./comunicacao";
import { tenta } from "./controles";
import { hmsParaHoras, lstEsperada } from "./coordenadas";
import { aba } from "./abas";
import { campoT, atualizarPlaca } from "./equipamento";

/* ---------- sincronizar data, hora e local ---------- */
const CHAVE_OESTE="onstepbr:longitude-oeste"; /* "1": a placa espera longitude positiva a oeste (padrão LX200); "0": positiva a leste */
function dms(v:number,casas:number){const t=Math.round(Math.abs(v)*60);return (v<0?"-":"+")+String(Math.floor(t/60)).padStart(casas,"0")+"*"+d2(t%60);}
function dataHoraDaPlaca(lc:string,lh:string){
  const [mm,dd,aa]=lc.split("/").map(Number),[h,m,s]=lh.split(":").map(Number);
  return new Date(2000+aa,mm-1,dd,h,m,s);
}
const duracao=(s:number)=>s<120?Math.round(s)+" s":s<7200?Math.round(s/60)+" min":Math.round(s/3600)+" h";
/* lê data e hora da placa e compara com o computador (só leitura) */
export async function lerRelogio(){
  try{
    const lc=await cmd(":GC#"),lh=await cmd(":GL#"),dif=Math.abs(dataHoraDaPlaca(lc,lh).getTime()-Date.now())/1000;
    const [mm,dd,aa]=lc.split("/");
    $("p-hora").textContent=dd+"/"+mm+"/20"+aa+" "+lh;
    $("p-relogio").textContent=dif<5?"confere com o computador":"difere "+duracao(dif);
    $("sincronizar").classList.toggle("atencao",dif>=5);
  }catch(e){}
}
/** todo Go-To passa por aqui: placa sem data, hora e local certos aponta para o lugar errado */
export async function exigirSync():Promise<boolean>{
  if(sincronizado||(window as any).__semSync)return true; /* __semSync: só os testes usam */
  $("sincronizar").classList.add("atencao");
  if(await confirmar("O Go-To só funciona depois de sincronizar: a placa precisa da data, hora e local certos.","Sincronizar agora"))$("sincronizar").click();
  return false;
}
export function iniciarSincronizar(){
  /* faixa no topo enquanto há uma conexão sem sincronizar */
  $("aviso-sync").onclick=()=>$("sincronizar").click();
  setInterval(()=>{$("aviso-sync").hidden=!ligado()||sincronizado;},400);
  $("sincronizar").onclick=tenta(async()=>{
    if(!ligado())return aviso("Conecte a placa ou use a simulação.");
    const sLat=campoT("tlat").value.trim(),sLon=campoT("tlon").value.trim(),lat=+sLat,lon=+sLon;
    if(sLat===""||sLon===""||!(Math.abs(lat)<=90)||!(Math.abs(lon)<=180)){
      aba("config");
      return aviso("Preencha a latitude e a longitude do local nas Configurações (em graus; sul e oeste são negativos).");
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
    setSincronizado(true);
    await lerRelogio();atualizarPlaca();
    aviso("Placa sincronizada: "+t.toLocaleString("pt-BR")+", local "+num1(lat,4)+"° / "+num1(lon,4)+"°."+(simulando?" (Simulação: nada foi enviado ao telescópio.)":" Hora sideral confere.")+nota);
  });
}
