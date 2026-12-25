// Every button, link and option of the assistant leads where it says. No model, network or database: the model is a double that fails,
// and a tapped option that needs it is a failure. A destination nobody checked (a new route in the code of the assistant) fails too.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{ruta.contadas++;throw new Error('no model here');}});ruta.contadas=0;
const D=await import('./_destinos.mjs'),I=await import('./_inventario.mjs');
const src=m=>import(new URL(`../../src/${m}`,import.meta.url).href);
const {getAllCategories,getCategoryLabel}=await src('lib/data/categories.ts'),{getTool,proposeCall}=await src('lib/asistente/registry.ts'),{PANTALLAS}=await src('lib/asistente/tools/general/abrir_herramienta.ts');
const {laHerramienta,paraUnCliente,vaALaHerramienta,SOLO_DE_QUIEN_OFRECE}=await src('lib/asistente/a-la-herramienta.ts'),{respuestaFija}=await src('lib/asistente/limites.ts'),{respuestaDelSitio}=await src('lib/asistente/sobre-el-sitio.ts');
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const PERSONAS=['visitante','cliente','profesional'],IDIOMAS=['es','en'],vistas=new Set(),formas=new Set();
const sesion=q=>({visitante:null,cliente:{id:'c',isProfessional:false,isAdminPro:false},profesional:{id:'p',isProfessional:true,isAdminPro:false}})[q];
/** Checks every address of an answer and keeps it for the count. */
function revisar(r,{locale,quien,de},mal){for(const e of D.enlacesDe(r)){vistas.add(e.href);formas.add(D.forma(e.href));for(const p of D.problemas(e.href,{locale,quien}))mal.push(`${p}: ${e.href} [${e.texto}] <- ${de} (${quien})`);}}
const nada=mal=>assert.deepEqual([...new Set(mal)].slice(0,30),[],`${new Set(mal).size} destinos con problema`);
const casos=(f,re=/case '([\w-]+)'/g)=>[...new Set([...D.lee(f).matchAll(re)].map(m=>m[1]))];

test('pantallas, herramientas, respuestas fijas y ayuda de registro: cada enlace existe y abre vacío',async()=>{
 const mal=[];let n=0;
 const temasSitio=casos('src/lib/asistente/sobre-el-sitio.ts'),fijos=casos('src/lib/asistente/limites.ts'),registro=[...(/const TEMAS=\[([^\]]+)\]/.exec(D.lee('src/lib/asistente/tools/crear/ayuda_registro.ts'))[1]).matchAll(/'(\w+)'/g)].map(m=>m[1]);
 const herramientas=[...D.lee('src/lib/asistente/a-la-herramienta.ts').split('const DESTINOS')[1].split('\n};')[0].matchAll(/^ (\w+):\{es:/gm)].map(m=>m[1]);
 assert.ok(temasSitio.length>30&&fijos.length>30&&registro.length>10&&herramientas.length>15&&herramientas.every(vaALaHerramienta),'se leen las listas del código');
 for(const quien of PERSONAS)for(const locale of IDIOMAS){
  const ctx={locale,user:sesion(quien),today:{date:'2026-12-25',weekday:'viernes'}},ve=(r,de)=>{n++;revisar(quien==='cliente'?paraUnCliente(r,locale):r,{locale,quien,de},mal);};
  for(const p of PANTALLAS)ve(await proposeCall({tool:getTool('abrir_herramienta'),input:{pantalla:p,servicio:'plomero',lugar:'Heredia'}},ctx),`pantalla ${p}`);
  for(const h of herramientas)for(const [datos,path] of [[{},'/asistente'],[{profesional:'ana-mora-plomeria',empleo:'cajera-heredia-0a1b2c3d'},'/profesionales/ana-mora-plomeria'],[{},'/empleos/cajera-heredia-0a1b2c3d'],[{},'/solicitudes/pintar-sala-0a1b2c3d']])ve(laHerramienta(h,ctx,datos,path),`herramienta ${h}`);
  for(const t of temasSitio)for(const x of ['','mi cotización no aparece','mi currículum no aparece'])ve(respuestaDelSitio(t,locale,x),`sitio ${t}`);
  for(const t of fijos)ve(respuestaFija(t,locale),`fija ${t}`);
  for(const tema of registro)ve(await proposeCall({tool:getTool('ayuda_registro'),input:{tema,negocio:''}},ctx),`registro ${tema}`);
 }
 assert.ok(n>900);nada(mal);
});

