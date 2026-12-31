import {z} from 'zod';
import type {Capability} from './team-roles';

/**
 * The home of «Mi negocio» (owner 2026-12-29): the steps that are missing and up to three suggestions, both read from what the business
 * already has. No AI and no cost: every rule is a line of RULES. To add one: its line here, its query in home-guide-data.ts.
 */
type Copy={es:string;en:string};
export type HomeGo={tab:string;params?:Record<string,string>};

export const STEP_KEYS=['business','product','customer','quote','appointment','project'] as const;
export type StepKey=typeof STEP_KEYS[number];
/** `needs`: what the role of a member has to allow; without it the step is not theirs. */
export const STEPS:Record<StepKey,{text:Copy;go:HomeGo;needs:Capability;module:string}>={
 business:{text:{es:'Agregue los datos y el logo de su negocio',en:'Add your business details and logo'},go:{tab:'pro_company',params:{empresa:'perfil'}},needs:'settings.write',module:'settings'},
 product:{text:{es:'Agregue su primer producto o servicio',en:'Add your first product or service'},go:{tab:'pro_inventory',params:{editar:'new'}},needs:'company.write',module:'company'},
 customer:{text:{es:'Agregue su primer cliente',en:'Add your first customer'},go:{tab:'pro_clients',params:{editar:'new'}},needs:'sales.write',module:'sales'},
 quote:{text:{es:'Haga su primera cotización',en:'Make your first quote'},go:{tab:'quotes',params:{nueva:'1'}},needs:'sales.write',module:'sales'},
 appointment:{text:{es:'Agende su primera cita',en:'Book your first appointment'},go:{tab:'pro_agenda',params:{nueva:'1'}},needs:'sales.write',module:'sales'},
 project:{text:{es:'Cree su primer proyecto o cobro',en:'Create your first project or invoice'},go:{tab:'pro_projects',params:{crearProyecto:'1'}},needs:'sales.write',module:'sales'},
};

/** In the order they matter: money and dates first, records to complete last. `finance`: only who sees the money of the business. */
export const RULES={
 invoice_overdue:{needs:'finance.write',module:'finance',finance:true,go:(id:string)=>({tab:'pro_billing',params:{factura:id}}),
  title:{es:'Cobro vencido de {name}',en:'Overdue invoice for {name}'},why:{es:'Venció hace {days}.',en:'It was due {days} ago.'},action:{es:'Ver el cobro',en:'Open the invoice'}},
 appointment_tomorrow:{needs:'sales.write',module:'sales',finance:false,go:(id:string)=>({tab:'pro_agenda',params:{citaSolicitud:id}}),
  title:{es:'Confirme la cita de mañana con {name}',en:'Confirm tomorrow\'s appointment with {name}'},why:{es:'Todavía no está confirmada.',en:'It is not confirmed yet.'},action:{es:'Ver la cita',en:'Open the appointment'}},
 quote_accepted:{needs:'sales.write',module:'sales',finance:false,go:(id:string)=>({tab:'quotes',params:{estimacionPrivada:id}}),
  title:{es:'Cree el proyecto de {name}',en:'Create the project for {name}'},why:{es:'Aceptó la cotización y aún no tiene proyecto.',en:'The quote was accepted and has no project yet.'},action:{es:'Ver la cotización',en:'Open the quote'}},
 quote_waiting:{needs:'sales.write',module:'sales',finance:false,go:(id:string)=>({tab:'quotes',params:{estimacionPrivada:id}}),
  title:{es:'Dé seguimiento a la cotización de {name}',en:'Follow up on the quote for {name}'},why:{es:'La envió hace {days} y no ha respondido.',en:'You sent it {days} ago and there is no answer.'},action:{es:'Ver la cotización',en:'Open the quote'}},
 project_without_invoice:{needs:'finance.write',module:'finance',finance:true,go:(id:string)=>({tab:'pro_agenda',params:{cita:id,vistaTrabajo:'invoices'}}),
  title:{es:'Cobre el proyecto de {name}',en:'Invoice the project for {name}'},why:{es:'Está terminado y no tiene un cobro.',en:'It is finished and has no invoice.'},action:{es:'Preparar el cobro',en:'Prepare the invoice'}},
 customer_without_contact:{needs:'sales.write',module:'sales',finance:false,go:(id:string)=>({tab:'pro_clients',params:{editar:id}}),
  title:{es:'Agregue el teléfono o correo de {name}',en:'Add the phone or email of {name}'},why:{es:'Lo necesita para enviarle cotizaciones y recordatorios.',en:'You need it to send quotes and reminders.'},action:{es:'Completar datos',en:'Complete details'}},
 product_without_price:{needs:'company.write',module:'company',finance:false,go:(id:string)=>({tab:'pro_inventory',params:{editar:id}}),
  title:{es:'Ponga el precio de {name}',en:'Set the price of {name}'},why:{es:'Así sale listo en sus cotizaciones.',en:'It will be ready in your quotes.'},action:{es:'Poner precio',en:'Set price'}},
 expense_without_receipt:{needs:'finance.write',module:'finance',finance:true,go:(id:string)=>({tab:'pro_expenses',params:{gasto:id}}),
  title:{es:'Suba el comprobante de {name}',en:'Upload the receipt for {name}'},why:{es:'Este gasto no tiene comprobante.',en:'This expense has no receipt.'},action:{es:'Ver el gasto',en:'Open the expense'}},
 team_invite:{needs:'team.manage',module:'team',finance:false,go:()=>({tab:'pro_team'}),
  title:{es:'Invite a su equipo',en:'Invite your team'},why:{es:'Cada persona ve solo lo que usted le permita.',en:'Each person sees only what you allow.'},action:{es:'Abrir Equipo',en:'Open Team'}},
} satisfies Record<string,{needs:Capability;module:string;finance:boolean;go:(id:string)=>HomeGo;title:Copy;why:Copy;action:Copy}>;
export type RuleKey=keyof typeof RULES;
export const RULE_KEYS=Object.keys(RULES) as RuleKey[];
const ruleKey=z.enum(RULE_KEYS as [RuleKey,...RuleKey[]]);

