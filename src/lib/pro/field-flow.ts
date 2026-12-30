/**
 * «Mi negocio» sencillo (owner 2026-12-16; Jobber is the flow benchmark, never its visuals).
 * Browser-safe and import-free so `node --test scripts/pro/field-flow.test.mjs` loads it directly:
 *  - WhatsApp click-to-send templates (usted, professional) and the wa.me link for Costa Rican numbers;
 *  - the 6-month review-request throttle;
 *  - the client timeline merge (keyset: at desc, key asc);
 *  - the flow solicitud → cotización → trabajo → factura → pagado and its «Siguiente paso»;
 *  - «Modo sencillo» (default and the job sections it hides);
 *  - job tracking statuses and token shape.
 */

export const WHATSAPP_TEMPLATE_KEYS=['quote','reminder','on_way','invoice','payment_reminder','receipt','review','tracking','tracking_update'] as const;
export type WhatsAppTemplateKey=typeof WHATSAPP_TEMPLATE_KEYS[number];
export type WhatsAppTemplates=Record<WhatsAppTemplateKey,string>;

export const WHATSAPP_TEMPLATE_LABELS:Record<WhatsAppTemplateKey,string>={
 quote:'Enviar cotización',reminder:'Recordatorio de cita',on_way:'Voy en camino',invoice:'Enviar cobro',
 payment_reminder:'Recordatorio de pago',receipt:'Confirmar pago recibido',review:'Pedir reseña',tracking:'Enlace de seguimiento',tracking_update:'Aviso de avance',
};
export const WHATSAPP_TEMPLATE_LABELS_EN:Record<WhatsAppTemplateKey,string>={
 quote:'Send quote',reminder:'Appointment reminder',on_way:'On my way',invoice:'Send invoice',
 payment_reminder:'Payment reminder',receipt:'Confirm payment received',review:'Ask for a review',tracking:'Tracking link',tracking_update:'Progress update',
};
/** The name of a message in the language of the person; its text stays as the business wrote it, for its customers. */
export const whatsAppTemplateLabel=(key:WhatsAppTemplateKey,en:boolean)=>(en?WHATSAPP_TEMPLATE_LABELS_EN:WHATSAPP_TEMPLATE_LABELS)[key];

export const DEFAULT_WHATSAPP_TEMPLATES:WhatsAppTemplates={
 quote:'Buen día, {cliente}. Le saluda {negocio}. Le comparto la cotización por {monto}. Quedo atento a cualquier consulta. Puede verla aquí: {enlace}',
 reminder:'Buen día, {cliente}. Le saluda {negocio}. Le recordamos su cita del {fecha}. Si necesita cambiarla, con gusto le ayudamos.',
 on_way:'Buen día, {cliente}. Le saluda {negocio}. Vamos en camino a su dirección. Muchas gracias por su paciencia.',
 invoice:'Buen día, {cliente}. Le saluda {negocio}. Le compartimos el cobro por {monto}. Muchas gracias por su confianza.',
 payment_reminder:'Buen día, {cliente}. Le saluda {negocio}. Le recordamos el saldo pendiente de {monto}. Si ya realizó el pago, por favor omita este mensaje.',
 receipt:'Buen día, {cliente}. Le saluda {negocio}. Recibimos su pago de {monto}. Muchas gracias.',
 review:'Buen día, {cliente}. Le saluda {negocio}. Muchas gracias por confiar en nosotros. ¿Nos ayudaría con una reseña? Solo toma un minuto: {enlace}',
 tracking:'Buen día, {cliente}. Le saluda {negocio}. Puede ver el avance de su trabajo en este enlace: {enlace}',
 tracking_update:'Buen día, {cliente}. Le saluda {negocio}. Su trabajo ahora está: {estado}. Puede ver el detalle aquí: {enlace}',
};

export type TemplateVars=Partial<Record<'cliente'|'negocio'|'monto'|'fecha'|'enlace'|'estado',string|null|undefined>>;
const TEMPLATE_MAX=1000;