test('cada categoría, en todo el país, por provincia y por cantón, con y sin resultados: los filtros son los que la página entiende',async()=>{
 const mal=[],LUGARES=[['',null],['Heredia','heredia'],['Grecia, Alajuela','grecia']];
 for(const hay of [true,false])await I.conResultados(hay,async()=>{for(const locale of IDIOMAS)for(const c of getAllCategories())for(const [lugar,slug] of LUGARES){
  const que=getCategoryLabel(c.id,locale),ctx={locale,user:null,today:{date:'2026-12-25',weekday:'viernes'}};
  for(const extra of hay?[{abierto_ahora:''},{abierto_ahora:'sí'}]:[{abierto_ahora:''}]){
   const r=await proposeCall({tool:getTool('buscar_opciones'),input:{que,lugar,excluir:'',...extra}},ctx);revisar(r,{locale,quien:'visitante',de:`${que} ${lugar}`},mal);
   // Without the place only when the answer says it looked further.
   if(hay&&slug&&r.href&&!decodeURIComponent(r.href).toLowerCase().includes(slug)&&!/\bno (?:encontré|hay|tengo)|found no|have not found|there are no\b/i.test(r.text))mal.push(`el botón pierde el lugar: ${r.href} <- ${que} en ${lugar}`);
   if(!r.href&&!r.items?.length&&!r.followUps?.length)mal.push(`sin salida: ${que} en ${lugar} (${hay})`);
  }
  if(!lugar){const p=await proposeCall({tool:getTool('ver_precios'),input:{servicio:c.id,lugar:'',trabajo:''}},ctx);revisar(p,{locale,quien:'visitante',de:`precio de ${que}`},mal);}
 }});
 nada(mal);
});

test('los tableros y las fichas: con y sin publicaciones, con y sin lugar',async()=>{
 const mal=[];
 for(const hay of [true,false])await I.conResultados(hay,async()=>{for(const locale of IDIOMAS)for(const lugar of ['','Heredia','Grecia, Alajuela']){
  const ctx={locale,user:null,today:{date:'2026-12-25',weekday:'viernes'}},ve=async(t,input)=>revisar(await proposeCall({tool:getTool(t),input},ctx),{locale,quien:'visitante',de:`${t} ${JSON.stringify(input)}`},mal);
  for(const modalidad of ['','remoto','presencial','hibrido'])for(const tipo of ['','medio tiempo','tiempo completo'])await ve('buscar_empleos',{puesto:'cajera',lugar,modalidad,tipo,experiencia:''});
  for(const puesto of ['empleo','lo que sea','cualquier cosa','anything'])await ve('buscar_empleos',{puesto,lugar,modalidad:'',tipo:'',experiencia:'sin experiencia'});
  for(const servicio of ['','pintura','plomería'])await ve('buscar_solicitudes',{servicio,lugar});
  for(const tema of ['','belleza','pintura'])await ve('buscar_promociones',{tema,lugar});
 }});
 nada(mal);
});

