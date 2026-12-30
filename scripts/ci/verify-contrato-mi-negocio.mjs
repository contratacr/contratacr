#!/usr/bin/env node
// Candado del contrato visual de «Administrar mi negocio» (docs/pro/contrato-visual-mi-negocio.md).
// Lee el código de cada sección de Mi negocio (su componente raíz y todo lo que importa dentro de src/components/pro)
// y lista lo que no usa los componentes compartidos de Mi panel.
//
//   node scripts/ci/verify-contrato-mi-negocio.mjs            informe (siempre sale con 0)
//   node scripts/ci/verify-contrato-mi-negocio.mjs --json     el mismo informe en JSON
//   node scripts/ci/verify-contrato-mi-negocio.mjs --trinquete  falla si un archivo tiene MÁS incumplimientos que en
//                                                              la línea base (scripts/ci/contrato-mi-negocio-base.json)
//   node scripts/ci/verify-contrato-mi-negocio.mjs --escribir-base  guarda la línea base de hoy
//   node scripts/ci/verify-contrato-mi-negocio.mjs --estricto   falla con cualquier incumplimiento (meta final)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const PRO='src/components/pro';
const BASE='scripts/ci/contrato-mi-negocio-base.json';

/** Sección → componente raíz. `sencillo:false` = fuera de «Modo sencillo» (recomendación del contrato). */
export const SECCIONES=[
 {id:'inicio',nombre:'Mi negocio (inicio y grupos)',raices:['simple-workspace.tsx','pro-panel-nav.tsx']},
 {id:'solicitudes',nombre:'Solicitudes',raices:['leads-workspace.tsx']},
 {id:'clientes-productos',nombre:'Clientes / Productos y servicios',raices:['catalog-workspace.tsx']},
 {id:'citas',nombre:'Citas',raices:['agenda-workspace.tsx']},
 {id:'cotizaciones',nombre:'Cotizaciones',raices:['private-estimates-workspace.tsx','connected-quotes.tsx']},
 {id:'facturacion',nombre:'Facturación',raices:['invoice-workspace.tsx']},
 {id:'pagos',nombre:'Pagos',raices:['payment-overview.tsx','payment-receipts.tsx']},
 {id:'ventas-armazon',nombre:'Ventas (pestañas Cotizaciones/Facturación/Pagos)',raices:['sales-workspace.tsx'],soloPropio:true},
 {id:'avisos-mensajes',nombre:'Avisos y Mensajes',raices:['notification-center.tsx']},
 {id:'proyectos',nombre:'Proyectos',raices:['projects-workspace.tsx']},
 {id:'tareas',nombre:'Tareas',raices:['task-center.tsx']},
 {id:'horas',nombre:'Horas',raices:['time-report.tsx']},
 {id:'preparar-visitas',nombre:'Preparar visitas',raices:['visit-preparation.tsx']},
 {id:'gastos',nombre:'Gastos',raices:['expenses-workspace.tsx']},
 {id:'archivos',nombre:'Archivos',raices:['company-files.tsx']},
 {id:'equipo',nombre:'Equipo',raices:['pro-team-section.tsx']},
 {id:'estadisticas',nombre:'Estadísticas',raices:['pro-reports.tsx','lead-origin-metrics.tsx']},
 {id:'centro-negocio',nombre:'Centro del negocio (25 vistas: marketing, configuración, ayuda, próximamente)',raices:['company-hub.tsx']},
 {id:'edicion',nombre:'Edición de Pro',raices:['edition-settings.tsx']},
 {id:'trabajo-abierto',nombre:'Trabajo abierto (26 vistas)',raices:['pro-space.tsx','job-workspace.tsx']},
 {id:'asistente-viejo',nombre:'Asistente viejo',raices:['assistant/pro-assistant.tsx']},
];