/** Saved templates over the defaults: only known keys with non-empty text up to 1000 characters. */
export function resolveTemplates(saved:unknown):WhatsAppTemplates{
 const out={...DEFAULT_WHATSAPP_TEMPLATES};
 if(saved&&typeof saved==='object'&&!Array.isArray(saved))for(const key of WHATSAPP_TEMPLATE_KEYS){
  const value=(saved as Record<string,unknown>)[key];
  if(typeof value==='string'&&value.trim()&&value.length<=TEMPLATE_MAX)out[key]=value.trim();
 }
 return out;
}

/** Only the templates that differ from the defaults are stored. */
export function templatesToStore(input:Partial<Record<string,unknown>>):Partial<WhatsAppTemplates>{
 const out:Partial<WhatsAppTemplates>={};
 for(const key of WHATSAPP_TEMPLATE_KEYS){const value=input[key];if(typeof value==='string'&&value.trim()&&value.length<=TEMPLATE_MAX&&value.trim()!==DEFAULT_WHATSAPP_TEMPLATES[key])out[key]=value.trim();}
 return out;
}

/** Fills {cliente}, {negocio}, {monto}, {fecha}, {enlace}, {estado}. An empty value drops the placeholder and its spacing;
 * without a link its whole sentence goes ("Puede verla aquí:" would point nowhere). */
export function fillTemplate(template:string,vars:TemplateVars):string{
 return (vars.enlace?template:template.replace(/[^.!?\n]*\{enlace\}\.?/g,'')).replace(/\{(cliente|negocio|monto|fecha|enlace|estado)\}/g,(_,name:keyof TemplateVars)=>(vars[name]??'').toString().trim())
  .replace(/[ \t]+([,.:;!?])/g,'$1').replace(/,\s*\./g,'.').replace(/[ \t]{2,}/g,' ').replace(/\s+$/,'').replace(/^\s+/,'');
}

/** wa.me number for Costa Rica: 8 digits get 506; 11 digits starting with 506 stay; anything else has no button. */
export function whatsappNumber(phone:string|null|undefined):string|null{
 const digits=(phone??'').replace(/\D/g,'').replace(/^00/,'');
 if(digits.length===8)return '506'+digits;
 if(digits.length===11&&digits.startsWith('506'))return digits;
 return null;
}
export function whatsappUrl(phone:string|null|undefined,text:string):string|null{
 const number=whatsappNumber(phone);
 return number?`https://wa.me/${number}?text=${encodeURIComponent(text)}`:null;
}
/** The line kept on the client's history. */
export function whatsappLogLine(text:string){return 'Mensaje de WhatsApp enviado: '+text;}

/** Review requests: at most once every 6 months per client. */
export const REVIEW_INTERVAL_MONTHS=6;
export function addMonths(date:Date,months:number):Date{
 const out=new Date(date.getTime()),day=out.getUTCDate();
 out.setUTCDate(1);out.setUTCMonth(out.getUTCMonth()+months);
 const last=new Date(Date.UTC(out.getUTCFullYear(),out.getUTCMonth()+1,0)).getUTCDate();
 out.setUTCDate(Math.min(day,last));
 return out;
}
export function reviewRequestAllowed(lastAt:string|null|undefined,now:Date=new Date()):boolean{
 if(!lastAt)return true;
 const last=new Date(lastAt);if(!Number.isFinite(last.getTime()))return true;
 return addMonths(last,REVIEW_INTERVAL_MONTHS).getTime()<=now.getTime();
}
export function nextReviewDate(lastAt:string|null|undefined):Date|null{
 if(!lastAt)return null;const last=new Date(lastAt);return Number.isFinite(last.getTime())?addMonths(last,REVIEW_INTERVAL_MONTHS):null;
}

/** Client timeline: rows from several sources, newest first; rows without a date (old quotes) go last. */
export type TimelineRow={key:string;kind:string;id:string;title:string;status:string;at:string;total:number|null;body:string|null};
export type TimelineCursor={at:string;key:string};
export function compareTimeline(a:Pick<TimelineRow,'at'|'key'>,b:Pick<TimelineRow,'at'|'key'>):number{
 if(a.at!==b.at)return a.at<b.at?1:-1;
 return a.key<b.key?-1:a.key>b.key?1:0;
}
export function mergeTimeline(sources:Record<string,TimelineRow[]|undefined>|null|undefined,limit=20,after?:TimelineCursor|null):{items:TimelineRow[];nextCursor:TimelineCursor|null}{
 const seen=new Set<string>(),all:TimelineRow[]=[];
 for(const rows of Object.values(sources??{}))for(const row of rows??[]){
  if(!row||seen.has(row.key))continue;
  if(after&&!(row.at<after.at||row.at===after.at&&row.key>after.key))continue;
  seen.add(row.key);all.push(row);
 }
 all.sort(compareTimeline);
 const items=all.slice(0,limit),last=items[items.length-1];
 return {items,nextCursor:all.length>limit&&last?{at:last.at,key:last.key}:null};
}