const DICHOS={
 es:['Encontrar un profesional','Dónde comer','Publicar una solicitud','Buscar empleo','Buscar clientes','Ver promociones','Cuánto cuesta un servicio','Encontrar una tienda','un plomero en Heredia','quiero sushi en Escazú','veterinaria cerca de mí','hotel en Jacó','farmacia abierta ahora en Heredia','abogado por videollamada','cuánto cuesta un electricista','registrar mi negocio','quiero ofrecer mis servicios','crear una cuenta','iniciar sesión','olvidé mi contraseña','mis favoritos','ver mis solicitudes','ver mis mensajes','una cotización','hacer una cotización','hacer mi currículum','publicar un empleo','publicar una promoción','cambiar mis precios','cambiar mi horario','cambiar mis zonas','hablar con una persona','qué categorías hay','guía de precios','cómo funciona la videoconsulta','la página está en inglés?','busco trabajo de cajera en Heredia','solicitudes de pintura en Heredia','promociones de belleza','un técnico','Necesito un profesional','Es una urgencia','Mi carro no enciende','Necesito un diagnóstico','San Rafael','asdf qwer','tabla de surf','necesito floristería','necesito pastelería y repostería','Flores','un plomero en Heredia y pintar la casa'],
 en:['Find a professional','Where to eat','Post a request','Find a job','Find clients','See promotions','a plumber in Heredia','vet near me','pharmacy open now in Heredia','lawyer by video call','how much is an electrician','register my business','I want to offer my services','create an account','sign in','I forgot my password','my favorites','a quote','make a quote','make my resume','post a job','change my prices','change my hours','talk to a person','what categories are there','price guide','how do video consultations work','is the site in Spanish?','cashier job in Heredia','beauty promotions','a technician','It is urgent','My car will not start','San Rafael','asdf qwer','surfboard','I need butcher shops & produce stores','I need bakery'],
};
/** What the pages themselves put as something to tap (partes.tsx, service-assistant-card.tsx). */
const DE_LAS_PAGINAS=(()=>{const s=D.lee('src/components/asistente/partes.tsx');return IDIOMAS.map(l=>[l,[...(new RegExp(`${l}: \\[([^\\]]+)\\]`).exec(s.slice(s.indexOf('EJEMPLOS')))?.[1]??'').matchAll(/"([^"]+)"/g)].map(m=>m[1])]);})();

test('cada opción que se toca se entiende sin el modelo: nunca "no le entendí" ni la misma pregunta otra vez',async()=>{
 const mal=[];let toques=0;
 assert.ok(DE_LAS_PAGINAS.every(([,x])=>x.length>=4),'se leen las opciones de la pantalla');
 for(const quien of PERSONAS)for(const hay of quien==='visitante'?[true,false]:[true])await I.conCuenta(quien,()=>I.conResultados(hay,async()=>{const ya=new Set();
  for(const [locale,propias] of DE_LAS_PAGINAS)for(const dicho of new Set([...propias,...DICHOS[locale]]))await I.recorrer(ruta,I.nueva(locale),dicho,{hondo:quien==='visitante'?hay?3:2:1,vistas:ya,
   ver:(de,r)=>{revisar(r,{locale,quien,de},mal);if(!D.enlacesDe(r).length&&!D.opcionesDe(r).length&&!r.flujo)mal.push(`sin salida: ${de}`);},
   toque:(c,o,d,n)=>{toques++;for(const p of I.malDelToque(c,o,d,n))mal.push(`${p}: ${c.msgs.filter(m=>m.role==='user').map(m=>m.body).join(' > ')} >> [${o.label}] (${locale} ${quien}${hay?'':' vacío'}) => ${d.replies.map(r=>r.text).join('|').slice(0,90)}`);}});}));
 if(process.env.DETALLE){log(`destinos ${vistas.size}, formas ${formas.size}, toques ${toques}`);for(const m of new Set(mal))log(m);}
 assert.ok(toques>500);nada(mal);
});

/** Written in the code and not offered by the public assistant: what each one is. */
const NO_SE_OFRECE=new Map([['/asistente','el asistente mismo'],['/admin','la pantalla, no una respuesta'],['/dashboard/pro','Mi negocio'],['/trabajo/*','Mi negocio'],['/dashboard/profesional?tab=pro_company&empresa=integraciones','Mi negocio'],
 ...['/dashboard/profesional?mode=use&tab=sent_projects&project=*','/dashboard/profesional?tab=*','/login?redirect=*','/mensajes?conversation=*','/publicar-solicitud?borrador=1','/empleos/mis-empleos'].map(x=>[x,'formularios del chat, apagados (ASISTENTE_FLUJOS)'])]);
test('un destino nuevo en el código del asistente no pasa sin su comprobación',()=>{
 const raiz=new URL('../../',import.meta.url),mal=[],hay=new Set();
 const archivos=[...readdirSync(new URL('src/lib/asistente',raiz),{recursive:true}).filter(f=>f.endsWith('.ts')).map(f=>`src/lib/asistente/${f}`),'src/app/api/asistente/route.ts','src/app/api/ai-assistant/route.ts','src/components/landing/ai-concierge.tsx','src/components/asistente/partes.tsx'];
 for(const f of archivos){const s=readFileSync(new URL(f,raiz),'utf8').replace(/^\s*\/\/.*$/gm,'').replace(/\/\*[\s\S]*?\*\//g,' ');
  for(const [,x] of s.matchAll(/(?:['"`]|\})(\/[a-z][a-z-]*(?:\/(?:[a-z-]+|\$\{[^}]*\}))*(?:\?[^'"`\s]*)?)(?=['"`$])/g)){
   if(/^\/(?:api|en|es|i|g)(?:\/|$)/.test(x))continue;
   const h=x.replace(/\$\{[^}]*\}?/g,'*');hay.add(h);if(NO_SE_OFRECE.has(h))continue;
   for(const p of D.problemas(h.replace(/\*/g,'ana-mora'),{quien:'profesional'}))mal.push(`${p}: ${h} en ${f}`);
  }}
 assert.ok(hay.size>45,`${hay.size}`);
 assert.deepEqual([...NO_SE_OFRECE.keys()].filter(x=>!hay.has(x)),[],'excepciones que ya no existen');
 nada(mal);
});

test('lo que es solo de quien ofrece servicios es lo mismo que dice el panel, y el cambio de idioma sí cambia el idioma',async()=>{
 const panel=/const OFFER_ONLY[^=]*= new Set<Tab>\(\[([^\]]*)\]/.exec(D.lee('src/app/[locale]/dashboard/profesional/mi-panel.tsx'))[1];
 assert.deepEqual([...panel.matchAll(/"([a-z_]+)"/g)].map(m=>m[1]).sort(),[...SOLO_DE_QUIEN_OFRECE].sort());
 const {stripTypeScriptTypes}=await import('node:module'),{rutaConIdioma,prefijoDeIdioma}=await src('lib/prefijo-de-idioma.ts');
 const f=stripTypeScriptTypes(/export function localizedDestination[\s\S]*?\n\}\n/.exec(D.lee('src/components/landing/ai-concierge.tsx'))[0].replace('export ','')),va=new Function('rutaConIdioma','prefijoDeIdioma',`${f}return localizedDestination;`)(rutaConIdioma,prefijoDeIdioma);
 assert.equal(va(respuestaFija('idioma','es').href,'es'),'/en');assert.equal(va(respuestaFija('idioma','en').href,'en'),'/');
 assert.equal(va('/soporte','en'),'/en/soporte');assert.equal(va('/en/soporte','es'),'/soporte');
});
test('el comprobador sí ve lo que está mal',()=>{
 for(const [h,re] of [['/profesionales?modalidad=videoconsulta',/modalidad/],['/publicar-solicitud?categoria=plomeria',/vacía/],['/dashboard/profesional?tab=no_existe',/no existe/],['/no-existe',/no hay página/],['/restaurantes?province=Heredya',/provincia/],['/empleos?workplace=luna',/no entiende/],['/guias-de-precios/xx',/guía/]])assert.match(D.problemas(h).join(),re,h);
 assert.match(D.problemas('/soporte',{locale:'en'}).join(),/idioma/);assert.match(D.problemas('/dashboard/profesional?tab=services',{quien:'cliente'}).join(),/solo de quien ofrece/);
});
test('lo que se dice con palabras sueltas y se contesta sin el modelo',async()=>{
 const uno=async(t,l='es')=>{ruta.contadas=0;const r=(await I.decir(ruta,I.nueva(l),t)).replies[0];assert.equal(ruta.contadas,0,t);return r;};
 for(const [t,l] of [['¿hay algo gratis?','es'],['hay algo gratis en Heredia?','es'],['is there anything free?','en']])assert.equal((await uno(t,l)).text,respuestaFija('ccr_costo',l).text,t);
 for(const t of ['cotización con IVA y mi logo','necesito una cotización que lleve IVA y logo'])assert.equal((await uno(t)).href,'/cotizar',t);
 assert.match((await uno('busco trabajo de lo que sea en Heredia')).href,/^\/empleos/);
 for(const t of ['cotización de un logo','hay clases gratis de inglés']){const r=(await I.decir(ruta,I.nueva('es'),t)).replies[0];assert.notEqual(r.href,'/cotizar');assert.notEqual(r.text,respuestaFija('ccr_costo','es').text,t);}
});
