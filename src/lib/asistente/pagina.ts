import {esRutaDeBusqueda} from '@/lib/buscar-url';
import {esServicioDelCatalogo} from '@/lib/data/categories';

/** The listing that is open («/en/negocios/soda-lupita»), or null. «/profesionales/plomeria» is the search of a service, not a
 *  profile: both have the same shape, and only the catalogue tells them apart (buscar-url.ts). */
export function fichaAbierta(path:string|null|undefined):{tipo:'negocio'|'profesional';slug:string}|null{
 const m=/^(?:\/(?:en|es))?\/(negocios|profesionales)\/([a-z0-9][a-z0-9-]{1,120})\/?$/.exec((path??'').split(/[?#]/)[0]!);
 if(!m||m[1]==='profesionales'&&esRutaDeBusqueda(path,esServicioDelCatalogo))return null;
 return {tipo:m[1]==='negocios'?'negocio':'profesional',slug:m[2]!};
}
