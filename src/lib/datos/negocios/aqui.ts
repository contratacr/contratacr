import type {Negocios,Fila} from '../tipos';
import {encargados,lugares} from './tablas';

// `dir_places` and `dir_place_managers` for whoever decides or shows with `negocios` here: the tables of the area, never what Supabase has, which is as late as the mirror.
// `lee`: how they are read. In a decision it is its own reading (decidir.ts), so whoever is taken off a place between deciding and saving is decided again.
const COLUMNAS=['id','slug','name','status','claim_status','vertical_id','verification_level','attributes'];
export const negociosDe=(lee:(tabla:string,columnas:readonly string[],sql:string,...valores:unknown[])=>Promise<Fila[]>):Negocios=>({
 lugares:async(por,valores)=>(await lee(lugares.en,COLUMNAS,`select ${COLUMNAS.map((c,i)=>`p.${c} c${i}`)} from ${lugares.en} p where p.${por} in(select value from json_each(?1))`,JSON.stringify(valores))).map(p=>({...p,attributes:JSON.parse(String(p.attributes))})),
 // 'active' as it is written, and not as a value: the indexes of the managers are only of those.
 manejados:async(persona,lugar)=>(await lee(encargados.en,['place_id'],`select m.place_id c0 from ${encargados.en} m where m.user_id=?1 and m.status='active'${lugar===undefined?'':' and m.place_id=?2'} limit 1000`,...lugar===undefined?[persona]:[persona,lugar])).map(m=>String(m.place_id)),
});
