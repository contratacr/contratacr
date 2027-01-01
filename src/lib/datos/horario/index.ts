import type {Cambio} from '../decidir';
import {Falla} from '../errores';
import {argumentos,type Area,type Fila} from '../tipos';
import {intentaUuid} from '../valores';
import {horarios,recibos} from './tablas';

const mal=(m='Invalid schedule')=>new Falla('22023',m);
const objeto=(v:unknown):v is Fila=>!!v&&typeof v==='object'&&!Array.isArray(v);
const justas=(v:Fila,k:readonly string[])=>Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
/** The same json, whatever the order of its keys: what `is distinct from` of jsonb compares. */
const igual=(v:unknown):string=>Array.isArray(v)?`[${v.map(igual)}]`:objeto(v)?`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${igual(v[k])}`)}}`:JSON.stringify(v);
const HORA=/^([01][0-9]|2[0-3]):(00|15|30|45)$/,DIA=/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const natural=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;

/** pro_appointment_schedule_record (294): what the Pro calendar reads and saves. The advisory lock by person is the step itself. */
async function anota(c:Cambio,{p_actor,p_input}:Fila,puede:unknown):Promise<unknown>{
 if(puede!==true)throw new Falla('42501','Forbidden');
 const actor=p_actor as string,input=p_input as Fila|null;
 let s=await c.una(horarios,{owner_id:actor}),aid:string|null=null;
 if(input!==null){
  if(!objeto(input)||!justas(input,['revision','actionId','durationMinutes','weekly','closedDates']))throw mal();
  const {revision,durationMinutes:min,weekly,closedDates,actionId}=input;
  if(!natural(revision)||!natural(min)||(min as number)<15||(min as number)>480||(min as number)%15||!Array.isArray(weekly)||!Array.isArray(closedDates))throw mal();
  aid=actionId===null?null:intentaUuid(String(actionId));
  if(actionId!==null&&!aid)throw new Falla('22P02',`invalid input syntax for type uuid: "${String(actionId)}"`);
  const prior=aid?await c.una(recibos,{owner_id:actor,action_id:aid}):null;
  if(prior){if(igual(prior.input)!==igual(input))throw mal('Changed retry');return prior.result;}
  if(revision!==(s?.revision??0))throw new Falla('PT409','Schedule changed');
  if(weekly.length>28||closedDates.length>90)throw mal('Too many rules');
  for(const b of weekly as unknown[]){
   if(!objeto(b)||!justas(b,['weekday','start','end'])||typeof b.weekday!=='number'||!/^[1-7]$/.test(String(b.weekday))||typeof b.start!=='string'||typeof b.end!=='string'||!HORA.test(b.start)||!HORA.test(b.end)||b.end<=b.start)throw mal('Invalid weekly block');
  }
  const bloques=weekly as {weekday:number;start:string;end:string}[];
  if(bloques.some((a,i)=>bloques.some((b,j)=>i<j&&a.weekday===b.weekday&&a.start<b.end&&b.start<a.end)))throw mal('Overlapping hours');
  for(const d of closedDates as unknown[]){
   if(typeof d!=='string'||!DIA.test(d))throw mal('Invalid closed day');
   const t=new Date(`${d}T00:00:00Z`);
   if(!Number.isFinite(+t)||t.toISOString().slice(0,10)!==d)throw new Falla('22008',`date/time field value out of range: "${d}"`);
  }
  if(new Set(closedDates as string[]).size!==closedDates.length)throw mal('Duplicate closed day');
  // The special dates (740) are not of this editor: they stay as they are.
  const nuevo={revision:Number(s?.revision??0)+1,duration_minutes:min,weekly,closed_dates:closedDates};
  s=s?await c.cambia(horarios,s,nuevo):await c.inserta(horarios,{owner_id:actor,...nuevo});
 }
 const result={revision:s?.revision??0,durationMinutes:s?.duration_minutes??60,weekly:s?.weekly??[],closedDates:s?.closed_dates??[]};
 if(input!==null)await c.inserta(recibos,{owner_id:actor,action_id:aid,input,result});
 return result;
}

export const horario:Area={
 nombre:'horario',tablas:[horarios,recibos],
 // Whether this person has Pro is asked of Supabase, where memberships still are: hours can be kept by any professional anyway (/api/horario-de-atencion), so the instant in between gives nothing away.
 funciones:{pro_appointment_schedule_record:{args:argumentos('p_actor:uuid p_input:json?'),pueden:['service_role'],antes:(x,{p_actor})=>x.llama('pro_appointment_enabled',{p_owner:p_actor}),escribe:anota}},
 // The foreign keys of Supabase take them with the account; with the tables closed there, the engine takes them first.
 olvida:async(c,persona)=>{
  for(const t of [recibos,horarios])for(const f of await c.filas(t,{owner_id:persona}))await c.borra(t,f);
 },
};
