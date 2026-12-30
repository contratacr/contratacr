import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {pideFactura,VARIOS} from '@/lib/asistente/limites';
import {cotizaASuCliente} from '@/lib/asistente/interpretar';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';
import {planBusqueda,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {documentoNombrado,flujoDe} from '@/lib/asistente/flujos/registro';

/**
 * TWO THINGS IN ONE MESSAGE (25-Dec-2026): «un electricista en Alajuela y también hacer una cotización», «a resume and a cover letter».
 * Each one is answered. Only when both are certain by the rules: what follows «y» is most of the time more about the same thing
 * («una cotización de pintura y un techo»), and then the message stays whole. Two trades keep their own way (segundaNecesidad). Pure.
 */
const fold=unaVezPorTexto((t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f’']/g,'').toLowerCase(),200);
const PIDE=/\b(?:busco|buscamos|buscando|ocupo|ocupamos|necesito|necesitamos|quiero|quisiera|recomiend\w*|looking for|look for|need|want|wanna|find|get me)\b/;
/** Something that failed, told without asking: «my roof is leaking», «se me dañó la refri». */
const FALLO=/\b(?:my .{2,24} (?:is|are|wont|doesnt|keeps?|broke|stopped)\b|se (?:me|nos) \w+|tengo una? (?:fuga|gotera))/;
const HERRAMIENTAS=new Set(['hacer_cotizacion','hacer_cv','hacer_carta','publicar_empleo','publicar_promocion']);
const CORTE=/\s*(?:[,;.]\s*)?(?:\b(?:y|e|and|plus|de paso|adem[aá]s|tambi[eé]n|aparte|also)\b\s*)+|\s*[;.]\s+/giu;
/** How a part that only names the thing («y una carta») is handed to the rules. Read by them, never shown to anybody. */
const COMPLETA:Record<'es'|'en',Record<string,string>>={
 es:{busca:'necesito',donde:'en',hacer_cv:'Hacer mi currículum',hacer_carta:'Hacer mi carta de presentación'},
 en:{busca:'I need',donde:'in',hacer_cv:'Make my resume',hacer_carta:'Write my cover letter'},
};
/** «Son varias cosas, una llave que gotea y colgar unas repisas», asked for a handyman: jobs of different trades. The first one does not decide for the others: which goes first is asked. */
const INICIO=/^(?:(?:es que|es q|son|serian|tengo|hay|varias cosas|varios arreglos|a few things|several things|couple of things|its|there are|i have|i need|ocupo|necesito|need) ?[,:]? ?)+/i;
export function tareasDeTodero(text:string,antes:readonly string[],locale:'es'|'en'):string[]|null{
 if(text.length>200||!antes.slice(-2).some(x=>VARIOS.test(fold(x)))&&!VARIOS.test(fold(text)))return null;
 const xs=text.replace(/^.*\b(?:handy ?m[ae]n|toderos?|mil ?usos)\b(?: (?:que|para|to|for))?/i,'').split(CORTE).flatMap(x=>x.split(/\s*,\s*/)).map(x=>x.replace(INICIO,'').replace(/[.!?]+$/,'').trim()).filter(x=>x.split(/\s+/).length>1&&!lugarEnFrase(x));
 const de=xs.map(x=>objetivoDe(x,locale)?.etiqueta.es);return xs.length>1&&xs.length<5&&new Set(de).size>1?xs:null;
}
type Parte={clase:string;texto:string;lugar?:boolean};

function parteDe(t:string,locale:'es'|'en',antes:Parte|null):Parte|null{
 const f=fold(t).trim(),corta=f.split(/\s+/).length<=6;if(f.length<2)return null;
 if(cotizaASuCliente(t))return {clase:'hacer_cotizacion',texto:t};
 if(pideFactura(t))return {clase:'hacer_factura',texto:t};
 const id=flujoDe(t)?.id;if(id&&HERRAMIENTAS.has(id))return {clase:id,texto:t};
 const doc=antes&&corta&&/^(?:hac\w+ |make |write )?(?:un|una|la|el|mi|a|an|the|my) /.test(f)?documentoNombrado(t):null;
 if(doc)return {clase:doc,texto:COMPLETA[locale][doc]};
 if(id)return null;
 const pide=PIDE.test(f)||FALLO.test(f)||!!antes&&/^(?:a )?(?:quien|alguien|someone|somebody) /.test(f);
 // «Y un restaurante»: goes on with the search before it, never with a document.
 // «Se me perdió la llave y la copia tampoco aparece»: still the same story.
 if(!pide&&(!(antes?.clase.startsWith('busca:')&&corta)||/\b(?:tampoco|ni|no|neither|nor|not|esta|estan|aparece\w*|quedo|tiene|is|are|was|has|doesnt|didnt|cant)\b/.test(f)))return null;
 const texto=pide?t:`${COMPLETA[locale].busca} ${t}`,plan=planBusqueda(texto,locale);
 if((plan.tool==='buscar_empleos'||plan.tool==='buscar_promociones')&&plan.confianza==='alta')return {clase:plan.tool,texto};
 if(plan.tool!=='buscar_opciones'||!plan.objetivo||certezaDe(t,locale)!=='segura')return null;
 return {clase:`busca:${plan.objetivo.pagina?'lugar':'oficio'}:${plan.objetivo.etiqueta.es}`,texto,lugar:!!lugarEnFrase(t)};
}
export function dosPedidos(text:string,locale:'es'|'en'):[string,string]|null{
 if(text.length>260)return null;
 for(const m of text.matchAll(CORTE)){
  const a=text.slice(0,m.index).trim(),b=text.slice(m.index+m[0].length).trim();if(!a||!b)continue;
  const uno=parteDe(a,locale,null)??(documentoNombrado(a)&&PIDE.test(fold(a))?{clase:documentoNombrado(a)!,texto:a}:null),dos=uno&&parteDe(b,locale,uno);
  if(!uno||!dos||uno.clase===dos.clase)continue;
  const busca=(p:Parte)=>p.clase.startsWith('busca:');
  if(busca(uno)&&busca(dos)){
   if(uno.clase.startsWith('busca:oficio')&&dos.clase.startsWith('busca:oficio'))return null;
   // «Un plomero y una ferretería en Heredia»: the place is of both.
   const l=!uno.lugar&&dos.lugar?lugarEnFrase(b)?.lugar.etiqueta:null,l2=uno.lugar&&!dos.lugar?lugarEnFrase(a)?.lugar.etiqueta:null,en=COMPLETA[locale].donde;
   return [l?`${uno.texto} ${en} ${l}`:uno.texto,l2?`${dos.texto} ${en} ${l2}`:dos.texto];
  }
  return [uno.texto,dos.texto];
 }
 return null;
}
