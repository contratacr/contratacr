import type {Area} from '../tipos';
import {gastos,servicios} from './tablas';

export const costos:Area={
 nombre:'costos',tablas:[servicios,gastos],funciones:{},
 // What an account wrote down stays, without saying who: as the foreign key of Supabase does, that cannot touch a closed table.
 olvida:async(c,persona)=>{
  for(const f of await c.filas(gastos,{created_by:persona}))await c.cambia(gastos,f,{created_by:null});
 },
};
