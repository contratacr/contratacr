// Round 119: how the app is used, with ASISTENTE_ORDEN=1 (pantallas-de-la-app.ts). No model is asked here: a double stands for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs'),{cargar}=await import('./_carga.mjs');
const raiz=new URL('../../',import.meta.url),ruta=await rutaSinModelo(),c=cargar(raiz);
const {PANTALLAS,siguePantalla,pantallaPorRegla,textoDePantalla,elegirPantalla}=await c('lib/asistente/pantallas-de-la-app.ts'),{pareceDelUso,noEsDelUso}=await c('lib/asistente/uso-de-la-app.ts');
const G=globalThis.__asistente,LISTA='Diga cuál de la lista contesta EL MENSAJE';
/** `lista`: what the closed list is answered; `libre`: what the model that answers first writes. */
const conModelo=async(lista,libre,f)=>{const pedidos=[];G.ia={run:async(_m,x)=>{const s=x.messages[0].content.includes(LISTA)&&x.messages[0].content.startsWith('ContrataCR es');pedidos.push(s?'lista':'libre');return {response:s?JSON.stringify({n:lista}):libre};}};try{return {r:await f(),pedidos};}finally{G.ia=null;}};
const numero=async id=>{let sistema='';await elegirPantalla('x',[],async(_m,x)=>{sistema=x.messages[0].content;return {response:'{"n":0}'};});const cuando=PANTALLAS.find(p=>p.id===id).cuando;return Number(new RegExp(`^(\\d+)\\. ${cuando.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`,'m').exec(sistema)[1]);};
test('the plain questions, by rule and with no model',async()=>{
 for(const [q,x] of [['cuántos servicios puedo poner',/Hasta 5/],['cómo comparto mi perfil',/"Compartir"/],['quiero quitar un servicio que ya no hago',/"Quitar servicio"/],['dónde pongo cuánto cobro por hora',/"Precio desde"/],['cómo me verifico',/Verificación de identidad/],['cómo cambio el horario de mi restaurante',/Contacto, horario y descripción/],['how do I share my profile with a client',/"Share"/],['is there a limit on how many services I can list?',/Up to 5/],['cómo pongo una promoción',/formulario/],['cómo le contesto a alguien que me dejó una reseña',/no hay respuesta pública/]])assert.match((await charlaLocal(ruta,[q]))[0],x,q);
});
test('short messages after a screen: by rule the usual ones, and never a screen for «qué sigue» or «no me sale»',async()=>{
 const a=await charlaLocal(ruta,['cómo agrego un servicio a mi perfil','y cuántos puedo poner?','y las fotos?']);assert.match(a[1],/^Hasta 5/);assert.match(a[2],/Casos de éxito/);
 const b=await charlaLocal(ruta,['cómo publico un empleo','y cómo lo quito después?']);assert.match(b[1],/Eliminar/);
 const e=await charlaLocal(ruta,['how do I post a job','does it cost anything?','and how do I remove it later']);assert.match(e[2],/Close opening/);
 const dicho=id=>textoDePantalla(id,'es',{sesion:false,profesional:false}).texto;
 for(const [de,q,a] of [['app_empleo_publicar','y cómo lo quito después?','emp_cerrar'],['app_empleo_publicar','cómo lo edito','app_empleo_editar'],['app_promo_publicar','cómo la quito','app_promo_editar'],['app_foto_perfil','cómo la quito',null]])assert.equal(siguePantalla(q,[dicho(de),'otra cosa']),a,q);
 for(const q of ['no me sale','qué sigue','seguro?','que ocupo primero'])assert.equal(pareceDelUso(q,true,true),false,q);
 // Chosen again, the same text is not repeated: the model answers.
 const n=await numero('app_registro_pro'),{r}=await conModelo(n,'Depende del oficio.',()=>charlaLocal(ruta,['me quiero registrar como electricista','y para registrarme ocupo cédula?']));assert.doesNotMatch(r[1],/Como le decía/);
});
test('what already had its own answer keeps it with the order on',async()=>{
 const sinPantalla=f=>conModelo(1,'Escríbale a Soporte.',f);
 assert.match((await sinPantalla(()=>charlaLocal(ruta,['quiero registrar mi negocio','qué sigue']))).r[1],/se ve y se edita en Mi negocio/);
 assert.match((await sinPantalla(()=>charlaLocal(ruta,['cómo subo fotos']))).r[0],/¿Para cuál es\?/);
 assert.ok(!pareceDelUso('Quiero postularme para profesora de zumba en un gimnasio'));
});
test('the limit of promotions is the one of the page of a business (migration 603)',()=>{assert.match(textoDePantalla('app_promo_cuantas','es',{sesion:true,profesional:true}).texto,/hasta 5 vigentes/);});
test('advice, words to say and a new business are not a screen',()=>{
 for(const q of ['cómo contesto una reseña mala','cómo subo mis precios sin que se me vayan los clientes','cómo cambio el horario con mi jefe','cómo pongo un negocio de comida','necesito cambiar el horario de la entrega con el cliente','ocupo cotizar un flete y mudanza','que pongo en el perfil del curriculum'])assert.ok((noEsDelUso(q)||!pantallaPorRegla(q))&&!pareceDelUso(q),q);
 for(const q of ['como registro mi marca','cómo registro mi carro a mi nombre','si oculto mi perfil pierdo las reseñas?'])assert.equal(pantallaPorRegla(q),null,q);
});
test('in a chat about something else, only the words of the site',()=>{
 assert.equal(pareceDelUso('y donde subo las fotos',false,true),false);assert.equal(pareceDelUso('como lo pongo en mi perfil',false,true),true);
});
test('one that no rule has is chosen from the list, and the model does not write it',async()=>{
 const n=await numero('app_zonas'),{r,pedidos}=await conModelo(n,'Pregúntelo en Soporte.',()=>charlaLocal(ruta,['ahora trabajo también en Alajuela, cómo lo pongo']));
 assert.match(r[0],/Ubicación del servicio/);assert.deepEqual(pedidos,['lista']);
});
test('sent to support by the model, the list is read; with none in it, the answer of the model stays',async()=>{
 const n=await numero('app_guardar'),q='el muchacho me gustó, para tenerlo a mano otro día',a=await conModelo(n,'Para eso, pregunte en Soporte.',()=>charlaLocal(ruta,[q]));
 assert.match(a.r[0],/"Guardar"/);assert.deepEqual(a.pedidos,['libre','lista']);
 const b=await conModelo(0,'Para eso, pregunte en Soporte.',()=>charlaLocal(ruta,[q]));assert.match(b.r[0],/pregunte en Soporte/);
});
test('with a sum on screen it is about that',async()=>{
 const {r}=await conModelo(1,'Total: ₡125.000',()=>charlaLocal(ruta,['cotización para Mariela: pintura 45 mil, mano de obra 80 mil','agregue otro servicio, limpieza 20 mil']));assert.doesNotMatch(r[1],/Servicios/);
});
test('Mi negocio is not offered to whoever does not have it',()=>{
 for(const id of ['pro_cliente','pro_cita','pro_cobro'])for(const l of ['es','en']){const v=textoDePantalla(id,l,{sesion:true,profesional:true});assert.doesNotMatch(v.texto,/Mi negocio|My business/);assert.doesNotMatch(v.ruta??'',/pro_/);}
});
test('every button goes to a page or a section that exists',()=>{
 for(const p of PANTALLAS){const r=p.ruta;if(!r)continue;assert.ok(['','/(lista)'].some(g=>existsSync(new URL(`src/app/[locale]${r.split('?')[0]}${g}/page.tsx`,raiz))),r);assert.ok(p.ir,p.id);}
});
test.after(()=>ruta.cerrar());
