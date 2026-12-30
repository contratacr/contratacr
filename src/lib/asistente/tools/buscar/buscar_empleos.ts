import {z} from 'zod';
import {normalizeText} from '@/lib/data/categories';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {categoriaDe,llaveDe,lugarDe,nucleo,prefijo,qs,respuesta,dondeTxt,type Item,sinRepetir} from '@/lib/asistente/tools/buscar/entender';
import {buscarEnTablero} from '@/lib/asistente/tools/buscar/tablero';
import type {JobPost} from '@/lib/jobs';

// Reutiliza el tablero de /empleos (marketplacePage) con sus filtros de la dirección: q, location, categoria,
// workplace (modalidad), employment (tipo) y experience (experiencia). propose() no guarda nada.
const GENERICO=/^(empleo|empleos|trabajo|trabajos|todos?|todas?|cualquiera|vacantes?|veo|ver|vea|miro)$/i;
/** The usual positions in both languages. The postings are in Spanish: «cook» is looked for as «cocinero», and in English it is called «cook». */
const PUESTOS:[RegExp,string,string][]=[
 [/^(?:ayudante|asistente) de cocina$|^kitchen (?:helper|assistant|hand)$/,'ayudante de cocina','kitchen helper'],[/^cociner[oa]$|^cook$|^line cook$/,'cocinero','cook'],[/^(?:saloner|meser|camarer)[oa]$|^wait(?:er|ress)$|^server$/,'salonero','waiter'],
 [/^cajer[oa]$|^cashier$/,'cajero','cashier'],[/^recepcionista$|^receptionist$/,'recepcionista','receptionist'],[/^(?:chofer|conductor|conductora)$|^driver$/,'chofer','driver'],
 [/^(?:guarda|guardia|oficial)(?: de)? seguridad$|^guarda$|^security (?:guard|officer)$/,'guarda de seguridad','security guard'],[/^miscelane[oa]$|^cleaner$|^janitor$/,'misceláneo','cleaner'],[/^bodeguer[oa]$|^warehouse (?:worker|clerk)$/,'bodeguero','warehouse worker'],
 [/^(?:vendedor|vendedora|dependiente|dependienta)$|^sales ?(?:person|clerk|rep|representative|associate)$/,'vendedor','salesperson'],[/^(?:niner[oa])$|^nanny$|^babysitter$/,'niñera','nanny'],[/^emplead[oa] domestic[oa]$|^housekeeper$|^maid$/,'empleada doméstica','housekeeper'],
 [/^(?:maestr[oa]|profesora?)$|^teacher$/,'profesor','teacher'],[/^(?:maestro|maestra|profesor|profesora) de ingles$|^english teacher$/,'profesor de inglés','English teacher'],[/^enfermer[oa]$|^nurse$/,'enfermero','nurse'],
 [/^(?:contador|contadora)$|^accountant$/,'contador','accountant'],[/^secretari[oa]$|^secretary$/,'secretaria','secretary'],[/^mecanic[oa]$|^mechanic$/,'mecánico','mechanic'],[/^jardiner[oa]$|^gardener$/,'jardinero','gardener'],
 [/^(?:albanil|albanila)$|^mason$|^bricklayer$/,'albañil','mason'],[/^(?:mensajer|repartidor)[oa]?$|^delivery (?:driver|person)$|^courier$/,'mensajero','delivery driver'],[/^barista$/,'barista','barista'],[/^bartender$/,'bartender','bartender'],
 [/^(?:agente de )?(?:servicio|atencion) al cliente$|^customer (?:service|support)(?: (?:agent|rep|representative))?$/,'servicio al cliente','customer service'],[/^(?:programador|programadora|desarrollador|desarrolladora)(?: de software)?$|^(?:software )?(?:developer|programmer)$/,'programador','software developer']];
const puestoEn=(q:string)=>{const t=normalizeText(q).replace(/[^a-z0-9]+/g,' ').trim();return PUESTOS.find(([r])=>r.test(t)||r.test(t.replace(/s$/,'')))??null;};

