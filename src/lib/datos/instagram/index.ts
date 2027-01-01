import type {Area} from '../tipos';
import {conexiones,importadas} from './tablas';

export const instagram:Area={
 nombre:'instagram',tablas:[conexiones,importadas],funciones:{},
 // The foreign keys of Supabase take them with the account; with the tables closed there, the engine takes them first.
 olvida:async(c,persona)=>{
  for(const t of [conexiones,importadas])for(const f of await c.filas(t,{user_id:persona}))await c.borra(t,f);
 },
};
