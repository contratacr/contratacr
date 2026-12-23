// Casos compartidos de las herramientas buscar_* (sin red). Cada test carga el planificador y revisa los suyos.
import {cargar} from './_carga.mjs';
cargar(new URL('../../',import.meta.url));
const src=new URL('../../src/',import.meta.url).href;
export const E=await import(src+'lib/asistente/tools/buscar/entender.ts');
export const R=await import(src+'lib/asistente/router.ts');
export const REG=await import(src+'lib/asistente/registry.ts');
/** [frase, herramienta, categoría esperada (null = ninguna), id del lugar esperado (cantón o provincia; null = ninguno)] */
export const CASOS={
 buscar_opciones:[
  ['Ocupo un fontanero en Herdia para hoy','plomeria','he'],
  ['diay mae, alguien que me arregle los aires en Liberia','aire_acondicionado','gu-li'],
  ['busco mecánico de carros por San Carlos','mecanica','al-sc'],
  ['necesito un electricista urgente en Pérez Zeledón','electricidad','sj-pm'],
  ['quien limpie la casa en Escazu un toque','limpieza','sj-es'],
  ['ocupo alguien que me chapee el zacate en grecia','jardineria','al-gr'],
  ['se me metieron cucarachas, ocupo fumigar en chepe','fumigacion','sj'],
  ['farmacia abierta ahora en Heredia',null,'he','farmacias'],
  ['una soda barata en San Ramón',null,'al-sa','restaurantes'],
  ['supermercados en Nicoya',null,'gu-ni','supermercados'],
  ['ferretería cerca de Tres Ríos',null,'ca-lu','ferreterias'],
  ['gimnasio en Curridabat',null,'sj-cu','gimnasios'],
 ],
 buscar_empleos:[
  ['busco trabajo de salonero en Jacó',null,'pu-ga2'],
  ['empleos remotos de programador',null,null],
  ['trabajo de medio tiempo en Cartago sin experiencia',null,'ca'],
  ['hay vacantes de cajera en Alajuela',null,'al'],
  ['busco trabajo de plomero en Puntarenas','plomeria','pu'],
 ],
 buscar_solicitudes:[
  ['solicitudes de pintura en San José','pintura','sj'],
  ['busco clientes para trabajos de electricidad en Heredia','electricidad','he'],
  ['quien ocupa un plomero en Desamparados','plomeria','sj-de'],
  ['solicitudes publicadas en Limón',null,'li'],
 ],
 buscar_promociones:[
  ['promociones de uñas en Santa Ana','unhas','sj-sa'],
  ['descuentos en limpieza de casas',null,null],
  ['ofertas de aire acondicionado en Guanacaste','aire_acondicionado','gu'],
  ['hay promos de masajes en Tibás','masajes','sj-ti'],
 ],
};
/** Revisa un caso; devuelve la lista de diferencias (vacía = correcto). */
export function revisar(tool,[frase,cat,lugar,seccion]){
 const p=E.planBusqueda(frase);
 const lugarId=p.lugar?(p.lugar.cantonId??p.lugar.provinciaId):null;
 const fallos=[];
 if(p.tool!==tool)fallos.push(`herramienta ${p.tool}`);
 if(cat!==undefined&&cat!==null&&p.categoria?.id!==cat)fallos.push(`categoría ${p.categoria?.id}`);
 if(lugarId!==lugar)fallos.push(`lugar ${lugarId}`);
 if(seccion&&p.objetivo?.pagina?.section!==seccion)fallos.push(`sección ${p.objetivo?.pagina?.section}`);
 return {p,fallos};
}
