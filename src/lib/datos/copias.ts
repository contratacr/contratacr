import {columnas,type Tabla} from './tipos';

// Tables of areas that are not here yet, read from their copies (src/lib/data-d1): only with their area complete and recent, and only the columns that the copy has.
// Both have RLS and no policy in Supabase: only the site reads them.
const lugares='resenas';
export const dirVerticals:Tabla={nombre:'dir_verticals',en:'dir_verticals',copia:lugares,clave:['id'],columnas:columnas('id:texto active:si requires_license:si name_es:texto? name_en:texto? path_es:texto? path_en:texto?')};
export const dirPlaces:Tabla={nombre:'dir_places',en:'dir_places',copia:lugares,clave:['id'],
 columnas:columnas('id:uuid slug:texto name:texto? vertical_id:texto? status:texto? verification_level:texto? rating_avg:numero? rating_count:entero? locality:texto? admin_area_1:texto? admin_area_2:texto? claim_status:texto? currency:texto? lat:numero? lng:numero?'),
 relaciones:[{tabla:'dir_verticals',aqui:'vertical_id',alla:'id',uno:true,llave:'dir_places_vertical_id_fkey'}]};
/** Who manages a place, as of a minute ago: to show, never to decide (that is `administra`, directorio.ts). */
export const dirPlaceManagers:Tabla={nombre:'dir_place_managers',en:'dir_place_managers',copia:lugares,clave:['id'],columnas:columnas('id:uuid place_id:uuid user_id:uuid status:texto? role:texto?')};
/** The rest of a place (the view of 813): `_k` is the one of dir_places. */
export const dirPlaceDetails:Tabla={nombre:'dir_place_details',en:'dir_place_details',copia:'negocio',clave:['id'],columnas:columnas('id:uuid attributes:json? revision:entero?')};
export const copias:readonly Tabla[]=[dirVerticals,dirPlaces,dirPlaceManagers,dirPlaceDetails];
/** dir_place_public(slug) is not null, for the place `p` (as PUBLIC of directory/d1/private-copy.ts; a test compares them). */
export const PUBLICO="p.status in('published','closed_permanently') and exists(select 1 from dir_verticals v where v.id=p.vertical_id and v.active=1 and(v.requires_license=0 or p.verification_level='license_verified'))";
