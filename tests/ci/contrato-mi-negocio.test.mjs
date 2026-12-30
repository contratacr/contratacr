// Candado del contrato visual de «Administrar mi negocio» (docs/pro/contrato-visual-mi-negocio.md), EN MODO INFORME:
// comprueba que las reglas detectan lo que dicen y lista los incumplimientos de hoy, sin fallar por ellos todavía.
// Cuando una tanda del plan deja una sección en cero, esa sección pasa a la lista SECCIONES_CERRADAS y desde ahí sí falla.
// Corre sin npm ci (solo Node).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {REGLAS,SECCIONES,informe,revisarTexto} from '../../scripts/ci/verify-contrato-mi-negocio.mjs';

/** Secciones que ya cumplen: aquí cualquier incumplimiento nuevo rompe la prueba. Se llena tanda por tanda. */
const SECCIONES_CERRADAS=['ventas-armazon','edicion','clientes-productos','citas','cotizaciones','facturacion','pagos','avisos-mensajes','proyectos','tareas','estadisticas','archivos','solicitudes','horas','preparar-visitas'];

test('cada regla detecta su caso y deja pasar el componente compartido',()=>{
 const malo={
  'boton-propio':'<button type="button" className="rounded-xl bg-[#009FD9] px-4 text-white">Guardar</button>',
  'campo-propio':'<input name="nombre" className={field}/>',
  'clase-de-campo-propia':"const field='mt-1 block min-h-11 w-full rounded-xl border border-[#d7e1ea] px-3';",
  'select-nativo':'<select name="estado"><option>a</option></select>',
  'ventana-propia':'<div role="dialog" className="fixed inset-0">x</div>',
  'dialogo-del-navegador':"if(window.confirm('¿Seguro?'))borrar();",
  'carga-con-texto':"<p>{en?'Loading…':'Cargando…'}</p>",
  'vacio-propio':"<p className=\"text-sm\">{'Todavía no hay registros.'}</p>",
  'texto-cortado':'<span className="min-w-0 truncate">{nombre}</span>',
  'tabla':'<table className="w-full"><tbody/></table>',
  'filtro-propio':'<button aria-pressed={activo} onClick={ver}>Activos</button>',
  'encabezado-propio':'<h1 className="text-2xl font-bold">Clientes</h1>',
  'opciones-perdidas':'<Desplegable value={v}><option value="">Ninguna</option><Opciones lista={lista}/></Desplegable>',
  'plegable-nativo':'<details><summary>Historial</summary></details>',
  'letra-diminuta':'<span className="text-[10px]">nota</span>',
  'comillas-angulares':"const t='Toque «Guardar» para terminar.';",
  'empresa':"const t='Datos de su empresa';",
 };
 for(const regla of REGLAS){
  assert.ok(malo[regla.id],`falta el ejemplo de la regla ${regla.id}`);
  assert.ok(revisarTexto(malo[regla.id])[regla.id]>=1,`la regla ${regla.id} no detectó su ejemplo`);
 }
 const bueno=`import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';
  import {SelectMenu} from '@/components/ui/select-menu';import {PanelEmptyState,PanelListSkeleton} from '@/components/ui/content-loading';
  import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';import {Modal} from '@/components/ui/modal';
  // Un comentario puede decir «empresa» y usar « ».
  export function Lista(){return <><StatusFilterTabs tabs={[]} value="" onChange={()=>{}}/><PanelListSkeleton/>
   <PanelEmptyState icon={X} title="Todavía no hay clientes" action={<Button size="crear">Nuevo cliente</Button>}/>
   <Input label="Nombre"/><SelectMenu value="" onChange={()=>{}} options={[]}/><input type="checkbox"/><Modal title="Cliente" onClose={()=>{}}/></>;}`;
 assert.deepEqual(revisarTexto(bueno),{});
});

test('informe de hoy (no falla por los incumplimientos existentes)',t=>{
 const r=informe();
 assert.equal(r.secciones.length,SECCIONES.length);
 for(const s of r.secciones)assert.ok(s.archivos>0,`la sección ${s.id} no encontró su componente raíz: actualice SECCIONES`);
 const suma=Object.values(r.total).reduce((a,b)=>a+b,0);
 t.diagnostic(`Mi negocio: ${r.conIncumplimientos} de ${r.archivos} archivos con incumplimientos, ${suma} en total.`);
 for(const s of [...r.secciones].sort((a,b)=>b.incumplimientos-a.incumplimientos))t.diagnostic(`${String(s.incumplimientos).padStart(4)}  ${s.nombre}`);
 // Trinquete informativo: qué archivos empeoraron respecto de la línea base guardada.
 const base=JSON.parse(readFileSync(new URL('../../scripts/ci/contrato-mi-negocio-base.json',import.meta.url),'utf8'));
 const peores=Object.entries(r.porArchivo).map(([f,v])=>[f,Object.values(v).reduce((a,b)=>a+b,0)]).filter(([f,n])=>n>(base[f]??0));
 for(const [f,n] of peores)t.diagnostic(`EMPEORÓ ${f}: ${base[f]??0} -> ${n}`);
});

test('las secciones ya cerradas siguen en cero',()=>{
 const r=informe();
 for(const id of SECCIONES_CERRADAS){const s=r.secciones.find(x=>x.id===id);assert.ok(s,`sección desconocida: ${id}`);assert.equal(s.incumplimientos,0,`${s.nombre} volvió a incumplir el contrato: ${JSON.stringify(s.porRegla)}`);}
});
