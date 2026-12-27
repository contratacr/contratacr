// Round 79 (27-Dec-2026): nothing is said not to exist without the whole catalogue, and what happened with somebody is neither a search nor told changed.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs'),{NOMBRES,VISIBLES,conCatalogo,sinCatalogo}=await import('./_carga.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const {objetivoDe,certezaDe,tecnicoSinCategoria}=await import(src+'asistente/objetivo.ts'),{getCategoryLabel}=await import(src+'data/categories.ts'),{canonicalServiceId}=await import(src+'data/service-id-aliases.ts');
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto,van=async casos=>{for(const [l,t,si,no] of casos){const x=await dice(t,l);assert.match(x,si,t.join(' / '));if(no)assert.doesNotMatch(x,no,t.join(' / '));}};
const id=(t,l='es')=>objetivoDe(t,l)?.servicio??null;

test('every name of the catalogue is found by its name, in both languages, and none is denied',()=>{
 conCatalogo();
 for(const c of VISIBLES)for(const [t,l] of [[`busco ${c.label.toLowerCase()}`,'es'],[c.label,'es'],[`I need ${getCategoryLabel(c.id,'en')}`,'en']]){
  const o=objetivoDe(t,l),suya=o&&(o.servicio===c.id||o.servicio===canonicalServiceId(c.id)||o.etiqueta[l].toLowerCase()===getCategoryLabel(c.id,l).toLowerCase());
  assert.ok(suya,`${c.id}: ${t} → ${o?.etiqueta[l]}`);assert.ok(certezaDe(t,l),t);assert.equal(tecnicoSinCategoria(t,l),null,t);
 }
});
test('the name of a hidden duplicate brings to the service that has its people',()=>{
 for(const [i,l] of Object.entries(NOMBRES)){const viva=canonicalServiceId(i);if(viva===i||i.startsWith('paa_')/* «Colegio» is in its name. */)continue;const o=objetivoDe(`busco ${l.toLowerCase()}`);assert.ok(o,i);assert.ok(o.servicio===viva||o.servicio===i||o.pagina||VISIBLES.some(c=>c.id===o.servicio),`${i} → ${o.servicio}`);}
 for(const [t,s] of [['quiropodista','podologia'],['clases paa ucr itcr','preparacion_universitaria'],['instalacion de riego','riego_automatizado'],['tecnico linea blanca','reparacion_electrodomesticos']])assert.equal(id(t),s,t);
});
test('what was approved later is of its own service, by the words people use',()=>{
 for(const [t,s] of [['busco tecnico de ascensores','ascensores_y_escaleras_electricas'],['tecnico de elevadores','ascensores_y_escaleras_electricas'],['paneles solares','energia_solar_instalaciones'],['instalador de paneles solares','energia_solar_instalaciones'],['mecanico de motos','mecanica_de_motos'],['busco dermatologo','dermatologia'],['ginecologa','ginecologia'],['cardiologo','cardiologia'],['limpiar tanque septico','limpieza_de_tanques_septicos'],['lavar el tanque de agua','plomeria'],['tecnico de gps','servicio_de_rastreo_por_gps'],['ocupo foto para un pasaporte','fotografia'],['sacar el pasaporte','tramitacion_de_pasaportes_y_visados'],['apartamento con ascensor','bienes_raices'],['tecnico de alarmas','alarmas'],['arreglar licuadora quemada','reparacion_electrodomesticos'],['mecanico','mecanica']])assert.equal(id(t),s,t);
 for(const [t,s] of [['elevator technician','ascensores_y_escaleras_electricas'],['elevator repair','ascensores_y_escaleras_electricas'],['solar panels','energia_solar_instalaciones'],['solar panel installer','energia_solar_instalaciones'],['i need a dermatologist','dermatologia'],['motorcycle mechanic','mecanica_de_motos'],['gate technician','portones_electricos'],['tv technician','reparacion_de_televisores'],['septic tank pumping','limpieza_de_tanques_septicos'],['passport photo','fotografia']])assert.equal(id(t,'en'),s,t);
});
test('«there is none» only with the list read; without it, that it could not be checked',async()=>{
 await van([['es',['busco técnico de paneles solares en Heredia'],/^Sistemas de energía solar en Heredia/],['en',['looking for an elevator technician'],/^Elevators & escalators in/],['es',['tecnico de drones'],/No encontré en ContrataCR una categoría para "drones"/]]);
 try{sinCatalogo();await van([['es',['tecnico de ascensores'],/no pude revisar la lista completa.*no sé si hay una categoría para "ascensores"/,/No encontré/],['en',['solar panel technician'],/could not check the full list/]]);}finally{conCatalogo();}
});
test('a specialist with a category of their own keeps their price',()=>van([
 ['es',['cuanto cobra un urologo'],/urólogo: .*₡/],['es',['cuanto cobra un dermatologo'],/dermatólogo: .*₡/],['en',['how much is a neurologist'],/Neurologist visit/],['es',['cuanto cuesta limpiar un tanque septico'],/tanque séptico.*₡/s],
]));
test('what happened with somebody: what to do and the message, never a list',()=>van([
 ['es',['pedi 2 pizzas y llego solo una'],/¿Le escribo el mensaje\?/,/Pizza en|★/],['en',['the pizza came cold and it was the wrong one'],/Shall I write the message/,/★/],['en',['the restaurant charged me twice'],/ask for the extra one back/,/★/],
 ['es',['un carro me tapa la cochera'],/que lo mueva/,/parqueos|abogad/],['en',['someone parks in front of my driveway'],/move it/],['es',['mi hijo falto a la escuela ayer porque estaba enfermo'],/nota corta/,/tutor/i],['en',['my daughter missed school yesterday'],/short note/],
 ['es',['no voy a poder ir a la cita del salon'],/Avise cuanto antes/,/★/],['es',['se me olvido la cita con el dentista'],/Avise cuanto antes/,/★/],['en',['i have to move my hair appointment to friday'],/Let them know/],['en',['i cant make it to my cousins wedding'],/Let them know/,/music/],
 ['es',['se me perdio la llave de la bodega del vecino'],/Avísele hoy/,/★/],['es',['compre unos zapatos y ocupo otra talla'],/que se lo cambien/],['es',['la peluquera me dejo mal el tinte'],/avísele a quien lo hizo/],['es',['mi hermana quiere venirse a vivir conmigo y no quiero'],/con calma/],
]));
test('who asks for somebody, a place or a price still gets it',()=>van([
 ['es',['quiero una pizza en Heredia'],/^Pizza en Heredia/],['es',['busco un dentista, perdi la cita que tenia'],/^Odontología en/],['es',['compre una casa y ocupo un pintor'],/^Pintura en/],['es',['mi hijo no va bien en la escuela, ocupo tutor'],/^Tutorías académicas en/],['en',['i need a tutor, my son missed class'],/^Academic tutoring in/],['es',['compre una lavadora y no enciende, quien la revisa'],/Reparación de electrodomésticos en/],['es',['ocupo cambiar el porton de la entrada'],/^Herrería en/],
]));
test('«sí» writes it, also without the model, and with nothing added',()=>van([
 ['es',['compre una licuadora y a los 3 dias se quemo','si'],/"Buenas\. Compre una licuadora y a los 3 dias se quemo\. ¿Cómo me lo pueden resolver\?"/,/hace/],['es',['un carro me tapa la cochera','dale'],/Si es suyo, ¿lo puede mover, por favor\?/],['en',['my daughter missed school yesterday','yes please'],/"Hello\. My daughter missed school yesterday\./],
]));
test('a burnt appliance is unplugged if it is safe; who feels a shock does not touch it',()=>van([
 ['es',['compre una licuadora y a los 3 dias se quemo'],/Desenchúfelo.*solo si puede hacerlo sin peligro.*Nunca le eche agua.*Dígaselo hoy/s],['es',['la secadora huele a quemado'],/Desenchúfelo.*solo si puede.*Reparación de electrodomésticos/s],['es',['se quemo el microondas'],/Desenchúfelo/],['en',['my blender burned out'],/Unplug it.*only if it is safe.*Never put water/s],
 ['es',['la refri me pega corriente'],/^Antes que nada: no lo toque/,/desenchúf/i],['es',['se me quemo el arroz'],/./,/desenchúf/i],['es',['me queme con la plancha'],/agua fresca/,/desenchúf/i],
]));
test('the button of that notice is who repairs that appliance',async()=>{
 for(const [t,l,re] of [['la tele huele a quemado','es',/televisores/],['se me quemo la compu','es',/computadoras/],['se me quemo la licuadora','es',/electrodomésticos/],['my blender burned out','en',/appliance/i]]){const r=(await charla(ruta,[t],l)).at(-1);assert.match(JSON.stringify(r),re,t);assert.doesNotMatch(r.texto,/Electricidad/,t);}
});
const {comprobarEscrito,conSuPlazo,escritoDe}=await import(src+'asistente/otra-carta.ts');
const texto=(dichos,t,l='es',idioma=l)=>comprobarEscrito({tipo:'otro',nombre:'mensaje',idioma,texto:t,falta:[]},dichos,l)?.texto??'';
test('a date counted from the purchase does not become one counted from today, nor the other way',()=>{
 for(const [d,x,y] of [['compré una licuadora y a los 3 días se quemó','Compré una licuadora que se quemó hace tres días.','Compré una licuadora que se quemó a los tres días.'],['a la semana se dañó','Se dañó hace una semana.','Se dañó a la semana.'],['la compré hace 3 días y se quemó','Se quemó a los tres días.','Se quemó hace tres días.'],['la compré hace 3 días','La compré hace tres días.','La compré hace tres días.'],['it burned out after 3 days','It burned out three days ago.','It burned out after three days.'],['bought it 3 days ago','I bought it 3 days ago.','I bought it 3 days ago.'],['hace 2 semanas la compré y a los 3 días se quemó','La compré hace 2 semanas y se quemó hace 3 días.','La compré hace 2 semanas y se quemó a los 3 días.'],['me duró 3 días','Se quemó hace 3 días.','Se quemó a los 3 días.']])assert.equal(conSuPlazo(x,[d]),y,d);
 assert.match(texto(['compré una licuadora y a los 3 días se quemó','escríbale a la tienda'],['Buenas.','Compré una licuadora y se quemó hace tres días.']),/a los tres días/);
});
test('nobody is blamed for what another one did',()=>{
 for(const [d,mal,l] of [['the cleaner broke a vase','I am sorry that I broke a vase.','en'],['mi hijo rompió la ventana del vecino','Le escribo porque rompí la ventana.','es'],['el plomero dejó la fuga igual','Dejé la fuga igual.','es'],['la muchacha manchó el sillón','Manché el sillón.','es'],['mi hijo chocó el portón','Choqué el portón.','es'],['our dog scratched the door','I scratched the door.','en'],['mi hijo rompió la ventana','Fue mi culpa.','es']])assert.doesNotMatch(texto([d,l==='es'?'escríbale un mensaje':'write a message'],[mal],l),/romp|dejé|manch|choqu|broke|scratched|culpa/i,d);
 assert.match(texto(['rompí la ventana del vecino','escríbale un mensaje'],['Rompí la ventana.']),/Rompí/);assert.match(texto(['i broke a vase','write a message'],['I broke a vase.'],'en'),/I broke a vase/);
});
test('whoever gets it is spoken to, also when it is asked for in the other language',()=>{
 assert.match(texto(['i need to cancel the gardener this week, we have visitors','write it in spanish please'],['Buenas.','Necesito cancelar el servicio del jardinero esta semana.','Tenemos visitas.'],'en','es'),/cancelar su servicio esta semana/);
 assert.match(texto(['hay que cancelar al plomero esta semana','escríbale un mensaje'],['Necesito cancelar el servicio del plomero esta semana.']),/cancelar su servicio/);
});
test('shorter keeps the reason and the thanks they asked for',async()=>{
 const previo='Buenas tardes. Quería avisarle que no puedo ir el lunes porque mi hijo está enfermo. Muchas gracias por todo.',run=async()=>({choices:[{message:{content:JSON.stringify({tipo:'otro',nombre:'mensaje',idioma:'es',texto:['No puedo ir el lunes.'],falta:[]})}}]});
 const x=await escritoDe(['no puedo ir el lunes porque mi hijo está enfermo, escríbale a mi jefe y póngale gracias por todo','más corto'],'es',run,{},true,'',previo);
 assert.match(x.texto,/porque mi hijo está enfermo/);assert.match(x.texto,/gracias por todo/i);assert.ok(x.texto.length<previo.length);
});
