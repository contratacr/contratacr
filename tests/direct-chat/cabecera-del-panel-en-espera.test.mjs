// Mi panel's phone header while it loads comes from the address alone (owner 2026-12-23: the header paints at once and
// never moves; only the body is a skeleton). The route skeleton and the panel title the same screen with this function.
import test from 'node:test';
import assert from 'node:assert/strict';
const {cabeceraDelPanelEnEspera}=await import('../../src/lib/panel-tab-labels.ts');

const textos={panelHeading:'Mi panel','tabs.notifications':'Notificaciones','tabs.cuenta':'Cuenta y seguridad'};
const traducir=key=>textos[key]??null;
const con=query=>{const p=new URLSearchParams(query);return {get:k=>p.get(k)};};

test('the panel list: its name, as a root screen (no arrow)',()=>{
 for(const q of ['','tab=home','tab=guides','tab=pro_social','tab=no-existe'])
  assert.deepEqual(cabeceraDelPanelEnEspera(con(q),false,traducir),{title:'Mi panel',raiz:true},q);
});
test('a section opened by its address: arrow and the section name, in both languages',()=>{
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=jobs'),false,traducir),{title:'Empleos',raiz:false});
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=jobs'),true,traducir),{title:'Jobs',raiz:false});
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=statistics'),false,traducir),{title:'Estadísticas de mi perfil',raiz:false});
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=pro_reports'),false,traducir),{title:'Estadísticas de mi negocio',raiz:false});
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=notifications'),false,traducir),{title:'Notificaciones',raiz:false});
});
test('old addresses are titled as the section they open',()=>{
 assert.equal(cabeceraDelPanelEnEspera(con('tab=pro_quotes'),false,traducir).title,'Cotizaciones');
 assert.equal(cabeceraDelPanelEnEspera(con('tab=verificacion'),false,traducir).title,'Mi perfil');
 assert.equal(cabeceraDelPanelEnEspera(con('tab=proposals'),false,traducir).title,'Solicitudes de clientes');
 assert.equal(cabeceraDelPanelEnEspera(con('tab=cv&doc=carta'),false,traducir).title,'Carta de presentación');
});
test('a fixed section wins over the address, and a business title over the plain name',()=>{
 assert.deepEqual(cabeceraDelPanelEnEspera(con(''),false,traducir,'sent_projects'),{title:'Mis solicitudes',raiz:false});
 assert.deepEqual(cabeceraDelPanelEnEspera(con('tab=jobs'),false,traducir,'home'),{title:'Mi panel',raiz:true});
 assert.equal(cabeceraDelPanelEnEspera(con('tab=pro_company'),false,traducir,undefined,tab=>tab==='pro_company'?'Contactos':null).title,'Contactos');
 assert.equal(cabeceraDelPanelEnEspera(con('tab=pro_company'),false,traducir).title,'Negocio');
});