/** The one visible flow. */
export const FLOW_STEPS=['request','quote','job','invoice','paid'] as const;
export type FlowStep=typeof FLOW_STEPS[number];
export const FLOW_LABELS:Record<FlowStep,{es:string;en:string}>={request:{es:'Solicitud',en:'Request'},quote:{es:'Cotización',en:'Quote'},job:{es:'Trabajo',en:'Project'},invoice:{es:'Cobro',en:'Invoice'},paid:{es:'Pagado',en:'Paid'}};
export type FlowAction='create_quote'|'create_job'|'finish_job'|'create_invoice'|'record_payment'|'remind_payment'|'ask_review'|null;
export type FlowState=
 |{record:'request'}
 |{record:'quote';status:string}
 |{record:'job';finished:boolean;cancelled?:boolean}
 |{record:'invoice';balanceCents:number|null};
/** Where a record is in the flow and its one primary «Siguiente paso». */
export function flowPosition(state:FlowState):{step:FlowStep;action:FlowAction}{
 switch(state.record){
  case 'request':return {step:'request',action:'create_quote'};
  case 'quote':return {step:'quote',action:state.status==='accepted'?'create_job':null};
  case 'job':return state.cancelled?{step:'job',action:null}:{step:'job',action:state.finished?'create_invoice':'finish_job'};
  case 'invoice':return state.balanceCents!==null&&state.balanceCents<=0?{step:'paid',action:'ask_review'}:{step:'invoice',action:'record_payment'};
 }
}

/** «Modo sencillo»: ON for new accounts (no jobs yet when Pro is first opened); OFF for existing and internal test accounts unless set. */
export function simpleModeDefault({saved,internalTester,hasWork}:{saved:boolean|null|undefined;internalTester:boolean;hasWork:boolean}):boolean{
 if(typeof saved==='boolean')return saved;
 if(internalTester)return false;
 return !hasWork;
}
/** Job sections hidden in «Modo sencillo» (construction scope). Data is never touched, only navigation. */
export const SIMPLE_HIDDEN_JOB_VIEWS=['allowances','selections','moodboards','takeoffs','bids','subs','orders','budget','credits','schedule','contracts','changes','time','updates','activity'] as const;
export function simpleHidesView(simple:boolean,view:string):boolean{return simple&&(SIMPLE_HIDDEN_JOB_VIEWS as readonly string[]).includes(view);}

/** Job tracking. */
export const DEFAULT_TRACKING_STATUSES=['Recibido','En diagnóstico','Esperando repuesto o material','En proceso','Listo para entregar','Entregado'] as const;
export function resolveTrackingStatuses(saved:unknown):string[]{
 if(!Array.isArray(saved))return [...DEFAULT_TRACKING_STATUSES];
 const list=[...new Set(saved.filter((v):v is string=>typeof v==='string').map(v=>v.trim()).filter(v=>v.length>=1&&v.length<=60))];
 return list.length>=2&&list.length<=12?list:[...DEFAULT_TRACKING_STATUSES];
}
/** Open = not in the last status; ready = the status before the last one. */
export function trackingOpen(statuses:readonly string[],status:string){return status!==statuses[statuses.length-1];}
export function trackingReady(statuses:readonly string[],status:string){return statuses.length>=2&&status===statuses[statuses.length-2];}
export const TRACKING_TOKEN_PATTERN=/^[A-Za-z0-9_-]{43}$/;
/** 32 random bytes as base64url (43 characters). */
export function trackingToken(bytes:Uint8Array):string{
 if(bytes.length!==32)throw Error('32 bytes');
 let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function firstName(name:string|null|undefined){return (name??'').trim().split(/\s+/)[0]??'';}
export function crcAmount(cents:number){return '₡'+Math.round(cents/100).toLocaleString('es-CR');}
