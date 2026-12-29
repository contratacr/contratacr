// Opened on a screen of Mi negocio, the assistant of always gives the button to the screen of what they want to do.
import test from 'node:test';
import assert from 'node:assert/strict';
const {rutaLocal}=await import('./_ruta-local.mjs');
await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model here');}});
const {temaDesdeMiNegocio:tema}=await import(new URL('../../src/lib/asistente/mi-negocio-pro.ts',import.meta.url).href);
const P='/dashboard/pro';
test('inside Mi negocio, what they want to do opens its screen',()=>{
 for(const [t,k] of [['quiero agregar un cliente','cliente'],['cómo creo una cotización','cotizacion'],['agendar una cita','cita'],['quién me debe','pagos'],['ver mis clientes','clientes'],['registrar un gasto','gastos'],['I want to add a customer','cliente'],['abrir proyectos','proyecto'],['dónde están mis archivos','archivos']])assert.equal(tema(t,P),k,t);
 assert.equal(tema('add a customer','/en/dashboard/pro'),'cliente');
});
test('elsewhere, or when they look for somebody or a price, the assistant of always answers',()=>{
 assert.equal(tema('quiero agregar un cliente','/'),null);
 assert.equal(tema('quiero agregar un cliente','/dashboard/profesional'),null);
 for(const t of ['busco un plomero','cuánto cobra un electricista','restaurantes en Heredia','quiero hacer mi currículum','publicar un empleo','quiero contratar un equipo de sonido','gracias','how much does a plumber charge'])assert.equal(tema(t,P),null,t);
});
