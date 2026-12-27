/**
 * ROUND 86 (27-Dec-2026), by the real route and with no model. The internet of the whole neighbourhood is of the provider on the bill; in one home there is
 * something to check first, then the provider, then a technician. Whoever only mentions it (a plan to hire, a paper to write) is not told to check a router.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const texto=async(l,...t)=>(await charla(ruta,t,l)).at(-1).texto;
const REVISE=/^(?:Primero revise que el router|First check that the router)/,LISTA=/^(?:Redes e internet en|Networks & internet in)/;

test('the internet of the whole neighbourhood is of the provider on the bill, with no name and no phone',async()=>{
 for(const [l,t] of [['es','se fue el internet en todo el barrio'],['es','no hay internet en mi calle'],['es','no tengo internet, los vecinos tampoco'],['es','se cayó el internet en toda la zona'],['en','the internet is out in the whole neighborhood'],['en','no internet on my street']]){const r=await texto(l,t);assert.match(r,/(?:proveedor de internet|internet provider).*(?:recibo|bill)/s,t);assert.doesNotMatch(r,/\d{3}|Kölbi|Liberty|Tigo|Claro|Telecable/i,t);}
 assert.match(await texto('es','se fue el internet en todo el barrio','a quien llamo'),/^A su proveedor de internet/);
 assert.match(await texto('en','the internet is out in the whole neighborhood','when will it be back'),/^Your internet provider/);
 assert.match(await texto('es','se me fue el internet','los vecinos tampoco tienen'),/^Si se fue en todo el barrio/);
});
test('in one home: what to check, then the provider, then a technician',async()=>{
 for(const [l,...t] of [['es','se fue el internet en todo el barrio','Solo mi casa está sin internet'],['en','the internet is out in the whole neighborhood','only my house'],['es','no tengo internet en mi casa'],['es','el wifi no sirve'],['en','my wifi is not working']])assert.match(await texto(l,...t),REVISE,t.join(' / '));
 for(const [l,...t] of [['es','se fue el internet en todo el barrio','Solo mi casa está sin internet','Buscar técnico'],['es','no tengo internet en mi casa','en Heredia'],['en','my wifi is not working','my neighbors do have it','Find a technician'],['es','se me fue el internet','ya lo reinicie y sigue igual','si']])assert.match(await texto(l,...t),LISTA,t.join(' / '));
 for(const [l,...t] of [['es','se me fue el internet','ya lo reinicie y sigue igual'],['en','my wifi is not working','my neighbors do have it']])assert.match(await texto(l,...t),/^(?:Entonces repórtelo a su proveedor|Then report it to your internet provider)/,t.join(' / '));
});
test('whoever asks for a technician, a plan or a paper is not told to check the router',async()=>{
 for(const [l,t] of [['es','necesito un técnico de internet en Heredia'],['es','quiero instalar internet en mi casa'],['es','quiero un plan, no tengo internet en la finca'],['en','no internet and my resume is due tomorrow, help me write it'],['en','i need an internet technician in Escazu']])assert.doesNotMatch(await texto(l,t),REVISE,t);
});
test('the power said the other way round is also the whole neighbourhood',async()=>{
 assert.match(await texto('es','la luz se fue en todo el barrio'),/compañía eléctrica/);
});
test('a cut of a man or of a woman is asked in many ways and the amount of the other one is not said',async()=>{
 for(const [t,si,no] of [['cuanto cuesta un corte de hombre',/Corte de cabello de hombre: .*típico/,/de mujer: /],['cuanto cobran por un corte de caballero',/Corte de cabello de hombre: .*típico/,/de mujer: /],['cuanto cuesta un corte de mujer',/Corte de cabello de mujer: .*típico/,/de hombre: /],['cuanto cobran por un corte de dama',/Corte de cabello de mujer: .*típico/,/de hombre: /]]){const r=await texto('es',t);assert.match(r,si,t);assert.doesNotMatch(r,no,t);}
});
test('installing and maintaining a mini split: each published price, with no typical one since round 87',async()=>{
 for(const t of ['cuanto cuesta instalar un aire acondicionado','cuanto cuesta el mantenimiento de un aire'])assert.match(await texto('es',t),/precios publicados de "[^"]*mini split.*₡.*Son pocos/s,t);
});