export const suggestionSchema=z.object({kind:ruleKey,id:z.string().max(200),name:z.string().max(200),days:z.number().int().min(0).nullable()}).strict();
export type Suggestion=z.infer<typeof suggestionSchema>;
/** What each kind has taught: closed, opened, the days it was shown without being used, and until when a closed one stays away. */
const kindMemory=z.object({closed:z.number().int().min(0).max(999),used:z.number().int().min(0).max(999),shown:z.number().int().min(0).max(999),shownOn:z.string().max(10),until:z.string().max(10)}).strict();
/** `finished`: the first steps were completed once; they never come back, even if a record is deleted later. */
export const memorySchema=z.object({finished:z.boolean().optional(),kinds:z.partialRecord(ruleKey,kindMemory),hidden:z.record(z.string().max(260),z.string().max(10)).refine(value=>Object.keys(value).length<=200)}).strict();
export type Memory=z.infer<typeof memorySchema>;
export const emptyMemory=():Memory=>({kinds:{},hidden:{}});
export const homeGuideSchema=z.object({
 /** Whose guide this is (the business and the person): the memory kept in the browser is of this pair. */
 scope:z.string().max(80),
 /** Null for who has nothing to complete here (a member whose role changes none of it); absent when it could not be read. */
 steps:z.array(z.object({key:z.enum(STEP_KEYS),done:z.boolean(),missing:z.enum(['details','logo']).nullable()}).strict()).max(6).nullable().optional(),
 suggestions:z.array(suggestionSchema).max(60),memory:memorySchema.nullable(),
}).strict();
export type HomeGuide=z.infer<typeof homeGuideSchema>;

