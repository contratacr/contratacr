import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * What a search cannot filter by and the person did say (24-Dec-2026): somebody who moves in a wheelchair, an invoice for the work. It is
 * not the thing looked for («un restaurante para ir con mi mamá, que anda en silla de ruedas» is a restaurant), and it is not ignored
 * either: the answer says it has to be asked. Pure.
 */
const APOYO='(?:sillas? de ruedas|muletas?|andaderas?|wheel ?chairs?|crutches|walking frame)';
/** The chair itself is what is bought, rented or repaired. */
const ES_LA_COSA=new RegExp(`\\b(?:compr\\p{L}*|alquil\\p{L}*|rent(?:o|a|ar|al|als|ing)?|vend\\p{L}*|ventas?|repar\\p{L}*|arregl\\p{L}*|repuestos?|taller\\p{L}*|prest\\p{L}*|don(?:ar|an|aci[oó]n)\\p{L}*|consig\\p{L}*|buy\\p{L}*|sell\\p{L}*|sale|fix\\p{L}*|repair\\p{L}*|parts|borrow|hire|lend\\p{L}*|donat\\p{L}*)\\b(?: [\\p{L}\\d]+){0,4} ${APOYO}`,'iu');
const SU=`(?:(?:una?|la|el|su|mi|sus|a|an|the|his|her|my|their) )?`;
const LLEVA=new RegExp(`(?:[,]?\\s*\\b(?:que|quien|porque|who|that|and|y|ya que|because)\\s+)?(?:(?:\\b(?:se )?(?:anda|ando|andan|va|viaja|est[aá]|estoy|mueve|usa|usan|uso|ocupa llevar|lleva|tiene|uses?|using|is|has|am|travels?|gets? around)\\s+)?\\b(?:en|con|in|on|with)\\s+${SU}|\\b(?:usa|usan|uso|uses?|using|lleva)\\s+${SU}|\\b(?:(?:accesibles?|apt[oa]s?|adaptad[oa]s?|accessible|adapted|suitable|acceso|accesos|entrada|access|rampas?|ramps?|espacio|room)\\s+)?(?:para|for|de)\\s+(?:gente |personas? |people |someone |una persona )?(?:en |in |con |with )?${SU}|\\b(?:que\\s+)?(?:quepa|cabe|entre|suba|pase|fits?|takes?)\\s+${SU})${APOYO}(?:\\s+(?:access|users?|ramps?))?|\\bwheel ?chair[ -](?:access\\w*|friendly|ramps?|users?|adapted)\\b|\\b(?:uses?|with|using|on) (?:a|his|her|my) walker\\b`,'giu');
const COMPANIA=/\s*(?:para|a) (?:ir|comer|salir) con mi \p{L}+|\s*(?:to (?:go|eat|dine) with|to take) my \p{L}+/giu;
const FACTURA=/(?:[,]?\s*\b(?:y |and )?(?:pero |but )?(?:que|who|that)\s+)(?:me |le |nos )?(?:d[eé]n?|dan?|haga|hagan|entreguen?|emitan?|gives?|provides?|issues?|does)\s+(?:me )?(?:las? |una? |an? )?(?:facturas?|invoices?|receipts?)(?:\s+electr[oó]nicas?)?/giu;
/** Who takes care of them: the condition is already the need. */
const OTRA_COSA=/\b(?:cuid\w*|enfermer\w*|terap\w*|care|caring|caregiver|nurse|therap\w*)\b/iu;
/** «Quien haga rampas para silla de ruedas»: the ramp is the job, unless it is something the place has («con rampa»). */
const ES_LA_RAMPA=(t:string)=>/\b(?:rampas?|ramps?)\b/iu.test(t)&&!/\b(?:con|with|teng\p{L}*|tien\p{L}*|hay|has|have|having)\s+(?:\p{L}+\s+){0,3}(?:rampas?|ramps?)\b/iu.test(t);
const deApoyo=(t:string)=>new RegExp(LLEVA.source,'iu').test(t)&&!ES_LA_COSA.test(t)&&!ES_LA_RAMPA(t);
const quitar=(t:string,r:RegExp)=>{const x=t.replace(r,' ').replace(/\s+([,.;?!])/g,'$1').replace(/\s+/g,' ').trim();return /\p{L}{3}/u.test(x)?x:t;};
/** The need without the condition; the same text when there is none. */
export function sinCondiciones(text:string):string{
 const t=deApoyo(text)?quitar(quitar(text,LLEVA),COMPANIA):text;return t.search(FACTURA)>=0?quitar(t,FACTURA):t;
}
const avisoDe=(text:string,locale:'es'|'en',lugares:boolean):string=>{const t=(es:string,en:string)=>({es,en})[locale];return [
 deApoyo(text)&&!OTRA_COSA.test(text)?t('No puedo filtrar la lista por acceso para silla de ruedas o movilidad reducida: confírmelo antes con ellos. Si un lugar lo tiene anotado, sale en su página.','I cannot filter the list by wheelchair or limited mobility access: please check with them first. If a place has it noted, its page shows it.'):'',
 lugares&&LLEVAN.test(text)?t('Pregúnteles antes si llevan a domicilio: no puedo filtrar la lista por eso.','Ask them first if they deliver: I cannot filter the list by that.'):'',
 /\b(?:d[eé]n?|dan?|entreguen?|emitan?|gives?|provides?|issues?) (?:me )?(?:las? |una? |an? )?(?:facturas?|invoices?|receipts?)/iu.test(text)&&text.search(FACTURA)>=0?t('Pregúnteles antes si dan factura: no puedo filtrar la lista por eso.','Ask them first if they give an invoice: I cannot filter the list by that.'):''].filter(Boolean).join(' ');};
/** Only of places: who works at one's home does it by trade. */
const LLEVAN=/\b(?:a domicilio|a (?:la|mi) casa|express|delivery|delivered|deliver|me l[oa]s? (?:trae|traen|traiga|traigan|lleva|llevan)|to my (?:house|home|place|door|hotel|room))\b/iu;
/** The results, saying what the list does not know. */
export function conCondiciones<R extends AsistenteReply>(r:R,text:string,locale:'es'|'en'):R{
 if(r.kind!=='answer'||!('items' in r)||!r.items?.length)return r;
 const aviso=avisoDe(text,locale,!(r.href??'').includes('/profesionales'));return aviso&&!r.text.includes(aviso)?{...r,text:`${aviso} ${r.text}`}:r;
}
