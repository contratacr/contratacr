// How something is done in the app is answered by the app, not by the model that goes first (29-Dec-2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cargar} from './_carga.mjs';
const raiz=new URL('../../',import.meta.url);
const {usoDeLaApp}=await cargar(raiz)('lib/asistente/uso-de-la-app.ts');
test('an operation of a screen, on something of theirs',()=>{
 for(const q of ['cómo agrego un servicio a mi perfil','agregar servicio','cuántos servicios puedo poner','cómo cambio mis precios','cómo cambio mi horario','cómo cambio las zonas donde trabajo','cómo subo fotos a mi perfil','cómo comparto mi perfil','dónde veo mis reseñas','cómo publico un empleo','cómo reclamo mi negocio','cómo envío una propuesta','cómo me registro','how do I add a service to my profile','how many services can I add','how do I change my hours','how do I post a job','where do I see my reviews','how do I hide my profile'])assert.equal(usoDeLaApp(q),true,q);
});
test('advice, a text to write and a search are not',()=>{
 for(const q of ['cómo subo mis precios sin perder clientes','cómo contesto una reseña mala','busco un plomero en Heredia','necesito cambiar el horario con mi jefe','cómo quito una mancha de la pared','dónde encuentro servicios de limpieza','dónde veo precios de plomería','cómo hago crecer mi negocio','quiero poner un negocio de comida','cómo pongo un precio justo','where can I find cleaning services','how do I price my work','ayúdeme con una cotización para un cliente'])assert.equal(usoDeLaApp(q),false,q);
});
test('the route asks before the model, and never over a paper on screen',()=>{
 assert.match(readFileSync(new URL('src/app/api/asistente/route.ts',raiz),'utf8'),/!sigue&&!aLaVista\(loUltimo\)&&\(usoDeLaApp\(crudo\)/);
});
