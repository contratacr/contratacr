import {categoryIds,type FeedFilters,type FeedSection} from '@/lib/marketplace/feed';
import {niveles,ubicacionTablero,type Lugar} from '@/lib/asistente/tools/buscar/entender';

/**
 * Busca en un tablero público (Empleos, Solicitudes, Promociones) con la MISMA función que pinta la página
 * (marketplacePage): mismos filtros, bloqueos y reglas de visibilidad. El servidor se importa aquí adentro para que el
 * registro siga siendo puro. Si no hay resultados prueba, en este orden: sin la categoría (texto libre), y después el
 * cantón → la provincia → todo el país. Como mucho tres lecturas.
 */
export async function buscarEnTablero<T>(section:FeedSection,o:{categoria?:string|null;q?:string;extra?:FeedFilters;lugar:Lugar|null;viewerId?:string;locale:'es'|'en'}):Promise<{items:T[];total:number;usado:Lugar|null;filtros:FeedFilters}>{
 const {marketplacePage}=await import('@/lib/marketplace/feed-server');
 let lecturas=0,ultimo:{items:T[];total:number;usado:Lugar|null;filtros:FeedFilters}|null=null;
 for(const nivel of niveles(o.lugar)){
  const variantes:FeedFilters[]=[];
  if(o.categoria)variantes.push({categoria:o.categoria});
  if(o.q||!o.categoria)variantes.push({q:o.q||undefined});
  for(const v of variantes){
   if(lecturas>=3)return ultimo??{items:[],total:0,usado:nivel,filtros:{}};
   const filtros:FeedFilters={...o.extra,...v,location:ubicacionTablero(nivel)||undefined};
   const page=await marketplacePage(section,filtros,o.viewerId,o.locale);lecturas++;
   ultimo={items:page.items as T[],total:page.total,usado:nivel,filtros};
   if(page.items.length)return ultimo;
   // La categoría no existe en ningún lado del tablero: no vale la pena probarla en otro lugar.
   if(v.categoria&&!categoryIds(v.categoria).some(id=>page.facets?.categorias.includes(id)))o={...o,categoria:null};
  }
 }
 return ultimo??{items:[],total:0,usado:null,filtros:{}};
}
