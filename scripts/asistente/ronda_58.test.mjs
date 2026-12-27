// node --test scripts/asistente/ronda_58.test.mjs
// Round 58: first aid on a bed and with blood, measures of an edge, amounts told one by one, messages for one person, a loose word that is not a trade, and
// no two texts of the site that say opposite things (how to sign in, notices, statistics, password, who sees the address).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),raiz=new URL('../../',import.meta.url);
const V=await import(new URL('src/lib/asistente/respuestas-verificadas.ts',raiz).href),E=await import(new URL('src/lib/asistente/elegir-respuesta.ts',raiz).href);
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('compressions on a bed: start there, do not lose time',()=>van([
 ['es',['mi papa no responde y no respira','esta en la cama'],/empiece ahí mismo.*más hondo/,/tiendas|muebles/i],
 ['en',['my dad is not breathing and not responding','he is in bed'],/right there|start there|on the bed/i],
 ['es',['mi hijo se quemo con agua hirviendo','le quito el pantalon'],/pegad/],
]));
test('the measure of an edge is metres, not an area',()=>van([
 ['es',['cuanto rodapie ocupo para un cuarto de 4 por 3'],/14 metros/,/12 m²/],
 ['es',['quiero poner zacate en un patio de 8 por 5','cuantos metros son','y si le pongo una cerca alrededor'],/26 metros/],
 ['es',['cuanta ceramica ocupo para un piso de 4 por 3'],/12 metros cuadrados/],
]));
test('amounts one by one and split among people',()=>van([
 ['es',['pinte dos apartamentos, uno en 180 mil y el otro en 210'],/390[.,]?000/],
 ['es',['ayudeme con una cotizacion','3 puertas a 45 mil cada una'],/135[.,]?000/],
 ['es',['son 5 horas a 6 mil la hora','cuanto cobro'],/5 × ₡6.000 = ₡30.000/],
 ['es',['arregle dos refris, el primero 35 mil y el segundo 42 mil','sume las dos'],/= ₡77.000/],
 ['es',['entre 4 pagamos un alquiler de 320 mil','y si se va uno'],/₡320.000 ÷ 3/],
 ['es',['la mitad de 85 mil'],/₡42.500/],
 ['es',['cuanto es 13 por ciento de 200 mil'],/₡26.000/],
 ['es',['la mitad de 85 mil y le sumo 20'],/./,/₡42/],
 ['es',['necesito un mensaje para cobrarle a un cliente, me debe 50 mil'],/pendientes ₡50.000/],
 ['es',['somos 6 y la cena salio en 84 mil, cuanto le toca a cada uno'],/14[.,]?000/],
]));
test('to one person: a message for them, never a list of who does it',()=>van([
 ['es',['ocupo una señora que limpie en heredia','digale por favor a doña marta que mañana no venga'],/pedirle que mañana no venga/,/Cuánto me cobraría/],
 ['es',['digale por favor a doña marta que mañana no venga','es que voy a salir','ayudeme a escribirselo','que sea amable'],/espero que esté bien.*mañana no venga.*Voy a salir/s,/escribirselo/],
 ['en',['write a message to my landlord, the water heater is broken','its been a week','mention that i have a baby'],/water heater is broken.*a week.*I have a baby/s,/mention/],
 ['es',['el carpintero me dejo mal el mueble','escribame algo para reclamarle','mas firme'],/Me dejó mal el mueble.*por escrito/s,/Qué quedó mal/],
 // Never the opposite of what they said.
 ['es',['el carpintero no termino el mueble y ya le pague todo','escribame algo para reclamarle'],/\. No terminó el mueble y ya le pagué todo/],
 ['es',['el pintor nunca volvio y quedo todo a medias','escribame algo para reclamarle'],/Nunca volvió/],
 ['en',['the plumber never came back and left a leak','write something to complain'],/never came back/i],
 ['es',['el carpintero me dejo mal el mueble','escribame algo para reclamarle','y si no me contesta'],/MEIC/],
 ['es',['escriba un mensaje para mi vecino, que el perro ladra toda la noche','ahora en ingles'],/no se las traduzco/],
 ['es',['digale a alguien que venga a arreglar el techo'],/Techos/],
]));
test('the message to copy has only what is of the job',()=>van([
 ['es',['ocupo un pintor en heredia','son tres cuartos','y si despues quiero cambiar la zona','o sea que ustedes no mandan a nadie','deme el mensaje'],/son tres cuartos/,/ustedes no|cambiar la zona/],
 ['es',['ocupo alguien que me cuide a mi papa en curridabat','tiene alzheimer','que le pregunto antes de contratar','escriba el mensaje y diga que el no camina solo'],/Detalles: tiene alzheimer; el no camina solo/,/que le pregunto/],
 ['es',['busco fotografo para un bautizo en cartago','y que mi tia es alergica al flash','deme el mensaje'],/Detalles: mi tia es/],
 ['es',['busco fotografo para un bautizo en cartago','es el 17 de enero a las 10','somos como 30','pongale que quiero las fotos digitales nada mas','y que mi tia es alergica al flash','deme el mensaje'],/17 de enero.*como 30.*digitales.*mi tia/s],
 ['es',['ocupo pintor en heredia','que no use cloro','deme el mensaje'],/que no use cloro/],
]));
test('a loose word is not a trade when they ask about the site',()=>van([
 ['es',['tienen oficina donde uno pueda ir'],/No tengo una oficina/],
 ['es',['donde queda la oficina de correos'],/Correos/],
 ['es',['le deje una reseña a un taller','y si el me contesta feo'],/responder en público/,/Abogad/],
 ['es',['publique una solicitud','cuantas propuestas me pueden llegar'],/No hay un máximo/],
 ['es',['publique una solicitud','ellos ven mi direccion'],/provincia y el cantón/],
 ['es',['ando buscando trabajo de bodeguero','segundo, ando buscando trabajo de bodeguero'],/./,/segundo/],
 ['es',['como funcionan los empleos'],/Postularme/,/funcionan"/],
 ['es',['soy electricista y me quiero registrar','como me escriben los clientes'],/Desde su perfil/],
 ['en',['what happens after i write to someone','they havent answered in two days'],/Seen/,/applications/],
 ['en',['can they see that i read their message'],/Read receipts/],
 ['en',['thanks, one more thing, is there an iphone app'],/App Store/,/repair/i],
 ['en',['can i find someone who speaks english'],/language filter/],
 ['es',['que no me lleguen tantos avisos'],/ajustes del teléfono/],
 ['es',['el curriculum me salio en dos hojas y la segunda casi vacia'],/basta una página/],
 ['es',['soy electricista y quiero aparecer','cobran comision','cuanto dura en salir publicado'],/poco después de terminar el registro/],
 ['es',['se puede compartir un perfil por whatsapp'],/Copiar enlace/],
 ['es',['como hago una cuenta','la clave cuantas letras lleva'],/8 caracteres/],
 ['es',['solo quiero que alguien me arregle el televisor en tibas','como lo llamo'],/botón de contacto/],
 ['es',['ocupo pintor en heredia','a cuantos le escribo'],/dos o tres/],
]));
test('money asked for a job is warned about',()=>van([
 ['es',['vi un empleo de cajera y ya aplique','me piden plata para el uniforme'],/no pague nada para que le den un trabajo/],
 ['es',['tengo que pagar un curso para que me den el trabajo'],/no pague nada para que le den un trabajo/],
 ['es',['vi un empleo de cajera y ya aplique','como reporto ese anuncio'],/Reportar/],
]));
test('about a resume, never what is of the letter',()=>{
 for(const l of ['es','en'])assert.doesNotMatch(E.textoVerificado('doc_carta_larga',l,{sesion:false,profesional:false,asunto:'cv'}).texto,/cuatro párrafos|four (?:short )?paragraphs/);
 for(const l of ['es','en'])assert.match(E.textoVerificado('doc_paginas',l,{sesion:false,profesional:false,asunto:'carta'}).texto,/Una sola página|One page only/);
});
test('a text for a document: what they were is not what they are, and it is not English lessons',()=>van([
 ['en',['write my cover letter','i was a nanny for 4 years'],/* Since round 67 the text has their own words, and nothing else. *//"I was a nanny for 4 years"/,/I am a nanny/],
 ['es',['necesito una carta para un trabajo en un banco','trabaje de cajera 3 años en una tienda','escribame la carta'],/Trabajé de cajera 3 años en una tienda/],
 ['es',['hacer mi curriculum','soy salonero, 6 años en un restaurante en jaco','escribame el resumen','y ahora en ingles'],/no se las traduzco/,/Clases/],
]));
test('somebody who does not breathe: how to press is about the chest, not a cloth on a wound',()=>van([
 ['es',['mi abuelo no responde y no respira','cuantas veces le aprieto'],/30 compresiones/,/tela limpia/],
 ['es',['mi abuelo no responde y no respira','ya viene la ambulancia, sigo?'],/30 compresiones/,/tela limpia/],
 ['en',['my friend is not breathing','how many times do i press'],/30 hard/,/clean cloth/],
 ['en',['my friend is not breathing','do i keep going until they come'],/30 hard/],
 ['es',['mi hijo se corto la mano y le sangra mucho','como le aprieto'],/tela limpia/,/30 compresiones/],
]));
test('every checked answer exists, once, and is short',()=>{
 assert.equal(new Set(V.VERIFICADAS.map(v=>v.id)).size,V.VERIFICADAS.length);
 for(const v of V.VERIFICADAS)for(const l of ['es','en']){const r=E.textoVerificado(v.id,l,{sesion:false,profesional:false,asunto:null});assert.ok(r?.texto&&r.texto.length<=390,v.id+' '+l);}
});

// ---- No two texts that say opposite things. Every sentence written in the code of the assistant and of the guided answers is read.
const archivos=d=>readdirSync(new URL(d,raiz)).flatMap(f=>{const p=`${d}${f}`;return statSync(new URL(p,raiz)).isDirectory()?archivos(`${p}/`):p.endsWith('.ts')?[p]:[];});
const frases=[...archivos('src/lib/asistente/'),'src/app/api/ai-assistant/route.ts'].flatMap(f=>[...readFileSync(new URL(f,raiz),'utf8').matchAll(/(?<=(?:\b(?:es|en|text): ?|\bt\(|',))(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g)].flatMap(m=>(m[1]??m[2]??m[3]).split(/(?<=[.?!]) /).map(x=>({f,x}))));
const ninguna=(re,porque)=>{const mal=frases.filter(({x})=>re.test(x));assert.deepEqual(mal.map(m=>`${m.f}: ${m.x}`),[],porque);};
const fuente=p=>readFileSync(new URL(p,raiz),'utf8');
test('the sentences are really read',()=>assert.ok(frases.length>1500&&frases.some(({x})=>/Confirmaciones de lectura/.test(x)),String(frases.length)));
test('how to sign in: the same everywhere, and the same as the screen',()=>{
 const pantalla=fuente('src/app/[locale]/login/page.tsx');assert.match(pantalla,/provider: "google" \| "apple"/);assert.doesNotMatch(pantalla,/provider: "[^"]*facebook/i);
 ninguna(/\b(?:entr\w+|inici\w+ sesi[oó]n|sign(?:ed)? in|log in|bot[oó]n|button)\b[^.]*\bFacebook\b/i,'nobody signs in with Facebook');
});
test('the password: the same length everywhere, and none for Google or Apple',()=>{
 assert.match(fuente('src/app/[locale]/registro/cliente/page.tsx'),/password\.length < 8/);
 ninguna(/(?:contraseña|password)[^.]*\b(?!8\b)\d+ (?:caracteres|characters)|\b(?!8\b)\d+ (?:caracteres|characters)[^.]*(?:contraseña|password)/i,'8 characters');
 ninguna(/(?:contraseña|password)[^.]*(?:cierra|closes)[^.]*(?:solo ese|only that) /i,'the change closes the others');
});
test('the data of the person is in My profile, and the notices are not in Account and security',()=>{
 ninguna(/(?:cuenta y seguridad|account (?:&|and) security)[^.]*(?:\bfoto\b|\bphoto\b|su nombre|your name|número de teléfono|phone number|datos básicos|basic details|\bavisos\b|\balerts\b|notificaciones|notifications)/i,'those are not on that screen');
 ninguna(/(?:desbloque|unblock)[^.]*(?:cuenta y seguridad|account and security)/i,'blocked people are in Privacy');
 assert.match(fuente('src/components/account/account-privacy.tsx'),/<UsuariosBloqueados/);
});
test('who sees the address: nobody by the request',()=>{
 ninguna(/(?:agregue|ponga|add|put)[^.]*(?:lugar exacto|dirección exacta|exact (?:place|address))/i,'a request has only the province and the canton');
 ninguna(/(?:solicitud|request)[^.]*(?:muestra|shows)[^.]*(?:su dirección|your address)/i,'the address is not shown');
});
test('statistics, proposals and times: no text against another',()=>{
 ninguna(/(?:no hay|no tenemos|there are no|we have no) (?:estadísticas|statistics)/i,'My panel has them');
 ninguna(/(?:máximo|hasta|at most|up to) (?:de )?\d+ (?:propuestas|proposals)/i,'there is no maximum');
 ninguna(/(?:revis|review)[^.]*(?:24 horas|24 hours)/i,'no time is promised for a review by the team');
});
