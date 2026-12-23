import {getCantonById,getProvinceById} from '@/lib/data/cr-geography';
import {computeSearchAreas,primaryArea} from '@/lib/location';
import {coverageKey,coversArea,isFixedWorkplace} from '@/lib/public-workplaces';
import {normalizeWorkplaceId} from '@/lib/workplaces';
import type {Workplace} from '@/components/maps/workplaces-picker';

/** Where a professional works: what Mi perfil and the assistant read and save, so both write exactly the same. Pure. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ficha=Record<string,any>;
const nombreDe=(provinciaId:string,cantonId:string)=>[getCantonById(cantonId)?.name,getProvinceById(provinciaId)?.name].filter(Boolean).join(', ');

/** Back-compat: the places may be in `workplaces` (current) or in the old `coverage_areas` / `provincia_id` + `canton_id`.
 *  The list starts from whatever exists so saving again never drops a professional from the search. */
export function lugaresDeLaFicha(ficha:Ficha):Workplace[]{
 const pais:Workplace[]=ficha.coverage_country&&!ficha.videoconsulta?[{id:'wp_todo_costa_rica',name:'Todo Costa Rica',address:'',level:'country'}]:[];
 if(Array.isArray(ficha.workplaces)&&ficha.workplaces.length>0){
  const lugares=ficha.workplaces as Workplace[];
  return [...(lugares.some(w=>w.level==='country')?[]:pais),...lugares.map((w,i)=>normalizeWorkplaceId(w,i))];
 }
 const out:Workplace[]=[];
 for(const a of Array.isArray(ficha.coverage_areas)?ficha.coverage_areas as Ficha[]:[]){
  const level=a.level??(a.cantonId?'canton':a.provinciaId?'provincia':'');
  if(level==='canton'&&a.provinciaId&&a.cantonId)out.push({id:`wp_seed_${a.cantonId}`,name:nombreDe(a.provinciaId,a.cantonId),address:'',provinciaId:a.provinciaId,cantonId:a.cantonId});
 }
 if(!out.length&&ficha.provincia_id&&ficha.canton_id)out.push({id:'wp_seed_primary',name:nombreDe(ficha.provincia_id,ficha.canton_id),address:'',provinciaId:ficha.provincia_id,cantonId:ficha.canton_id});
 return [...pais,...out];
}

/** The base written by «¿Desde dónde trabaja?»: a canton, without a list of areas. */
export const BASE_PLACE_ID='wp_base_canton';
export const activePlace=(place:Workplace)=>place.level!=='country'&&(place.homeService!==false||(isFixedWorkplace(place)&&place.receivesClients!==false));
/** «Todo Costa Rica» needs its own base; the areas or the fixed place may already give it. */
export function needsBaseField(places:Workplace[]):boolean{
 return places.some(p=>p.level==='country'&&p.homeService!==false)&&!places.some(p=>activePlace(p)&&!!p.provinciaId&&!!p.cantonId&&p.id!==BASE_PLACE_ID);
}

/** The columns of `professionals` that come from the list of places, in the three groups Mi perfil saves. */
export function columnasDeLugares(places:Workplace[],o:{videoconsulta:boolean;videoEnTodoElPais:boolean}){
 const workplaces=places.map((w,i)=>normalizeWorkplaceId(w,i)),pais=workplaces.some(w=>w.level==='country'&&w.homeService!==false);
 const lugares=workplaces.filter(w=>w.level!=='country');
 const coverage_areas=[
  ...(pais||(o.videoconsulta&&o.videoEnTodoElPais)?[{level:'country' as const}]:[]),
  ...lugares.filter(w=>w.homeService!==false&&!isFixedWorkplace(w)).map(w=>({
   level:w.level==='provincia'||(!w.cantonId&&!!w.provinciaId)?'provincia' as const:'canton' as const,
   provinciaId:w.provinciaId,cantonId:w.cantonId,
   provinceName:w.provinciaId?getProvinceById(w.provinciaId)?.name:undefined,cantonName:w.cantonId?getCantonById(w.cantonId)?.name:undefined,
  })),
 ];
 const fijo=lugares.some(w=>w.receivesClients!==false&&w.lat!=null&&w.lng!=null),movil=lugares.some(w=>w.homeService!==false);
 const activos=lugares.filter(w=>w.homeService!==false||(isFixedWorkplace(w)&&w.receivesClients!==false));
 const s=computeSearchAreas(activos,coverage_areas),primary=primaryArea(lugares,coverage_areas),pin=activos.find(w=>isFixedWorkplace(w)&&w.receivesClients!==false);
 return {
  base:{service_type:[fijo?'fixed':null,movil?'mobile':null].filter(Boolean).join(',')||'mobile',provincia_id:primary.provinciaId??null,canton_id:primary.cantonId??null,lat:pin?.lat??null,lng:pin?.lng??null},
  lugares:{workplaces,search_provincias:s.provincias,search_cantones:s.cantones},
  cobertura:{coverage_areas,coverage_provincias:s.coverageProvincias,coverage_country:s.coverageCountry},
 };
}

/** An area as the assistant keeps it: «pais», «provincia:sj» or «canton:sj-es». */
export type Zona=string;
const llave=(z:Zona)=>z==='pais'?'country':z;
/** The areas they travel to, each once, in the order of the profile. */
export const zonasDe=(places:Workplace[]):Zona[]=>[...new Set(places.filter(w=>coversArea(w)).map(w=>coverageKey(w)).map(k=>k==='country'?'pais':k))];
export function conZona(places:Workplace[],zona:Zona):Workplace[]{
 const k=llave(zona);if(places.some(w=>coversArea(w)&&coverageKey(w)===k))return places;
 const igual=places.find(w=>!isFixedWorkplace(w)&&(k==='country'?w.level==='country':w.level!=='country'&&coverageKey({...w,level:w.level??(w.cantonId?'canton':'provincia')})===k));
 if(igual)return places.map(w=>w===igual?{...w,homeService:true,homeServicePaused:false}:w);
 const [tipo,id='']=k.split(':'),level=tipo as 'country'|'provincia'|'canton',provinciaId=level==='country'?undefined:id.split('-')[0]!,cantonId=level==='canton'?id:undefined;
 return [...places,{id:`wp_coverage_${level}_${provinciaId??''}_${cantonId??'all'}`,name:level==='country'?'Todo Costa Rica':cantonId?nombreDe(provinciaId!,cantonId):getProvinceById(provinciaId!)?.name??'',address:'',level,provinciaId,cantonId,homeService:true,homeServicePaused:false,receivesClients:false}];
}
export const sinZona=(places:Workplace[],zona:Zona):Workplace[]=>places.map(w=>coversArea(w)&&coverageKey(w)===llave(zona)?{...w,homeService:false,homeServicePaused:false}:w);
export const conBase=(places:Workplace[],cantonId:string):Workplace[]=>[...places.filter(w=>w.id!==BASE_PLACE_ID),{id:BASE_PLACE_ID,name:nombreDe(cantonId.split('-')[0]!,cantonId),address:'',level:'canton',provinciaId:cantonId.split('-')[0]!,cantonId,homeService:true,homeServicePaused:false,receivesClients:false}];