const addDays=(day:string,days:number)=>new Date(Date.parse(day+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const none=()=>({closed:0,used:0,shown:0,shownOn:'',until:''});
export const suggestionId=(row:{kind:string;id:string})=>row.kind+':'+row.id;
export const MAX_SUGGESTIONS=3;
/** Shown on this many different days without being used counts like closing it once. */
export const IGNORED_DAYS=5;
/** How long a kind rests each time it is closed: the first time only that one record; then a month, then half a year. */
const rest=(closed:number)=>closed>=4?180:closed>=2?30:0;

/** The business step names exactly what is missing. */
export const stepText=(key:StepKey,missing:'details'|'logo'|null|undefined):Copy=>key!=='business'?STEPS[key].text
 :missing==='details'?{es:'Agregue el nombre y el teléfono de su negocio',en:'Add your business name and phone'}
 :missing==='logo'?{es:'Agregue el logo o una foto de su negocio',en:'Add a logo or photo for your business'}:STEPS[key].text;

/** The business step opens where what is missing is: its details, or the logo of its documents. */
export const stepGo=(key:StepKey,missing:'details'|'logo'|null|undefined):HomeGo=>key==='business'&&missing==='logo'?{tab:'pro_company',params:{empresa:'documentos'}}:STEPS[key].go;

/** What the server has to know to paint the bar with the page, so it never arrives later and pushes the rest. Null: no bar. */
export type StepsLeft={total:number;missing:StepKey[];business?:'details'|'logo'}|null;
export const STEPS_COOKIE='ccr_pasos_negocio';
/** «<business>-<o|m>.<total>.<missing>»; «0» with nothing missing: finished. Another business or role does not read it. */
export const stepsScope=(owner:string,member:boolean)=>owner.replaceAll('-','').slice(0,12)+(member?'-m':'-o');
export const stepsCookie=(scope:string,left:StepsLeft)=>[scope,left?.total??0,left?.missing.map(key=>key==='business'&&left.business?`business_${left.business}`:key).join('-')??''].join('.');
/** Undefined: this browser does not know. */
export function readStepsCookie(value:string|undefined,scope:string):StepsLeft|undefined{
 const m=/^([0-9a-f]{12}-[om])\.([0-6])\.([a-z_-]{0,70})$/.exec(value??'');if(!m||m[1]!==scope)return undefined;
 const parts=m[3]?m[3].split('-'):[],business=/^business_(details|logo)$/,why=parts.map(part=>business.exec(part)?.[1]).find(Boolean) as 'details'|'logo'|undefined,missing=parts.map(part=>part.replace(business,'business'));if(missing.some(key=>!(STEP_KEYS as readonly string[]).includes(key))||missing.length>Number(m[2]))return undefined;
 return missing.length?{total:Number(m[2]),missing:missing as StepKey[],...(why?{business:why}:{})}:null;
}
export const stepsLeft=(steps:HomeGuide['steps']):StepsLeft=>{const missing=(steps??[]).filter(step=>!step.done).map(step=>step.key);const why=(steps??[]).find(step=>step.key==='business'&&!step.done)?.missing;return missing.length?{total:steps!.length,missing,...(why?{business:why}:{})}:null;};

/** At most three, one of each kind while there are others: the kinds this person uses first, then the order of RULES. */
export function chooseSuggestions(all:Suggestion[],memory:Memory,today:string):Suggestion[]{
 const free=all.filter(row=>!((memory.hidden[suggestionId(row)]??'')>today)&&!((memory.kinds[row.kind]?.until??'')>today));
 const weight=(kind:RuleKey)=>Math.min(memory.kinds[kind]?.used??0,3)-Math.min(memory.kinds[kind]?.closed??0,3);
 const seen=new Map<RuleKey,number>();
 return free.map(row=>{const turn=seen.get(row.kind)??0;seen.set(row.kind,turn+1);return {row,turn};})
  .sort((a,b)=>a.turn-b.turn||weight(b.row.kind)-weight(a.row.kind)||RULE_KEYS.indexOf(a.row.kind)-RULE_KEYS.indexOf(b.row.kind)).slice(0,MAX_SUGGESTIONS).map(item=>item.row);
}
const clean=(memory:Memory,today:string):Memory=>({...memory,kinds:memory.kinds,hidden:Object.fromEntries(Object.entries(memory.hidden).filter(([,until])=>until>today).slice(-199))});
export function closeSuggestion(memory:Memory,row:Suggestion,today:string):Memory{
 const old=memory.kinds[row.kind]??none(),closed=Math.min(old.closed+1,999),days=rest(closed),next=clean(memory,today);
 return {...next,kinds:{...next.kinds,[row.kind]:{...old,closed,shown:0,until:days?addDays(today,days):''}},hidden:{...next.hidden,[suggestionId(row)]:addDays(today,30)}};
}
/** Opening one says this kind helps: it comes first from now on, and what was closed before weighs less. */
export function openedSuggestion(memory:Memory,row:Suggestion):Memory{
 const old=memory.kinds[row.kind]??none();
 return {...memory,kinds:{...memory.kinds,[row.kind]:{...old,used:Math.min(old.used+1,999),closed:Math.max(0,old.closed-1),shown:0,until:''}}};
}
/** Once a day per kind. The same memory when there is nothing new to write. */
export function showSuggestions(memory:Memory,rows:Suggestion[],today:string):Memory{
 let next=memory;
 for(const kind of new Set(rows.map(row=>row.kind))){
  const old=next.kinds[kind]??none();if(old.shownOn===today)continue;
  const shown=old.shown+1,ignored=shown>=IGNORED_DAYS,closed=ignored?Math.min(old.closed+1,999):old.closed,days=ignored?rest(closed):0;
  next={...next,kinds:{...next.kinds,[kind]:{...old,shownOn:today,shown:ignored?0:shown,closed,until:days?addDays(today,days):old.until}}};
 }
 return next;
}
export const suggestionDays=(days:number,en:boolean)=>en?`${days} ${days===1?'day':'days'}`:`${days} ${days===1?'día':'días'}`;
export function suggestionCopy(row:Suggestion,en:boolean){
 const rule=RULES[row.kind],l=en?'en':'es',fill=(text:string)=>text.replace('{name}',row.name||(en?'your customer':'su cliente')).replace('{days}',suggestionDays(row.days??0,en));
 return {title:fill(rule.title[l]),why:fill(rule.why[l]),action:rule.action[l],go:rule.go(row.id) as HomeGo};
}
