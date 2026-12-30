import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {plegado} from '@/lib/asistente/plegar';
import {workHoursInput,type WorkBlock} from '@/lib/work-hours';

/** «Lunes a viernes de 8 a 12 y de 1 a 5, sábados de 8 a 12, domingo cerrado» → the blocks of each named day. Rules only;
 *  null = something was not understood (never a guess: the summary shows the whole week before saving). */
const DIAS:[RegExp,number][]=[[/^(lunes|lun|monday|mon)s?$/,1],[/^(martes|mar|tuesday|tues?)s?$/,2],[/^(miercoles|mie|wednesday|wed)s?$/,3],[/^(jueves|jue|thursday|thurs?|thu)s?$/,4],[/^(viernes|vie|friday|fri)s?$/,5],[/^(sabado|sab|saturday|sat)s?$/,6],[/^(domingo|dom|sunday|sun)s?$/,7]];
const dia=(w:string)=>DIAS.find(([r])=>r.test(w))?.[1]??null;
const plano=unaVezPorTexto((t:string)=>` ${plegado(t)} `
 .replace(/\b([ap])\s?\.?\s?m\b\.?/g,'$1m').replace(/(\d)\s*([ap]m)\b/g,'$1$2')
 .replace(/(\d{1,2}(?::\d{2})?)\s*(?:de la|in the)\s*(tarde|noche|manana|afternoon|evening|morning)/g,(_,h,p)=>h+(/manana|morning/.test(p)?'am':'pm'))
 .replace(/\b(mediodia|medio dia|noon|midday)\b/g,'12pm').replace(/(\d)\s*(?:hrs?|horas)\b/g,'$1')
 .replace(/\b(entre semana|l ?[a-] ?v|dias? de semana|dias? habiles|weekdays?)\b/g,' lunes a viernes ').replace(/\b(fin(es)? de semana|weekends?)\b/g,' sabado domingo ')
 .replace(/\b(todos los dias|todo los dias|cada dia|toda la semana|every ?day|daily|all week|seven days a week)\b/g,' lunes a domingo ')
 .replace(/\b(half day|media jornada)\b/g,'12pm')
 .replace(/\b((?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|(?:mon|tues|wednes|thurs|fri|satur|sun)day)s?) (?:no|not)(?=\s*(?:$|[,.;]))/g,'$1 cerrado ')
 .replace(/\bno (atiendo|trabajo|abro|abrimos|atendemos)\b|\b(cierro|cerrado|cerrada|cerramos|libres?|closed|off|dont (open|work)|do not (open|work))\b/g,' cerrado ')
 .replace(/[–—-]/g,' a ').replace(/\b(hasta las?|hasta|a las|al|to|till|until|through|thru)\b/g,' a ').replace(/[^a-z0-9:]+/g,' '),200);
