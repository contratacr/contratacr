// Run: node --test scripts/asistente/ingles.test.mjs
// The public tools answer in English when the conversation is in English (no Spanish left in what is shown).
import test from 'node:test';
import assert from 'node:assert/strict';
import {REG} from './_buscar-casos.mjs';
const {PANTALLAS}=await import(new URL('../../src/lib/asistente/tools/general/abrir_herramienta.ts',import.meta.url).href);
const today={date:'2026-12-22',weekday:'martes'};
const user={id:'u',isProfessional:false,isAdminPro:false},pro={...user,isProfessional:true};
const texto='I have worked for five years in hotels and restaurants, serving guests and training new staff every season.';
const casos=[
 ...PANTALLAS.map(pantalla=>['abrir_herramienta',{pantalla,servicio:'',lugar:''},null]),
 ...['elegir','registrarse_cliente','registrarse_profesional','iniciar_sesion','recuperar_contrasena'].flatMap(tema=>[['ayuda_registro',{tema,negocio:'Acme'},null],['ayuda_registro',{tema,negocio:''},user]]),
 ['crear_solicitud',{servicio:'plumber',lugar:'Escazú',detalle:'fix a leaking faucet',fecha:'',urgencia:'hoy',presupuesto:'50000'},user],
 ['crear_solicitud',{servicio:'plumber',lugar:'',detalle:'',fecha:'',urgencia:'',presupuesto:''},user],
 ['publicar_empleo',{puesto:'Waiter',lugar:'Escazú',detalle:texto,jornada:'',modalidad:'',salario:'350 mil',periodo:'',contratante:'Acme',whatsapp:'88888888'},user],
 ['agregar_servicio',{servicio:'plumber',precio:'',unidad:'',descripcion:'',experiencia:'5'},pro],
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
