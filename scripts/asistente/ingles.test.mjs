// Run: node --test scripts/asistente/ingles.test.mjs
// The public tools answer in English when the conversation is in English (no Spanish left in what is shown).
import test from 'node:test';
import assert from 'node:assert/strict';
import {REG} from './_buscar-casos.mjs';
const {PANTALLAS}=await import(new URL('../../src/lib/asistente/tools/general/abrir_herramienta.ts',import.meta.url).href);
const {cuenta}=await import(new URL('../../src/lib/asistente/flujos/cuenta/servidor.ts',import.meta.url).href);
// The account of `pro`: what the account flows read before asking.
cuenta.ficha=async ctx=>ctx.user?.isProfessional?{id:'p1',professions:['electricidad'],services:[],ubicacion:{provincia_id:'sj',canton_id:'sj-es'}}:null;
cuenta.horario=async()=>({revision:1,weekly:[{weekday:1,start:'08:00',end:'17:00'}],closedDates:[]});
const today={date:'2026-12-22',weekday:'martes'};
const user={id:'u',isProfessional:false,isAdminPro:false},pro={...user,isProfessional:true};
const texto='I have worked for five years in hotels and restaurants, serving guests and training new staff every season.';
const casos=[
 ...PANTALLAS.map(pantalla=>['abrir_herramienta',{pantalla,servicio:'',lugar:''},null]),
 ...['elegir','registrarse_cliente','registrarse_profesional','iniciar_sesion','recuperar_contrasena'].flatMap(tema=>[['ayuda_registro',{tema,negocio:'Acme'},null],['ayuda_registro',{tema,negocio:''},user]]),
 ['crear_solicitud',{servicio:'plumber',zona:'Escazú',detalle:'fix a leaking faucet'},user],
 ['crear_solicitud',{servicio:'plumber',zona:'',detalle:''},user],
 ['publicar_empleo',{puesto:'Waiter'},user],
 ['publicar_promocion',{titulo:'Sofa cleaning'},null],
 ['agregar_servicio',{servicio:'plumber',precio:'',unidad:'',descripcion:'',experiencia:'5'},pro],
 ['agregar_servicio',{servicio:'plumber',precio:'5000',unidad:'',descripcion:'',experiencia:'5'},null],
 ['cambiar_precio',{servicio:'electrician',precio:'40 000'},pro],
 ['cambiar_horario',{semana:'Monday to Friday from 8 to 5'},pro],
 ['cambiar_horario',{semana:''},user],
 ['cambiar_zonas',{modo:'agregar',zonas:'Escazú'},pro],
 ['cambiar_zonas',{modo:'',zonas:''},pro],
 ['caso_soporte',{tema:'subject0',mensaje:'The page does not load on my phone.'},user],
 ['caso_soporte',{tema:'',mensaje:''},null],
 ['enviar_propuesta',{},pro],
 ['favorito',{},user],
 ...['descripcion','nombre_negocio','horario','zonas','fotos','verificar_cedula'].flatMap(tema=>[['configurar_perfil',{tema,contenido:''},pro],['configurar_perfil',{tema,contenido:'I fix pipes and heaters in Heredia.'},pro]]),
 ['redactar_cv',{titular:'Waiter',resumen:texto,experiencia:'Waiter | Acme | 2020',educacion:'',habilidades:'service',idiomas:'English'},user],
 ['redactar_cv',{titular:'',resumen:'',experiencia:'',educacion:'',habilidades:'',idiomas:''},user],
 ['redactar_carta',{puesto:'Waiter',lugar_trabajo:'Acme',destinatario:'',carta:`${texto}\n\n${texto}\n\n${texto}`},user],
 ['redactar_resena',{destino:'Acme',experiencia:texto,estrellas:'5',texto:''},user],
];
const ESPANOL=/[¿¡«»áíóúñ]|\b(el|la|los|las|una|para|con|su|sus|puede|desde|revise|guardar|cuenta|gratis|años)\b/i;
const mostrado=r=>[r.text,r.title,r.ctaLabel,r.copyLabel,r.card?.title,r.card?.confirmLabel,...(r.card?.fields??[]).flatMap(f=>[f.label,f.value])].filter(Boolean).map(t=>t.replace(/Escazú|San José|"Ubicación"/g,''));
for(const [tool,input,quien] of casos)test(`${tool} ${input.pantalla??input.tema??''} ${quien?'signed in':'visitor'}`,async()=>{
 const r=await REG.proposeCall({tool:REG.getTool(tool),input},{locale:'en',user:quien,today});
 for(const t of mostrado(r))assert.doesNotMatch(t,ESPANOL);
 const e=await REG.proposeCall({tool:REG.getTool(tool),input},{locale:'es',user:quien,today});
 for(const t of mostrado(e))assert.doesNotMatch(t,/[«»]/,'straight quotes');
 if(r.href)assert.match(r.href,/^\/en\//);
});
