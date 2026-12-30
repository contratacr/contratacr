import {argumentos,columnas,type Area,type Tabla} from '../../src/lib/datos/tipos';
import {Falla} from '../../src/lib/datos/errores';

// An area that only the tests have (its tables in Postgres and in D1: _prueba.sql.mjs): every kind of column, rules by person, a parent with children, something encrypted and a quota.
const mia=(q:{persona:string|null})=>({owner_id:q.persona});
export const padre:Tabla={
 nombre:'zz_padre',en:'datos_zz_padre',clave:['id'],
 columnas:columnas('id:uuid owner_id:uuid nombre:texto? estado:texto activo:si cuota:entero usados:entero monto:numero? datos:json etiquetas:lista dia:dia? visto:hora? correo:texto? codigo:texto? created_at:hora'),
 unicas:{zz_padre_codigo_key:['codigo']},selladas:['correo','codigo'],huellas:['codigo'],
 pone:{estado:()=>'abierto',activo:()=>true,cuota:()=>5,usados:()=>0,datos:()=>({}),etiquetas:()=>[],created_at:x=>x.ahora},
 relaciones:[{tabla:'zz_hija',aqui:'id',alla:'padre_id',uno:false,llave:'zz_hija_padre_id_fkey',alBorrar:'borra'}],
 lee:mia,escribe:mia,revisa:f=>Number(f.usados)>Number(f.cuota)?'zz_padre_cupo':null,
};
export const hija:Tabla={
 nombre:'zz_hija',en:'datos_zz_hija',clave:['id'],auto:'id',columnas:columnas('id:entero padre_id:uuid texto:texto orden:entero?'),unicas:{zz_hija_padre_id_texto_key:['padre_id','texto']},
 relaciones:[{tabla:'zz_padre',aqui:'padre_id',alla:'id',uno:true,llave:'zz_hija_padre_id_fkey'}],lee:()=>true,
};
export const prueba:Area={nombre:'prueba',tablas:[padre,hija],funciones:{
 // As a function with `for update`: takes `p_n` of the quota, or says that it is full; it gives a notice.
 zz_toma:{args:argumentos('p_id:uuid p_n:entero p_quien:texto?'),pueden:['service_role','authenticated'],escribe:async(c,{p_id,p_n,p_quien})=>{
  const p=await c.una(padre,{id:p_id});if(!p)throw new Falla('P0002','not found');
  if(Number(p.usados)+Number(p_n)>Number(p.cuota))throw new Falla('54000','full',{hint:'zz_full'});
  const n=await c.cambia(padre,p,{usados:Number(p.usados)+Number(p_n)});await c.inserta(hija,{padre_id:p_id,texto:String(p_quien),orden:n.usados});
  c.avisa({user_id:String(p.owner_id),type:'prueba',title:'Cupo tomado',message:`Quedan ${Number(n.cuota)-Number(n.usados)}`,llave:`prueba:${String(p_quien)}`});
  return {usados:n.usados};
 }},
}};