/** Reglas del contrato. Cada una: qué se busca y con qué se reemplaza. */
export const REGLAS=[
 {id:'opciones-perdidas',texto:'un componente dentro de <Desplegable> (la lista no ve sus opciones): use una función que devuelva los <option>',
  cuenta:s=>[...s.matchAll(/<Desplegable\b[\s\S]*?<\/Desplegable>/g)].filter(m=>/<(?!Desplegable\b)[A-Z]\w+/.test(m[0])).length},
 {id:'boton-propio',texto:'<button> con estilo propio en vez de Button / BOTON_DECISION / TOOLS_ROW',
  cuenta:s=>cuentaEtiquetas(s,'button',cls=>/\b(?:bg-\[#|border-\[#|rounded-(?:xl|lg|full|md))/.test(cls)&&/\bpx-\d/.test(cls))},
 {id:'campo-propio',texto:'<input>/<textarea> a mano en vez de Input, PriceInput, PhoneInput, FutureDatePicker…',
  cuenta:s=>[...s.matchAll(/<input\b([^>]{0,400})/g)].filter(m=>!/type=["'](?:hidden|checkbox|radio|file|range|color)["']/.test(m[1])).length+(s.match(/<textarea\b/g)||[]).length},
 {id:'clase-de-campo-propia',texto:'clase de campo declarada en el archivo (const field=\'…\') en vez de la del componente compartido',
  cuenta:s=>(s.match(/const (?:field|control|input|campo)[A-Za-z]*\s*=\s*['"`][^'"`]*\bborder\b/g)||[]).length},
 {id:'select-nativo',texto:'<select> nativo en vez de SelectMenu',cuenta:s=>(s.match(/<select[\s>]/g)||[]).length},
 {id:'ventana-propia',texto:'ventana armada a mano (fixed inset-0 / role="dialog") en vez de Modal o VentanaDeDecision',
  cuenta:s=>(s.match(/(?<!\[)role=["']dialog["']|fixed inset-0/g)||[]).length},
 {id:'dialogo-del-navegador',texto:'window.confirm/alert/prompt en vez de useAppDialog',
  cuenta:s=>(s.match(/\bwindow\.(?:confirm|alert|prompt)\(/g)||[]).length+(/useAppDialog/.test(s)?0:(s.match(/(?<![.\w])(?:confirm|alert|prompt)\(/g)||[]).length)},
 {id:'carga-con-texto',texto:'«Cargando…»/spinner como carga de sección en vez de PanelListSkeleton / Skeleton',
  cuenta:s=>(s.match(/['"`>]Cargando[^'"`<]{0,40}(?:…|\.\.\.)|['"`>]Loading[^'"`<]{0,40}(?:…|\.\.\.)|animate-spin/g)||[]).length},
 {id:'vacio-propio',texto:'estado vacío como párrafo suelto en vez de PanelEmptyState / PanelFilterEmpty',
  cuenta:s=>/PanelEmptyState|PanelFilterEmpty/.test(s)?0:(s.match(/['"`>(](?:Todavía no hay|Aún no hay|No hay |Sin resultados|No se encontr|Nothing here|No results)/g)||[]).length},
 {id:'texto-cortado',texto:'texto cortado (truncate / line-clamp / text-ellipsis): debe envolverse',
  cuenta:s=>(s.match(/\b(?:truncate|line-clamp-\d|text-ellipsis)\b/g)||[]).length},
 {id:'tabla',texto:'<table> (en teléfono no es una lista de filas del panel)',cuenta:s=>(s.match(/<table[\s>]/g)||[]).length},
 {id:'filtro-propio',texto:'filtros o pestañas a mano (aria-pressed / role="tab") en vez de StatusFilterTabs',
  cuenta:s=>/StatusFilterTabs/.test(s)?0:(s.match(/aria-pressed=|role=["']tab["']/g)||[]).length},
 // La página del cliente ("Mi proyecto") no está dentro del panel: su h1 propio es correcto.
 {id:'encabezado-propio',texto:'<h1> o título grande propio: el título es el del encabezado del panel',
  cuenta:s=>(s.match(/<h1(?! id="client-project-title")[\s>]/g)||[]).length+cuentaEtiquetas(s,'h2',cls=>/\btext-(?:2xl|3xl|\[2[2-9]px\])/.test(cls))},
 {id:'plegable-nativo',texto:'<details> nativo (Mi panel no lo usa): fila que abre pantalla o ExpandToggle',cuenta:s=>(s.match(/<details[\s>]/g)||[]).length},
 {id:'letra-diminuta',texto:'letra menor de 11 px (text-[9px] / text-[10px]); 11 px solo en pastillas de estado',cuenta:s=>(s.match(/\btext-\[(?:8|9|10)px\]/g)||[]).length},
 {id:'comillas-angulares',texto:'comillas « » en texto visible (van comillas rectas)',
  cuenta:s=>sinComentarios(s).split('\n').filter(l=>/[«»]/.test(l)).length},
 {id:'empresa',texto:'dice «empresa» en texto visible en español (va «negocio»)',
  cuenta:s=>(sinComentarios(s).match(/['"`>][^'"`<>]{0,80}\b[Ee]mpresas?\b/g)||[]).length},
];

function sinComentarios(s){return s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:'"`])\/\/.*$/gm,'$1');}
/** Cuenta etiquetas <tag …> cuyo className literal cumple `prueba`. */
function cuentaEtiquetas(s,tag,prueba){
 let n=0;const re=new RegExp('<'+tag+'\\b([^>]*(?:=>[^>]*)*)>','g');
 for(const m of s.matchAll(re)){const cls=/className=(?:"([^"]*)"|\{'([^']*)'|\{`([^`]*)`|\{"([^"]*)")/.exec(m[1]);if(cls&&prueba(cls[1]??cls[2]??cls[3]??cls[4]??'',m[1]))n++;}
 return n;
}

const leer=rel=>{try{return fs.readFileSync(path.join(ROOT,rel),'utf8');}catch{return null;}};
function resolver(desde,spec){
 let base;
 if(spec.startsWith('@/components/pro/'))base=path.join(PRO,spec.slice('@/components/pro/'.length));
 else if(spec.startsWith('.'))base=path.join(path.dirname(desde),spec);
 else return null;
 if(!base.startsWith(PRO))return null;
 for(const ext of ['.tsx','.ts','/index.tsx'])if(fs.existsSync(path.join(ROOT,base+ext)))return base+ext;
 return null;
}
/** Archivos .tsx de src/components/pro que una sección carga (import estático o dinámico). */
/** `profundidad` 1 = la raíz y lo que importa directamente (lo que se ve al abrir la sección). */
export function cierre(raices,soloPropio=false,profundidad=1){
 const vistos=new Set(),cola=raices.map(r=>[path.join(PRO,r),0]);
 while(cola.length){const [f,d]=cola.pop();if(vistos.has(f))continue;const s=leer(f);if(s==null)continue;vistos.add(f);if(soloPropio||d>=profundidad)continue;
  for(const m of s.matchAll(/(?:from\s+|import\()\s*['"]([^'"]+)['"]/g)){const r=resolver(f,m[1]);if(r&&!vistos.has(r))cola.push([r,d+1]);}}
 return [...vistos].filter(f=>f.endsWith('.tsx')).sort();
}
export function revisarTexto(s){const out={};for(const r of REGLAS){const n=r.cuenta(s);if(n)out[r.id]=n;}return out;}
export function informe(){
 const porArchivo={},secciones=[];
 for(const sec of SECCIONES){
  const archivos=cierre(sec.raices,sec.soloPropio),totales={};let suma=0;
  for(const f of archivos){porArchivo[f]??=revisarTexto(leer(f));for(const [k,n] of Object.entries(porArchivo[f])){totales[k]=(totales[k]||0)+n;suma+=n;}}
  secciones.push({id:sec.id,nombre:sec.nombre,archivos:archivos.length,incumplimientos:suma,porRegla:totales,
   peores:archivos.map(f=>[f,Object.values(porArchivo[f]).reduce((a,b)=>a+b,0)]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,5)});
 }
 // Todo src/components/pro, también lo que ninguna sección declarada alcanza.
 const todos=[];(function andar(d){for(const e of fs.readdirSync(path.join(ROOT,d),{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())andar(p);else if(p.endsWith('.tsx'))todos.push(p);}})(PRO);
 for(const f of todos)porArchivo[f]??=revisarTexto(leer(f));
 const total={};for(const v of Object.values(porArchivo))for(const [k,n] of Object.entries(v))total[k]=(total[k]||0)+n;
 return {secciones,porArchivo,total,archivos:todos.length,conIncumplimientos:Object.values(porArchivo).filter(v=>Object.keys(v).length).length};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=new Set(process.argv.slice(2)),r=informe();
 const cuentas=Object.fromEntries(Object.entries(r.porArchivo).map(([f,v])=>[f,Object.values(v).reduce((a,b)=>a+b,0)]).filter(x=>x[1]).sort());
 if(args.has('--escribir-base')){fs.writeFileSync(path.join(ROOT,BASE),JSON.stringify(cuentas,null,1)+'\n');console.log('Línea base escrita: '+Object.keys(cuentas).length+' archivos.');process.exit(0);}
 if(args.has('--json')){console.log(JSON.stringify(r,null,1));process.exit(0);}
 const suma=Object.values(r.total).reduce((a,b)=>a+b,0);
 console.log(`Contrato visual de Mi negocio: ${r.archivos} archivos en ${PRO}, ${r.conIncumplimientos} con incumplimientos, ${suma} en total.\n`);
 console.log('Por regla:');for(const regla of REGLAS)if(r.total[regla.id])console.log(`  ${String(r.total[regla.id]).padStart(5)}  ${regla.id}: ${regla.texto}`);
 console.log('\nPor sección (componente raíz y lo que importa):');
 for(const s of [...r.secciones].sort((a,b)=>b.incumplimientos-a.incumplimientos)){
  console.log(`  ${String(s.incumplimientos).padStart(5)}  ${s.nombre} (${s.archivos} archivos)`);
  console.log('         '+Object.entries(s.porRegla).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`${k} ${n}`).join(', '));
  for(const [f,n] of s.peores.slice(0,3))console.log(`         - ${f}: ${n}`);
 }
 if(args.has('--trinquete')){
  const base=JSON.parse(leer(BASE)||'{}');const peores=Object.entries(cuentas).filter(([f,n])=>n>(base[f]??0));
  if(peores.length){console.error('\nEMPEORÓ respecto de la línea base:');for(const [f,n] of peores)console.error(`  ${f}: ${base[f]??0} -> ${n}`);process.exit(1);}
  console.log('\nTrinquete: ningún archivo empeoró.');
 }
 if(args.has('--estricto')&&suma>0)process.exit(1);
}