export default defineTool({
 name:'buscar_empleos',
 group:'buscar',
 description:"Buscar ofertas de empleo publicadas por puesto y zona, con modalidad (presencial, híbrido, remoto), tipo (tiempo completo, medio tiempo…) y experiencia. Úsela cuando la persona busca trabajo para ella.",
 parameters:params({"puesto":"Puesto o área de trabajo («salonero», «cajera», «bodega»); «empleo» si no dijo cuál.","lugar":"Provincia, cantón o distrito tal como lo escribió; texto vacío si no lo dijo.",
  "modalidad":"«presencial», «híbrido» o «remoto»; texto vacío si no lo dijo.","tipo":"«tiempo completo», «medio tiempo», «por contrato», «temporal» o «pasantía»; texto vacío si no lo dijo.","experiencia":"«sin experiencia» o los años que pidió («2 años»); texto vacío si no lo dijo."},["lugar","modalidad","tipo","experiencia"]),
 input:z.object({
 excluir:z.string().max(9000).optional().default(''),
 // Only who they are or when: any job («hola, tengo dieciséis años y quiero trabajar en vacaciones»).
 puesto:textoObligatorio(200).transform(x=>/^(?:(?:hola|buenas|buenos|dias|tardes|noches|hello|hi|hey|vacaciones|vacation|verano|summer|anos|years|old|tengo|soy|estudiante|student|menor|de|en|y|la|el|in|for|the|a|\d+) ?)+$/.test(normalizeText(x).replace(/[^a-z0-9]+/g,' ').trim())?'empleo':x),
 lugar:texto(200),
 modalidad:texto(40).optional().default(''),
 tipo:texto(40).optional().default(''),
 experiencia:texto(40).optional().default(''),
 }),
 auth:'public',
 write:false,
 status:'live',
 backedBy:"src/lib/marketplace/feed-server.ts (marketplacePage 'empleos')",
 async propose(input,ctx){
  const en=ctx.locale==='en',t=(es:string,english:string)=>en?english:es;
  const lugar=input.lugar?lugarDe(input.lugar):null;
  const generico=GENERICO.test(input.puesto.trim());
  const categoria=generico?null:categoriaDe(input.puesto,ctx.locale);
  const dicho=generico?'':nucleo(input.puesto,['trabajo','empleo','vacante','puesto','plaza'])||input.puesto,puesto=en&&dicho?puestoEn(dicho):null;
  // In English, the name the postings use to search and the English one to say it, whichever language the model named it in.
  const q=puesto?puesto[1]:dicho,nombre=puesto?puesto[2]:dicho;
  const extra={workplace:input.modalidad?llaveDe.modalidad(input.modalidad)||undefined:undefined,employment:input.tipo?llaveDe.tipo(input.tipo)||undefined:undefined,experience:input.experiencia?llaveDe.experiencia(input.experiencia)||undefined:undefined};
  const r=await buscarEnTablero<JobPost>('empleos',{categoria:categoria?.id,q,extra,lugar,viewerId:ctx.user?.id,locale:ctx.locale});
  const {WORKPLACE_TYPES,EMPLOYMENT_TYPES,formatJobSalary}=await import('@/lib/jobs');
  const items:Item[]=sinRepetir(r.items,input.excluir,x=>`/empleos/${x.id}`).slice(0,5).map(j=>({title:j.title,
   subtitle:[j.employer_name,j.workplace_type==='remote'?t('Remoto','Remote'):j.location_label||'Costa Rica',j.workplace_type!=='remote'?t(WORKPLACE_TYPES[j.workplace_type],{onsite:'On site',hybrid:'Hybrid',remote:'Remote'}[j.workplace_type]):'',t(EMPLOYMENT_TYPES[j.employment_type],{full_time:'Full time',part_time:'Part time',contract:'Contract',temporary:'Temporary',internship:'Internship'}[j.employment_type]),formatJobSalary(j,ctx.locale)||''].filter(Boolean).join(' · '),
   href:`${prefijo(ctx.locale)}/empleos/${j.id}`}));
  const que=generico?t('empleos','jobs'):t(`empleos de "${nombre}"`,`jobs for "${nombre}"`);
  const filtros=r.items.length?r.filtros:{...extra,q:q||undefined,location:lugar?(lugar.canton??lugar.provincia):undefined};
  const href=`${prefijo(ctx.locale)}/empleos${qs(filtros as Record<string,string|undefined>)}`;
  return respuesta({encontrados:items,repetidos:!!input.excluir&&r.items.length>0,que,pedido:lugar,usado:r.usado,href,locale:ctx.locale,ctaLabel:t('Ver todos los empleos','See all jobs'),
   vacio:{text:`${t('Por ahora no hay','For now there are no')} ${que} ${dondeTxt(lugar,en)}${lugar?t(' ni en el resto del país',' or in the rest of the country'):''}. ${t('Vea todos los empleos: se publican nuevos con frecuencia.','See all jobs: new ones are posted often.')}`,href:`${prefijo(ctx.locale)}/empleos`,ctaLabel:t('Ver todos los empleos','See all jobs')}});
 },
});