type Hora={h:number;m:number;p:'am'|'pm'|null;fija:boolean};
function hora(w:string):Hora|null{
 const m=/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(w);if(!m)return null;
 const h=Number(m[1]),min=Number(m[2]??0);if(h>23||min%15||min>45||(m[3]&&(h<1||h>12)))return null;
 return {h,m:min,p:(m[3] as 'am'|'pm'|undefined)??null,fija:!m[3]&&(h>12||h===0||/^0/.test(m[1]!))};
}
const opciones=(x:Hora):number[]=>x.p?[(x.h%12+(x.p==='pm'?12:0))*60+x.m]:x.fija?[x.h*60+x.m]:[x.h%12*60+x.m,(x.h%12+12)*60+x.m];
/** «8 a 5» is 8 am to 5 pm, «1 a 5» in the afternoon, «6 a 10 pm» at night. */
function rango(a:Hora,b:Hora):[number,number]|null{
 const de=opciones(a),hasta=opciones(b);
 if(de.length===1){const f=hasta.find(x=>x>de[0]!);return f===undefined?null:[de[0]!,f];}
 if(hasta.length===1){const i=de.filter(x=>x<hasta[0]!);return i.length?[i[i.length-1]!,hasta[0]!]:null;}
 const i=a.h>=1&&a.h<=5||a.h===12?de[1]!:de[0]!,f=hasta.find(x=>x>i);return f===undefined?null:[i,f];
}
const hhmm=(n:number)=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
type Franja={start:string;end:string};
export function leerDias(texto:string):Map<number,Franja[]>|null{
 const w=plano(texto).trim().split(/\s+/),out=new Map<number,Franja[]>();
 type Pieza={dias:number[]}|{franja:Franja}|{cerrado:true};const piezas:Pieza[]=[];
 for(let i=0;i<w.length;i++){
  const d=dia(w[i]!);
  if(d){
   const hasta=w[i+1]==='a'?dia(w[i+2]??''):null,dias=[d];
   if(hasta){for(let x=d%7+1;;x=x%7+1){dias.push(x);if(x===hasta||dias.length>7)break;}i+=2;}
   const u=piezas[piezas.length-1];if(u&&'dias' in u)u.dias.push(...dias);else piezas.push({dias});continue;
  }
  if(w[i]==='cerrado'){piezas.push({cerrado:true});continue;}
  const a=hora(w[i]!);if(!a)continue;
  // «8 a 5, sábados medio día»: from the hour already said until noon. Without that hour it is asked.
  if(w[i]==='12pm'&&w[i+1]!=='a'){
   const antes=piezas[piezas.length-1],abre=piezas.find((p):p is {franja:Franja}=>'franja' in p)?.franja.start;
   if(!antes||!('dias' in antes)||!abre||abre>='12:00')return null;
   piezas.push({franja:{start:abre,end:'12:00'}});continue;
  }
  const b=w[i+1]==='a'?hora(w[i+2]??''):null,r=b?rango(a,b):null;if(!r)return null;
  piezas.push({franja:{start:hhmm(r[0]),end:hhmm(r[1])}});i+=2;
 }
 if(!piezas.some(p=>'dias' in p))return null;
 // Days first («lunes de 8 a 5») or hours first («de 8 a 5 los lunes», «cerrado los domingos»): the first piece says which.
 const porDias='dias' in piezas[0]!;if(!porDias&&!('dias' in piezas[piezas.length-1]!))return null;
 // «lunes a viernes de 8 a 5, cerrado los domingos»: that «cerrado» is of the days after it.
 if(porDias)for(let i=1;i<piezas.length-1;i++)if('cerrado' in piezas[i]!&&'franja' in piezas[i-1]!&&'dias' in piezas[i+1]!){[piezas[i],piezas[i+1]]=[piezas[i+1]!,piezas[i]!];i++;}
 const orden=porDias?piezas:[...piezas].reverse();
 let dias:number[]|null=null,dichas:Pieza[]=[];
 const guardar=()=>{if(!dias)return true;if(!dichas.length)return false;
  const franjas=dichas.flatMap(p=>'franja' in p?[p.franja]:[]);if(franjas.length&&franjas.length<dichas.length)return false;
  for(const x of dias)out.set(x,franjas);return true;};
 for(const p of orden){if('dias' in p){if(!guardar())return null;dias=p.dias;dichas=[];}else dichas.push(p);}
 return guardar()?out:null;
}
/** The week after what was said: with four days or more it is the whole week; with fewer, only those days change. */
export function semanaCon(actual:readonly WorkBlock[],dichos:Map<number,Franja[]>):WorkBlock[]|null{
 const weekly=[...(dichos.size>=4?[]:actual.filter(b=>!dichos.has(b.weekday))),...[...dichos].flatMap(([weekday,f])=>f.map(x=>({weekday,...x})))].sort((a,b)=>a.weekday-b.weekday||a.start.localeCompare(b.start));
 return workHoursInput.safeParse({revision:0,weekly,closedDates:[]}).success?weekly:null;
}
