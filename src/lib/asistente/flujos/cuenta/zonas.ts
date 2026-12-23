import {definirFlujo,type Campo,type Datos,type Opcion} from '@/lib/asistente/flujos/tipos';
import {fold,partesDeZona,zonaDe} from '@/lib/asistente/flujos/leer';
import {cuenta,LO,NO_GUARDO,PIDE,soloConPerfil} from '@/lib/asistente/flujos/cuenta/servidor';
import {SIN_PERFIL,l,prefijo} from '@/lib/asistente/tools/crear/_comun';
import {lugarDe,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {getCantonsByProvince,PROVINCES} from '@/lib/data/cr-geography';
import {anyVideoConsultCategory} from '@/lib/data/categories';
import {activePlace,columnasDeLugares,conBase,conZona,lugaresDeLaFicha,needsBaseField,sinZona,zonasDe,type Zona} from '@/lib/professionals/zonas-de-atencion';
import type {ToolContext} from '@/lib/asistente/types';

/** The areas where a professional works at the client's place, saved with the columns of Mi perfil. The fixed place with its
 *  map pin is not touched: that one is edited in Mi perfil. */
const MODO:Opcion[]=[{id:'agregar',es:'Agregar zonas',en:'Add areas',alias:['agregar','agregar una zona','sumar','add']},{id:'quitar',es:'Quitar zonas',en:'Remove areas',alias:['quitar','quitar una zona','eliminar','remove']},{id:'cambiar',es:'Cambiarlas todas',en:'Replace them all',alias:['cambiar todas','todas','replace','all of them']}];
const nombre=(z:Zona):{es:string;en:string}=>{
 if(z==='pais')return {es:'Todo Costa Rica',en:'All of Costa Rica'};
 const p=partesDeZona(z);if(!p)return {es:z,en:z};
 return !p.cantonId?{es:`Toda la provincia de ${p.provincia}`,en:`All of ${p.provincia} province`}:p.canton===p.provincia?{es:`Cantón de ${p.canton}`,en:`${p.canton} canton`}:{es:p.etiqueta,en:p.etiqueta};
};
const nombres=(z:readonly Zona[],ctx:ToolContext)=>z.length?z.map(x=>nombre(x)[ctx.locale]).join('\n'):l(ctx,'Ninguna','None');
const PAIS=/\b(todo (el pais|costa rica)|a todo el pais|all (of )?costa rica|whole country|nationwide|everywhere in costa rica)\b/;
/** «Escazú, Santa Ana y toda la provincia de Heredia». What is not a place stays as «?name» so the question says which one. */
function leerZonas(t:string,soloLugares:boolean):Zona[]|null{
 const out:Zona[]=[];
 for(const parte of t.split(/[,;\n]|\s+(?:y|e|and)\s+/i)){
  const f=fold(parte);if(!f)continue;
  if(PAIS.test(f)){out.push('pais');continue;}
  const canton=/\bcanton (?:central )?(?:de |of )?(.+)$|^(.+) canton$/.exec(f),c=canton?PROVINCES.flatMap(p=>getCantonsByProvince(p.id)).find(x=>fold(x.name)===(canton[1]??canton[2])!.trim()):null;
  if(c){out.push(`canton:${c.id}`);continue;}
  const sin=f.replace(/\b(toda|all of|all|whole|la|the) (la |the )?(provincia|province)( de| of)? ?/g,'').replace(/\b(provincia|province)( de| of)?\b/g,'').trim();
  const p=/\b(provincia|province)\b/.test(f)?PROVINCES.find(x=>fold(x.name)===sin):null;
  if(p){out.push(`provincia:${p.id}`);continue;}
  const lugar=(soloLugares?null:lugarDe(sin))??lugarEnFrase(parte)?.lugar;
  if(lugar)out.push(zonaDe(lugar));else if(!soloLugares)out.push(`?${parte.trim().slice(0,60)}`);
 }
 const unicas=[...new Set(out)];return unicas.some(z=>!z.startsWith('?'))||(!soloLugares&&unicas.length)?unicas.slice(0,30):null;
}
const lugares=async(ctx:ToolContext)=>lugaresDeLaFicha((await cuenta.ficha(ctx))?.ubicacion??{});
/** The list of places after the change. */
async function quedan(d:Datos,ctx:ToolContext){
 const antes=await lugares(ctx),dichas=(Array.isArray(d.zonas)?d.zonas:[]) as Zona[];
 let p=antes;
 if(d.modo==='quitar')for(const z of dichas)p=sinZona(p,z);
 else{if(d.modo==='cambiar')for(const z of zonasDe(p))if(!dichas.includes(z))p=sinZona(p,z);for(const z of dichas)p=conZona(p,z);}
 return {antes,despues:p};
}
/** «Ya no trabajo en Atenas, ahora solo en Orotina»: the new places are the ones after «ahora solo». */
const SOLO_AHORA=/\b(?:ahora|now)\s+(?:trabajo\s+|atiendo\s+|i work\s+)?(?:solo|s[oó]lo|solamente|only|just)\s+(.+)$/i;
const zonas:Campo={clave:'zonas',tipo:'lista',etiqueta:{es:'Zonas',en:'Areas'},max:30,
 pregunta:d=>d.modo==='quitar'?{es:'¿Cuál zona quita?',en:'Which area do you remove?'}:{es:'¿Qué cantones o provincias? Puede decir varios: "Escazú, Santa Ana y toda la provincia de Heredia".',en:'Which cantons or provinces? You can say several: "Escazú, Santa Ana and all of Heredia province".'},
 opciones:async(d,ctx)=>d.modo==='quitar'?zonasDe(await lugares(ctx)).map(z=>({id:z,...nombre(z)})):[{id:'pais',...nombre('pais')}],
 leer:async(t,ctx,d)=>{
  if(d.modo==='quitar'){const f=fold(t),una=zonasDe(await lugares(ctx)).find(z=>[nombre(z).es,nombre(z).en].map(fold).includes(f));if(una)return [una];}
  return leerZonas(t,false);},
 extraer:t=>leerZonas(SOLO_AHORA.exec(t)?.[1]??t,true),
 validar:v=>{const mal=(v as string[]).find(z=>z!=='pais'&&!partesDeZona(z));return mal?{es:`No reconocí "${mal.replace(/^\?/,'')}". Escriba cantones o provincias de Costa Rica.`,en:`I did not recognize "${mal.replace(/^\?/,'')}". Type cantons or provinces of Costa Rica.`}:null;},
 mostrar:()=>''};
export default definirFlujo({
 id:'cambiar_zonas',interrumpe:false,
 titulo:{es:'Zonas donde atiende',en:'Areas where you work'},
 description:'Agregar, quitar o cambiar las zonas donde el profesional atiende a domicilio.',
 auth:'professional',
 empieza:new RegExp('^(?:ya no (?:trabajo|atiendo|voy)|(?:ahora|tambien)(?: tambien| solo)? (?:trabajo|atiendo)|i (?:no longer|now|also|now also) (?:work|serve)) (?:only |solo )?(?:en|a|in) (?!una? |la |el |a |the )|'+PIDE+'(?:cambi\\w*|actuali\\w*|edit\\w*|modific\\w*|agreg\\w*|anad\\w*|sum\\w*|quit\\w*|elimin\\w*|poner\\w*|change|update|set|edit|add|remove)\\b(?:'+LO+'(?:service |work |coverage )?(?:zonas?|areas?|cobertura|coverage)\\b(?! (?:verdes?|comun\\w*|green|common|de juego))|.{2,60} (?:a|de|to|from) (?:mis?|my) (?:zonas?|areas?|cobertura|coverage)\\b)'),
 campos:async(d,ctx)=>[
  {clave:'modo',tipo:'opcion',etiqueta:{es:'Cambio',en:'Change'},opciones:MODO,pregunta:{es:'¿Qué quiere hacer con sus zonas?',en:'What do you want to do with your areas?'},mostrar:()=>'',
   extraer:t=>{const f=fold(t);return SOLO_AHORA.test(t)?'cambiar':/\b(agreg\w*|anad\w*|sum(ar|e)|add|also|tambien)\b/.test(f)?'agregar':/\b(quit\w*|elimin\w*|remove|ya no)\b/.test(f)?'quitar':/\b(zonas?|areas?|cobertura|coverage)\b.{0,12}\b(a|por|to|son|are)\b/.test(f)&&leerZonas(t,true)?'cambiar':null;}},
  zonas,
  // «Todo Costa Rica» needs the canton where they start from, as in Mi perfil.
  ...(d.zonas&&needsBaseField((await quedan(d,ctx)).despues)?[{clave:'base',tipo:'zona' as const,precision:'canton' as const,etiqueta:{es:'Trabaja desde',en:'Works from'},pregunta:{es:'¿Desde qué cantón trabaja? Sirve para mostrarle a clientes cercanos; igual aparece en todo el país.',en:'Which canton do you work from? It is used to show you to nearby clients; you still appear nationwide.'},extraer:false as const,
   deLaCuenta:async(c:ToolContext)=>{const u=(await cuenta.ficha(c))?.ubicacion;return typeof u?.canton_id==='string'&&u.canton_id?`canton:${u.canton_id}`:null;}}]:[]),
 ],
 parameters:{type:'object',properties:{modo:{type:'string',description:'Qué hacer con las zonas.',enum:MODO.map(m=>m.id)},zonas:{type:'string',description:'Los lugares que nombró, separados por comas; texto vacío si no.'}},required:['modo','zonas']},
 confirmar:{es:'Guardar zonas',en:'Save areas'},
 async impide(d,ctx){
  const no=await soloConPerfil(ctx);if(no)return no;
  if(d.modo==='quitar'&&!zonasDe(await lugares(ctx)).length)return {text:l(ctx,'Todavía no tiene zonas. Dígame "agregar una zona" y la agregamos aquí.','You have no areas yet. Tell me "add an area" and we add it here.')};
  if(!Array.isArray(d.zonas)||!d.zonas.length)return null;
  const {despues}=await quedan(d,ctx);
  return despues.some(p=>activePlace(p)||(p.level==='country'&&p.homeService!==false))?null:{text:l(ctx,'Su perfil tiene que quedar con al menos una zona o un local. Si se cambia de lugar, dígame "cambiar mis zonas a..." y el lugar nuevo.','Your profile must keep at least one area or a fixed place. If you are moving, tell me "change my areas to..." and the new place.')};
 },
 async review(d,ctx){
  const {antes,despues}=await quedan(d,ctx),a=zonasDe(antes),b=zonasDe(despues),fuera=a.filter(z=>!b.includes(z)),nuevas=b.filter(z=>!a.includes(z));
  return [{label:l(ctx,'Sus zonas quedan','Your areas will be'),value:nombres(b,ctx)},...(nuevas.length?[{label:l(ctx,'Se agrega','Added'),value:nombres(nuevas,ctx)}]:[]),...(fuera.length?[{label:l(ctx,'Se quita','Removed'),value:nombres(fuera,ctx)}]:[]),...(nuevas.length||fuera.length?[]:[{label:l(ctx,'Nota','Note'),value:l(ctx,'Ya las tiene así.','They are already like this.')}])];
 },
 async execute(d,ctx){
  const f=await cuenta.ficha(ctx);if(!f)return {ok:false,error:SIN_PERFIL(ctx)};
  let {despues}=await quedan(d,ctx);
  if(needsBaseField(despues)){const base=partesDeZona(d.base)?.cantonId;if(!base)return {ok:false,error:NO_GUARDO(ctx),campos:['base']};despues=conBase(despues,base);}
  const videoconsulta=!!f.ubicacion.videoconsulta&&anyVideoConsultCategory(f.professions),c=columnasDeLugares(despues,{videoconsulta,videoEnTodoElPais:!!f.ubicacion.coverage_country});
  if(!await cuenta.guardarFicha(f.id,{...c.base,...c.lugares,...c.cobertura},ctx))return {ok:false,error:NO_GUARDO(ctx)};
  return {ok:true,text:l(ctx,'Listo: sus zonas quedaron guardadas. Los clientes de esos lugares ya lo encuentran.','Done: your areas are saved. Clients in those places can now find you.'),href:`${prefijo(ctx)}/dashboard/profesional?tab=profile&mode=offer&focus=location`,ctaLabel:l(ctx,'Ver mis zonas','See my areas')};
 },
 // The same change twice gives the same list.
 yaHecho(d,ctx){return this.execute(d,ctx);},
});
